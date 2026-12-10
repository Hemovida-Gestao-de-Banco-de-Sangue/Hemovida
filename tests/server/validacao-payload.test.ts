import { describe, expect, it } from "vitest";
import { lerObjetoJson } from "../../src/server/middleware/validacao.ts";

function criarRequest(
  body: BodyInit,
  headers: HeadersInit = { "content-type": "application/json" },
): Request {
  return new Request("http://localhost/api/teste", {
    method: "POST",
    headers,
    body,
  });
}

describe("lerObjetoJson — limite real do payload", () => {
  it("aceita um objeto JSON dentro do limite", async () => {
    const req = criarRequest(JSON.stringify({ nome: "Ana" }));
    await expect(lerObjetoJson(req)).resolves.toEqual({ nome: "Ana" });
  });

  it("aceita um payload exatamente no limite de 16 KiB", async () => {
    const preenchimento = "a".repeat(16_384 - 8);
    const req = criarRequest(`{"x":"${preenchimento}"}`);
    await expect(lerObjetoJson(req)).resolves.toEqual({ x: preenchimento });
  });

  it("rejeita antecipadamente Content-Length acima do limite", async () => {
    const req = criarRequest("{}", {
      "content-type": "application/json",
      "content-length": "16385",
    });

    await expect(lerObjetoJson(req)).rejects.toMatchObject({
      status: 413,
      codigo: "PAYLOAD_MUITO_GRANDE",
    });
  });

  it("interrompe o stream quando o tamanho real ultrapassa o limite", async () => {
    let cancelado = false;
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(new TextEncoder().encode(`{"x":"${"a".repeat(10_000)}`));
        controller.enqueue(new TextEncoder().encode(`${"b".repeat(10_000)}"}`));
      },
      cancel() {
        cancelado = true;
      },
    });
    const req = new Request("http://localhost/api/teste", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: stream,
      duplex: "half",
    } as RequestInit);

    await expect(lerObjetoJson(req)).rejects.toMatchObject({
      status: 413,
      codigo: "PAYLOAD_MUITO_GRANDE",
    });
    expect(cancelado).toBe(true);
  });

  it("não confia em Content-Length menor que o corpo real", async () => {
    const corpo = `{"x":"${"a".repeat(16_400)}"}`;
    const req = criarRequest(corpo, {
      "content-type": "application/json",
      "content-length": "2",
    });

    await expect(lerObjetoJson(req)).rejects.toMatchObject({
      status: 413,
      codigo: "PAYLOAD_MUITO_GRANDE",
    });
  });

  it("rejeita JSON malformado", async () => {
    const req = criarRequest("{ inválido }");
    await expect(lerObjetoJson(req)).rejects.toMatchObject({
      status: 400,
      codigo: "JSON_INVALIDO",
    });
  });

  it("rejeita Content-Type diferente de JSON", async () => {
    const req = criarRequest("nome=Ana", { "content-type": "application/x-www-form-urlencoded" });
    await expect(lerObjetoJson(req)).rejects.toMatchObject({
      status: 415,
      codigo: "CONTENT_TYPE_INVALIDO",
    });
  });
});
