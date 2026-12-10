/**
 * DONO: P1 (router e middleware).
 * Helpers de resposta. Todo erro usa o formato único { erro: { codigo, mensagem } }.
 * Mensagens genéricas ao usuário; detalhes só no log do servidor (sem dados pessoais).
 */
import type { ErroApi } from "../shared/tipos.ts";

const CABECALHOS_JSON = { "Content-Type": "application/json; charset=utf-8" };

export function json(dados: unknown, status = 200, extras?: HeadersInit): Response {
  const headers = new Headers(CABECALHOS_JSON);
  if (extras) {
    const origem = new Headers(extras);
    origem.forEach((valor, chave) => {
      if (chave.toLowerCase() !== "set-cookie") {
        headers.set(chave, valor);
      }
    });
    for (const cookie of origem.getSetCookie()) {
      headers.append("Set-Cookie", cookie);
    }
  }
  return new Response(JSON.stringify(dados), { status, headers });
}

export function erro(
  status: number,
  codigo: string,
  mensagem: string,
  extras?: HeadersInit,
): Response {
  const corpo: ErroApi = { erro: { codigo, mensagem } };
  return json(corpo, status, extras);
}
