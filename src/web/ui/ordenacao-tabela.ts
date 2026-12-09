/**
 * Ordenação por coluna em tabelas (clique no cabeçalho).
 *
 * Cada clique avança um passo do ciclo da coluna; o clique seguinte ao último
 * passo volta à ordem padrão (sem ordenação).
 *
 * - "direcional": 1º clique crescente (▲), 2º decrescente (▼), 3º padrão.
 * - "prioridade": cada clique coloca um valor no topo (ex.: Admin, Coletor,
 *   Estoquista); os demais itens mantêm a ordem original. Depois volta ao padrão.
 *
 * Marcação esperada no HTML:
 *   <th scope="col" data-ordenar="nome" aria-sort="none">
 *     <button type="button" class="btn-ordenar-coluna">
 *       Nome<span class="indicador-ordenacao" aria-hidden="true"></span>
 *     </button>
 *   </th>
 * (colunas de "prioridade" não levam aria-sort: o estado vai no aria-label do botão.)
 */

export interface ColunaDirecional<T> {
  tipo: "direcional";
  rotulo: string;
  /** Comparação crescente; o decrescente é o inverso. */
  comparar: (a: T, b: T) => number;
  /** Texto anunciado para [crescente, decrescente]. */
  sentidos?: readonly [string, string];
}

export interface ColunaPrioridade<T> {
  tipo: "prioridade";
  rotulo: string;
  /** Valores na ordem do ciclo de cliques. */
  valores: ReadonlyArray<{ valor: string; rotulo: string }>;
  obter: (item: T) => string | null;
}

export type ColunaOrdenavel<T> = ColunaDirecional<T> | ColunaPrioridade<T>;

export interface ControleOrdenacao<T> {
  /** Retorna uma cópia ordenada conforme o estado atual. */
  ordenar: (itens: readonly T[]) => T[];
  /** Sincroniza setas, aria-sort e aria-label dos cabeçalhos. */
  atualizarCabecalhos: () => void;
}

const SENTIDOS_PADRAO: readonly [string, string] = ["crescente (A–Z)", "decrescente (Z–A)"];

export const compararTexto = (a: string, b: string): number =>
  a.localeCompare(b, "pt-BR", { sensitivity: "base", numeric: true });

function totalPassos<T>(coluna: ColunaOrdenavel<T>): number {
  return coluna.tipo === "direcional" ? 2 : coluna.valores.length;
}

/**
 * Liga os cabeçalhos `th[data-ordenar]` da tabela que contém `idTbody`.
 * `aoMudar` recebe a descrição da nova ordem (para anunciar ao leitor de tela)
 * e deve voltar à página 1 e renderizar a tabela de novo.
 */
export function criarOrdenacaoTabela<T>(
  idTbody: string,
  colunas: Record<string, ColunaOrdenavel<T>>,
  aoMudar: (descricao: string) => void,
): ControleOrdenacao<T> {
  let colunaAtiva: string | null = null;
  let passo = 0;

  const cabecalhos = (): HTMLElement[] => {
    const tabela = document.getElementById(idTbody)?.closest("table");
    return tabela ? Array.from(tabela.querySelectorAll<HTMLElement>("th[data-ordenar]")) : [];
  };

  const descrever = (): string => {
    const coluna = colunaAtiva !== null ? colunas[colunaAtiva] : undefined;
    if (!coluna || passo === 0) return "Ordenação padrão restaurada.";
    if (coluna.tipo === "direcional") {
      const sentidos = coluna.sentidos ?? SENTIDOS_PADRAO;
      return `Ordenado por ${coluna.rotulo}: ${passo === 1 ? sentidos[0] : sentidos[1]}.`;
    }
    const valor = coluna.valores[passo - 1];
    return `Ordenado por ${coluna.rotulo}: ${valor?.rotulo ?? ""} primeiro.`;
  };

  const ordenar = (itens: readonly T[]): T[] => {
    const lista = [...itens];
    const coluna = colunaAtiva !== null ? colunas[colunaAtiva] : undefined;
    if (!coluna || passo === 0) return lista;

    if (coluna.tipo === "direcional") {
      const sentido = passo === 1 ? 1 : -1;
      return lista.sort((a, b) => coluna.comparar(a, b) * sentido);
    }
    // Valor escolhido primeiro; os demais mantêm a ordem original (sort estável).
    const prioritario = coluna.valores[passo - 1]?.valor;
    return lista.sort(
      (a, b) => Number(coluna.obter(b) === prioritario) - Number(coluna.obter(a) === prioritario),
    );
  };

  const atualizarCabecalhos = (): void => {
    for (const th of cabecalhos()) {
      const chave = th.dataset["ordenar"] ?? "";
      const coluna = colunas[chave];
      if (!coluna) continue;
      const ativa = chave === colunaAtiva && passo > 0;
      const indicador = th.querySelector(".indicador-ordenacao");
      const botao = th.querySelector("button");

      if (coluna.tipo === "prioridade") {
        const valor = ativa ? coluna.valores[passo - 1] : undefined;
        if (indicador) indicador.textContent = valor ? ` (${valor.rotulo})` : "";
        botao?.setAttribute(
          "aria-label",
          valor
            ? `${coluna.rotulo}, ordenado com ${valor.rotulo} primeiro. Clique para alterar.`
            : `${coluna.rotulo}, sem ordenação. Clique para ordenar.`,
        );
        continue;
      }

      th.setAttribute("aria-sort", ativa ? (passo === 1 ? "ascending" : "descending") : "none");
      if (indicador) indicador.textContent = ativa ? (passo === 1 ? " ▲" : " ▼") : "";
    }
  };

  for (const th of cabecalhos()) {
    const chave = th.dataset["ordenar"] ?? "";
    const coluna = colunas[chave];
    if (!coluna) continue;
    th.querySelector("button")?.addEventListener("click", () => {
      passo = colunaAtiva === chave ? (passo + 1) % (totalPassos(coluna) + 1) : 1;
      colunaAtiva = passo === 0 ? null : chave;
      aoMudar(descrever());
    });
  }

  return { ordenar, atualizarCabecalhos };
}
