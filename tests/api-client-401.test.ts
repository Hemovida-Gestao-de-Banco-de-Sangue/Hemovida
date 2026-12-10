import { afterEach, describe, expect, it, vi } from "vitest";
import { api, definirTratadorSessaoInvalida, ErroHttp } from "../src/web/api-client.ts";

function mockFetchStatus(status: number, codigo = "SESSAO_EXPIRADA_INATIVIDADE") {
  return vi.fn<typeof fetch>(() =>
    Promise.resolve(
      new Response(JSON.stringify({ erro: { codigo, mensagem: "Sessão expirada." } }), {
        status,
        headers: { "Content-Type": "application/json" },
      }),
    ),
  );
}

describe("api-client — tratamento global de 401", () => {
  const fetchOriginal = globalThis.fetch;

  afterEach(() => {
    definirTratadorSessaoInvalida(null);
    globalThis.fetch = fetchOriginal;
  });

  it("dispara o tratador global ao receber 401 em rotas autenticadas e em /api/auth/refresh", async () => {
    const tratador = vi.fn();
    definirTratadorSessaoInvalida(tratador);
    globalThis.fetch = mockFetchStatus(401);

    await expect(api.obterEstoque()).rejects.toBeInstanceOf(ErroHttp);
    await expect(api.renovarSessao()).rejects.toBeInstanceOf(ErroHttp);
    expect(tratador).toHaveBeenCalledTimes(2);
  });

  it("não dispara o tratador global em 401 de /api/auth/login nem /api/auth/logout", async () => {
    const tratador = vi.fn();
    definirTratadorSessaoInvalida(tratador);
    globalThis.fetch = mockFetchStatus(401, "CREDENCIAIS_INVALIDAS");

    await expect(api.login({ email: "a@hemovida.org", senha: "errada" })).rejects.toBeInstanceOf(
      ErroHttp,
    );
    await expect(api.logout("inatividade")).rejects.toBeInstanceOf(ErroHttp);
    expect(tratador).not.toHaveBeenCalled();
  });

  it("não dispara o tratador global para outros status (403, 500)", async () => {
    const tratador = vi.fn();
    definirTratadorSessaoInvalida(tratador);
    globalThis.fetch = mockFetchStatus(403, "ACESSO_NEGADO");

    await expect(api.listarDoadores()).rejects.toBeInstanceOf(ErroHttp);
    expect(tratador).not.toHaveBeenCalled();
  });

  it("extrai Retry-After em segundos quando a API retorna 429", async () => {
    globalThis.fetch = vi.fn<typeof fetch>(() =>
      Promise.resolve(
        new Response(
          JSON.stringify({ erro: { codigo: "MUITAS_TENTATIVAS", mensagem: "Aguarde." } }),
          {
            status: 429,
            headers: { "Content-Type": "application/json", "Retry-After": "900" },
          },
        ),
      ),
    );

    await expect(api.login({ email: "a@hemovida.org", senha: "x" })).rejects.toMatchObject({
      status: 429,
      codigo: "MUITAS_TENTATIVAS",
      retryAfterSegundos: 900,
    });
  });
});
