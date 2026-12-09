/**
 * DONO: P4 (frontend, acessibilidade WCAG 2.2 AA).
 * Modal "Você está aí?" exibido antes de a sessão expirar por inatividade.
 *
 * - <dialog> nativo aberto com showModal(): conteúdo de fundo fica inerte; reforçado por
 *   role="dialog", aria-modal="true", aria-labelledby/aria-describedby e trap de foco explícito.
 * - Foco inicial no botão principal ("Continuar"); Esc e clique no backdrop NÃO fecham o modal:
 *   só ação explícita (Continuar ou Sair agora).
 * - Contagem visível a cada segundo (role="timer", sem anunciar cada tique) e anúncios
 *   pontuais em região aria-live (30 s, 10 s e 5 s) para leitores de tela.
 */

export interface OpcoesModalInatividade {
  duracaoTotalMs: number;
  aoContinuar: () => void;
  aoSair: () => void;
}

export interface ModalInatividade {
  readonly aberto: boolean;
  abrir(restanteMs: number): void;
  atualizar(restanteMs: number): void;
  fechar(restaurarFoco?: boolean): void;
  definirOcupado(ocupado: boolean): void;
  mostrarErro(mensagem: string): void;
  destruir(): void;
}

const MARCOS_ANUNCIO_SEGUNDOS = [30, 10, 5] as const;
const SELETOR_FOCAVEIS =
  'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

function criarElemento<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  atributos: Record<string, string> = {},
  texto?: string,
): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  for (const [nome, valor] of Object.entries(atributos)) el.setAttribute(nome, valor);
  if (texto !== undefined) el.textContent = texto;
  return el;
}

function paraSegundos(restanteMs: number): number {
  return Math.max(0, Math.ceil(restanteMs / 1000));
}

export function criarModalInatividade(opcoes: OpcoesModalInatividade): ModalInatividade {
  const dialog = criarElemento("dialog", {
    id: "modal-inatividade",
    class: "modal-confirmacao modal-inatividade",
    role: "dialog",
    "aria-modal": "true",
    "aria-labelledby": "inatividade-titulo",
    "aria-describedby": "inatividade-descricao",
  });

  const titulo = criarElemento(
    "h2",
    { id: "inatividade-titulo", class: "modal-titulo" },
    "Você está aí?",
  );

  const segundosTexto = criarElemento("span", { id: "inatividade-segundos" }, "60");
  const descricao = criarElemento("p", { id: "inatividade-descricao", class: "modal-descricao" });
  const destaque = criarElemento("strong", { role: "timer", "aria-atomic": "true" });
  destaque.append(segundosTexto, "s");
  descricao.append("Sua sessão expirará em ", destaque, " por inatividade.");

  // Cronômetro visual (decorativo: a informação textual está na descrição).
  const cronometro = criarElemento("div", {
    class: "inatividade-cronometro",
    "aria-hidden": "true",
  });
  const cronometroValor = criarElemento("span", { class: "inatividade-cronometro-valor" }, "60");
  const cronometroUnidade = criarElemento(
    "span",
    { class: "inatividade-cronometro-unidade" },
    "segundos",
  );
  const barra = criarElemento("div", { class: "inatividade-barra" });
  const barraPreenchimento = criarElemento("div", { class: "inatividade-barra-preenchimento" });
  barra.append(barraPreenchimento);
  cronometro.append(cronometroValor, cronometroUnidade, barra);

  const ajuda = criarElemento(
    "p",
    { class: "inatividade-ajuda" },
    "Por segurança dos dados de doadores, sessões sem atividade são encerradas automaticamente.",
  );

  const erro = criarElemento("p", { class: "inatividade-erro", role: "alert" });
  erro.hidden = true;

  const anuncio = criarElemento("p", {
    class: "sr-only",
    "aria-live": "assertive",
    "aria-atomic": "true",
  });

  const acoes = criarElemento("div", { class: "modal-acoes" });
  const btnSair = criarElemento(
    "button",
    { type: "button", class: "btn btn-secundario", id: "inatividade-btn-sair" },
    "Sair agora",
  );
  const btnContinuar = criarElemento(
    "button",
    { type: "button", class: "btn btn-primario", id: "inatividade-btn-continuar" },
    "Continuar",
  );
  acoes.append(btnSair, btnContinuar);

  dialog.append(titulo, descricao, cronometro, ajuda, erro, acoes, anuncio);
  document.body.append(dialog);

  let deveEstarAberto = false;
  let focoAnterior: HTMLElement | null = null;
  const marcosAnunciados = new Set<number>();

  const anunciar = (mensagem: string): void => {
    anuncio.textContent = "";
    window.setTimeout(() => {
      anuncio.textContent = mensagem;
    }, 40);
  };

  const renderizar = (restanteMs: number): void => {
    const segundos = paraSegundos(restanteMs);
    const texto = String(segundos);
    if (segundosTexto.textContent !== texto) segundosTexto.textContent = texto;
    cronometroValor.textContent = texto;
    cronometroUnidade.textContent = segundos === 1 ? "segundo" : "segundos";
    const fracao = Math.min(1, Math.max(0, restanteMs / opcoes.duracaoTotalMs));
    barraPreenchimento.style.transform = `scaleX(${fracao.toFixed(3)})`;
    dialog.classList.toggle("inatividade-critico", segundos <= 10);

    // Um único anúncio por marco atingido (se vários forem pulados, anuncia só uma vez).
    const pendentes = MARCOS_ANUNCIO_SEGUNDOS.filter(
      (marco) => segundos > 0 && segundos <= marco && !marcosAnunciados.has(marco),
    );
    if (pendentes.length > 0) {
      for (const marco of pendentes) marcosAnunciados.add(marco);
      anunciar(`Sua sessão expirará em ${String(segundos)} segundos por inatividade.`);
    }
  };

  const focaveis = (): HTMLElement[] =>
    Array.from(dialog.querySelectorAll<HTMLElement>(SELETOR_FOCAVEIS)).filter(
      (el) => !el.hasAttribute("hidden"),
    );

  // Trap de foco explícito (reforça o comportamento inerte do showModal).
  dialog.addEventListener("keydown", (ev) => {
    if (ev.key !== "Tab") return;
    const lista = focaveis();
    if (lista.length === 0) {
      ev.preventDefault();
      return;
    }
    const primeiro = lista[0];
    const ultimo = lista[lista.length - 1];
    const ativo = document.activeElement;
    if (ev.shiftKey && (ativo === primeiro || !dialog.contains(ativo))) {
      ev.preventDefault();
      ultimo?.focus();
    } else if (!ev.shiftKey && (ativo === ultimo || !dialog.contains(ativo))) {
      ev.preventDefault();
      primeiro?.focus();
    }
  });

  // Esc não fecha: exige ação explícita.
  dialog.addEventListener("cancel", (ev) => {
    ev.preventDefault();
  });

  // Se o navegador forçar o fechamento (ex.: Esc repetido), reabre enquanto a decisão estiver pendente.
  dialog.addEventListener("close", () => {
    if (deveEstarAberto && dialog.isConnected) {
      dialog.showModal();
      btnContinuar.focus();
    }
  });

  btnContinuar.addEventListener("click", () => {
    opcoes.aoContinuar();
  });
  btnSair.addEventListener("click", () => {
    opcoes.aoSair();
  });

  return {
    get aberto() {
      return deveEstarAberto;
    },

    abrir(restanteMs: number): void {
      if (deveEstarAberto) {
        renderizar(restanteMs);
        return;
      }
      focoAnterior =
        document.activeElement instanceof HTMLElement && !dialog.contains(document.activeElement)
          ? document.activeElement
          : null;
      marcosAnunciados.clear();
      // Marcos acima do tempo inicial não devem ser anunciados.
      const segundosIniciais = paraSegundos(restanteMs);
      for (const marco of MARCOS_ANUNCIO_SEGUNDOS) {
        if (marco >= segundosIniciais) marcosAnunciados.add(marco);
      }
      erro.hidden = true;
      erro.textContent = "";
      deveEstarAberto = true;
      renderizar(restanteMs);
      if (!dialog.open) dialog.showModal();
      btnContinuar.focus();
    },

    atualizar(restanteMs: number): void {
      if (deveEstarAberto) renderizar(restanteMs);
    },

    fechar(restaurarFoco = true): void {
      deveEstarAberto = false;
      if (dialog.open) dialog.close();
      if (restaurarFoco && focoAnterior?.isConnected) focoAnterior.focus();
      focoAnterior = null;
    },

    definirOcupado(ocupado: boolean): void {
      btnContinuar.disabled = ocupado;
      btnSair.disabled = ocupado;
      btnContinuar.textContent = ocupado ? "Renovando…" : "Continuar";
      dialog.setAttribute("aria-busy", String(ocupado));
      if (!ocupado && deveEstarAberto) btnContinuar.focus();
    },

    mostrarErro(mensagem: string): void {
      erro.textContent = mensagem;
      erro.hidden = false;
    },

    destruir(): void {
      deveEstarAberto = false;
      if (dialog.open) dialog.close();
      dialog.remove();
    },
  };
}
