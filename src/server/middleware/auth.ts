/**
 * DONO: P1 (autenticação e autorização).
 * Gerencia cookie de sessão HttpOnly + Secure + SameSite=Strict, validação do JWT no Supabase Auth,
 * carregamento do funcionário ativo e controle de acesso por perfil (401/403).
 */
import { Funcionario } from "../../domain/funcionario.ts";
import type { PerfilFuncionario } from "../../shared/tipos.ts";
import { criarClienteSupabaseAuth } from "../lib/supabase.ts";
import { buscarFuncionarioPorAuthUserId } from "../repositories/funcionario-repository.ts";
import { comErroDeDominio, ErroAplicacao } from "./erros.ts";

export const NOME_COOKIE_SESSAO = "hemovida_session";
export const DURACAO_SESSAO_SEGUNDOS = 3600;

export interface ValidadorSessao {
  validarToken(token: string): Promise<string | null>;
  carregarFuncionario(authUserId: string): Promise<Funcionario | null>;
}

const validadorPadrao: ValidadorSessao = {
  async validarToken(token: string): Promise<string | null> {
    const supabaseAuth = criarClienteSupabaseAuth();
    const { data, error } = await supabaseAuth.auth.getUser(token);
    if (error) return null;
    return data.user.id;
  },
  async carregarFuncionario(authUserId: string): Promise<Funcionario | null> {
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
  },
};

export function extrairCookie(req: Request, nome: string): string | null {
  const header = req.headers.get("cookie");
  if (!header) return null;

  for (const parte of header.split(";")) {
    const indice = parte.indexOf("=");
    if (indice <= 0) continue;
    const chave = parte.slice(0, indice).trim();
    if (chave === nome) {
      const valor = parte.slice(indice + 1).trim();
      try {
        return decodeURIComponent(valor);
      } catch {
        return valor;
      }
    }
  }
  return null;
}

export function deveUsarCookieSecure(req: Request): boolean {
  if (req.url.startsWith("https://")) return true;
  if (req.headers.get("x-forwarded-proto") === "https") return true;
  if (process.env["CONTEXT"] === "production" || process.env["CONTEXT"] === "deploy-preview") {
    return true;
  }
  return false;
}

export function criarCookieSessao(
  token: string,
  req: Request,
  maxAgeSegundos = DURACAO_SESSAO_SEGUNDOS,
): string {
  const duracao = Math.max(60, Math.min(Math.floor(maxAgeSegundos), DURACAO_SESSAO_SEGUNDOS));
  const partes = [
    `${NOME_COOKIE_SESSAO}=${encodeURIComponent(token)}`,
    "Path=/",
    "HttpOnly",
    "SameSite=Strict",
    `Max-Age=${String(duracao)}`,
  ];
  if (deveUsarCookieSecure(req)) {
    partes.push("Secure");
  }
  return partes.join("; ");
}

export function criarCookieLogout(req: Request): string {
  const partes = [
    `${NOME_COOKIE_SESSAO}=`,
    "Path=/",
    "HttpOnly",
    "SameSite=Strict",
    "Max-Age=0",
    "Expires=Thu, 01 Jan 1970 00:00:00 GMT",
  ];
  if (deveUsarCookieSecure(req)) {
    partes.push("Secure");
  }
  return partes.join("; ");
}

export async function autenticarRequisicao(
  req: Request,
  validador: ValidadorSessao = validadorPadrao,
): Promise<Funcionario> {
  const token = extrairCookie(req, NOME_COOKIE_SESSAO);
  if (!token || token.length < 10) {
    throw new ErroAplicacao(
      401,
      "NAO_AUTENTICADO",
      "Autenticação necessária para acessar este recurso.",
    );
  }

  const authUserId = await validador.validarToken(token);
  if (!authUserId) {
    throw new ErroAplicacao(
      401,
      "SESSAO_INVALIDA",
      "Sessão expirada ou inválida. Faça login novamente.",
    );
  }

  const funcionario = await validador.carregarFuncionario(authUserId);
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

  return funcionario;
}

export function exigirPerfis(
  funcionario: Funcionario,
  perfisPermitidos: readonly PerfilFuncionario[],
): void {
  if (!funcionario.ativo || !perfisPermitidos.includes(funcionario.perfil)) {
    throw new ErroAplicacao(
      403,
      "ACESSO_NEGADO",
      "Seu perfil não tem permissão para esta operação.",
    );
  }
}
