/**
 * DONO: P1 (handlers) com P2 (Supabase Auth).
 * Endpoints de autenticação: POST /api/auth/login, POST /api/auth/logout, POST /api/auth/refresh
 * e GET /api/auth/me.
 * Grava o JWT de sessão exclusivamente em cookie HttpOnly + Secure + SameSite=Strict.
 */
import { Funcionario } from "../../domain/funcionario.ts";
import type { RenovarSessaoResponseDTO } from "../../shared/sessao.ts";
import type { SessaoResponseDTO } from "../../shared/tipos.ts";
import { criarClienteSupabaseAuth, obterSupabaseAdmin } from "../lib/supabase.ts";
import {
  autenticarRequisicao,
  autenticarSessao,
  criarCookieLogout,
  DURACAO_SESSAO_SEGUNDOS,
  emitirSessao,
  lerTokenSessao,
  type ValidadorSessao,
} from "../middleware/auth.ts";
import { comErroDeDominio, ErroAplicacao } from "../middleware/erros.ts";
import {
  criarProtecaoLogin,
  formatarMensagemBloqueio,
  type ProtecaoLogin,
} from "../middleware/protecao-login.ts";
import { lerObjetoJson } from "../middleware/validacao.ts";
import { buscarFuncionarioPorAuthUserId, registrarAuditoria } from "../repositories/index.ts";
import { json } from "../respostas.ts";
import type { Handler } from "../router.ts";

export type AcaoAuditoriaAuth = "LOGIN" | "LOGOUT" | "LOGOUT_INATIVIDADE";

export interface DependenciasAuthHandlers {
  autenticarCredenciais?: (
    email: string,
    senha: string,
  ) => Promise<{ accessToken: string; userId: string; expiresIn?: number } | null>;
  buscarFuncionario?: (authUserId: string) => Promise<Funcionario | null>;
  registrarEvento?: (funcionarioId: number, acao: AcaoAuditoriaAuth) => Promise<void>;
  /** Revoga a sessão no Supabase Auth (logout definitivo). */
  revogarSessao?: (token: string) => Promise<void>;
  protecaoLogin?: ProtecaoLogin;
  registrarBloqueio?: () => Promise<void>;
  validadorSessao?: ValidadorSessao;
}

const REGEX_EMAIL_BASICO = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

async function autenticarCredenciaisSupabase(
  email: string,
  senha: string,
): Promise<{ accessToken: string; userId: string; expiresIn?: number } | null> {
  const supabaseAuth = criarClienteSupabaseAuth();
  const { data, error } = await supabaseAuth.auth.signInWithPassword({
    email,
    password: senha,
  });
  if (error) {
    return null;
  }
  return {
    accessToken: data.session.access_token,
    userId: data.user.id,
    expiresIn: data.session.expires_in,
  };
}

async function buscarFuncionarioSupabase(authUserId: string): Promise<Funcionario | null> {
  const registro = await buscarFuncionarioPorAuthUserId(authUserId);
  if (!registro) return null;
  return comErroDeDominio(
    () =>
      new Funcionario({
        id: registro.id,
        nome: registro.nome,
        cpf: registro.cpf,
        contato: registro.contato,
        perfil: registro.perfil,
        ativo: registro.ativo,
        authUserId: registro.auth_user_id,
      }),
  );
}

async function registrarEventoSupabase(
  funcionarioId: number,
  acao: AcaoAuditoriaAuth,
): Promise<void> {
  await registrarAuditoria({
    funcionarioId,
    acao,
    entidade: "funcionarios",
    entidadeId: funcionarioId,
  });
}

/** Revoga apenas esta sessão (scope "local"), sem derrubar o funcionário em outros dispositivos. */
async function revogarSessaoSupabase(token: string): Promise<void> {
  await obterSupabaseAdmin().auth.admin.signOut(token, "local");
}

async function registrarBloqueioSupabase(): Promise<void> {
  if (!process.env["SUPABASE_URL"] || !process.env["SUPABASE_SERVICE_ROLE_KEY"]) return;
  try {
    await registrarAuditoria({
      funcionarioId: null,
      acao: "LOGIN_BLOQUEADO",
      entidade: "auth",
      entidadeId: null,
    });
  } catch {
    // Falha de auditoria não deve mascarar o erro de autenticação/bloqueio.
  }
}

export function criarHandlersAuth(deps: DependenciasAuthHandlers = {}) {
  const autenticarCredenciais = deps.autenticarCredenciais ?? autenticarCredenciaisSupabase;
  const buscarFuncionario = deps.buscarFuncionario ?? buscarFuncionarioSupabase;
  const registrarEvento = deps.registrarEvento ?? registrarEventoSupabase;
  const revogarSessao = deps.revogarSessao ?? revogarSessaoSupabase;
  const protecaoLogin = deps.protecaoLogin ?? criarProtecaoLogin();
  const registrarBloqueio = deps.registrarBloqueio ?? registrarBloqueioSupabase;

  const login: Handler = async ({ req }) => {
    const corpo = await lerObjetoJson(req);
    const emailBruto =
      typeof corpo["email"] === "string" ? corpo["email"].trim().toLowerCase() : "";
    const senha = typeof corpo["senha"] === "string" ? corpo["senha"] : "";

    if (!REGEX_EMAIL_BASICO.test(emailBruto) || senha.length < 1 || senha.length > 200) {
      throw new ErroAplicacao(
        400,
        "CREDENCIAIS_OBRIGATORIAS",
        "Informe e-mail institucional e senha válidos.",
      );
    }

    const bloqueio = await protecaoLogin.verificarBloqueio(emailBruto, req);
    if (bloqueio.bloqueado) {
      throw new ErroAplicacao(
        429,
        "MUITAS_TENTATIVAS",
        formatarMensagemBloqueio(bloqueio.retryAfterSegundos),
        { "Retry-After": String(bloqueio.retryAfterSegundos) },
      );
    }

    const sessao = await autenticarCredenciais(emailBruto, senha);
    if (!sessao) {
      const falha = await protecaoLogin.registrarFalha(emailBruto, req);
      if (falha.bloqueadoAgora) {
        await registrarBloqueio();
        throw new ErroAplicacao(
          401,
          "CREDENCIAIS_INVALIDAS",
          "E-mail ou senha inválidos. Limite de tentativas atingido; aguarde antes de tentar novamente.",
        );
      }
      if (falha.tentativasRestantesConta > 0 && falha.tentativasRestantesConta <= 2) {
        throw new ErroAplicacao(
          401,
          "CREDENCIAIS_INVALIDAS",
          `E-mail ou senha inválidos. Restam ${String(falha.tentativasRestantesConta)} tentativa(s) antes do bloqueio temporário.`,
        );
      }
      throw new ErroAplicacao(401, "CREDENCIAIS_INVALIDAS", "E-mail ou senha inválidos.");
    }

    await protecaoLogin.registrarSucesso(emailBruto);

    const funcionario = await buscarFuncionario(sessao.userId);
    if (!funcionario) {
      throw new ErroAplicacao(
        403,
        "FUNCIONARIO_NAO_VINCULADO",
        "Usuário sem vínculo ativo no hemocentro.",
      );
    }
    if (!funcionario.ativo) {
      throw new ErroAplicacao(403, "FUNCIONARIO_INATIVO", "Conta de funcionário inativa.");
    }

    await registrarEvento(funcionario.id, "LOGIN");

    const resposta: SessaoResponseDTO = {
      usuario: {
        id: funcionario.id,
        nome: funcionario.nome,
        perfil: funcionario.perfil,
      },
    };
    const { cookie } = emitirSessao(
      sessao.accessToken,
      req,
      sessao.expiresIn ?? DURACAO_SESSAO_SEGUNDOS,
    );

    return json(resposta, 200, { "Set-Cookie": cookie });
  };

  /**
   * POST /api/auth/refresh — chamado pelo navegador somente após atividade real do usuário
   * (ou ao clicar em "Continuar" no aviso de inatividade). Revalida o JWT no Supabase e
   * desliza o prazo de inatividade do cookie. Sessão vencida/inválida → 401.
   */
  const refresh: Handler = async ({ req }) => {
    const { token } = await autenticarSessao(req, deps.validadorSessao);
    const { cookie, expiraEm } = emitirSessao(token, req);
    const resposta: RenovarSessaoResponseDTO = { expiraEm: expiraEm.toISOString() };
    return json(resposta, 200, { "Set-Cookie": cookie });
  };

  const logout: Handler = async ({ req, url }) => {
    const porInatividade = url.searchParams.get("motivo") === "inatividade";
    try {
      const funcionario = await autenticarRequisicao(req, deps.validadorSessao);
      await registrarEvento(funcionario.id, porInatividade ? "LOGOUT_INATIVIDADE" : "LOGOUT");
    } catch {
      // Logout sempre limpa o cookie, mesmo se a sessão já expirou.
    }

    // Revoga o token no Supabase (best effort), inclusive quando o prazo de inatividade já venceu.
    const token = lerTokenSessao(req, true);
    if (token) {
      try {
        await revogarSessao(token);
      } catch {
        // Falha de rede na revogação não impede a limpeza do cookie.
      }
    }

    return json({ mensagem: "Sessão encerrada com sucesso." }, 200, {
      "Set-Cookie": criarCookieLogout(req),
    });
  };

  const me: Handler = async ({ req }) => {
    const funcionario = await autenticarRequisicao(req, deps.validadorSessao);
    const resposta: SessaoResponseDTO = {
      usuario: {
        id: funcionario.id,
        nome: funcionario.nome,
        perfil: funcionario.perfil,
      },
    };
    return json(resposta, 200);
  };

  return { login, logout, me, refresh };
}

export const handlersAuth = criarHandlersAuth();
