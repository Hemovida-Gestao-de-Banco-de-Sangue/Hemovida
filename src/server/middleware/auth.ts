/**
 * DONO: P1 (autenticação e autorização).
 * Gerencia cookie de sessão HttpOnly + Secure + SameSite=Strict, validação do JWT no Supabase Auth,
 * carregamento do funcionário ativo e controle de acesso por perfil (401/403).
 *
 * Expiração por inatividade (lado servidor, não depende do frontend):
 * o valor do cookie é um envelope assinado `v1.<expiraEmMs>.<hmac>.<jwt>`. O prazo `expiraEmMs`
 * só avança em login e em POST /api/auth/refresh (atividade real do usuário); requisições comuns,
 * inclusive o polling do painel, NÃO renovam. Passado o prazo, toda rota protegida responde 401,
 * mesmo que o cookie seja reapresentado manualmente. O HMAC impede adulterar o prazo.
 */
import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { Funcionario } from "../../domain/funcionario.ts";
import { JANELA_SESSAO_SERVIDOR_MS } from "../../shared/sessao.ts";
import type { PerfilFuncionario } from "../../shared/tipos.ts";
import { criarClienteSupabaseAuth } from "../lib/supabase.ts";
import { buscarFuncionarioPorAuthUserId } from "../repositories/funcionario-repository.ts";
import { comErroDeDominio, ErroAplicacao } from "./erros.ts";

export const NOME_COOKIE_SESSAO = "hemovida_session";
/** Teto absoluto da sessão (vida útil do access token do Supabase). */
export const DURACAO_SESSAO_SEGUNDOS = 3600;
const VERSAO_ENVELOPE = "v1";
const TAMANHO_MINIMO_SEGREDO = 32;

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

// ---------------------------------------------------------------------------
// Envelope assinado com prazo de inatividade
// ---------------------------------------------------------------------------

let segredoEfemero: Buffer | null = null;

function ehAmbienteProducao(): boolean {
  return process.env["CONTEXT"] === "production" || process.env["NODE_ENV"] === "production";
}

/**
 * Chave do HMAC do envelope. Ordem: SESSAO_SEGREDO (>= 32 caracteres) → derivada da
 * SUPABASE_SERVICE_ROLE_KEY (segredo que já existe só no servidor) → chave efêmera por processo
 * (apenas fora de produção: dev local e testes; sessões caem ao reiniciar o servidor).
 */
function obterSegredoSessao(): Buffer {
  const explicito = process.env["SESSAO_SEGREDO"];
  if (explicito) {
    if (explicito.length < TAMANHO_MINIMO_SEGREDO) {
      throw new ErroAplicacao(500, "CONFIG_INVALIDA", "Configuração do servidor incompleta.");
    }
    return Buffer.from(explicito, "utf8");
  }
  const serviceRole = process.env["SUPABASE_SERVICE_ROLE_KEY"];
  if (serviceRole) {
    return createHmac("sha256", serviceRole).update("hemovida:sessao-inatividade:v1").digest();
  }
  if (ehAmbienteProducao()) {
    throw new ErroAplicacao(500, "CONFIG_AUSENTE", "Configuração do servidor incompleta.");
  }
  segredoEfemero ??= randomBytes(32);
  return segredoEfemero;
}

function assinar(expiraEmMs: number, token: string): string {
  return createHmac("sha256", obterSegredoSessao())
    .update(`${VERSAO_ENVELOPE}.${String(expiraEmMs)}.${token}`)
    .digest("base64url");
}

function assinaturasIguais(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  return bufA.length === bufB.length && timingSafeEqual(bufA, bufB);
}

/** Monta o valor do cookie (exportado para testes). */
export function montarValorCookieSessao(token: string, expiraEmMs: number): string {
  const expira = Math.floor(expiraEmMs);
  return `${VERSAO_ENVELOPE}.${String(expira)}.${assinar(expira, token)}.${token}`;
}

export interface EnvelopeSessao {
  token: string;
  expiraEmMs: number;
}

/** Abre o envelope e confere a assinatura. Não verifica o prazo (ver `sessaoExpirada`). */
export function abrirEnvelopeSessao(valor: string): EnvelopeSessao | null {
  const partes = valor.split(".");
  if (partes.length < 4 || partes[0] !== VERSAO_ENVELOPE) return null;
  const [, expiraTexto = "", assinatura = ""] = partes;
  const token = partes.slice(3).join(".");
  if (!/^\d{1,15}$/.test(expiraTexto) || token.length < 10) return null;
  const expiraEmMs = Number(expiraTexto);
  if (!assinaturasIguais(assinatura, assinar(expiraEmMs, token))) return null;
  return { token, expiraEmMs };
}

export function sessaoExpirada(envelope: EnvelopeSessao, agoraMs = Date.now()): boolean {
  return agoraMs >= envelope.expiraEmMs;
}

/** Lê o `exp` do JWT (já validado pelo Supabase) para nunca prometer mais do que o token vale. */
export function lerExpiracaoJwtMs(token: string): number | null {
  const payload = token.split(".")[1];
  if (!payload) return null;
  try {
    const dados = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as unknown;
    if (dados && typeof dados === "object" && "exp" in dados && typeof dados.exp === "number") {
      return dados.exp * 1000;
    }
  } catch {
    // Token opaco ou malformado: usa apenas o teto padrão.
  }
  return null;
}

export interface SessaoEmitida {
  cookie: string;
  expiraEm: Date;
}

/**
 * Emite (ou renova) o cookie de sessão com prazo deslizante de inatividade:
 * prazo = min(agora + janela de inatividade, expiração do JWT, agora + maxAgeSegundos).
 * Max-Age do cookie e prazo assinado são coerentes entre si.
 */
export function emitirSessao(
  token: string,
  req: Request,
  maxAgeSegundos = DURACAO_SESSAO_SEGUNDOS,
  agoraMs = Date.now(),
): SessaoEmitida {
  const tetoSolicitado = Math.min(Math.floor(maxAgeSegundos), DURACAO_SESSAO_SEGUNDOS) * 1000;
  const expJwt = lerExpiracaoJwtMs(token);
  let expiraEmMs = Math.min(agoraMs + JANELA_SESSAO_SERVIDOR_MS, agoraMs + tetoSolicitado);
  if (expJwt !== null) expiraEmMs = Math.min(expiraEmMs, expJwt);
  const maxAge = Math.max(1, Math.ceil((expiraEmMs - agoraMs) / 1000));

  const partes = [
    `${NOME_COOKIE_SESSAO}=${encodeURIComponent(montarValorCookieSessao(token, expiraEmMs))}`,
    "Path=/",
    "HttpOnly",
    "SameSite=Strict",
    `Max-Age=${String(maxAge)}`,
    `Expires=${new Date(agoraMs + maxAge * 1000).toUTCString()}`,
  ];
  if (deveUsarCookieSecure(req)) {
    partes.push("Secure");
  }
  return { cookie: partes.join("; "), expiraEm: new Date(expiraEmMs) };
}

export function criarCookieSessao(
  token: string,
  req: Request,
  maxAgeSegundos = DURACAO_SESSAO_SEGUNDOS,
): string {
  return emitirSessao(token, req, maxAgeSegundos).cookie;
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

/**
 * Extrai o JWT do cookie apenas se o envelope tiver assinatura válida.
 * Com `ignorarExpiracao`, aceita prazo vencido (usado só no logout, para revogar o token).
 */
export function lerTokenSessao(req: Request, ignorarExpiracao = false): string | null {
  const valor = extrairCookie(req, NOME_COOKIE_SESSAO);
  if (!valor) return null;
  const envelope = abrirEnvelopeSessao(valor);
  if (!envelope) return null;
  if (!ignorarExpiracao && sessaoExpirada(envelope)) return null;
  return envelope.token;
}

export interface SessaoAutenticada {
  funcionario: Funcionario;
  token: string;
}

export async function autenticarSessao(
  req: Request,
  validador: ValidadorSessao = validadorPadrao,
): Promise<SessaoAutenticada> {
  const valorCookie = extrairCookie(req, NOME_COOKIE_SESSAO);
  if (!valorCookie || valorCookie.length < 10) {
    throw new ErroAplicacao(
      401,
      "NAO_AUTENTICADO",
      "Autenticação necessária para acessar este recurso.",
    );
  }

  const envelope = abrirEnvelopeSessao(valorCookie);
  if (!envelope) {
    throw new ErroAplicacao(
      401,
      "SESSAO_INVALIDA",
      "Sessão expirada ou inválida. Faça login novamente.",
    );
  }
  if (sessaoExpirada(envelope)) {
    throw new ErroAplicacao(
      401,
      "SESSAO_EXPIRADA_INATIVIDADE",
      "Sessão expirada por inatividade. Faça login novamente.",
    );
  }

  const token = envelope.token;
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

  return { funcionario, token };
}

export async function autenticarRequisicao(
  req: Request,
  validador: ValidadorSessao = validadorPadrao,
): Promise<Funcionario> {
  return (await autenticarSessao(req, validador)).funcionario;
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
