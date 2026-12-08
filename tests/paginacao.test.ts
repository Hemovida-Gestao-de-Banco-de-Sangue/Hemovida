import { describe, expect, it } from "vitest";
import { ITENS_POR_PAGINA, paginarLista } from "../src/web/ui/renderizadores.ts";

describe("paginarLista", () => {
  it("usa 20 itens por página como padrão", () => {
    expect(ITENS_POR_PAGINA).toBe(20);
  });

  it("retorna página única quando há 20 ou menos registros", () => {
    const lista = Array.from({ length: 20 }, (_, i) => i + 1);
    const res = paginarLista(lista, 1);

    expect(res.itens).toHaveLength(20);
    expect(res.paginaAtual).toBe(1);
    expect(res.totalPaginas).toBe(1);
    expect(res.inicio).toBe(1);
    expect(res.fim).toBe(20);
  });

  it("divide em páginas de 20 registros quando ultrapassa o limite", () => {
    const lista = Array.from({ length: 45 }, (_, i) => i + 1);

    const p1 = paginarLista(lista, 1);
    expect(p1.itens).toEqual(Array.from({ length: 20 }, (_, i) => i + 1));
    expect(p1.totalPaginas).toBe(3);
    expect(p1.inicio).toBe(1);
    expect(p1.fim).toBe(20);

    const p2 = paginarLista(lista, 2);
    expect(p2.itens).toEqual(Array.from({ length: 20 }, (_, i) => i + 21));
    expect(p2.paginaAtual).toBe(2);
    expect(p2.inicio).toBe(21);
    expect(p2.fim).toBe(40);

    const p3 = paginarLista(lista, 3);
    expect(p3.itens).toEqual([41, 42, 43, 44, 45]);
    expect(p3.paginaAtual).toBe(3);
    expect(p3.inicio).toBe(41);
    expect(p3.fim).toBe(45);
  });

  it("ajusta páginas fora do intervalo e lida com listas vazias", () => {
    const lista = Array.from({ length: 25 }, (_, i) => i + 1);
    expect(paginarLista(lista, 99).paginaAtual).toBe(2);
    expect(paginarLista(lista, 0).paginaAtual).toBe(1);

    const vazia = paginarLista([], 1);
    expect(vazia.itens).toEqual([]);
    expect(vazia.totalPaginas).toBe(1);
    expect(vazia.inicio).toBe(0);
    expect(vazia.fim).toBe(0);
  });
});
