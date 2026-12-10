import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Funcionario } from "../../src/domain/funcionario.ts";
import { criarHandlersAuth } from "../../src/server/handlers/auth.ts";
import {
  criarProtecaoLogin,
  criarRepositorioTentativasMemoria,
  DURACAO_BLOQUEIO_MS,
  extrairIpCliente,
  MAX_TENTATIVAS_CONTA,
  MAX_TENTATIVAS_IP,
  type RegistroTentativa,
  type RepositorioTentativasLogin,
} from "../../src/server/middleware/protecao-login.ts";
import { criarRoteador } from "../../src/server/router.ts";

const BASE = "https://hemovida.netlify.app";
const INICIO = new Date("2026-12-10T01:00:00.000Z");

function montar(opcoes?: { repositorio?: RepositorioTentativasLogin }) {
  const admin = new Funcionario({
    id: 1,
    nome: "Admin",
    cpf: "52998224725",
    contato: "admin@hemovida.org",
    perfil: "admin",
    ativo: true,
    authUserId: "auth-admin-1",
  });

  let chamadasAuth = 0;
  let bloqueiosAuditados = 0;

  const protecaoLogin = criarProtecaoLogin({
    repositorio: opcoes?.repositorio ?? criarRepositorioTentativasMemoria(),
    agora: () => Date.now(),
  });

  const auth = criarHandlersAuth({
    autenticarCredenciais: (email, senha) => {
      chamadasAuth += 1;
      if (email === "admin@hemovida.org" && senha === "SenhaCerta123!") {
        return Promise.resolve({
          accessToken: "token-valido-123456",
          userId: admin.authUserId,
          expiresIn: 3600,
        });
      }
      return Promise.resolve(null);
    },
    buscarFuncionario: () => Promise.resolve(admin),
    registrarEvento: () => Promise.resolve(),
    protecaoLogin,
    registrarBloqueio: () => {
      bloqueiosAuditados += 1;
      return Promise.resolve();
    },
  });

  const rotear = criarRoteador([
    { metodo: "POST", caminho: "/api/auth/login", handler: auth.login },
  ]);

  const tentarLogin = (email: string, senha: string, headersExtras: Record<string, string> = {}) =>
    rotear(
      new Request(`${BASE}/api/auth/login`, {
        method: "POST",
        headers: { "Content-Type": "application/json", ...headersExtras },
        body: JSON.stringify({ email, senha }),
      }),
    );

  return {
    tentarLogin,
    obterChamadasAuth: () => chamadasAuth,
    obterBloqueiosAuditados: () => bloqueiosAuditados,
  };
}

describe("Proteção contra força bruta no login", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(INICIO);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("bloqueia a conta com 429 + Retry-After após 5 falhas, mesmo trocando de IP, sem chamar o Auth", async () => {
    const env = montar();

    for (let i = 1; i <= MAX_TENTATIVAS_CONTA; i++) {
      const res = await env.tentarLogin("admin@hemovida.org", "errada", {
        "x-nf-client-connection-ip": `198.51.100.${String(i)}`,
      });
      expect(res.status).toBe(401);
    }
    expect(env.obterChamadasAuth()).toBe(MAX_TENTATIVAS_CONTA);
    expect(env.obterBloqueiosAuditados()).toBe(1);

    // 6ª tentativa (mesmo com senha correta e IP novo) recebe 429 sem consultar o Supabase Auth.
    const bloqueada = await env.tentarLogin("admin@hemovida.org", "SenhaCerta123!", {
      "x-nf-client-connection-ip": "203.0.113.99",
    });
    expect(bloqueada.status).toBe(429);
    expect(bloqueada.headers.get("retry-after")).toBe(String(DURACAO_BLOQUEIO_MS / 1000));
    expect(await bloqueada.json()).toMatchObject({ erro: { codigo: "MUITAS_TENTATIVAS" } });
    expect(env.obterChamadasAuth()).toBe(MAX_TENTATIVAS_CONTA);

    // Após o prazo de bloqueio (15 min), o login volta a funcionar.
    vi.advanceTimersByTime(DURACAO_BLOQUEIO_MS + 1000);
    const desbloqueada = await env.tentarLogin("admin@hemovida.org", "SenhaCerta123!");
    expect(desbloqueada.status).toBe(200);
  });

  it("login bem-sucedido limpa o contador de falhas anteriores da conta", async () => {
    const env = montar();

    for (let i = 0; i < MAX_TENTATIVAS_CONTA - 1; i++) {
      const res = await env.tentarLogin("admin@hemovida.org", "errada");
      expect(res.status).toBe(401);
    }

    const ok = await env.tentarLogin("admin@hemovida.org", "SenhaCerta123!");
    expect(ok.status).toBe(200);

    // Novas falhas começam do zero (precisa errar 5 vezes novamente para bloquear).
    for (let i = 0; i < MAX_TENTATIVAS_CONTA; i++) {
      const res = await env.tentarLogin("admin@hemovida.org", "errada");
      expect(res.status).toBe(401);
    }
    const sexta = await env.tentarLogin("admin@hemovida.org", "errada");
    expect(sexta.status).toBe(429);
  });

  it("bloqueia IP após 15 falhas em contas diferentes (defesa contra password spraying)", async () => {
    const env = montar();
    const ipAtacante = { "x-nf-client-connection-ip": "192.0.2.50" };

    for (let i = 1; i <= MAX_TENTATIVAS_IP; i++) {
      const res = await env.tentarLogin(`usuario${String(i)}@hemovida.org`, "errada", ipAtacante);
      expect(res.status).toBe(401);
    }

    // Novo e-mail nunca tentado antes, mas vindo do mesmo IP → bloqueado com 429.
    const bloqueadaPorIp = await env.tentarLogin(
      "admin@hemovida.org",
      "SenhaCerta123!",
      ipAtacante,
    );
    expect(bloqueadaPorIp.status).toBe(429);

    // Outro IP legítimo consegue autenticar na conta que não sofreu ataques.
    const outroIp = await env.tentarLogin("admin@hemovida.org", "SenhaCerta123!", {
      "x-nf-client-connection-ip": "198.51.100.77",
    });
    expect(outroIp.status).toBe(200);
  });

  it("nunca armazena e-mail ou IP em claro nas chaves persistidas (LGPD)", async () => {
    const chavesGravadas: string[] = [];
    const base = criarRepositorioTentativasMemoria();
    const espião: RepositorioTentativasLogin = {
      buscar: (c, a) => base.buscar(c, a),
      salvar: (reg: RegistroTentativa, a) => {
        chavesGravadas.push(reg.chave);
        return base.salvar(reg, a);
      },
      remover: (c) => base.remover(c),
    };

    const env = montar({ repositorio: espião });
    await env.tentarLogin("Sigiloso@Hemovida.org", "errada", {
      "x-nf-client-connection-ip": "203.0.113.10",
    });

    expect(chavesGravadas).toHaveLength(2);
    for (const chave of chavesGravadas) {
      expect(chave).toMatch(/^(conta|ip):[a-f0-9]{64}$/);
      expect(chave.toLowerCase()).not.toContain("sigiloso");
      expect(chave).not.toContain("203.0.113.10");
    }
  });

  it("extrai IP de forma segura evitando spoofing à esquerda de X-Forwarded-For", () => {
    const reqNetlify = new Request(BASE, {
      headers: {
        "x-forwarded-for": "1.2.3.4",
        "x-nf-client-connection-ip": "198.51.100.5",
      },
    });
    expect(extrairIpCliente(reqNetlify)).toBe("198.51.100.5");

    const reqProxy = new Request(BASE, {
      headers: {
        "x-forwarded-for": "1.2.3.4, ::ffff:203.0.113.8",
      },
    });
    expect(extrairIpCliente(reqProxy)).toBe("203.0.113.8");
  });
});
