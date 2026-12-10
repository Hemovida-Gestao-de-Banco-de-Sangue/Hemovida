/**
 * DONO: P4 (frontend).
 * Renderizadores DOM puros e tipados. Nunca utilizam innerHTML com dados da API (prevenção XSS).
 */
import type {
  BolsaDTO,
  DoadorPublicoDTO,
  EstoqueResponseDTO,
  FuncionarioPublicoDTO,
  ItemEstoqueTipoDTO,
  MotivoBaixa,
  PerfilFuncionario,
  RegistroAuditoriaDTO,
  ResumoMudancasAuditoria,
  TipoSanguineo,
} from "../../shared/tipos.ts";

export const ROTULOS_MOTIVO: Record<MotivoBaixa, string> = {
  cirurgia: "Cirurgia (utilizada)",
  descarte_vencimento: "Descarte por vencimento",
  descarte_inaptidao: "Descarte por inaptidão",
};

const ROTULOS_STATUS: Record<BolsaDTO["status"], string> = {
  disponivel: "Disponível",
  utilizada: "Utilizada",
  descartada: "Descartada",
};

/** Referência operacional demonstrativa (alinhada à regra de nível crítico <= 1 bolsa). */
const REFERENCIA_MINIMA_BOLSAS = 2;

export const ITENS_POR_PAGINA = 20;

export interface ResultadoPaginacao<T> {
  itens: T[];
  paginaAtual: number;
  totalPaginas: number;
  totalItens: number;
  inicio: number;
  fim: number;
}

export function paginarLista<T>(
  itens: readonly T[],
  paginaAtual: number,
  porPagina = ITENS_POR_PAGINA,
): ResultadoPaginacao<T> {
  const tamanhoPagina = Math.max(1, Math.floor(porPagina));
  const totalItens = itens.length;
  const totalPaginas = Math.max(1, Math.ceil(totalItens / tamanhoPagina));
  const paginaSegura = Math.min(Math.max(1, Math.floor(paginaAtual)), totalPaginas);
  const indiceInicial = (paginaSegura - 1) * tamanhoPagina;
  const indiceFinal = Math.min(indiceInicial + tamanhoPagina, totalItens);

  return {
    itens: itens.slice(indiceInicial, indiceFinal),
    paginaAtual: paginaSegura,
    totalPaginas,
    totalItens,
    inicio: totalItens === 0 ? 0 : indiceInicial + 1,
    fim: indiceFinal,
  };
}

function criarBotaoPaginacao(
  rotulo: string,
  ariaLabel: string,
  desabilitado: boolean,
  aoClicar: () => void,
): HTMLButtonElement {
  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = "btn btn-primario btn-sm";
  btn.textContent = rotulo;
  btn.setAttribute("aria-label", ariaLabel);
  btn.disabled = desabilitado;
  btn.addEventListener("click", () => {
    if (!btn.disabled) aoClicar();
  });
  return btn;
}

export function renderizarPaginacao(
  container: HTMLElement | null,
  paginacao: Pick<
    ResultadoPaginacao<unknown>,
    "paginaAtual" | "totalPaginas" | "totalItens" | "inicio" | "fim"
  >,
  rotuloItens: string,
  aoMudarPagina: (novaPagina: number) => void,
): void {
  if (!container) return;
  container.replaceChildren();

  if (paginacao.totalPaginas <= 1) {
    container.hidden = true;
    return;
  }

  container.hidden = false;

  const info = document.createElement("p");
  info.className = "paginacao-info";
  info.textContent = `Mostrando ${String(paginacao.inicio)}–${String(paginacao.fim)} de ${String(paginacao.totalItens)} ${rotuloItens}`;

  const controles = document.createElement("div");
  controles.className = "paginacao-controles";

  const naPrimeira = paginacao.paginaAtual <= 1;
  const naUltima = paginacao.paginaAtual >= paginacao.totalPaginas;

  const btnInicio = criarBotaoPaginacao(
    "« Início",
    "Ir para o início da lista (página 1)",
    naPrimeira,
    () => {
      aoMudarPagina(1);
    },
  );

  const btnAnterior = criarBotaoPaginacao("← Anterior", "Página anterior", naPrimeira, () => {
    aoMudarPagina(paginacao.paginaAtual - 1);
  });

  const indicador = document.createElement("span");
  indicador.className = "paginacao-pagina";
  indicador.setAttribute("aria-live", "polite");
  indicador.textContent = `Página ${String(paginacao.paginaAtual)} de ${String(paginacao.totalPaginas)}`;

  const btnProximo = criarBotaoPaginacao("Próximo →", "Próxima página", naUltima, () => {
    aoMudarPagina(paginacao.paginaAtual + 1);
  });

  const btnFim = criarBotaoPaginacao(
    "Fim »",
    `Ir para o fim da lista (página ${String(paginacao.totalPaginas)})`,
    naUltima,
    () => {
      aoMudarPagina(paginacao.totalPaginas);
    },
  );

  controles.append(btnInicio, btnAnterior, indicador, btnProximo, btnFim);
  container.append(info, controles);
}

export function formatarCodigoBolsa(id: number): string {
  return `HV-${String(id).padStart(4, "0")}`;
}

export function formatarDataBr(dataIso: string): string {
  const partes = dataIso.slice(0, 10).split("-");
  if (partes.length !== 3) return dataIso;
  const [ano, mes, dia] = partes;
  if (!ano || !mes || !dia) return dataIso;
  return `${dia}/${mes}/${ano}`;
}

function criarBadge(
  texto: string,
  variante: "disponivel" | "atencao" | "critico" | "info" | "neutro",
): HTMLSpanElement {
  const span = document.createElement("span");
  span.className = `badge-status badge-${variante}`;
  span.textContent = texto;
  return span;
}

function criarLinhaVazia(colunas: number, mensagem: string): HTMLTableRowElement {
  const tr = document.createElement("tr");
  const td = document.createElement("td");
  td.colSpan = colunas;
  td.className = "estado-vazio";
  td.textContent = mensagem;
  tr.appendChild(td);
  return tr;
}

export function renderizarEstoque(
  container: HTMLElement,
  estoque: EstoqueResponseDTO,
  aoSelecionarTipo: (tipo: TipoSanguineo) => void,
): void {
  container.replaceChildren();
  container.setAttribute("aria-busy", "false");

  for (const item of estoque.itens) {
    const card = document.createElement("button");
    card.type = "button";
    card.className = "card-tipagem";
    const temAlerta = item.proximasVencimento > 0 || item.vencidasDisponiveis > 0;
    if (item.nivelCritico) {
      card.classList.add("critico");
    } else if (temAlerta) {
      card.classList.add("atencao");
    }
    card.setAttribute(
      "aria-label",
      `Tipo ${item.tipo}: ${String(item.quantidadeDisponivel)} bolsas válidas, ${String(item.volumeTotalMl)} mL. Clique para filtrar bolsas.`,
    );
    card.addEventListener("click", () => {
      aoSelecionarTipo(item.tipo);
    });

    const topo = document.createElement("div");
    topo.className = "tipagem-topo";

    const sigla = document.createElement("h3");
    sigla.className = "tipagem-sigla";
    sigla.textContent = item.tipo;

    const status = document.createElement("span");
    status.className = "tipagem-status";
    if (item.nivelCritico) {
      status.classList.add("critico");
      status.textContent = "↓ Crítico";
    } else if (temAlerta) {
      status.classList.add("atencao");
      status.textContent = "⚠ Atenção";
    } else {
      status.classList.add("estavel");
      status.textContent = "✓ Estável";
    }
    topo.append(sigla, status);

    const linhaQtd = document.createElement("div");
    linhaQtd.className = "tipagem-linha-qtd";
    const numero = document.createElement("span");
    numero.className = "tipagem-qtd";
    numero.textContent = String(item.quantidadeDisponivel);
    const unidade = document.createElement("span");
    unidade.className = "texto-suave";
    unidade.textContent = item.quantidadeDisponivel === 1 ? "bolsa" : "bolsas";
    linhaQtd.append(numero, unidade);

    const refMin = item.referenciaMinima ?? REFERENCIA_MINIMA_BOLSAS;
    const barra = document.createElement("div");
    barra.className = "tipagem-barra";
    barra.setAttribute("aria-hidden", "true");
    const fill = document.createElement("div");
    const proporcao = refMin > 0 ? item.quantidadeDisponivel / (refMin * 2) : 0;
    const nivel =
      item.quantidadeDisponivel <= 0
        ? 0
        : proporcao < 0.45
          ? 1
          : proporcao < 0.75
            ? 2
            : proporcao < 1
              ? 3
              : 4;
    fill.className = `tipagem-barra-fill nivel-${String(nivel)}`;
    barra.appendChild(fill);

    const meta = document.createElement("p");
    meta.className = "tipagem-meta";
    meta.textContent = `${String(item.volumeTotalMl)} mL · Ref. mín.: ${String(refMin)}`;

    card.append(topo, linhaQtd, barra, meta);

    if (item.proximasVencimento > 0 || item.vencidasDisponiveis > 0) {
      const badges = document.createElement("div");
      badges.className = "tipagem-badges";
      if (item.proximasVencimento > 0) {
        badges.appendChild(criarBadge(`${String(item.proximasVencimento)} próx. venc.`, "atencao"));
      }
      if (item.vencidasDisponiveis > 0) {
        badges.appendChild(criarBadge(`${String(item.vencidasDisponiveis)} vencida(s)`, "critico"));
      }
      card.appendChild(badges);
    }

    container.appendChild(card);
  }
}

export type TipoNotificacao = "critico" | "vencida" | "proxima";

export interface NotificacaoOperacional {
  tipo: TipoNotificacao;
  assinatura: string;
  variante: "critico" | "aviso";
  titulo: string;
  descricao: string;
  rotuloLink: string;
}

export function gerarNotificacoesEstoque(estoque: EstoqueResponseDTO): NotificacaoOperacional[] {
  const criticos: ItemEstoqueTipoDTO[] = estoque.itens.filter((i) => i.nivelCritico);
  const totalProximas = estoque.itens.reduce((acc, i) => acc + i.proximasVencimento, 0);
  const totalVencidas = estoque.itens.reduce((acc, i) => acc + i.vencidasDisponiveis, 0);
  const lista: NotificacaoOperacional[] = [];

  const diasAlerta = estoque.limites?.diasAlertaVencimento ?? 5;

  if (criticos.length > 0) {
    const tiposStr = criticos.map((c) => c.tipo).join(", ");
    lista.push({
      tipo: "critico",
      assinatura: `critico:${tiposStr}`,
      variante: "critico",
      titulo: `${String(criticos.length)} tipagem(ns) em nível crítico`,
      descricao: `${tiposStr} abaixo do limite mínimo configurado no estoque.`,
      rotuloLink: "Ver estoque →",
    });
  }

  if (totalVencidas > 0) {
    lista.push({
      tipo: "vencida",
      assinatura: `vencida:${String(totalVencidas)}`,
      variante: "critico",
      titulo: `${String(totalVencidas)} bolsa(s) vencida(s) pendente(s)`,
      descricao: "Bloqueadas para cirurgia. Realize o descarte técnico por vencimento.",
      rotuloLink: "Ir p/ descarte →",
    });
  }

  if (totalProximas > 0) {
    lista.push({
      tipo: "proxima",
      assinatura: `proxima:${String(totalProximas)}`,
      variante: "aviso",
      titulo: `${String(totalProximas)} bolsa(s) próxima(s) do vencimento`,
      descricao: `Validade em até ${String(diasAlerta)} dias. Priorize conferência e destinação cirúrgica.`,
      rotuloLink: "Filtrar bolsas →",
    });
  }

  return lista;
}

export interface AcoesNotificacoesPopover {
  aoAbrir: (notif: NotificacaoOperacional) => void;
  aoAdiar: (notif: NotificacaoOperacional, minutos: number) => void;
  aoDispensar: (notif: NotificacaoOperacional) => void;
  aoRestaurarTodas: () => void;
}

export function renderizarPainelAlertas(
  container: HTMLElement,
  notificacoesVisiveis: readonly NotificacaoOperacional[],
  qtdOcultas: { adiadas: number; dispensadas: number },
  acoes: AcoesNotificacoesPopover,
): void {
  container.replaceChildren();

  if (notificacoesVisiveis.length === 0) {
    const ok = document.createElement("div");
    ok.className = "callout callout-sucesso";
    const titulo = document.createElement("p");
    titulo.className = "callout-titulo";
    titulo.textContent =
      qtdOcultas.adiadas > 0 || qtdOcultas.dispensadas > 0
        ? "Nenhuma notificação pendente agora"
        : "Operação estável";
    const texto = document.createElement("p");
    texto.className = "callout-texto";
    texto.textContent =
      qtdOcultas.adiadas > 0 || qtdOcultas.dispensadas > 0
        ? "As mensagens ocultas podem ser restauradas abaixo."
        : "Nenhuma tipagem crítica nem bolsas pendentes de descarte no momento.";
    ok.append(titulo, texto);
    container.appendChild(ok);
  } else {
    for (const notif of notificacoesVisiveis) {
      const card = document.createElement("article");
      card.className = `notif-card callout-${notif.variante}`;

      const btnCorpo = document.createElement("button");
      btnCorpo.type = "button";
      btnCorpo.className = "notif-corpo-btn";
      btnCorpo.addEventListener("click", (ev) => {
        ev.stopPropagation();
        acoes.aoAbrir(notif);
      });

      const cabecalho = document.createElement("div");
      cabecalho.className = "notif-cabecalho-linha";
      const titulo = document.createElement("p");
      titulo.className = "callout-titulo";
      titulo.textContent = notif.titulo;
      const seta = document.createElement("span");
      seta.className = "notif-seta";
      seta.textContent = notif.rotuloLink;
      cabecalho.append(titulo, seta);

      const desc = document.createElement("p");
      desc.className = "callout-texto";
      desc.textContent = notif.descricao;

      btnCorpo.append(cabecalho, desc);

      const barraAcoes = document.createElement("div");
      barraAcoes.className = "notif-acoes";

      const grupoAdiar = document.createElement("div");
      grupoAdiar.className = "notif-adiar-grupo";

      const selectTempo = document.createElement("select");
      selectTempo.className = "notif-select-adiar";
      selectTempo.setAttribute("aria-label", `Tempo para adiar: ${notif.titulo}`);
      for (const [min, rotulo] of [
        ["15", "15 min"],
        ["60", "1 hora"],
        ["240", "4 horas"],
      ] as const) {
        const opt = document.createElement("option");
        opt.value = min;
        opt.textContent = rotulo;
        selectTempo.appendChild(opt);
      }

      const btnAdiar = document.createElement("button");
      btnAdiar.type = "button";
      btnAdiar.className = "notif-btn-acao";
      btnAdiar.textContent = "Adiar";
      btnAdiar.addEventListener("click", (ev) => {
        ev.stopPropagation();
        const minutos = Number(selectTempo.value) || 15;
        acoes.aoAdiar(notif, minutos);
      });

      grupoAdiar.append(selectTempo, btnAdiar);

      const btnDispensar = document.createElement("button");
      btnDispensar.type = "button";
      btnDispensar.className = "notif-btn-acao";
      btnDispensar.textContent = "Dispensar";
      btnDispensar.addEventListener("click", (ev) => {
        ev.stopPropagation();
        acoes.aoDispensar(notif);
      });

      barraAcoes.append(grupoAdiar, btnDispensar);
      card.append(btnCorpo, barraAcoes);
      container.appendChild(card);
    }
  }

  if (qtdOcultas.adiadas > 0 || qtdOcultas.dispensadas > 0) {
    const rodape = document.createElement("div");
    rodape.className = "notif-rodape-restaurar";

    const resumo = document.createElement("span");
    const partes: string[] = [];
    if (qtdOcultas.adiadas > 0) partes.push(`${String(qtdOcultas.adiadas)} adiada(s)`);
    if (qtdOcultas.dispensadas > 0) partes.push(`${String(qtdOcultas.dispensadas)} dispensada(s)`);
    resumo.textContent = partes.join(" · ");

    const btnRestaurar = document.createElement("button");
    btnRestaurar.type = "button";
    btnRestaurar.className = "notif-btn-acao";
    btnRestaurar.textContent = "Restaurar";
    btnRestaurar.addEventListener("click", (ev) => {
      ev.stopPropagation();
      acoes.aoRestaurarTodas();
    });

    rodape.append(resumo, btnRestaurar);
    container.appendChild(rodape);
  }
}

export function renderizarMovimentacoes(tbody: HTMLElement, bolsas: readonly BolsaDTO[]): void {
  tbody.replaceChildren();
  const recentes = [...bolsas]
    .sort((a, b) => {
      const dataA = a.baixadaEm ?? a.dataColeta;
      const dataB = b.baixadaEm ?? b.dataColeta;
      return dataB.localeCompare(dataA) || b.id - a.id;
    })
    .slice(0, 6);

  if (recentes.length === 0) {
    tbody.appendChild(criarLinhaVazia(6, "Nenhuma movimentação registrada ainda."));
    return;
  }

  for (const b of recentes) {
    const tr = document.createElement("tr");

    const tdCod = document.createElement("td");
    tdCod.className = "codigo-mono";
    tdCod.textContent = formatarCodigoBolsa(b.id);

    const tdMov = document.createElement("td");
    if (b.status === "disponivel") {
      tdMov.appendChild(criarBadge("Entrada em estoque", "disponivel"));
    } else if (b.status === "utilizada") {
      tdMov.appendChild(criarBadge("Saída cirúrgica", "info"));
    } else {
      tdMov.appendChild(criarBadge("Descarte técnico", "critico"));
    }

    const tdTipo = document.createElement("td");
    tdTipo.textContent = b.tipo;

    const tdVol = document.createElement("td");
    tdVol.textContent = `${String(b.volumeMl)} mL`;

    const tdVal = document.createElement("td");
    tdVal.textContent = formatarDataBr(b.validade);

    const tdRef = document.createElement("td");
    tdRef.textContent = b.motivoBaixa
      ? ROTULOS_MOTIVO[b.motivoBaixa]
      : `Doador #${String(b.doadorId)}`;

    tr.append(tdCod, tdMov, tdTipo, tdVol, tdVal, tdRef);
    tbody.appendChild(tr);
  }
}

export interface AcoesDoadorTabela {
  podeEditarLgpd: boolean;
  aoEditar: (doador: DoadorPublicoDTO) => void;
  aoExportar: (doador: DoadorPublicoDTO) => Promise<void>;
  aoAnonimizar: (doador: DoadorPublicoDTO) => Promise<void>;
  aoSelecionarParaColeta: (doador: DoadorPublicoDTO) => void;
}

export function renderizarDoadores(
  tbody: HTMLElement,
  doadores: readonly DoadorPublicoDTO[],
  acoes: AcoesDoadorTabela,
): void {
  tbody.replaceChildren();

  if (doadores.length === 0) {
    tbody.appendChild(criarLinhaVazia(6, "Nenhum doador encontrado para o filtro atual."));
    return;
  }

  for (const d of doadores) {
    const tr = document.createElement("tr");
    const anonimizado = d.cpfMascarado === "***.***.***-**" || d.contato === "anonimizado";

    const tdNome = document.createElement("td");
    tdNome.textContent = d.nome;

    const tdTipo = document.createElement("td");
    tdTipo.appendChild(criarBadge(d.tipoSanguineo, "neutro"));

    const tdCpf = document.createElement("td");
    tdCpf.className = "codigo-mono";
    tdCpf.textContent = d.cpfMascarado;

    const tdContato = document.createElement("td");
    tdContato.textContent = d.contato;

    const tdTermo = document.createElement("td");
    tdTermo.textContent = `v${d.versaoTermo} · ${formatarDataBr(d.consentimentoEm)}`;

    const tdAcoes = document.createElement("td");
    tdAcoes.className = "col-acoes";
    const grupo = document.createElement("div");
    grupo.className = "acoes-celula";

    if (!anonimizado) {
      const btnColeta = document.createElement("button");
      btnColeta.type = "button";
      btnColeta.className = "btn btn-secundario btn-sm";
      btnColeta.textContent = "Nova coleta";
      btnColeta.addEventListener("click", () => {
        acoes.aoSelecionarParaColeta(d);
      });
      grupo.appendChild(btnColeta);
    }

    if (acoes.podeEditarLgpd) {
      if (!anonimizado) {
        const btnEditar = document.createElement("button");
        btnEditar.type = "button";
        btnEditar.className = "btn btn-secundario btn-sm";
        btnEditar.textContent = "Editar";
        btnEditar.addEventListener("click", () => {
          acoes.aoEditar(d);
        });
        grupo.appendChild(btnEditar);
      }

      const btnExportar = document.createElement("button");
      btnExportar.type = "button";
      btnExportar.className = "btn btn-secundario btn-sm";
      btnExportar.textContent = "Exportar LGPD";
      btnExportar.addEventListener("click", () => {
        void acoes.aoExportar(d);
      });
      grupo.appendChild(btnExportar);

      if (!anonimizado) {
        const btnAnon = document.createElement("button");
        btnAnon.type = "button";
        btnAnon.className = "btn btn-perigo-suave btn-sm";
        btnAnon.textContent = "Anonimizar";
        btnAnon.addEventListener("click", () => {
          void acoes.aoAnonimizar(d);
        });
        grupo.appendChild(btnAnon);
      } else {
        grupo.appendChild(criarBadge("Anonimizado", "neutro"));
      }
    } else if (anonimizado) {
      grupo.appendChild(criarBadge("Anonimizado", "neutro"));
    }

    tdAcoes.appendChild(grupo);
    tr.append(tdNome, tdTipo, tdCpf, tdContato, tdTermo, tdAcoes);
    tbody.appendChild(tr);
  }
}

export function renderizarBolsas(
  tbody: HTMLElement,
  bolsas: readonly BolsaDTO[],
  podeBaixar: boolean,
  aoIrParaSaida: (bolsa: BolsaDTO) => void,
): void {
  tbody.replaceChildren();

  if (bolsas.length === 0) {
    tbody.appendChild(criarLinhaVazia(7, "Nenhuma bolsa encontrada para os filtros selecionados."));
    return;
  }

  for (const b of bolsas) {
    const tr = document.createElement("tr");

    const tdCod = document.createElement("td");
    tdCod.className = "codigo-mono";
    tdCod.textContent = formatarCodigoBolsa(b.id);

    const tdTipo = document.createElement("td");
    tdTipo.appendChild(criarBadge(b.tipo, "neutro"));

    const tdVol = document.createElement("td");
    tdVol.textContent = `${String(b.volumeMl)} mL`;

    const tdStatus = document.createElement("td");
    if (b.status === "disponivel" && b.vencida) {
      tdStatus.appendChild(criarBadge("Vencida (descartar)", "critico"));
    } else if (b.status === "disponivel" && b.proximaVencimento) {
      tdStatus.appendChild(criarBadge(`Vence em ${String(b.diasParaVencer)}d`, "atencao"));
    } else if (b.status === "disponivel") {
      tdStatus.appendChild(criarBadge(ROTULOS_STATUS[b.status], "disponivel"));
    } else if (b.status === "utilizada") {
      tdStatus.appendChild(criarBadge(ROTULOS_STATUS[b.status], "info"));
    } else {
      tdStatus.appendChild(criarBadge(ROTULOS_STATUS[b.status], "critico"));
    }

    const tdColeta = document.createElement("td");
    tdColeta.textContent = formatarDataBr(b.dataColeta);

    const tdVal = document.createElement("td");
    tdVal.textContent = formatarDataBr(b.validade);

    const tdAcao = document.createElement("td");
    tdAcao.className = "col-acoes";
    if (b.status === "disponivel" && podeBaixar) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = b.vencida ? "btn btn-perigo-suave btn-sm" : "btn btn-secundario btn-sm";
      btn.textContent = b.vencida ? "Descartar vencida" : "Dar baixa";
      btn.addEventListener("click", () => {
        aoIrParaSaida(b);
      });
      tdAcao.appendChild(btn);
    } else {
      tdAcao.textContent = b.motivoBaixa ? ROTULOS_MOTIVO[b.motivoBaixa] : "—";
    }

    tr.append(tdCod, tdTipo, tdVol, tdStatus, tdColeta, tdVal, tdAcao);
    tbody.appendChild(tr);
  }
}

export function renderizarTabelaSaida(
  tbody: HTMLElement,
  bolsasDisponiveis: readonly BolsaDTO[],
  motivo: MotivoBaixa,
  selecionadas: ReadonlySet<number>,
  podeBaixar: boolean,
  aoAlternarSelecao: (bolsaId: number, marcada: boolean) => void,
): void {
  tbody.replaceChildren();

  if (bolsasDisponiveis.length === 0) {
    tbody.appendChild(criarLinhaVazia(6, "Nenhuma bolsa disponível para este filtro."));
    return;
  }

  for (const b of bolsasDisponiveis) {
    const bloqueadaCirurgia = motivo === "cirurgia" && b.vencida;
    const marcada = selecionadas.has(b.id);
    const tr = document.createElement("tr");
    if (marcada) tr.classList.add("linha-selecionada");

    const tdSel = document.createElement("td");
    const checkbox = document.createElement("input");
    checkbox.type = "checkbox";
    checkbox.checked = marcada;
    checkbox.disabled = !podeBaixar || bloqueadaCirurgia;
    checkbox.setAttribute(
      "aria-label",
      `Selecionar bolsa ${formatarCodigoBolsa(b.id)} (${b.tipo})`,
    );
    checkbox.addEventListener("change", () => {
      aoAlternarSelecao(b.id, checkbox.checked);
    });
    tdSel.appendChild(checkbox);

    const tdCod = document.createElement("td");
    tdCod.className = "codigo-mono";
    tdCod.textContent = formatarCodigoBolsa(b.id);

    const tdTipo = document.createElement("td");
    tdTipo.textContent = b.tipo;

    const tdVol = document.createElement("td");
    tdVol.textContent = `${String(b.volumeMl)} mL`;

    const tdVal = document.createElement("td");
    tdVal.textContent = formatarDataBr(b.validade);

    const tdSit = document.createElement("td");
    if (b.vencida) {
      tdSit.appendChild(
        criarBadge(
          motivo === "cirurgia" ? "Vencida (bloqueada p/ cirurgia)" : "Vencida (apta p/ descarte)",
          "critico",
        ),
      );
    } else if (b.proximaVencimento) {
      tdSit.appendChild(criarBadge(`Vence em ${String(b.diasParaVencer)}d`, "atencao"));
    } else {
      tdSit.appendChild(criarBadge("Disponível", "disponivel"));
    }

    tr.append(tdSel, tdCod, tdTipo, tdVol, tdVal, tdSit);
    tbody.appendChild(tr);
  }
}

const ROTULOS_PERFIL_BADGE: Record<PerfilFuncionario, string> = {
  admin: "Admin",
  coletor: "Coletor",
  estoquista: "Estoquista",
  gestor: "Gestor",
};

function formatarDataHoraBr(iso: string): string {
  const data = new Date(iso);
  if (Number.isNaN(data.getTime())) return iso;
  return data.toLocaleString("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function formatarValorMudanca(valor: unknown): string {
  if (valor === null || valor === undefined) return "—";
  if (typeof valor === "string" || typeof valor === "number" || typeof valor === "boolean") {
    return String(valor);
  }
  return JSON.stringify(valor);
}

export function formatarResumoMudancas(resumo: ResumoMudancasAuditoria | null | undefined): string {
  if (!resumo || resumo.camposAlterados.length === 0) return "—";
  return resumo.camposAlterados
    .map((campo) => {
      const temAntes =
        resumo.antes !== undefined && Object.prototype.hasOwnProperty.call(resumo.antes, campo);
      const temDepois =
        resumo.depois !== undefined && Object.prototype.hasOwnProperty.call(resumo.depois, campo);
      if (temAntes && temDepois) {
        return `${campo}: ${formatarValorMudanca(resumo.antes?.[campo])} → ${formatarValorMudanca(resumo.depois?.[campo])}`;
      }
      if (temDepois) {
        return `${campo}: ${formatarValorMudanca(resumo.depois?.[campo])}`;
      }
      return campo;
    })
    .join(" · ");
}

export function renderizarAuditoria(
  tbody: HTMLElement,
  registros: readonly RegistroAuditoriaDTO[],
): void {
  tbody.replaceChildren();
  if (registros.length === 0) {
    tbody.appendChild(criarLinhaVazia(8, "Nenhum evento de auditoria encontrado para o filtro."));
    return;
  }

  for (const r of registros) {
    const tr = document.createElement("tr");

    const tdId = document.createElement("td");
    tdId.className = "codigo-mono";
    tdId.textContent = `#${String(r.id)}`;

    const tdData = document.createElement("td");
    tdData.textContent = formatarDataHoraBr(r.criadoEm);

    const tdFunc = document.createElement("td");
    tdFunc.textContent =
      r.funcionarioNome ??
      (r.funcionarioId !== null ? `Funcionário #${String(r.funcionarioId)}` : "Sistema");

    const tdPerfil = document.createElement("td");
    tdPerfil.appendChild(
      criarBadge(
        r.funcionarioPerfil ? ROTULOS_PERFIL_BADGE[r.funcionarioPerfil] : "—",
        r.funcionarioPerfil === "admin"
          ? "info"
          : r.funcionarioPerfil === "gestor"
            ? "atencao"
            : "neutro",
      ),
    );

    const tdAcao = document.createElement("td");
    const varianteAcao =
      r.acao.includes("ANONIMIZACAO") || r.acao.includes("DESCARTE")
        ? "critico"
        : r.acao.includes("CADASTRO") || r.acao.includes("REGISTRO")
          ? "disponivel"
          : r.acao.includes("ATUALIZACAO") ||
              r.acao.includes("LIMITES") ||
              r.acao.includes("STATUS")
            ? "atencao"
            : "info";
    tdAcao.appendChild(criarBadge(r.acao, varianteAcao));

    const tdEntidade = document.createElement("td");
    tdEntidade.textContent = r.entidade;

    const tdRef = document.createElement("td");
    tdRef.className = "codigo-mono";
    tdRef.textContent = r.entidadeId !== null ? `#${String(r.entidadeId)}` : "—";

    const tdMudancas = document.createElement("td");
    tdMudancas.className = "texto-suave";
    tdMudancas.textContent = formatarResumoMudancas(r.resumoMudancas);

    tr.append(tdId, tdData, tdFunc, tdPerfil, tdAcao, tdEntidade, tdRef, tdMudancas);
    tbody.appendChild(tr);
  }
}

export function renderizarFuncionarios(
  tbody: HTMLElement,
  funcionarios: readonly FuncionarioPublicoDTO[],
  usuarioAtualId: number,
  aoEditar: (func: FuncionarioPublicoDTO) => void,
  aoAlternarAtivo: (func: FuncionarioPublicoDTO) => Promise<void>,
): void {
  tbody.replaceChildren();
  if (funcionarios.length === 0) {
    tbody.appendChild(criarLinhaVazia(8, "Nenhum funcionário cadastrado."));
    return;
  }

  for (const f of funcionarios) {
    const tr = document.createElement("tr");

    const tdId = document.createElement("td");
    tdId.textContent = `#${String(f.id)}`;

    const tdNome = document.createElement("td");
    tdNome.textContent = f.nome;

    const tdCpf = document.createElement("td");
    tdCpf.className = "codigo-mono";
    tdCpf.textContent = f.cpfMascarado;

    const contatoEhEmail = f.contato.includes("@");
    const tdEmail = document.createElement("td");
    tdEmail.textContent = f.email ?? (contatoEhEmail ? f.contato : "—");

    const tdTelefone = document.createElement("td");
    tdTelefone.textContent = contatoEhEmail ? "—" : f.contato;

    const tdPerfil = document.createElement("td");
    tdPerfil.appendChild(
      criarBadge(
        ROTULOS_PERFIL_BADGE[f.perfil],
        f.perfil === "admin" ? "info" : f.perfil === "gestor" ? "atencao" : "neutro",
      ),
    );

    const tdAtivo = document.createElement("td");
    tdAtivo.appendChild(
      criarBadge(f.ativo ? "Ativo" : "Inativo", f.ativo ? "disponivel" : "critico"),
    );

    const tdAcao = document.createElement("td");
    tdAcao.className = "col-acoes";
    const grupo = document.createElement("div");
    grupo.className = "acoes-celula acoes-celula-funcionarios";

    const btnEditar = document.createElement("button");
    btnEditar.type = "button";
    btnEditar.className = "btn btn-secundario btn-sm";
    btnEditar.textContent = "Editar";
    btnEditar.addEventListener("click", () => {
      aoEditar(f);
    });
    grupo.appendChild(btnEditar);

    if (f.id === usuarioAtualId) {
      grupo.appendChild(criarBadge("Sessão atual", "neutro"));
    } else {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = f.ativo ? "btn btn-perigo-suave btn-sm" : "btn btn-secundario btn-sm";
      btn.textContent = f.ativo ? "Desativar" : "Reativar";
      btn.addEventListener("click", () => {
        void aoAlternarAtivo(f);
      });
      grupo.appendChild(btn);
    }

    tdAcao.appendChild(grupo);
    tr.append(tdId, tdNome, tdCpf, tdEmail, tdTelefone, tdPerfil, tdAtivo, tdAcao);
    tbody.appendChild(tr);
  }
}
