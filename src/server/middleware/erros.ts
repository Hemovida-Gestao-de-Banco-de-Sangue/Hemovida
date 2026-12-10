import { ErroDominio } from "../../domain/erro-dominio.ts";

/** Erro controlado que pode ser traduzido para o formato público da API. */
export class ErroAplicacao extends Error {
  public constructor(
    public readonly status: number,
    public readonly codigo: string,
    mensagem: string,
    public readonly headers?: HeadersInit,
  ) {
    super(mensagem);
    this.name = "ErroAplicacao";
  }
}

/** Converte falhas de regra de negócio em erros de aplicação HTTP 400. */
export function comErroDeDominio<T>(acao: () => T): T {
  try {
    return acao();
  } catch (erro) {
    if (erro instanceof ErroDominio) {
      const status =
        erro.codigo === "BOLSA_JA_BAIXADA"
          ? 409
          : erro.codigo === "BOLSA_VENCIDA_CIRURGIA"
            ? 422
            : 400;
      throw new ErroAplicacao(status, erro.codigo, erro.message);
    }
    throw erro;
  }
}
