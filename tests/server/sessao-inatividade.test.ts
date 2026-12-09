import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Funcionario } from "../../src/domain/funcionario.ts";
import { criarHandlersAuth, type AcaoAuditoriaAuth } from "../../src/server/handlers/auth.ts";
import {
  abrirEnvelopeSessao,
  autenticarRequisicao,
  emitirSessao,
  montarValorCookieSessao,
  NOME_COOKIE_SESSAO,
  type ValidadorSessao,
} from "../../src/server/middleware/auth.ts";
import { json } from "../../src/server/respostas.ts";
import { criarRoteador } from "../../src/server/router.ts";
import { JANELA_SESSAO_SERVIDOR_MS } from "../../src/shared/sessao.ts";

const BASE = "https://hemovida.netlify.app";
const TOKEN = "token-admin-valido-123";
const INICIO = new Date("2026-12-09T15:00:00.000Z");

function montar() {
  const admin = new Funcionario({
    id: 1,
    nome: "Admin",
    cpf: "52998224725",
    contato: "admin@hemovida.org",
    perfil: "admin",
    ativo: true,
    authUserId: "auth-admin-1",
  });
  const validadorSessao: ValidadorSessao = {
    validarToken: (token) => Promise.resolve(token === TOKEN ? admin.authUserId : null),
    carregarFuncionario: () => Promise.resolve(admin),
  };
  const eventos: string[] = [];
  const revogados: string[] = [];
  const auth = criarHandlersAuth({
    autenticarCredenciais: () =>
      Promise.resolve({ accessToken: TOKEN, userId: "auth-admin-1", expiresIn: 3600 }),
    buscarFuncionario: () => Promise.resolve(admin),
    registrarEvento: (id, acao: AcaoAuditoriaAuth) => {
      eventos.push(`${acao}:${String(id)}`);
      return Promise.resolve();
    },
    revogarSessao: (token) => {
      revogados.push(token);
      return Promise.resolve();
    },
    validadorSessao,
  });
  const rotear = criarRoteador([
    { metodo: "POST", caminho: "/api/auth/login", handler: auth.login },
    { metodo: "POST", caminho: "/api/auth/logout", handler: auth.logout },
    { metodo: "POST", caminho: "/api/auth/refresh", handler: auth.refresh },
    { metodo: "GET", caminho: "/api/auth/me", handler: auth.me },
    {
      metodo: "GET",
      caminho: "/api/protegida",
      handler: async ({ req }) => {
        await autenticarRequisicao(req, validadorSessao);
        return json({ ok: true });
      },
    },
  ]);
  return { rotear, eventos, revogados };
}

function cookie(expiraEmMs: number, token = TOKEN): Record<string, string> {
  return { Cookie: `${NOME_COOKIE_SESSAO}=${montarValorCookieSessao(token, expiraEmMs)}` };
}

function valorDoSetCookie(res: Response): string {
  const header = res.headers.get("set-cookie") ?? "";
  const primeiro = header.split(";")[0] ?? "";
  return decodeURIComponent(primeiro.slice(`${NOME_COOKIE_SESSAO}=`.length));
}

describe("Sessão — expiração por inatividade no servidor", () => {
  let env: ReturnType<typeof montar>;

  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(INICIO);
    env = montar();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("login emite cookie HttpOnly com Max-Age igual à janela de inatividade e prazo assinado", async () => {
    const res = await env.rotear(
      new Request(`${BASE}/api/auth/login`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: "admin@hemovida.org", senha: "x" }),
      }),
    );
    expect(res.status).toBe(200);
    const header = res.headers.get("set-cookie") ?? "";
    expect(header).toContain("HttpOnly");
    expect(header).toContain("SameSite=Strict");
    expect(header).toContain("Secure");
    expect(header).toContain(`Max-Age=${String(JANELA_SESSAO_SERVIDOR_MS / 1000)}`);
    expect(header).toContain("Expires=");

    const envelope = abrirEnvelopeSessao(valorDoSetCookie(res));
    expect(envelope).toEqual({
      token: TOKEN,
      expiraEmMs: INICIO.getTime() + JANELA_SESSAO_SERVIDOR_MS,
    });
  });

  it("rejeita com 401 cookie com prazo de inatividade vencido, mesmo com JWT válido", async () => {
    const res = await env.rotear(
      new Request(`${BASE}/api/protegida`, { headers: cookie(INICIO.getTime() - 1) }),
    );
    expect(res.status).toBe(401);
    expect(await res.json()).toMatchObject({ erro: { codigo: "SESSAO_EXPIRADA_INATIVIDADE" } });
  });

  it("rejeita com 401 cookie adulterado (prazo estendido sem assinatura) ou token cru legado", async () => {
    const valido = montarValorCookieSessao(TOKEN, INICIO.getTime() - 1000);
    const adulterado = valido.replace(/^v1\.\d+\./, `v1.${String(INICIO.getTime() + 999_999)}.`);
    for (const valor of [adulterado, TOKEN]) {
      const res = await env.rotear(
        new Request(`${BASE}/api/protegida`, {
          headers: { Cookie: `${NOME_COOKIE_SESSAO}=${valor}` },
        }),
      );
      expect(res.status).toBe(401);
      expect(await res.json()).toMatchObject({ erro: { codigo: "SESSAO_INVALIDA" } });
    }
  });

  it("requisições comuns (polling) não renovam o prazo; apenas /api/auth/refresh renova", async () => {
    const prazo = INICIO.getTime() + 10_000;
    const me = await env.rotear(new Request(`${BASE}/api/auth/me`, { headers: cookie(prazo) }));
    expect(me.status).toBe(200);
    expect(me.headers.get("set-cookie")).toBeNull();

    vi.setSystemTime(INICIO.getTime() + 5_000);
    const refresh = await env.rotear(
      new Request(`${BASE}/api/auth/refresh`, { method: "POST", headers: cookie(prazo) }),
    );
    expect(refresh.status).toBe(200);
    const novoPrazo = INICIO.getTime() + 5_000 + JANELA_SESSAO_SERVIDOR_MS;
    expect(await refresh.json()).toEqual({ expiraEm: new Date(novoPrazo).toISOString() });
    expect(abrirEnvelopeSessao(valorDoSetCookie(refresh))?.expiraEmMs).toBe(novoPrazo);
  });

  it("refresh com sessão vencida ou inválida responde 401 e não emite cookie", async () => {
    const vencida = await env.rotear(
      new Request(`${BASE}/api/auth/refresh`, {
        method: "POST",
        headers: cookie(INICIO.getTime() - 1),
      }),
    );
    expect(vencida.status).toBe(401);
    expect(vencida.headers.get("set-cookie")).toBeNull();

    const semCookie = await env.rotear(new Request(`${BASE}/api/auth/refresh`, { method: "POST" }));
    expect(semCookie.status).toBe(401);
  });

  it("prazo emitido nunca ultrapassa a expiração do JWT do Supabase", () => {
    const expJwtSeg = Math.floor(INICIO.getTime() / 1000) + 120;
    const payload = Buffer.from(JSON.stringify({ exp: expJwtSeg })).toString("base64url");
    const jwt = `cabecalho.${payload}.assinatura`;
    const emitida = emitirSessao(jwt, new Request(`${BASE}/`));
    expect(emitida.expiraEm.getTime()).toBe(expJwtSeg * 1000);
    expect(emitida.cookie).toContain("Max-Age=120");
  });

  it("logout limpa o cookie de forma definitiva e revoga o token, mesmo com prazo vencido", async () => {
    const res = await env.rotear(
      new Request(`${BASE}/api/auth/logout`, {
        method: "POST",
        headers: cookie(INICIO.getTime() - 1),
      }),
    );
    expect(res.status).toBe(200);
    const header = res.headers.get("set-cookie") ?? "";
    expect(header).toMatch(new RegExp(`^${NOME_COOKIE_SESSAO}=;`));
    expect(header).toContain("Max-Age=0");
    expect(header).toContain("Expires=Thu, 01 Jan 1970 00:00:00 GMT");
    expect(env.revogados).toEqual([TOKEN]);
  });

  it("logout por inatividade registra auditoria específica", async () => {
    const res = await env.rotear(
      new Request(`${BASE}/api/auth/logout?motivo=inatividade`, {
        method: "POST",
        headers: cookie(INICIO.getTime() + 30_000),
      }),
    );
    expect(res.status).toBe(200);
    expect(env.eventos).toEqual(["LOGOUT_INATIVIDADE:1"]);
  });
});
