import { beforeEach, describe, expect, it } from "vitest";
import { Funcionario } from "../../src/domain/funcionario.ts";
import { criarHandlersAuditoria } from "../../src/server/handlers/auditoria.ts";
import { criarHandlersAuth } from "../../src/server/handlers/auth.ts";
import { criarHandlersBolsas } from "../../src/server/handlers/bolsas.ts";
import { criarHandlersConfiguracoes } from "../../src/server/handlers/configuracoes.ts";
import { criarHandlersDoadores } from "../../src/server/handlers/doadores.ts";
import { criarHandlersEstoque } from "../../src/server/handlers/estoque.ts";
import { criarHandlersFuncionarios } from "../../src/server/handlers/funcionarios.ts";
import { saude } from "../../src/server/handlers/saude.ts";
import {
  montarValorCookieSessao,
  NOME_COOKIE_SESSAO,
  type ValidadorSessao,
} from "../../src/server/middleware/auth.ts";
import { criarRoteador } from "../../src/server/router.ts";
import { criarAuditoriaService } from "../../src/server/services/auditoria-service.ts";
import { criarBolsaService } from "../../src/server/services/bolsa-service.ts";
import { criarConfiguracaoService } from "../../src/server/services/configuracao-service.ts";
import { criarDoadorService } from "../../src/server/services/doador-service.ts";
import { criarEstoqueService } from "../../src/server/services/estoque-service.ts";
import { criarFuncionarioService } from "../../src/server/services/funcionario-service.ts";
import type {
  AtualizarDoadorDB,
  AtualizarFuncionarioDB,
  BaixaBolsaDB,
  BolsaRegistroDB,
  DoadorRegistroDB,
  EventoAuditoria,
  FuncionarioRegistroDB,
  NovaBolsaDB,
  NovoDoadorDB,
  NovoFuncionarioDB,
  RepositorioAuditoria,
  RepositorioBolsas,
  RepositorioConfiguracoes,
  RepositorioDoadores,
  RepositorioFuncionarios,
} from "../../src/server/services/portas.ts";
import {
  LIMITES_ESTOQUE_PADRAO,
  type LimitesEstoqueDTO,
  type PerfilFuncionario,
} from "../../src/shared/tipos.ts";

const AGORA = new Date("2026-12-06T12:00:00.000Z");

function criarFunc(perfil: PerfilFuncionario, id: number, ativo = true): Funcionario {
  return new Funcionario({
    id,
    nome: `Func ${perfil}`,
    cpf: "52998224725",
    contato: `${perfil}@hemovida.org`,
    perfil,
    ativo,
    authUserId: `auth-${perfil}-${String(id)}`,
  });
}

function montarAmbienteTeste() {
  const usuariosPorToken = new Map<string, Funcionario>([
    ["token-admin-valido-123", criarFunc("admin", 1)],
    ["token-coletor-valido-123", criarFunc("coletor", 2)],
    ["token-estoquista-valido-123", criarFunc("estoquista", 3)],
    ["token-inativo-valido-123", criarFunc("admin", 4, false)],
    ["token-gestor-valido-123", criarFunc("gestor", 5)],
  ]);

  const funcionariosMem: FuncionarioRegistroDB[] = [
    {
      id: 1,
      auth_user_id: "auth-admin-1",
      nome: "Func admin",
      cpf: "52998224725",
      contato: "admin@hemovida.org",
      perfil: "admin",
      ativo: true,
      criado_em: AGORA.toISOString(),
    },
    {
      id: 5,
      auth_user_id: "auth-gestor-5",
      nome: "Func gestor",
      cpf: "12345678909",
      contato: "gestor@hemovida.org",
      perfil: "gestor",
      ativo: true,
      criado_em: AGORA.toISOString(),
    },
  ];
  let proxFuncId = 6;
  const authUsuariosCriados: string[] = [];
  const authUsuariosRemovidos: string[] = [];
  let falharProximoInsertFunc = false;

  let limitesMem: LimitesEstoqueDTO = {
    ...LIMITES_ESTOQUE_PADRAO,
    minimosPorTipo: { ...LIMITES_ESTOQUE_PADRAO.minimosPorTipo },
  };

  const doadoresMem: DoadorRegistroDB[] = [
    {
      id: 1,
      nome: "Ana Beatriz Oliveira",
      cpf: "52998224725",
      contato: "(11) 99999-0001",
      tipo_sanguineo: "O-",
      consentimento_lgpd: true,
      consentimento_em: AGORA.toISOString(),
      versao_termo: "1.0.0",
      anonimizado: false,
    },
  ];
  let proxDoadorId = 2;

  const bolsasMem: BolsaRegistroDB[] = [
    {
      id: 1,
      tipo: "O-",
      volume_ml: 450,
      status: "disponivel",
      doador_id: 1,
      data_coleta: "2026-12-06",
      validade: "2026-12-08",
      motivo_baixa: null,
      baixada_em: null,
      baixada_por: null,
    },
    {
      id: 2,
      tipo: "O-",
      volume_ml: 450,
      status: "disponivel",
      doador_id: 1,
      data_coleta: "2026-10-20",
      validade: "2026-11-30",
      motivo_baixa: null,
      baixada_em: null,
      baixada_por: null,
    },
  ];
  let proxBolsaId = 3;

  const auditoriaEventos: EventoAuditoria[] = [];
  const authEventos: string[] = [];

  const repoDoadores: RepositorioDoadores = {
    listar: () => Promise.resolve(doadoresMem.map((r) => ({ ...r }))),
    buscarPorId: (id) => Promise.resolve(doadoresMem.find((r) => r.id === id) ?? null),
    inserir: (novo: NovoDoadorDB) => {
      const salvo: DoadorRegistroDB = { ...novo, id: proxDoadorId++, anonimizado: false };
      doadoresMem.push(salvo);
      return Promise.resolve(salvo);
    },
    atualizar: (id: number, dados: AtualizarDoadorDB) => {
      const idx = doadoresMem.findIndex((r) => r.id === id);
      if (idx < 0) return Promise.resolve(null);
      const atual = doadoresMem[idx];
      if (!atual) return Promise.resolve(null);
      const atualizado: DoadorRegistroDB = { ...atual, ...dados };
      doadoresMem[idx] = atualizado;
      return Promise.resolve(atualizado);
    },
    anonimizar: (id) => {
      const idx = doadoresMem.findIndex((r) => r.id === id);
      if (idx < 0) return Promise.resolve(false);
      const atual = doadoresMem[idx];
      if (!atual) return Promise.resolve(false);
      doadoresMem[idx] = {
        ...atual,
        nome: `Titular Anonimizado #${String(id)}`,
        cpf: `00000${String(id).padStart(6, "0")}`.slice(-11),
        contato: "anonimizado",
        anonimizado: true,
      };
      return Promise.resolve(true);
    },
  };

  const repoBolsas: RepositorioBolsas = {
    listar: () => Promise.resolve(bolsasMem.map((r) => ({ ...r }))),
    listarPorDoador: (doadorId) =>
      Promise.resolve(bolsasMem.filter((r) => r.doador_id === doadorId)),
    buscarPorId: (id) => Promise.resolve(bolsasMem.find((r) => r.id === id) ?? null),
    inserir: (nova: NovaBolsaDB) => {
      const salva: BolsaRegistroDB = {
        ...nova,
        id: proxBolsaId++,
        motivo_baixa: null,
        baixada_em: null,
        baixada_por: null,
      };
      bolsasMem.push(salva);
      return Promise.resolve(salva);
    },
    baixarSeDisponivel: (id: number, baixa: BaixaBolsaDB) => {
      const idx = bolsasMem.findIndex((r) => r.id === id && r.status === "disponivel");
      if (idx < 0) return Promise.resolve(null);
      const atual = bolsasMem[idx];
      if (!atual) return Promise.resolve(null);
      const atualizada = { ...atual, ...baixa };
      bolsasMem[idx] = atualizada;
      return Promise.resolve(atualizada);
    },
  };

  const repoAuditoria: RepositorioAuditoria = {
    registrar: (ev) => {
      auditoriaEventos.push(ev);
      return Promise.resolve();
    },
    listar: (limite = 200) =>
      Promise.resolve(
        auditoriaEventos
          .slice(-limite)
          .reverse()
          .map((ev, idx) => {
            const func = funcionariosMem.find((f) => f.id === ev.funcionarioId);
            return {
              id: auditoriaEventos.length - idx,
              funcionarioId: ev.funcionarioId,
              funcionarioNome: func?.nome ?? null,
              funcionarioPerfil: func?.perfil ?? null,
              acao: ev.acao,
              entidade: ev.entidade,
              entidadeId: ev.entidadeId,
              resumoMudancas: ev.resumoMudancas ?? null,
              criadoEm: AGORA.toISOString(),
            };
          }),
      ),
  };

  const repoFuncionarios: RepositorioFuncionarios = {
    listar: () => Promise.resolve(funcionariosMem.map((r) => ({ ...r }))),
    buscarPorId: (id) => Promise.resolve(funcionariosMem.find((r) => r.id === id) ?? null),
    inserir: (novo: NovoFuncionarioDB) => {
      if (falharProximoInsertFunc) {
        falharProximoInsertFunc = false;
        return Promise.reject(new Error("Falha simulada no banco"));
      }
      const salvo: FuncionarioRegistroDB = {
        ...novo,
        id: proxFuncId++,
        criado_em: AGORA.toISOString(),
      };
      funcionariosMem.push(salvo);
      return Promise.resolve(salvo);
    },
    atualizar: (id: number, dados: AtualizarFuncionarioDB) => {
      const idx = funcionariosMem.findIndex((r) => r.id === id);
      if (idx < 0) return Promise.resolve(null);
      const atual = funcionariosMem[idx];
      if (!atual) return Promise.resolve(null);
      const atualizado: FuncionarioRegistroDB = { ...atual, ...dados };
      funcionariosMem[idx] = atualizado;
      return Promise.resolve(atualizado);
    },
    atualizarAtivo: (id, ativo) => {
      const idx = funcionariosMem.findIndex((r) => r.id === id);
      if (idx < 0) return Promise.resolve(null);
      const atual = funcionariosMem[idx];
      if (!atual) return Promise.resolve(null);
      const atualizado = { ...atual, ativo };
      funcionariosMem[idx] = atualizado;
      return Promise.resolve(atualizado);
    },
    criarUsuarioAuth: (email) => {
      const uid = `auth-novo-${String(authUsuariosCriados.length + 1)}-${email}`;
      authUsuariosCriados.push(uid);
      return Promise.resolve(uid);
    },
    removerUsuarioAuth: (userId) => {
      authUsuariosRemovidos.push(userId);
      return Promise.resolve();
    },
  };

  const repoConfiguracoes: RepositorioConfiguracoes = {
    obterLimites: () =>
      Promise.resolve({
        ...limitesMem,
        minimosPorTipo: { ...limitesMem.minimosPorTipo },
      }),
    salvarLimites: (novos, atualizadoPor) => {
      limitesMem = {
        ...novos,
        minimosPorTipo: { ...novos.minimosPorTipo },
        atualizadoEm: AGORA.toISOString(),
        atualizadoPor,
      };
      return Promise.resolve({
        ...limitesMem,
        minimosPorTipo: { ...limitesMem.minimosPorTipo },
      });
    },
  };

  const validadorSessao: ValidadorSessao = {
    validarToken: (token) => Promise.resolve(usuariosPorToken.get(token)?.authUserId ?? null),
    carregarFuncionario: (authUserId) => {
      for (const f of usuariosPorToken.values()) {
        if (f.authUserId === authUserId) return Promise.resolve(f);
      }
      return Promise.resolve(null);
    },
  };

  const auth = criarHandlersAuth({
    autenticarCredenciais: (email, senha) => {
      if (email === "admin@hemovida.org" && senha === "SenhaForte123!") {
        return Promise.resolve({
          accessToken: "token-admin-valido-123",
          userId: "auth-admin-1",
          expiresIn: 3600,
        });
      }
      if (email === "inativo@hemovida.org" && senha === "SenhaForte123!") {
        return Promise.resolve({
          accessToken: "token-inativo-valido-123",
          userId: "auth-admin-4",
          expiresIn: 3600,
        });
      }
      return Promise.resolve(null);
    },
    buscarFuncionario: (id) => validadorSessao.carregarFuncionario(id),
    registrarEvento: (id, acao) => {
      authEventos.push(`${acao}:${String(id)}`);
      return Promise.resolve();
    },
    validadorSessao,
  });

  const doadores = criarHandlersDoadores({
    service: criarDoadorService({
      doadores: repoDoadores,
      bolsas: repoBolsas,
      auditoria: repoAuditoria,
    }),
    validadorSessao,
  });

  const bolsas = criarHandlersBolsas({
    service: criarBolsaService({
      bolsas: repoBolsas,
      doadores: repoDoadores,
      auditoria: repoAuditoria,
      configuracoes: repoConfiguracoes,
      agora: () => AGORA,
    }),
    validadorSessao,
  });

  const estoque = criarHandlersEstoque({
    service: criarEstoqueService({
      bolsas: repoBolsas,
      configuracoes: repoConfiguracoes,
      agora: () => AGORA,
    }),
    validadorSessao,
  });

  const auditoria = criarHandlersAuditoria({
    service: criarAuditoriaService({ auditoria: repoAuditoria }),
    validadorSessao,
  });

  const funcionarios = criarHandlersFuncionarios({
    service: criarFuncionarioService({
      funcionarios: repoFuncionarios,
      auditoria: repoAuditoria,
    }),
    validadorSessao,
  });

  const configuracoes = criarHandlersConfiguracoes({
    service: criarConfiguracaoService({
      configuracoes: repoConfiguracoes,
      auditoria: repoAuditoria,
    }),
    validadorSessao,
  });

  const rotear = criarRoteador([
    { metodo: "GET", caminho: "/api/saude", handler: saude },
    { metodo: "POST", caminho: "/api/auth/login", handler: auth.login },
    { metodo: "POST", caminho: "/api/auth/logout", handler: auth.logout },
    { metodo: "GET", caminho: "/api/auth/me", handler: auth.me },
    { metodo: "GET", caminho: "/api/doadores", handler: doadores.listar },
    { metodo: "POST", caminho: "/api/doadores", handler: doadores.cadastrar },
    { metodo: "PATCH", caminho: "/api/doadores/:id", handler: doadores.atualizar },
    { metodo: "GET", caminho: "/api/doadores/:id/dados", handler: doadores.exportarDados },
    { metodo: "DELETE", caminho: "/api/doadores/:id/dados", handler: doadores.eliminarDados },
    { metodo: "GET", caminho: "/api/bolsas", handler: bolsas.listar },
    { metodo: "POST", caminho: "/api/bolsas", handler: bolsas.registrar },
    { metodo: "PATCH", caminho: "/api/bolsas/:id/baixar", handler: bolsas.baixar },
    { metodo: "GET", caminho: "/api/estoque", handler: estoque.obterEstoque },
    { metodo: "GET", caminho: "/api/auditoria", handler: auditoria.listar },
    { metodo: "GET", caminho: "/api/funcionarios", handler: funcionarios.listar },
    { metodo: "POST", caminho: "/api/funcionarios", handler: funcionarios.cadastrar },
    { metodo: "PATCH", caminho: "/api/funcionarios/:id", handler: funcionarios.atualizar },
    { metodo: "PATCH", caminho: "/api/funcionarios/:id/ativo", handler: funcionarios.alterarAtivo },
    { metodo: "GET", caminho: "/api/configuracoes/limites", handler: configuracoes.obterLimites },
    {
      metodo: "PUT",
      caminho: "/api/configuracoes/limites",
      handler: configuracoes.atualizarLimites,
    },
  ]);

  return {
    rotear,
    auditoriaEventos,
    authEventos,
    authUsuariosCriados,
    authUsuariosRemovidos,
    simularFalhaInsertFunc: () => {
      falharProximoInsertFunc = true;
    },
  };
}

function cookieDe(token: string): Record<string, string> {
  // Envelope assinado com prazo de inatividade ainda válido.
  return {
    Cookie: `${NOME_COOKIE_SESSAO}=${montarValorCookieSessao(token, Date.now() + 60_000)}`,
  };
}

describe("API Hemovida — segurança, autenticação, RBAC e LGPD", () => {
  let env: ReturnType<typeof montarAmbienteTeste>;

  beforeEach(() => {
    env = montarAmbienteTeste();
  });

  it("retorna 401 para rotas protegidas sem cookie de sessão", async () => {
    for (const caminho of [
      "/api/auth/me",
      "/api/doadores",
      "/api/bolsas",
      "/api/estoque",
      "/api/auditoria",
      "/api/funcionarios",
      "/api/configuracoes/limites",
    ]) {
      const res = await env.rotear(new Request(`https://hemovida.netlify.app${caminho}`));
      expect(res.status).toBe(401);
      expect(res.headers.get("x-content-type-options")).toBe("nosniff");
      expect(res.headers.get("cache-control")).toBe("no-store");
    }
  });

  it("faz login gravando cookie HttpOnly + Secure + SameSite=Strict sem expor token no JSON", async () => {
    const res = await env.rotear(
      new Request("https://hemovida.netlify.app/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: "admin@hemovida.org", senha: "SenhaForte123!" }),
      }),
    );
    expect(res.status).toBe(200);
    const cookie = res.headers.get("set-cookie") ?? "";
    expect(cookie).toContain(`${NOME_COOKIE_SESSAO}=`);
    expect(cookie).toContain("HttpOnly");
    expect(cookie).toContain("SameSite=Strict");
    expect(cookie).toContain("Secure");

    const corpo = (await res.json()) as Record<string, unknown>;
    expect(corpo).toEqual({
      usuario: { id: 1, nome: "Func admin", perfil: "admin" },
    });
    expect(JSON.stringify(corpo)).not.toContain("token-admin");
    expect(env.authEventos).toContain("LOGIN:1");
  });

  it("recusa credenciais inválidas com 401 e funcionário inativo com 403", async () => {
    const r401 = await env.rotear(
      new Request("https://hemovida.netlify.app/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: "admin@hemovida.org", senha: "errada" }),
      }),
    );
    expect(r401.status).toBe(401);

    const r403 = await env.rotear(
      new Request("https://hemovida.netlify.app/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: "inativo@hemovida.org", senha: "SenhaForte123!" }),
      }),
    );
    expect(r403.status).toBe(403);
  });

  it("encerra sessão limpando o cookie no logout", async () => {
    const res = await env.rotear(
      new Request("https://hemovida.netlify.app/api/auth/logout", {
        method: "POST",
        headers: cookieDe("token-admin-valido-123"),
      }),
    );
    expect(res.status).toBe(200);
    const cookie = res.headers.get("set-cookie") ?? "";
    expect(cookie).toContain("Max-Age=0");
    expect(cookie).toContain("HttpOnly");
    expect(env.authEventos).toContain("LOGOUT:1");
  });

  it("bloqueia origem cruzada em requisições de escrita (defesa CSRF/CORS)", async () => {
    const res = await env.rotear(
      new Request("https://hemovida.netlify.app/api/bolsas", {
        method: "POST",
        headers: {
          ...cookieDe("token-coletor-valido-123"),
          "Content-Type": "application/json",
          Origin: "https://atacante.example.com",
        },
        body: JSON.stringify({ doadorId: 1, volumeMl: 450 }),
      }),
    );
    expect(res.status).toBe(403);
    expect(await res.json()).toMatchObject({ erro: { codigo: "ORIGEM_NAO_PERMITIDA" } });
  });

  it("rejeita Content-Type não-JSON e parâmetro de URL malformado", async () => {
    const r415 = await env.rotear(
      new Request("https://hemovida.netlify.app/api/doadores", {
        method: "POST",
        headers: {
          ...cookieDe("token-admin-valido-123"),
          "Content-Type": "text/plain",
        },
        body: "{}",
      }),
    );
    expect(r415.status).toBe(415);

    const r400 = await env.rotear(
      new Request("https://hemovida.netlify.app/api/bolsas/%E0%A4%A/baixar", {
        method: "PATCH",
        headers: cookieDe("token-admin-valido-123"),
      }),
    );
    expect(r400.status).toBe(400);
  });

  it("aplica RBAC: coletor recebe 403 ao baixar bolsa e estoquista recebe 403 ao listar doadores", async () => {
    const rColetorBaixa = await env.rotear(
      new Request("https://hemovida.netlify.app/api/bolsas/1/baixar", {
        method: "PATCH",
        headers: {
          ...cookieDe("token-coletor-valido-123"),
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ motivo: "cirurgia" }),
      }),
    );
    expect(rColetorBaixa.status).toBe(403);

    const rEstoquistaDoadores = await env.rotear(
      new Request("https://hemovida.netlify.app/api/doadores", {
        headers: cookieDe("token-estoquista-valido-123"),
      }),
    );
    expect(rEstoquistaDoadores.status).toBe(403);
  });

  it("cenário de alerta 1 (LGPD): recusa cadastro de doador sem consentimento e protege Art. 18", async () => {
    const semConsent = await env.rotear(
      new Request("https://hemovida.netlify.app/api/doadores", {
        method: "POST",
        headers: {
          ...cookieDe("token-coletor-valido-123"),
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          nome: "Carlos Eduardo",
          cpf: "12345678909",
          contato: "(11) 98888-0000",
          tipoSanguineo: "A+",
          consentimentoLgpd: false,
        }),
      }),
    );
    expect(semConsent.status).toBe(400);
    expect(await semConsent.json()).toMatchObject({
      erro: { codigo: "CONSENTIMENTO_LGPD_OBRIGATORIO" },
    });

    const coletorExport = await env.rotear(
      new Request("https://hemovida.netlify.app/api/doadores/1/dados", {
        headers: cookieDe("token-coletor-valido-123"),
      }),
    );
    expect(coletorExport.status).toBe(403);

    const adminAnon = await env.rotear(
      new Request("https://hemovida.netlify.app/api/doadores/1/dados", {
        method: "DELETE",
        headers: cookieDe("token-admin-valido-123"),
      }),
    );
    expect(adminAnon.status).toBe(200);

    // Após anonimização, listar doadores não falha na validação de CPF e retorna CPF mascarado.
    const listagem = await env.rotear(
      new Request("https://hemovida.netlify.app/api/doadores", {
        headers: cookieDe("token-admin-valido-123"),
      }),
    );
    expect(listagem.status).toBe(200);
    const corpo = (await listagem.json()) as {
      doadores: Array<{ cpfMascarado: string; contato: string }>;
    };
    expect(corpo.doadores[0]?.cpfMascarado).toBe("***.***.***-**");
    expect(corpo.doadores[0]?.contato).toBe("anonimizado");
  });

  it("cenário de alerta 2: bloqueia cirurgia de bolsa vencida (422), permite descarte (200) e bloqueia segunda baixa (409)", async () => {
    const cirurgiaVencida = await env.rotear(
      new Request("https://hemovida.netlify.app/api/bolsas/2/baixar", {
        method: "PATCH",
        headers: {
          ...cookieDe("token-estoquista-valido-123"),
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ motivo: "cirurgia" }),
      }),
    );
    expect(cirurgiaVencida.status).toBe(422);

    const descarteOk = await env.rotear(
      new Request("https://hemovida.netlify.app/api/bolsas/2/baixar", {
        method: "PATCH",
        headers: {
          ...cookieDe("token-estoquista-valido-123"),
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ motivo: "descarte_vencimento" }),
      }),
    );
    expect(descarteOk.status).toBe(200);

    const segundaBaixa = await env.rotear(
      new Request("https://hemovida.netlify.app/api/bolsas/2/baixar", {
        method: "PATCH",
        headers: {
          ...cookieDe("token-estoquista-valido-123"),
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ motivo: "descarte_inaptidao" }),
      }),
    );
    expect(segundaBaixa.status).toBe(409);
  });

  it("GET /api/estoque retorna KPIs operacionais e agrupamento por tipo sanguíneo", async () => {
    const res = await env.rotear(
      new Request("https://hemovida.netlify.app/api/estoque", {
        headers: cookieDe("token-estoquista-valido-123"),
      }),
    );
    expect(res.status).toBe(200);
    const dados = (await res.json()) as {
      totalBolsasDisponiveis: number;
      doacoesHoje: number;
      vencemEm48h: number;
      vencidasDisponiveis: number;
      itens: Array<{ tipo: string; proximasVencimento: number; vencidasDisponiveis: number }>;
    };
    expect(dados.totalBolsasDisponiveis).toBe(1);
    expect(dados.doacoesHoje).toBe(1);
    expect(dados.vencemEm48h).toBe(1);
    expect(dados.vencidasDisponiveis).toBe(1);
    const oNeg = dados.itens.find((i) => i.tipo === "O-");
    expect(oNeg?.proximasVencimento).toBe(1);
    expect(oNeg?.vencidasDisponiveis).toBe(1);
  });

  it("perfil gestor acessa toda a operação, LGPD e auditoria, mas recebe 403 em funcionários e alteração de limites", async () => {
    // Gestor consulta estoque, bolsas, limites operacionais (leitura) e doadores
    for (const caminho of [
      "/api/estoque",
      "/api/bolsas",
      "/api/doadores",
      "/api/configuracoes/limites",
    ]) {
      const res = await env.rotear(
        new Request(`https://hemovida.netlify.app${caminho}`, {
          headers: cookieDe("token-gestor-valido-123"),
        }),
      );
      expect(res.status).toBe(200);
    }

    // Gestor cadastra doador, edita doador, registra coleta, baixa bolsa e executa ações LGPD
    const cadDoador = await env.rotear(
      new Request("https://hemovida.netlify.app/api/doadores", {
        method: "POST",
        headers: {
          ...cookieDe("token-gestor-valido-123"),
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          nome: "Lucas Gestao Doador",
          cpf: "12345678909",
          contato: "(11) 98888-3333",
          tipoSanguineo: "A+",
          consentimentoLgpd: true,
        }),
      }),
    );
    expect(cadDoador.status).toBe(201);
    const novoDoadorId = ((await cadDoador.json()) as { doador: { id: number } }).doador.id;

    const editDoador = await env.rotear(
      new Request(`https://hemovida.netlify.app/api/doadores/${String(novoDoadorId)}`, {
        method: "PATCH",
        headers: {
          ...cookieDe("token-gestor-valido-123"),
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          nome: "Lucas Gestao Retificado",
          contato: "(11) 98888-4444",
          tipoSanguineo: "B+",
        }),
      }),
    );
    expect(editDoador.status).toBe(200);

    const regBolsa = await env.rotear(
      new Request("https://hemovida.netlify.app/api/bolsas", {
        method: "POST",
        headers: {
          ...cookieDe("token-gestor-valido-123"),
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ doadorId: novoDoadorId, volumeMl: 450 }),
      }),
    );
    expect(regBolsa.status).toBe(201);
    const novaBolsaId = ((await regBolsa.json()) as { bolsa: { id: number } }).bolsa.id;

    const baixaBolsa = await env.rotear(
      new Request(`https://hemovida.netlify.app/api/bolsas/${String(novaBolsaId)}/baixar`, {
        method: "PATCH",
        headers: {
          ...cookieDe("token-gestor-valido-123"),
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ motivo: "cirurgia" }),
      }),
    );
    expect(baixaBolsa.status).toBe(200);

    const exportLgpd = await env.rotear(
      new Request(`https://hemovida.netlify.app/api/doadores/${String(novoDoadorId)}/dados`, {
        headers: cookieDe("token-gestor-valido-123"),
      }),
    );
    expect(exportLgpd.status).toBe(200);
    const exportGestorCorpo = (await exportLgpd.json()) as {
      titular: { cpf: string | null };
    };
    expect(exportGestorCorpo.titular.cpf).toBe("***.456.789-**");

    // Consulta de dados completos sem máscara (?completo=1) é exclusiva do perfil admin.
    const exportGestorCompleto = await env.rotear(
      new Request(
        `https://hemovida.netlify.app/api/doadores/${String(novoDoadorId)}/dados?completo=1`,
        {
          headers: cookieDe("token-gestor-valido-123"),
        },
      ),
    );
    expect(exportGestorCompleto.status).toBe(403);

    const exportAdminCompleto = await env.rotear(
      new Request(
        `https://hemovida.netlify.app/api/doadores/${String(novoDoadorId)}/dados?completo=1`,
        {
          headers: cookieDe("token-admin-valido-123"),
        },
      ),
    );
    expect(exportAdminCompleto.status).toBe(200);
    const exportAdminCorpo = (await exportAdminCompleto.json()) as {
      titular: { cpf: string | null };
    };
    expect(exportAdminCorpo.titular.cpf).toBe("12345678909");

    const anonLgpd = await env.rotear(
      new Request(`https://hemovida.netlify.app/api/doadores/${String(novoDoadorId)}/dados`, {
        method: "DELETE",
        headers: cookieDe("token-gestor-valido-123"),
      }),
    );
    expect(anonLgpd.status).toBe(200);

    const audGestor = await env.rotear(
      new Request("https://hemovida.netlify.app/api/auditoria?acao=REGISTRO_BOLSA", {
        headers: cookieDe("token-gestor-valido-123"),
      }),
    );
    expect(audGestor.status).toBe(200);
    const corpoAud = (await audGestor.json()) as {
      registros: Array<{ acao: string; entidade: string }>;
    };
    expect(corpoAud.registros.length).toBe(1);
    expect(corpoAud.registros[0]?.acao).toBe("REGISTRO_BOLSA");

    // Rotas bloqueadas para gestor: gestão de funcionários e alteração de limites de estoque
    const rFuncList = await env.rotear(
      new Request("https://hemovida.netlify.app/api/funcionarios", {
        headers: cookieDe("token-gestor-valido-123"),
      }),
    );
    expect(rFuncList.status).toBe(403);

    const rFuncPost = await env.rotear(
      new Request("https://hemovida.netlify.app/api/funcionarios", {
        method: "POST",
        headers: {
          ...cookieDe("token-gestor-valido-123"),
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          nome: "Bloqueado Gestor",
          cpf: "11144477735",
          contato: "(11) 98888-1000",
          email: "bloqueado@hemovida.org",
          senha: "SenhaSegura123!",
          perfil: "coletor",
        }),
      }),
    );
    expect(rFuncPost.status).toBe(403);

    const rFuncPatch = await env.rotear(
      new Request("https://hemovida.netlify.app/api/funcionarios/5", {
        method: "PATCH",
        headers: {
          ...cookieDe("token-gestor-valido-123"),
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          nome: "Tentativa Gestor",
          contato: "(11) 98888-1000",
          perfil: "admin",
        }),
      }),
    );
    expect(rFuncPatch.status).toBe(403);

    const rFuncAtivo = await env.rotear(
      new Request("https://hemovida.netlify.app/api/funcionarios/1/ativo", {
        method: "PATCH",
        headers: {
          ...cookieDe("token-gestor-valido-123"),
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ ativo: false }),
      }),
    );
    expect(rFuncAtivo.status).toBe(403);

    const rLimPut = await env.rotear(
      new Request("https://hemovida.netlify.app/api/configuracoes/limites", {
        method: "PUT",
        headers: {
          ...cookieDe("token-gestor-valido-123"),
          "Content-Type": "application/json",
        },
        body: JSON.stringify(LIMITES_ESTOQUE_PADRAO),
      }),
    );
    expect(rLimPut.status).toBe(403);

    // Coletor e estoquista não podem acessar auditoria, funcionários ou alterar limites
    for (const token of ["token-coletor-valido-123", "token-estoquista-valido-123"]) {
      const rAud = await env.rotear(
        new Request("https://hemovida.netlify.app/api/auditoria", {
          headers: cookieDe(token),
        }),
      );
      expect(rAud.status).toBe(403);

      const rFunc = await env.rotear(
        new Request("https://hemovida.netlify.app/api/funcionarios", {
          headers: cookieDe(token),
        }),
      );
      expect(rFunc.status).toBe(403);

      const rLim = await env.rotear(
        new Request("https://hemovida.netlify.app/api/configuracoes/limites", {
          method: "PUT",
          headers: { ...cookieDe(token), "Content-Type": "application/json" },
          body: JSON.stringify(LIMITES_ESTOQUE_PADRAO),
        }),
      );
      expect(rLim.status).toBe(403);
    }
  });

  it("admin cadastra funcionário (incluindo gestor), bloqueia autodesativação e faz rollback no Auth em falha", async () => {
    const criacao = await env.rotear(
      new Request("https://hemovida.netlify.app/api/funcionarios", {
        method: "POST",
        headers: {
          ...cookieDe("token-admin-valido-123"),
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          nome: "Helena Auditora",
          cpf: "11144477735",
          contato: "(11) 98888-1000",
          email: "helena.auditora@hemovida.org",
          senha: "SenhaSegura123!",
          perfil: "gestor",
        }),
      }),
    );
    expect(criacao.status).toBe(201);
    const corpoCriacao = (await criacao.json()) as {
      funcionario: { id: number; perfil: string; cpfMascarado: string };
    };
    expect(corpoCriacao.funcionario.perfil).toBe("gestor");
    expect(corpoCriacao.funcionario.cpfMascarado).toBe("***.444.777-**");
    expect(corpoCriacao.funcionario).not.toHaveProperty("cpf");

    // Admin não pode desativar a si mesmo
    const autoDesativar = await env.rotear(
      new Request("https://hemovida.netlify.app/api/funcionarios/1/ativo", {
        method: "PATCH",
        headers: {
          ...cookieDe("token-admin-valido-123"),
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ ativo: false }),
      }),
    );
    expect(autoDesativar.status).toBe(400);

    // Admin pode desativar outro funcionário
    const desativarOutro = await env.rotear(
      new Request(
        `https://hemovida.netlify.app/api/funcionarios/${String(corpoCriacao.funcionario.id)}/ativo`,
        {
          method: "PATCH",
          headers: {
            ...cookieDe("token-admin-valido-123"),
            "Content-Type": "application/json",
          },
          body: JSON.stringify({ ativo: false }),
        },
      ),
    );
    expect(desativarOutro.status).toBe(200);

    // Rollback do usuário Auth se o insert em public.funcionarios falhar
    env.simularFalhaInsertFunc();
    const falhaInsert = await env.rotear(
      new Request("https://hemovida.netlify.app/api/funcionarios", {
        method: "POST",
        headers: {
          ...cookieDe("token-admin-valido-123"),
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          nome: "Rollback Teste",
          cpf: "52998224725",
          contato: "(11) 98888-2000",
          email: "rollback@hemovida.org",
          senha: "SenhaSegura123!",
          perfil: "coletor",
        }),
      }),
    );
    expect(falhaInsert.status).toBe(500);
    expect(env.authUsuariosRemovidos.length).toBe(1);
  });

  it("admin altera limites de estoque e as regras passam a valer imediatamente em estoque e bolsas", async () => {
    const novosLimites = {
      volumeMinimoMl: 250,
      volumeMaximoMl: 700,
      prazoValidadeDias: 42,
      diasAlertaVencimento: 7,
      minimosPorTipo: {
        ...LIMITES_ESTOQUE_PADRAO.minimosPorTipo,
        "O-": 12,
      },
    };

    const putRes = await env.rotear(
      new Request("https://hemovida.netlify.app/api/configuracoes/limites", {
        method: "PUT",
        headers: {
          ...cookieDe("token-admin-valido-123"),
          "Content-Type": "application/json",
        },
        body: JSON.stringify(novosLimites),
      }),
    );
    expect(putRes.status).toBe(200);

    // Estoque passa a usar o novo mínimo configurado para O-
    const estRes = await env.rotear(
      new Request("https://hemovida.netlify.app/api/estoque", {
        headers: cookieDe("token-admin-valido-123"),
      }),
    );
    expect(estRes.status).toBe(200);
    const estCorpo = (await estRes.json()) as {
      limites?: { volumeMaximoMl: number; diasAlertaVencimento: number };
      itens: Array<{ tipo: string; referenciaMinima?: number; nivelCritico: boolean }>;
    };
    expect(estCorpo.limites?.volumeMaximoMl).toBe(700);
    expect(estCorpo.limites?.diasAlertaVencimento).toBe(7);
    const oNeg = estCorpo.itens.find((i) => i.tipo === "O-");
    expect(oNeg?.referenciaMinima).toBe(12);
    expect(oNeg?.nivelCritico).toBe(true);

    // Bolsa abaixo do novo mínimo (200 ml < 250 ml) é recusada; 680 ml (<= 700 ml) é aceita
    const volBaixo = await env.rotear(
      new Request("https://hemovida.netlify.app/api/bolsas", {
        method: "POST",
        headers: {
          ...cookieDe("token-coletor-valido-123"),
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ doadorId: 1, volumeMl: 200 }),
      }),
    );
    expect(volBaixo.status).toBe(400);

    const volAmpliado = await env.rotear(
      new Request("https://hemovida.netlify.app/api/bolsas", {
        method: "POST",
        headers: {
          ...cookieDe("token-coletor-valido-123"),
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ doadorId: 1, volumeMl: 680 }),
      }),
    );
    expect(volAmpliado.status).toBe(201);

    // Auditoria registra resumo estruturado antes/depois da alteração de limites.
    const audLimites = await env.rotear(
      new Request("https://hemovida.netlify.app/api/auditoria?acao=ATUALIZACAO_LIMITES_ESTOQUE", {
        headers: cookieDe("token-admin-valido-123"),
      }),
    );
    expect(audLimites.status).toBe(200);
    const audLimitesCorpo = (await audLimites.json()) as {
      registros: Array<{
        resumoMudancas?: {
          camposAlterados: string[];
          antes?: Record<string, unknown>;
          depois?: Record<string, unknown>;
        } | null;
      }>;
    };
    const resumo = audLimitesCorpo.registros[0]?.resumoMudancas;
    expect(resumo?.camposAlterados).toContain("volumeMaximoMl");
    expect(resumo?.antes?.["volumeMaximoMl"]).toBe(600);
    expect(resumo?.depois?.["volumeMaximoMl"]).toBe(700);
  });

  it("somente admin pode editar doadores e funcionários via PATCH, preservando rastreabilidade e auditoria", async () => {
    // Coletor não pode editar doador nem funcionário (403)
    const coletorEditDoador = await env.rotear(
      new Request("https://hemovida.netlify.app/api/doadores/1", {
        method: "PATCH",
        headers: {
          ...cookieDe("token-coletor-valido-123"),
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ nome: "Nome Editado", contato: "(11) 9 8888-1111" }),
      }),
    );
    expect(coletorEditDoador.status).toBe(403);

    const coletorEditFunc = await env.rotear(
      new Request("https://hemovida.netlify.app/api/funcionarios/5", {
        method: "PATCH",
        headers: {
          ...cookieDe("token-coletor-valido-123"),
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          nome: "Gestor Editado",
          contato: "gestor2@hemovida.org",
          perfil: "estoquista",
        }),
      }),
    );
    expect(coletorEditFunc.status).toBe(403);

    // Doador #1 já possui bolsas: troca de tipo sanguíneo deve ser bloqueada (409)
    const trocaTipoComBolsa = await env.rotear(
      new Request("https://hemovida.netlify.app/api/doadores/1", {
        method: "PATCH",
        headers: {
          ...cookieDe("token-admin-valido-123"),
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          nome: "Ana Beatriz Retificada",
          contato: "(11) 9 8888-2222",
          tipoSanguineo: "AB+",
        }),
      }),
    );
    expect(trocaTipoComBolsa.status).toBe(409);

    // Retificação de nome e contato pelo admin funciona e registra auditoria
    const editDoadorOk = await env.rotear(
      new Request("https://hemovida.netlify.app/api/doadores/1", {
        method: "PATCH",
        headers: {
          ...cookieDe("token-admin-valido-123"),
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          nome: "Ana Beatriz Retificada",
          contato: "(11) 9 8888-2222",
        }),
      }),
    );
    expect(editDoadorOk.status).toBe(200);
    const doadorJson = (await editDoadorOk.json()) as {
      doador: { nome: string; contato: string; tipoSanguineo: string };
    };
    expect(doadorJson.doador.nome).toBe("Ana Beatriz Retificada");
    expect(doadorJson.doador.contato).toBe("(11) 9 8888-2222");
    expect(doadorJson.doador.tipoSanguineo).toBe("O-");

    // Admin não pode rebaixar o próprio perfil (400)
    const autorrebaixamento = await env.rotear(
      new Request("https://hemovida.netlify.app/api/funcionarios/1", {
        method: "PATCH",
        headers: {
          ...cookieDe("token-admin-valido-123"),
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          nome: "Func admin",
          contato: "admin@hemovida.org",
          perfil: "coletor",
        }),
      }),
    );
    expect(autorrebaixamento.status).toBe(400);

    // Admin edita outro funcionário e gera evento de auditoria
    const editFuncOk = await env.rotear(
      new Request("https://hemovida.netlify.app/api/funcionarios/5", {
        method: "PATCH",
        headers: {
          ...cookieDe("token-admin-valido-123"),
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          nome: "Roberto Gestor Atualizado",
          contato: "(11) 9 7777-5555",
          perfil: "estoquista",
        }),
      }),
    );
    expect(editFuncOk.status).toBe(200);
    const funcJson = (await editFuncOk.json()) as {
      funcionario: { nome: string; contato: string; perfil: string };
    };
    expect(funcJson.funcionario.nome).toBe("Roberto Gestor Atualizado");
    expect(funcJson.funcionario.perfil).toBe("estoquista");

    const acoesAuditadas = env.auditoriaEventos.map((e) => e.acao);
    expect(acoesAuditadas).toContain("ATUALIZACAO_DOADOR");
    expect(acoesAuditadas).toContain("ATUALIZACAO_FUNCIONARIO");
  });
});
