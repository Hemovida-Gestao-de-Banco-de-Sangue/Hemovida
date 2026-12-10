import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  ITENS_POR_PAGINA,
  paginarLista,
  renderizarPaginacao,
} from "../src/web/ui/renderizadores.ts";

class ElementoMock {
  public className = "";
  public textContent = "";
  public type = "";
  public disabled = false;
  public hidden = false;
  public children: ElementoMock[] = [];
  public attributes = new Map<string, string>();
  private listeners = new Map<string, Array<() => void>>();

  public constructor(public readonly tagName: string) {}

  public setAttribute(nome: string, valor: string): void {
    this.attributes.set(nome, valor);
  }

  public addEventListener(evento: string, fn: () => void): void {
    const lista = this.listeners.get(evento) ?? [];
    lista.push(fn);
    this.listeners.set(evento, lista);
  }

  public append(...nos: ElementoMock[]): void {
    this.children.push(...nos);
  }

  public replaceChildren(...nos: ElementoMock[]): void {
    this.children = [...nos];
  }

  public clicar(): void {
    for (const fn of this.listeners.get("click") ?? []) fn();
  }
}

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

describe("renderizarPaginacao", () => {
  beforeEach(() => {
    vi.stubGlobal("document", {
      createElement: (tag: string) => new ElementoMock(tag),
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  function botoesDe(container: ElementoMock): ElementoMock[] {
    const controles = container.children[1];
    return (controles?.children ?? []).filter((el) => el.tagName === "button");
  }

  it("renderiza botões Início, Anterior, Próximo e Fim e navega ao início e ao fim", () => {
    const container = new ElementoMock("div");
    const aoMudar = vi.fn();

    renderizarPaginacao(
      container as unknown as HTMLElement,
      { paginaAtual: 4, totalPaginas: 10, totalItens: 200, inicio: 61, fim: 80 },
      "doador(es)",
      aoMudar,
    );

    expect(container.hidden).toBe(false);
    const [btnInicio, btnAnterior, btnProximo, btnFim] = botoesDe(container);
    expect(btnInicio?.textContent).toBe("« Início");
    expect(btnAnterior?.textContent).toBe("← Anterior");
    expect(btnProximo?.textContent).toBe("Próximo →");
    expect(btnFim?.textContent).toBe("Fim »");

    expect(btnInicio?.disabled).toBe(false);
    expect(btnAnterior?.disabled).toBe(false);
    expect(btnProximo?.disabled).toBe(false);
    expect(btnFim?.disabled).toBe(false);

    btnInicio?.clicar();
    btnAnterior?.clicar();
    btnProximo?.clicar();
    btnFim?.clicar();
    expect(aoMudar.mock.calls).toEqual([[1], [3], [5], [10]]);
  });

  it("desabilita Início/Anterior na primeira página e Próximo/Fim na última", () => {
    const container = new ElementoMock("div");
    const aoMudar = vi.fn();

    renderizarPaginacao(
      container as unknown as HTMLElement,
      { paginaAtual: 1, totalPaginas: 5, totalItens: 95, inicio: 1, fim: 20 },
      "bolsa(s)",
      aoMudar,
    );
    let [btnInicio, btnAnterior, btnProximo, btnFim] = botoesDe(container);
    expect(btnInicio?.disabled).toBe(true);
    expect(btnAnterior?.disabled).toBe(true);
    expect(btnProximo?.disabled).toBe(false);
    expect(btnFim?.disabled).toBe(false);
    btnInicio?.clicar();
    expect(aoMudar).not.toHaveBeenCalled();

    renderizarPaginacao(
      container as unknown as HTMLElement,
      { paginaAtual: 5, totalPaginas: 5, totalItens: 95, inicio: 81, fim: 95 },
      "bolsa(s)",
      aoMudar,
    );
    [btnInicio, btnAnterior, btnProximo, btnFim] = botoesDe(container);
    expect(btnInicio?.disabled).toBe(false);
    expect(btnAnterior?.disabled).toBe(false);
    expect(btnProximo?.disabled).toBe(true);
    expect(btnFim?.disabled).toBe(true);
    btnFim?.clicar();
    expect(aoMudar).not.toHaveBeenCalled();
  });
});
