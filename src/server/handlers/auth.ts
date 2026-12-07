/**
 * DONO: P1 (handlers) com P2 (Supabase Auth).
 * Endpoints de autenticação: POST /api/auth/login, POST /api/auth/logout e GET /api/auth/me.
 * Grava o JWT de sessão exclusivamente em cookie HttpOnly + Secure + SameSite=Strict.
 */
import { Funcionario } from "../../domain/funcionario.ts";
import type { SessaoResponseDTO } from "../../shared/tipos.ts";
import { criarClienteSupabaseAuth } from "../lib/supabase.ts";
import {
  autenticarRequisicao,
  criarCookieLogout,
  criarCookieSessao,
  DURACAO_SESSAO_SEGUNDOS,
  type ValidadorSessao,
} from "../middleware/auth.ts";
import { comErroDeDominio, ErroAplicacao } from "../middleware/erros.ts";
import { lerObjetoJson } from "../middleware/validacao.ts";
import { buscarFuncionarioPorAuthUserId, registrarAuditoria } from "../repositories/index.ts";
import { json } from "../respostas.ts";
import type { Handler } from "../router.ts";

export interface DependenciasAuthHandlers {
  autenticarCredenciais?: (
    email: string,
    senha: string,
  ) => Promise<{ accessToken: string; userId: string; expiresIn?: number } | null>;
  buscarFuncionario?: (authUserId: string) => Promise<Funcionario | null>;
  registrarEvento?: (funcionarioId: number, acao: "LOGIN" | "LOGOUT") => Promise<void>;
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
  acao: "LOGIN" | "LOGOUT",
): Promise<void> {
  await registrarAuditoria({
    funcionarioId,
    acao,
    entidade: "funcionarios",
    entidadeId: funcionarioId,
  });
}

export function criarHandlersAuth(deps: DependenciasAuthHandlers = {}) {
  const autenticarCredenciais = deps.autenticarCredenciais ?? autenticarCredenciaisSupabase;
  const buscarFuncionario = deps.buscarFuncionario ?? buscarFuncionarioSupabase;
  const registrarEvento = deps.registrarEvento ?? registrarEventoSupabase;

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

    const sessao = await autenticarCredenciais(emailBruto, senha);
    if (!sessao) {
      throw new ErroAplicacao(401, "CREDENCIAIS_INVALIDAS", "E-mail ou senha inválidos.");
    }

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
    const cookie = criarCookieSessao(
      sessao.accessToken,
      req,
      sessao.expiresIn ?? DURACAO_SESSAO_SEGUNDOS,
    );

    return json(resposta, 200, { "Set-Cookie": cookie });
  };

  const logout: Handler = async ({ req }) => {
    try {
      const funcionario = await autenticarRequisicao(req, deps.validadorSessao);
      await registrarEvento(funcionario.id, "LOGOUT");
    } catch {
      // Logout sempre limpa o cookie, mesmo se a sessão já expirou.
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

  return { login, logout, me };
}

export const handlersAuth = criarHandlersAuth();
