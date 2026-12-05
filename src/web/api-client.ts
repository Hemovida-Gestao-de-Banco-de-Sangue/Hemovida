/**
 * DONO: P4 (frontend e acessibilidade).
 * Cliente tipado da API. Mesmo domínio, cookie de sessão enviado automaticamente.
 */
import type { ErroApi, RespostaSaude } from "../shared/tipos.ts";

export async function obterSaude(): Promise<RespostaSaude | ErroApi> {
  const resposta = await fetch("/api/saude", { headers: { Accept: "application/json" } });
  return (await resposta.json()) as RespostaSaude | ErroApi;
}
