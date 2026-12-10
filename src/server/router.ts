/**
 * DONO: P1 (router e middleware).
 * Mini-roteador próprio: escolhe o handler por método e caminho (suporta :param).
 * Handlers só orquestram; regras ficam em src/domain e src/server/services.
 */
import {
  aplicarCabecalhosSeguranca,
  responderPreflight,
  validarOrigemRequisicao,
} from "./middleware/cors.ts";
import { ErroAplicacao } from "./middleware/erros.ts";
import { erro } from "./respostas.ts";

export type Metodo = "GET" | "POST" | "PUT" | "PATCH" | "DELETE";

export interface ContextoRequisicao {
  req: Request;
  url: URL;
  params: Readonly<Record<string, string>>;
}

export type Handler = (ctx: ContextoRequisicao) => Response | Promise<Response>;

export interface Rota {
  metodo: Metodo;
  caminho: string;
  handler: Handler;
}

function casar(padrao: string, caminho: string): Record<string, string> | null {
  const partesPadrao = padrao.split("/").filter(Boolean);
  const partesCaminho = caminho.split("/").filter(Boolean);
  if (partesPadrao.length !== partesCaminho.length) return null;

  const params: Record<string, string> = {};
  for (const [i, parte] of partesPadrao.entries()) {
    const atual = partesCaminho[i];
    if (atual === undefined) return null;
    if (parte.startsWith(":")) {
      try {
        params[parte.slice(1)] = decodeURIComponent(atual);
      } catch {
        throw new ErroAplicacao(400, "URL_INVALIDA", "Parâmetro de rota malformado.");
      }
    } else if (parte !== atual) {
      return null;
    }
  }
  return params;
}

export function criarRoteador(rotas: readonly Rota[]): (req: Request) => Promise<Response> {
  return async (req) => {
    const url = new URL(req.url);
    let origemAutorizada: string | null = null;

    try {
      if (req.method === "OPTIONS") {
        return responderPreflight(req, url);
      }
      origemAutorizada = validarOrigemRequisicao(req, url);

      let caminhoExiste = false;
      for (const rota of rotas) {
        const params = casar(rota.caminho, url.pathname);
        if (params === null) continue;
        caminhoExiste = true;
        if (rota.metodo !== req.method) continue;

        const resposta = await rota.handler({ req, url, params });
        return aplicarCabecalhosSeguranca(resposta, origemAutorizada);
      }

      const respostaFallback = caminhoExiste
        ? erro(405, "metodo_nao_permitido", "Método não permitido.")
        : erro(404, "nao_encontrado", "Recurso não encontrado.");
      return aplicarCabecalhosSeguranca(respostaFallback, origemAutorizada);
    } catch (e) {
      if (e instanceof ErroAplicacao) {
        return aplicarCabecalhosSeguranca(
          erro(e.status, e.codigo, e.message, e.headers),
          origemAutorizada,
        );
      }
      // Detalhes só no log do servidor; nunca dados pessoais.
      console.error(
        "Erro não tratado na rota",
        req.method,
        url.pathname,
        e instanceof Error ? e.name : "desconhecido",
      );
      return aplicarCabecalhosSeguranca(
        erro(500, "erro_interno", "Não foi possível concluir a operação."),
        origemAutorizada,
      );
    }
  };
}
