import { ErroAplicacao } from "./erros.ts";

const LIMITE_PAYLOAD_BYTES = 16_384;

/** Lê um objeto JSON do Request e rejeita Content-Type inválido, tamanho excessivo ou corpo malformado. */
export async function lerObjetoJson(req: Request): Promise<Record<string, unknown>> {
  const contentType = req.headers.get("content-type") ?? "";
  if (contentType.length > 0 && !contentType.toLowerCase().includes("application/json")) {
    throw new ErroAplicacao(
      415,
      "CONTENT_TYPE_INVALIDO",
      "O cabeçalho Content-Type deve ser application/json.",
    );
  }

  const texto = await req.text();
  if (new TextEncoder().encode(texto).byteLength > LIMITE_PAYLOAD_BYTES) {
    throw new ErroAplicacao(
      413,
      "PAYLOAD_MUITO_GRANDE",
      "O corpo da requisição excede o limite permitido.",
    );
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
