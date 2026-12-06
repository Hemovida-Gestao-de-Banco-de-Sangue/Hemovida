import { describe, expect, it } from "vitest";
import { criarRoteador } from "../../src/server/router.ts";
import { rotas } from "../../src/server/rotas.ts";
import { ErroAplicacao } from "../../src/server/middleware/erros.ts";

const rotear = criarRoteador(rotas);

describe("roteador", () => {
  it("GET /api/saude responde 200 com status ok", async () => {
    const r = await rotear(new Request("http://localhost/api/saude"));
    expect(r.status).toBe(200);
    expect(await r.json()).toMatchObject({ status: "ok" });
  });

  it("rota inexistente retorna 404 no formato único de erro", async () => {
    const r = await rotear(new Request("http://localhost/api/nada"));
    expect(r.status).toBe(404);
    expect(await r.json()).toEqual({
      erro: { codigo: "nao_encontrado", mensagem: "Recurso não encontrado." },
    });
  });

  it("método errado em rota existente retorna 405", async () => {
    const r = await rotear(new Request("http://localhost/api/saude", { method: "POST" }));
    expect(r.status).toBe(405);
  });

  it("traduz ErroAplicacao para o formato público da API", async () => {
    const rotearErro = criarRoteador([
      {
        metodo: "GET",
        caminho: "/api/protegida",
        handler: () => {
          throw new ErroAplicacao(403, "ACESSO_NEGADO", "Sem permissão.");
        },
      },
    ]);
    const r = await rotearErro(new Request("http://localhost/api/protegida"));
    expect(r.status).toBe(403);
    expect(await r.json()).toEqual({
      erro: { codigo: "ACESSO_NEGADO", mensagem: "Sem permissão." },
    });
  });

  it("extrai parâmetros :id", async () => {
    let capturado = "";
    const rotear2 = criarRoteador([
      {
        metodo: "PATCH",
        caminho: "/api/bolsas/:id/baixar",
        handler: ({ params }) => {
          capturado = params["id"] ?? "";
          return new Response(null, { status: 204 });
        },
      },
    ]);
    const r = await rotear2(
      new Request("http://localhost/api/bolsas/42/baixar", { method: "PATCH" }),
    );
    expect(r.status).toBe(204);
    expect(capturado).toBe("42");
  });
});
