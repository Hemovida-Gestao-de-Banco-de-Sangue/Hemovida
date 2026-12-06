import { ErroAplicacao } from "./erros.ts";

/** Lê um objeto JSON do Request e rejeita corpo ausente ou malformado. */
export async function lerObjetoJson(req: Request): Promise<Record<string, unknown>> {
  let valor: unknown;
  try {
    valor = await req.json();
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
