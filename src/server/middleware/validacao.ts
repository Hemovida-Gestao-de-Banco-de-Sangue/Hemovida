import { ErroAplicacao } from "./erros.ts";

const LIMITE_PAYLOAD_BYTES = 16_384;

/**
 * Lê um objeto JSON sem consumir mais que o limite permitido.
 *
 * Content-Length é usado como rejeição antecipada, mas nunca como única
 * proteção: o stream também é contado para cobrir cabeçalhos ausentes ou falsos.
 */
export async function lerObjetoJson(req: Request): Promise<Record<string, unknown>> {
  const contentType = req.headers.get("content-type") ?? "";
  if (contentType.length > 0 && !/^application\/json(?:\s*;|\s*$)/i.test(contentType)) {
    throw new ErroAplicacao(
      415,
      "CONTENT_TYPE_INVALIDO",
      "O cabeçalho Content-Type deve ser application/json.",
    );
  }

  const contentLength = req.headers.get("content-length");
  if (contentLength !== null) {
    if (!/^\d+$/.test(contentLength)) {
      throw new ErroAplicacao(
        400,
        "CONTENT_LENGTH_INVALIDO",
        "O cabeçalho Content-Length é inválido.",
      );
    }
    if (Number(contentLength) > LIMITE_PAYLOAD_BYTES) {
      throw new ErroAplicacao(
        413,
        "PAYLOAD_MUITO_GRANDE",
        "O corpo da requisição excede o limite permitido.",
      );
    }
  }

  const reader = req.body?.getReader();
  if (!reader) {
    throw new ErroAplicacao(400, "JSON_INVALIDO", "O corpo da requisição deve conter JSON válido.");
  }

  const partes: Uint8Array[] = [];
  let totalBytes = 0;

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;

      totalBytes += value.byteLength;
      if (totalBytes > LIMITE_PAYLOAD_BYTES) {
        await reader.cancel().catch(() => undefined);
        throw new ErroAplicacao(
          413,
          "PAYLOAD_MUITO_GRANDE",
          "O corpo da requisição excede o limite permitido.",
        );
      }
      partes.push(value);
    }
  } finally {
    reader.releaseLock();
  }

  const bytes = new Uint8Array(totalBytes);
  let offset = 0;
  for (const parte of partes) {
    bytes.set(parte, offset);
    offset += parte.byteLength;
  }

  let texto: string;
  try {
    texto = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    throw new ErroAplicacao(400, "JSON_INVALIDO", "O corpo da requisição deve conter UTF-8 válido.");
  }

  let valor: unknown;
  try {
    valor = JSON.parse(texto);
  } catch {
    throw new ErroAplicacao(400, "JSON_INVALIDO", "O corpo da requisição deve conter JSON válido.");
  }
  if (valor === null || typeof valor !== "object" || Array.isArray(valor)) {
    throw new ErroAplicacao(400, "PAYLOAD_INVALIDO", "O corpo da requisição deve ser um objeto.");
  }
  return valor as Record<string, unknown>;
}

export function validarIdPositivo(valor: unknown, campo = "id"): number {
  const numero =
    typeof valor === "number"
      ? valor
      : typeof valor === "string" && /^\d+$/.test(valor)
        ? Number(valor)
        : Number.NaN;
  if (!Number.isSafeInteger(numero) || numero <= 0) {
    throw new ErroAplicacao(
      400,
      "ID_INVALIDO",
      "O campo " + campo + " deve ser um inteiro positivo.",
    );
  }
  return numero;
}
