/**
 * DONO: P1 / P2 (segurança de dados pessoais em repouso).
 * Criptografia autenticada de campo (AES-256-GCM) para CPF armazenado no banco e
 * hash determinístico com chave (HMAC-SHA256) para índice único e detecção de duplicidade.
 *
 * Formato cifrado: `v1:<iv_base64url>:<tag_base64url>:<ciphertext_base64url>`.
 * Mantém leitura retrocompatível de registros legados em texto claro (11 dígitos) e
 * reconhece marcadores de anonimização (`ANONIMIZADO#<id>` ou `00000...`).
 */
import { createCipheriv, createDecipheriv, createHmac, randomBytes } from "node:crypto";
import { limparCpf } from "../../domain/validadores.ts";
import { ErroAplicacao } from "../middleware/erros.ts";

const PREFIXO_CIFRADO = "v1:";
const PREFIXO_ANONIMIZADO = "ANONIMIZADO#";
const TAMANHO_IV_BYTES = 12;
const TAMANHO_TAG_BYTES = 16;

const CHAVE_DEV_EFEMERA = "hemovida-chave-desenvolvimento-nao-usar-em-producao-32b";

function ehAmbienteProducao(): boolean {
  return process.env["CONTEXT"] === "production" || process.env["NODE_ENV"] === "production";
}

function derivarChave256(segredo: string, contexto: string): Buffer {
  return createHmac("sha256", segredo).update(contexto).digest();
}

function obterSegredoBase(envPrincipal: string): string {
  const explicito = process.env[envPrincipal];
  if (explicito && explicito.trim().length >= 32) {
    return explicito.trim();
  }
  const fallbackSessao = process.env["SESSAO_SEGREDO"];
  if (fallbackSessao && fallbackSessao.trim().length >= 32) {
    return fallbackSessao.trim();
  }
  const serviceRole = process.env["SUPABASE_SERVICE_ROLE_KEY"];
  if (serviceRole && serviceRole.trim().length > 0) {
    return serviceRole.trim();
  }
  if (ehAmbienteProducao()) {
    throw new ErroAplicacao(
      500,
      "CONFIG_AUSENTE",
      "Chave criptográfica de CPF não configurada no servidor.",
    );
  }
  return CHAVE_DEV_EFEMERA;
}

function obterChaveCifra(): Buffer {
  return derivarChave256(obterSegredoBase("CPF_CRIPTO_CHAVE"), "hemovida:cpf-aes-gcm:v1");
}

function obterChaveHash(): Buffer {
  return derivarChave256(obterSegredoBase("CPF_HASH_SEGREDO"), "hemovida:cpf-hmac:v1");
}

export function ehValorCpfAnonimizado(valor: string): boolean {
  return valor.startsWith(PREFIXO_ANONIMIZADO) || /^00000\d{6}$/.test(valor);
}

/** Cifra um CPF (11 dígitos) com AES-256-GCM e IV aleatório. */
export function cifrarCpf(cpfBruto: string): string {
  const cpfLimpo = limparCpf(cpfBruto);
  if (cpfLimpo.length !== 11) {
    throw new ErroAplicacao(400, "CPF_INVALIDO", "CPF deve conter 11 dígitos.");
  }
  const iv = randomBytes(TAMANHO_IV_BYTES);
  const cipher = createCipheriv("aes-256-gcm", obterChaveCifra(), iv);
  const cifrado = Buffer.concat([cipher.update(cpfLimpo, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${PREFIXO_CIFRADO}${iv.toString("base64url")}:${tag.toString("base64url")}:${cifrado.toString("base64url")}`;
}

/**
 * Decifra o valor armazenado na coluna `cpf`.
 * - Valores `v1:...` são decifrados e autenticados via AES-256-GCM.
 * - Valores legados de 11 dígitos em claro são retornados como estão para migração gradual.
 * - Marcadores de anonimização retornam `"00000000000"`.
 */
export function decifrarCpf(valorArmazenado: string): string {
  if (ehValorCpfAnonimizado(valorArmazenado)) {
    return "00000000000";
  }
  if (!valorArmazenado.startsWith(PREFIXO_CIFRADO)) {
    return limparCpf(valorArmazenado);
  }

  const partes = valorArmazenado.slice(PREFIXO_CIFRADO.length).split(":");
  if (partes.length !== 3) {
    throw new ErroAplicacao(500, "ERRO_CRIPTOGRAFIA", "Formato de CPF cifrado inválido.");
  }
  const [ivStr = "", tagStr = "", dadoStr = ""] = partes;
  try {
    const iv = Buffer.from(ivStr, "base64url");
    const tag = Buffer.from(tagStr, "base64url");
    const dado = Buffer.from(dadoStr, "base64url");
    if (iv.length !== TAMANHO_IV_BYTES || tag.length !== TAMANHO_TAG_BYTES) {
      throw new Error("Tamanho inválido");
    }
    const decipher = createDecipheriv("aes-256-gcm", obterChaveCifra(), iv);
    decipher.setAuthTag(tag);
    const claro = Buffer.concat([decipher.update(dado), decipher.final()]).toString("utf8");
    return limparCpf(claro);
  } catch {
    throw new ErroAplicacao(500, "ERRO_CRIPTOGRAFIA", "Falha ao decifrar campo protegido.");
  }
}

/** Gera hash HMAC-SHA256 determinístico (64 hex) para unicidade sem expor o CPF no índice. */
export function gerarHashCpf(cpfBruto: string): string {
  const cpfLimpo = limparCpf(cpfBruto);
  return createHmac("sha256", obterChaveHash()).update(cpfLimpo).digest("hex");
}

export function marcadorCpfAnonimizado(id: number): string {
  return `${PREFIXO_ANONIMIZADO}${String(id)}`;
}
