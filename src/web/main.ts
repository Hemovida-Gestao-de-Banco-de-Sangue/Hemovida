/**
 * DONO: P4 (frontend).
 * Controlador principal do painel operacional Hemovida (TypeScript puro, sem frameworks).
 * Implementa guarda de sessão, RBAC na interface (admin, coletor, estoquista, gestor),
 * polling de estoque (RF03), consultas e cadastros separados (RF01, RF02, RF04),
 * auditoria de logs, gestão de funcionários e limites configuráveis de estoque.
 */
import { adicionarDiasIso, formatarDataIso } from "../domain/validadores.ts";
import {
  LIMITES_ESTOQUE_PADRAO,
  TIPOS_SANGUINEOS,
  VERSAO_TERMO_LGPD_ATUAL,
  type BolsaDTO,
  type DoadorPublicoDTO,
  type EstoqueResponseDTO,
  type FuncionarioPublicoDTO,
  type LimitesEstoqueDTO,
  type MotivoBaixa,
  type PerfilFuncionario,
  type RegistroAuditoriaDTO,
  type TipoSanguineo,
  type UsuarioSessaoDTO,
} from "../shared/tipos.ts";
import {
  anunciarStatus,
  confirmarEmModal,
  exibirAlertaBanner,
  exibirErroCampo,
  exibirToast,
  focarPrimeiroErro,
  formatarContatoInput,
  formatarCpfInput,
  formatarTelefoneInput,
  limparErrosFormulario,
  ocultarAlertaBanner,
  validarContato,
  validarCpf,
  validarTelefone,
  vincularLimpezaErroAoEditar,
} from "./a11y/index.ts";
import { api, ErroHttp } from "./api-client.ts";
import {
  iniciarControleSessao,
  ROTA_LOGIN,
  type ControleSessao,
} from "./sessao/controle-sessao.ts";
import {
  formatarCodigoBolsa,
  formatarDataBr,
  gerarNotificacoesEstoque,
  inicializarBotaoTema,
  ITENS_POR_PAGINA,
  paginarLista,
  renderizarAuditoria,
  renderizarBolsas,
  renderizarDoadores,
  renderizarEstoque,
  renderizarFuncionarios,
  renderizarMovimentacoes,
  renderizarPaginacao,
  renderizarPainelAlertas,
  renderizarTabelaSaida,
  ROTULOS_MOTIVO,
  type NotificacaoOperacional,
  type TipoNotificacao,
} from "./ui/index.ts";
import {
  compararTexto,
  criarOrdenacaoTabela,
  type ControleOrdenacao,
} from "./ui/ordenacao-tabela.ts";

type ViewId =
  | "visao-geral"
  | "doadores"
  | "bolsas"
  | "saida"
  | "cadastrar-doador"
  | "cadastrar-bolsa"
  | "auditoria"
  | "funcionarios"
  | "limites";

type FiltroStatusBolsa =
  "todas" | "disponivel" | "proxima" | "vencida" | "utilizada" | "descartada";

const TODAS_VIEWS: readonly ViewId[] = [
  "visao-geral",
  "doadores",
  "bolsas",
  "saida",
  "cadastrar-doador",
  "cadastrar-bolsa",
  "auditoria",
  "funcionarios",
  "limites",
];

const INTERVALO_POLLING_MS = 15_000;

const ROTULOS_VIEW: Record<ViewId, string> = {
  "visao-geral": "Visão geral",
  doadores: "Doadores",
  bolsas: "Estoque de bolsas",
  saida: "Saída de bolsas",
  "cadastrar-doador": "Cadastrar doador",
  "cadastrar-bolsa": "Cadastrar bolsa",
  auditoria: "Auditoria",
  funcionarios: "Funcionários",
  limites: "Limites de estoque",
};

const ROTULOS_PERFIL: Record<PerfilFuncionario, string> = {
  admin: "Administrador(a)",
  coletor: "Coletor(a)",
  estoquista: "Estoquista",
  gestor: "Gestor(a) · Auditoria",
};

const CHAVE_ALERTAS_LIDOS = "hemovida_alertas_lidos";
const CHAVE_NOTIF_ADIADAS = "hemovida_notif_adiadas";
const CHAVE_NOTIF_DISPENSADAS = "hemovida_notif_dispensadas";

type MapaAdiadas = Partial<Record<TipoNotificacao, number>>;
type MapaDispensadas = Partial<Record<TipoNotificacao, string>>;

interface EstadoApp {
  usuario: UsuarioSessaoDTO | null;
  viewAtual: ViewId;
  estoque: EstoqueResponseDTO | null;
  limites: LimitesEstoqueDTO;
  doadores: DoadorPublicoDTO[];
  bolsas: BolsaDTO[];
  auditoria: RegistroAuditoriaDTO[];
  funcionarios: FuncionarioPublicoDTO[];
  buscaDoadores: string;
  filtroDoadoresTipo: TipoSanguineo | "";
  paginaDoadores: number;
  buscaBolsas: string;
  filtroStatusBolsa: FiltroStatusBolsa;
  filtroTipoBolsa: TipoSanguineo | "";
  paginaBolsas: number;
  buscaAuditoria: string;
  filtroAuditoriaEntidade: string;
  paginaAuditoria: number;
  paginaFuncionarios: number;
  saidaMotivo: MotivoBaixa;
  saidaFiltroTipo: TipoSanguineo | "";
  saidaSelecionadas: Set<number>;
  paginaSaida: number;
  pollingId: number | null;
  assinaturaAlertasAtual: string;
  alertasLidosAssinatura: string;
}

function lerAlertasLidos(): string {
  try {
    return sessionStorage.getItem(CHAVE_ALERTAS_LIDOS) ?? "";
  } catch {
    return "";
  }
}

function salvarAlertasLidos(assinatura: string): void {
  try {
    sessionStorage.setItem(CHAVE_ALERTAS_LIDOS, assinatura);
  } catch {
    // Ignora caso sessionStorage não esteja disponível.
  }
}

function lerObjetoStorage(chave: string): Record<string, unknown> {
  try {
    const bruto = localStorage.getItem(chave);
    if (!bruto) return {};
    const parsed: unknown = JSON.parse(bruto);
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
      return parsed as Record<string, unknown>;
    }
  } catch {
    // Ignora valor corrompido.
  }
  return {};
}

function lerMapaAdiadas(): MapaAdiadas {
  const bruto = lerObjetoStorage(CHAVE_NOTIF_ADIADAS);
  const mapa: MapaAdiadas = {};
  for (const chave of ["critico", "vencida", "proxima"] as const) {
    const val = bruto[chave];
    if (typeof val === "number") mapa[chave] = val;
  }
  return mapa;
}

function lerMapaDispensadas(): MapaDispensadas {
  const bruto = lerObjetoStorage(CHAVE_NOTIF_DISPENSADAS);
  const mapa: MapaDispensadas = {};
  for (const chave of ["critico", "vencida", "proxima"] as const) {
    const val = bruto[chave];
    if (typeof val === "string") mapa[chave] = val;
  }
  return mapa;
}

function salvarMapaJson(chave: string, valor: unknown): void {
  try {
    localStorage.setItem(chave, JSON.stringify(valor));
  } catch {
    // Ignora caso localStorage não esteja disponível.
  }
}

function filtrarNotificacoesAtivas(todas: readonly NotificacaoOperacional[]): {
  visiveis: NotificacaoOperacional[];
  adiadas: number;
  dispensadas: number;
} {
  const agoraMs = Date.now();
  const mapaAdiadas = lerMapaAdiadas();
  const mapaDispensadas = lerMapaDispensadas();

  let adiadasAlterou = false;
  let adiadas = 0;
  let dispensadas = 0;
  const visiveis: NotificacaoOperacional[] = [];

  for (const notif of todas) {
    if (mapaDispensadas[notif.tipo] === notif.assinatura) {
      dispensadas += 1;
      continue;
    }
    const ateMs = mapaAdiadas[notif.tipo];
    if (typeof ateMs === "number") {
      if (ateMs > agoraMs) {
        adiadas += 1;
        continue;
      }
      Reflect.deleteProperty(mapaAdiadas, notif.tipo);
      adiadasAlterou = true;
    }
    visiveis.push(notif);
  }

  if (adiadasAlterou) {
    salvarMapaJson(CHAVE_NOTIF_ADIADAS, mapaAdiadas);
  }

  return { visiveis, adiadas, dispensadas };
}

const estado: EstadoApp = {
  usuario: null,
  viewAtual: "visao-geral",
  estoque: null,
  limites: {
    ...LIMITES_ESTOQUE_PADRAO,
    minimosPorTipo: { ...LIMITES_ESTOQUE_PADRAO.minimosPorTipo },
  },
  doadores: [],
  bolsas: [],
  auditoria: [],
  funcionarios: [],
  buscaDoadores: "",
  filtroDoadoresTipo: "",
  paginaDoadores: 1,
  buscaBolsas: "",
  filtroStatusBolsa: "todas",
  filtroTipoBolsa: "",
  paginaBolsas: 1,
  buscaAuditoria: "",
  filtroAuditoriaEntidade: "",
  paginaAuditoria: 1,
  paginaFuncionarios: 1,
  saidaMotivo: "cirurgia",
  saidaFiltroTipo: "",
  saidaSelecionadas: new Set<number>(),
  paginaSaida: 1,
  pollingId: null,
  assinaturaAlertasAtual: "",
  alertasLidosAssinatura: lerAlertasLidos(),
};

function podeVerOperacao(perfil: PerfilFuncionario): boolean {
  return perfil !== "gestor";
}

function podeGerenciarDoadores(perfil: PerfilFuncionario): boolean {
  return perfil === "admin" || perfil === "coletor";
}

function podeRegistrarBolsas(perfil: PerfilFuncionario): boolean {
  return perfil === "admin" || perfil === "coletor";
}

function podeBaixarBolsas(perfil: PerfilFuncionario): boolean {
  return perfil === "admin" || perfil === "estoquista";
}

function podeAuditar(perfil: PerfilFuncionario): boolean {
  return perfil === "admin" || perfil === "gestor";
}

function ehAdmin(perfil: PerfilFuncionario): boolean {
  return perfil === "admin";
}

function viewPermitidaParaPerfil(view: ViewId, perfil: PerfilFuncionario): boolean {
  if (perfil === "gestor") return view === "auditoria";
  if (view === "auditoria") return podeAuditar(perfil);
  if (view === "funcionarios" || view === "limites") return ehAdmin(perfil);
  if (view === "cadastrar-doador") return podeGerenciarDoadores(perfil);
  if (view === "cadastrar-bolsa") return podeRegistrarBolsas(perfil);
  return true;
}

function obterSaudacao(nome: string): string {
  const hora = new Date().getHours();
  const prefixo = hora < 12 ? "Bom dia" : hora < 18 ? "Boa tarde" : "Boa noite";
  const partes = nome.trim().split(/\s+/).filter(Boolean);
  const primeiro = partes[0] ?? nome;
  const ehTitulo = /^(dr|dra|sr|sra)\.?$/i.test(primeiro);
  const exibicao = ehTitulo && partes[1] ? `${primeiro} ${partes[1]}` : primeiro;
  const limpo = exibicao.replace(/\.+$/, "");
  return `${prefixo}, ${limpo}.`;
}

function formatarHoraAtual(iso: string): string {
  const data = new Date(iso);
  if (Number.isNaN(data.getTime())) return iso;
  return data.toLocaleTimeString("pt-BR", {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
}

function formatarDataExtenso(): string {
  return new Date().toLocaleDateString("pt-BR", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

function baixarArquivoJson(nomeArquivo: string, conteudo: unknown): void {
  const blob = new Blob([JSON.stringify(conteudo, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = nomeArquivo;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

function fecharPopoverAlertas(restaurarFoco = false): void {
  const popover = document.getElementById("popover-alertas");
  const btn = document.getElementById("btn-alertas");
  if (popover && !popover.hidden) {
    popover.hidden = true;
  }
  btn?.setAttribute("aria-expanded", "false");
  if (restaurarFoco && btn instanceof HTMLElement) {
    btn.focus();
  }
}

function fecharSidebarMobile(): void {
  const sidebar = document.getElementById("sidebar");
  const backdrop = document.getElementById("sidebar-backdrop");
  const btnMenu = document.getElementById("btn-menu-mobile");
  sidebar?.classList.remove("aberta");
  if (backdrop) backdrop.hidden = true;
  btnMenu?.setAttribute("aria-expanded", "false");
}

function navegarPara(view: ViewId, focarConteudo = false, rolarParaTopo = true): void {
  const perfil = estado.usuario?.perfil;
  const viewEfetiva: ViewId =
    perfil && !viewPermitidaParaPerfil(view, perfil)
      ? perfil === "gestor"
        ? "auditoria"
        : "visao-geral"
      : view;

  estado.viewAtual = viewEfetiva;

  for (const id of TODAS_VIEWS) {
    const secao = document.getElementById(`view-${id}`);
    if (secao) secao.hidden = id !== viewEfetiva;
  }

  document.querySelectorAll<HTMLButtonElement>(".sidebar-nav button[data-view]").forEach((btn) => {
    const ativo = btn.dataset["view"] === viewEfetiva;
    btn.classList.toggle("ativo", ativo);
    if (ativo) {
      btn.setAttribute("aria-current", "page");
    } else {
      btn.removeAttribute("aria-current");
    }
  });

  const breadcrumb = document.getElementById("breadcrumb-atual");
  if (breadcrumb) breadcrumb.textContent = ROTULOS_VIEW[viewEfetiva];
  document.title = `${ROTULOS_VIEW[viewEfetiva]} — Hemovida`;

  if (window.location.hash !== `#${viewEfetiva}`) {
    window.history.replaceState(null, "", `#${viewEfetiva}`);
  }

  fecharSidebarMobile();
  fecharPopoverAlertas(false);

  if (rolarParaTopo) {
    window.scrollTo({ top: 0, left: 0, behavior: "instant" });
  }

  if (focarConteudo) {
    const main = document.getElementById("conteudo-principal");
    main?.focus({ preventScroll: true });
  }
}

function aplicarLimitesNosFormularios(): void {
  const lim = estado.limites;
  const inputVol = document.getElementById("bolsa-volume");
  if (inputVol instanceof HTMLInputElement) {
    inputVol.min = String(lim.volumeMinimoMl);
    inputVol.max = String(lim.volumeMaximoMl);
  }
  const rotuloPrazo = document.getElementById("rotulo-prazo-padrao");
  if (rotuloPrazo) {
    rotuloPrazo.textContent = `Validade padrão: +${String(lim.prazoValidadeDias)} dias da coleta`;
  }
  const itemVol = document.getElementById("item-limite-volume-bolsa");
  if (itemVol) {
    itemVol.textContent = `Valide o volume coletado (${String(lim.volumeMinimoMl)} a ${String(lim.volumeMaximoMl)} mL).`;
  }
  const notaRef = document.getElementById("nota-referencia-limites");
  if (notaRef) {
    notaRef.textContent = `Volume permitido: ${String(lim.volumeMinimoMl)}–${String(lim.volumeMaximoMl)} mL · Alerta de vencimento: ${String(lim.diasAlertaVencimento)} dias. Status de estoque não substitui testes de compatibilidade.`;
  }

  const inputMin = document.getElementById("limite-volume-min");
  const inputMax = document.getElementById("limite-volume-max");
  const inputVal = document.getElementById("limite-validade-dias");
  const inputAlerta = document.getElementById("limite-alerta-dias");
  if (inputMin instanceof HTMLInputElement) inputMin.value = String(lim.volumeMinimoMl);
  if (inputMax instanceof HTMLInputElement) inputMax.value = String(lim.volumeMaximoMl);
  if (inputVal instanceof HTMLInputElement) inputVal.value = String(lim.prazoValidadeDias);
  if (inputAlerta instanceof HTMLInputElement) inputAlerta.value = String(lim.diasAlertaVencimento);

  for (const tipo of TIPOS_SANGUINEOS) {
    const inputTipo = document.getElementById(`limite-tipo-${tipo}`);
    if (inputTipo instanceof HTMLInputElement) {
      inputTipo.value = String(lim.minimosPorTipo[tipo]);
    }
  }

  const atualizadoEl = document.getElementById("limites-atualizado-em");
  if (atualizadoEl) {
    atualizadoEl.textContent = lim.atualizadoEm
      ? `Última atualização: ${formatarDataBr(lim.atualizadoEm)}`
      : "Valores padrão ativos";
  }
}

function construirInputsMinimosTipo(): void {
  const container = document.getElementById("grid-inputs-minimos");
  if (!container) return;
  container.replaceChildren();

  for (const tipo of TIPOS_SANGUINEOS) {
    const campo = document.createElement("div");
    campo.className = "campo";

    const label = document.createElement("label");
    label.htmlFor = `limite-tipo-${tipo}`;
    label.textContent = `Mínimo ${tipo} (bolsas)`;

    const input = document.createElement("input");
    input.id = `limite-tipo-${tipo}`;
    input.type = "number";
    input.min = "1";
    input.max = "500";
    input.required = true;
    input.value = String(estado.limites.minimosPorTipo[tipo]);

    campo.append(label, input);
    container.appendChild(campo);
  }
}

function atualizarKpis(): void {
  const est = estado.estoque;
  if (!est) return;

  const setText = (id: string, texto: string) => {
    const el = document.getElementById(id);
    if (el) el.textContent = texto;
  };

  const totalProximas = est.itens.reduce((acc, i) => acc + i.proximasVencimento, 0);
  const totalAtencaoValidade = totalProximas + est.vencidasDisponiveis;
  const totalBaixas = est.totalUtilizadas + est.totalDescartadas;

  setText("kpi-disponiveis", String(est.totalBolsasDisponiveis));
  setText("kpi-volume", `${String(est.volumeTotalMl)} mL válidos em 8 tipagens`);

  setText("kpi-coletas-hoje", String(est.doacoesHoje));
  setText(
    "kpi-coletas-detalhe",
    est.doacoesHoje === 1
      ? "1 coleta registrada hoje"
      : `${String(est.doacoesHoje)} coletas na data atual`,
  );

  setText("kpi-vencimento", String(totalAtencaoValidade));
  setText(
    "kpi-vencimento-detalhe",
    `${String(totalProximas)} próx. vencimento · ${String(est.vencidasDisponiveis)} vencida(s)`,
  );

  setText("kpi-baixas", String(totalBaixas));
  setText(
    "kpi-baixas-detalhe",
    `${String(est.totalUtilizadas)} cirurgia · ${String(est.totalDescartadas)} descarte`,
  );

  setText("ultima-atualizacao", `Atualizado às ${formatarHoraAtual(est.atualizadoEm)} (auto 15s)`);
}

function atualizarPainelVisaoGeral(): void {
  const est = estado.estoque;
  if (!est) return;

  if (est.limites) {
    estado.limites = est.limites;
    aplicarLimitesNosFormularios();
  }

  atualizarKpis();

  const gridEstoque = document.getElementById("grid-estoque");
  if (gridEstoque) {
    renderizarEstoque(gridEstoque, est, (tipo) => {
      estado.filtroTipoBolsa = tipo;
      estado.filtroStatusBolsa = "disponivel";
      estado.paginaBolsas = 1;
      atualizarBotoesFiltroBolsas();
      atualizarTabelaBolsas();
      navegarPara("bolsas", true, true);
    });
  }

  const lidarCliqueAlerta = (notif: NotificacaoOperacional) => {
    fecharPopoverAlertas(false);
    const alerta = document.getElementById("alerta-global");

    if (notif.tipo === "vencida") {
      estado.saidaMotivo = "descarte_vencimento";
      estado.saidaFiltroTipo = "";
      estado.paginaSaida = 1;
      const selectMotivo = document.getElementById("saida-motivo");
      if (selectMotivo instanceof HTMLSelectElement) {
        selectMotivo.value = "descarte_vencimento";
      }
      const selectTipo = document.getElementById("saida-filtro-tipo");
      if (selectTipo instanceof HTMLSelectElement) {
        selectTipo.value = "";
      }
      estado.saidaSelecionadas.clear();
      if (estado.usuario && podeBaixarBolsas(estado.usuario.perfil)) {
        for (const b of estado.bolsas) {
          if (b.status === "disponivel" && b.vencida) {
            estado.saidaSelecionadas.add(b.id);
          }
        }
      }
      atualizarSecaoSaida();
      navegarPara("saida", true, false);
      exibirAlertaBanner(
        alerta,
        "aviso",
        "Bolsas vencidas selecionadas para descarte técnico por vencimento.",
      );
      document.getElementById("titulo-selecionar-bolsas")?.scrollIntoView({ behavior: "smooth" });
      return;
    }

    if (notif.tipo === "proxima") {
      estado.filtroStatusBolsa = "proxima";
      estado.filtroTipoBolsa = "";
      estado.paginaBolsas = 1;
      atualizarBotoesFiltroBolsas();
      atualizarTabelaBolsas();
      navegarPara("bolsas", true, false);
      exibirAlertaBanner(
        alerta,
        "aviso",
        `Filtro aplicado: bolsas próximas do vencimento (próximos ${String(estado.limites.diasAlertaVencimento)} dias).`,
      );
      document.getElementById("titulo-lista-bolsas")?.scrollIntoView({ behavior: "smooth" });
      return;
    }

    const primeiroCritico = est.itens.find((i) => i.nivelCritico);
    estado.filtroStatusBolsa = "disponivel";
    estado.filtroTipoBolsa = primeiroCritico ? primeiroCritico.tipo : "";
    estado.paginaBolsas = 1;
    atualizarBotoesFiltroBolsas();
    atualizarTabelaBolsas();
    navegarPara("bolsas", true, true);
    exibirAlertaBanner(alerta, "info", `${notif.titulo}: ${notif.descricao}`);
  };

  const todasNotifs = gerarNotificacoesEstoque(est);
  const { visiveis, adiadas, dispensadas } = filtrarNotificacoesAtivas(todasNotifs);
  const qtdAlertas = visiveis.length;

  const popoverLista = document.getElementById("popover-alertas-lista");
  if (popoverLista) {
    renderizarPainelAlertas(
      popoverLista,
      visiveis,
      { adiadas, dispensadas },
      {
        aoAbrir: lidarCliqueAlerta,
        aoAdiar: (notif, minutos) => {
          const mapa = lerMapaAdiadas();
          mapa[notif.tipo] = Date.now() + minutos * 60_000;
          salvarMapaJson(CHAVE_NOTIF_ADIADAS, mapa);
          const rotulo =
            minutos >= 60 ? `${String(minutos / 60)} hora(s)` : `${String(minutos)} min`;
          exibirToast("info", `Notificação adiada por ${rotulo}.`);
          anunciarStatus(`Notificação adiada por ${rotulo}.`);
          atualizarPainelVisaoGeral();
        },
        aoDispensar: (notif) => {
          const mapa = lerMapaDispensadas();
          mapa[notif.tipo] = notif.assinatura;
          salvarMapaJson(CHAVE_NOTIF_DISPENSADAS, mapa);
          exibirToast("info", "Notificação dispensada.");
          anunciarStatus("Notificação dispensada.");
          atualizarPainelVisaoGeral();
        },
        aoRestaurarTodas: () => {
          salvarMapaJson(CHAVE_NOTIF_ADIADAS, {});
          salvarMapaJson(CHAVE_NOTIF_DISPENSADAS, {});
          estado.alertasLidosAssinatura = "";
          salvarAlertasLidos("");
          exibirToast("sucesso", "Notificações restauradas.");
          anunciarStatus("Notificações restauradas.");
          atualizarPainelVisaoGeral();
        },
      },
    );
  }

  estado.assinaturaAlertasAtual = visiveis.map((n) => n.assinatura).join("|");
  const jaLido =
    estado.alertasLidosAssinatura !== "" &&
    estado.alertasLidosAssinatura === estado.assinaturaAlertasAtual;

  const badgeTop = document.getElementById("badge-alertas");
  if (badgeTop) {
    badgeTop.textContent = String(qtdAlertas);
    badgeTop.hidden = qtdAlertas === 0 || jaLido;
  }

  const elContador = document.getElementById("popover-alertas-contador");
  if (elContador) {
    elContador.textContent = String(qtdAlertas);
    elContador.className =
      qtdAlertas > 0 ? "badge-status badge-critico" : "badge-status badge-disponivel";
  }

  const tbodyMov = document.getElementById("tabela-movimentacoes");
  if (tbodyMov) {
    renderizarMovimentacoes(tbodyMov, estado.bolsas);
  }
}

function popularSelectDoadores(): void {
  const select = document.getElementById("bolsa-doador-select");
  if (!(select instanceof HTMLSelectElement)) return;

  const valorAnterior = select.value;
  select.replaceChildren();

  const padrao = document.createElement("option");
  padrao.value = "";
  padrao.textContent =
    estado.doadores.length > 0
      ? "Selecione um doador cadastrado..."
      : "Nenhum doador disponível (cadastre um doador primeiro)";
  select.appendChild(padrao);

  for (const d of estado.doadores) {
    if (d.cpfMascarado === "***.***.***-**" || d.contato === "anonimizado") continue;
    const opt = document.createElement("option");
    opt.value = String(d.id);
    opt.textContent = `#${String(d.id)} · ${d.nome} (${d.tipoSanguineo} · ${d.cpfMascarado})`;
    select.appendChild(opt);
  }

  if (valorAnterior) {
    select.value = valorAnterior;
  }
  atualizarResumoNovaBolsa();
}

function atualizarResumoNovaBolsa(): void {
  const select = document.getElementById("bolsa-doador-select");
  const inputTipo = document.getElementById("bolsa-tipo");
  const inputVol = document.getElementById("bolsa-volume");
  const inputColeta = document.getElementById("bolsa-data-coleta");
  const inputVal = document.getElementById("bolsa-validade");

  const doadorId = select instanceof HTMLSelectElement ? Number(select.value) : 0;
  const doador = estado.doadores.find((d) => d.id === doadorId);

  if (inputTipo instanceof HTMLInputElement) {
    inputTipo.value = doador ? doador.tipoSanguineo : "";
  }

  const elDoador = document.getElementById("resumo-bolsa-doador");
  if (elDoador) {
    elDoador.textContent = doador ? `#${String(doador.id)} · ${doador.nome}` : "Nenhum selecionado";
  }

  const vol = inputVol instanceof HTMLInputElement && inputVol.value ? inputVol.value : "450";
  const elDetalhe = document.getElementById("resumo-bolsa-detalhe");
  if (elDetalhe) {
    elDetalhe.textContent = `${doador ? doador.tipoSanguineo : "—"} · ${vol} mL`;
  }

  const coleta = inputColeta instanceof HTMLInputElement ? inputColeta.value : "";
  const validade = inputVal instanceof HTMLInputElement ? inputVal.value : "";
  const elDatas = document.getElementById("resumo-bolsa-datas");
  if (elDatas) {
    elDatas.textContent =
      coleta && validade
        ? `${formatarDataBr(coleta)} → ${formatarDataBr(validade)}`
        : `Automático (+${String(estado.limites.prazoValidadeDias)} dias)`;
  }
}

function rolarParaListaSeNecessario(elementoId: string): void {
  const el = document.getElementById(elementoId);
  if (!el) return;
  const rect = el.getBoundingClientRect();
  if (rect.top < 80) {
    el.scrollIntoView({ behavior: "smooth", block: "start" });
  }
}

function atualizarTabelaDoadores(): void {
  const tbody = document.getElementById("lista-doadores");
  const contagem = document.getElementById("contagem-doadores");
  const paginacaoEl = document.getElementById("paginacao-doadores");
  if (!tbody || !estado.usuario) return;

  const termo = estado.buscaDoadores.trim().toLowerCase();
  const filtrados = estado.doadores.filter((d) => {
    if (estado.filtroDoadoresTipo && d.tipoSanguineo !== estado.filtroDoadoresTipo) {
      return false;
    }
    if (!termo) return true;
    return (
      d.nome.toLowerCase().includes(termo) ||
      d.tipoSanguineo.toLowerCase().includes(termo) ||
      d.cpfMascarado.toLowerCase().includes(termo) ||
      d.contato.toLowerCase().includes(termo)
    );
  });

  const ordenados = aplicarOrdenacao(ordenacao.doadores, filtrados);
  const pagina = paginarLista(ordenados, estado.paginaDoadores, ITENS_POR_PAGINA);
  estado.paginaDoadores = pagina.paginaAtual;

  if (contagem) {
    if (pagina.totalPaginas > 1) {
      const sufixoTotal =
        filtrados.length !== estado.doadores.length
          ? ` (${String(estado.doadores.length)} no total)`
          : "";
      contagem.textContent = `Exibindo ${String(pagina.inicio)}–${String(pagina.fim)} de ${String(filtrados.length)} doador(es)${sufixoTotal}`;
    } else {
      contagem.textContent = `${String(filtrados.length)} de ${String(estado.doadores.length)} doador(es) exibido(s)`;
    }
  }

  renderizarDoadores(tbody, pagina.itens, {
    ehAdmin: ehAdmin(estado.usuario.perfil),
    aoEditar: (doador) => {
      abrirModalEditarDoador(doador);
    },
    aoExportar: async (doador) => {
      await lidarExportarLgpd(doador);
    },
    aoAnonimizar: async (doador) => {
      await lidarAnonimizarLgpd(doador);
    },
    aoSelecionarParaColeta: (doador) => {
      const select = document.getElementById("bolsa-doador-select");
      if (select instanceof HTMLSelectElement) {
        select.value = String(doador.id);
      }
      atualizarResumoNovaBolsa();
      navegarPara("cadastrar-bolsa", true, true);
    },
  });

  renderizarPaginacao(paginacaoEl, pagina, "doador(es)", (novaPagina) => {
    estado.paginaDoadores = novaPagina;
    atualizarTabelaDoadores();
    anunciarStatus(`Página ${String(novaPagina)} de ${String(pagina.totalPaginas)} de doadores.`);
    rolarParaListaSeNecessario("titulo-lista-doadores");
  });
}

function atualizarBotoesFiltroBolsas(): void {
  document
    .querySelectorAll<HTMLButtonElement>("#filtros-bolsas-status button[data-filtro-status]")
    .forEach((btn) => {
      btn.setAttribute(
        "aria-pressed",
        String(btn.dataset["filtroStatus"] === estado.filtroStatusBolsa),
      );
    });

  document
    .querySelectorAll<HTMLButtonElement>("#filtros-bolsas-tipo button[data-filtro-tipo]")
    .forEach((btn) => {
      btn.setAttribute(
        "aria-pressed",
        String((btn.dataset["filtroTipo"] ?? "") === estado.filtroTipoBolsa),
      );
    });
}

function construirFiltrosTipoBolsa(): void {
  const container = document.getElementById("filtros-bolsas-tipo");
  if (!container) return;
  container.replaceChildren();

  const opcoes: Array<{ valor: TipoSanguineo | ""; rotulo: string }> = [
    { valor: "", rotulo: "Todos os tipos" },
    ...TIPOS_SANGUINEOS.map((t) => ({ valor: t, rotulo: t })),
  ];

  for (const op of opcoes) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "filtro-pill";
    btn.dataset["filtroTipo"] = op.valor;
    btn.setAttribute("aria-pressed", String(estado.filtroTipoBolsa === op.valor));
    btn.textContent = op.rotulo;
    btn.addEventListener("click", () => {
      estado.filtroTipoBolsa = op.valor;
      estado.paginaBolsas = 1;
      atualizarBotoesFiltroBolsas();
      atualizarTabelaBolsas();
    });
    container.appendChild(btn);
  }
}

function atualizarTabelaBolsas(): void {
  const tbody = document.getElementById("lista-bolsas");
  const contagem = document.getElementById("contagem-bolsas");
  const paginacaoEl = document.getElementById("paginacao-bolsas");
  if (!tbody || !estado.usuario) return;

  const termo = estado.buscaBolsas.trim().toLowerCase();
  const filtradas = estado.bolsas.filter((b) => {
    if (estado.filtroTipoBolsa && b.tipo !== estado.filtroTipoBolsa) return false;
    if (estado.filtroStatusBolsa === "disponivel" && (b.status !== "disponivel" || b.vencida)) {
      return false;
    }
    if (estado.filtroStatusBolsa === "proxima" && !b.proximaVencimento) return false;
    if (estado.filtroStatusBolsa === "vencida" && !(b.status === "disponivel" && b.vencida)) {
      return false;
    }
    if (estado.filtroStatusBolsa === "utilizada" && b.status !== "utilizada") return false;
    if (estado.filtroStatusBolsa === "descartada" && b.status !== "descartada") return false;

    if (termo) {
      const codigo = formatarCodigoBolsa(b.id).toLowerCase();
      return (
        codigo.includes(termo) ||
        String(b.id) === termo ||
        String(b.doadorId) === termo ||
        b.tipo.toLowerCase().includes(termo) ||
        b.status.toLowerCase().includes(termo)
      );
    }
    return true;
  });

  const ordenadas = aplicarOrdenacao(ordenacao.bolsas, filtradas);
  const pagina = paginarLista(ordenadas, estado.paginaBolsas, ITENS_POR_PAGINA);
  estado.paginaBolsas = pagina.paginaAtual;

  if (contagem) {
    if (pagina.totalPaginas > 1) {
      const sufixoTotal =
        filtradas.length !== estado.bolsas.length
          ? ` (${String(estado.bolsas.length)} no total)`
          : "";
      contagem.textContent = `Exibindo ${String(pagina.inicio)}–${String(pagina.fim)} de ${String(filtradas.length)} bolsa(s)${sufixoTotal}`;
    } else {
      contagem.textContent = `${String(filtradas.length)} de ${String(estado.bolsas.length)} bolsa(s) exibida(s)`;
    }
  }

  renderizarBolsas(tbody, pagina.itens, podeBaixarBolsas(estado.usuario.perfil), (bolsa) => {
    estado.saidaSelecionadas.clear();
    const motivoSugerido: MotivoBaixa = bolsa.vencida ? "descarte_vencimento" : "cirurgia";
    estado.saidaMotivo = motivoSugerido;
    const selectMotivo = document.getElementById("saida-motivo");
    if (selectMotivo instanceof HTMLSelectElement) {
      selectMotivo.value = motivoSugerido;
    }
    estado.saidaFiltroTipo = "";
    const selectTipo = document.getElementById("saida-filtro-tipo");
    if (selectTipo instanceof HTMLSelectElement) {
      selectTipo.value = "";
    }
    const disponiveisSaida = aplicarOrdenacao(
      ordenacao.saida,
      estado.bolsas.filter((b) => b.status === "disponivel"),
    );
    const indiceBolsa = disponiveisSaida.findIndex((b) => b.id === bolsa.id);
    estado.paginaSaida = indiceBolsa >= 0 ? Math.floor(indiceBolsa / ITENS_POR_PAGINA) + 1 : 1;
    estado.saidaSelecionadas.add(bolsa.id);
    atualizarSecaoSaida();
    navegarPara("saida", true, true);
  });

  renderizarPaginacao(paginacaoEl, pagina, "bolsa(s)", (novaPagina) => {
    estado.paginaBolsas = novaPagina;
    atualizarTabelaBolsas();
    anunciarStatus(`Página ${String(novaPagina)} de ${String(pagina.totalPaginas)} de bolsas.`);
    rolarParaListaSeNecessario("titulo-lista-bolsas");
  });
}

// ---------------------------------------------------------------------------
// Ordenação por coluna (clique no cabeçalho; o último clique do ciclo volta ao padrão)
// ---------------------------------------------------------------------------
const SENTIDOS_NUMERO = ["menor para o maior", "maior para o menor"] as const;
const SENTIDOS_DATA = ["mais antigo primeiro", "mais recente primeiro"] as const;
const SENTIDOS_VENCIMENTO = ["vence antes primeiro", "vence depois primeiro"] as const;

/** Ciclo do Perfil: Admin → Coletor → Estoquista → padrão. */
const CICLO_PERFIL = (["admin", "coletor", "estoquista"] as const).map((p) => ({
  valor: p,
  rotulo: ROTULOS_PERFIL[p],
}));

function nomeFuncionarioAuditoria(r: RegistroAuditoriaDTO): string {
  return (
    r.funcionarioNome ??
    (r.funcionarioId !== null ? `Funcionário #${String(r.funcionarioId)}` : "Sistema")
  );
}

const ordenacao: {
  doadores?: ControleOrdenacao<DoadorPublicoDTO>;
  bolsas?: ControleOrdenacao<BolsaDTO>;
  saida?: ControleOrdenacao<BolsaDTO>;
  auditoria?: ControleOrdenacao<RegistroAuditoriaDTO>;
  funcionarios?: ControleOrdenacao<FuncionarioPublicoDTO>;
} = {};

/** Ordena a lista e sincroniza os cabeçalhos da tabela (sem controle: ordem original). */
function aplicarOrdenacao<T>(controle: ControleOrdenacao<T> | undefined, itens: readonly T[]): T[] {
  if (!controle) return [...itens];
  controle.atualizarCabecalhos();
  return controle.ordenar(itens);
}

function inicializarOrdenacaoTabelas(): void {
  ordenacao.doadores = criarOrdenacaoTabela<DoadorPublicoDTO>(
    "lista-doadores",
    {
      nome: {
        tipo: "direcional",
        rotulo: "Nome",
        comparar: (a, b) => compararTexto(a.nome, b.nome),
      },
      tipo: {
        tipo: "direcional",
        rotulo: "Tipo",
        comparar: (a, b) => compararTexto(a.tipoSanguineo, b.tipoSanguineo),
      },
      cpf: {
        tipo: "direcional",
        rotulo: "CPF",
        comparar: (a, b) => compararTexto(a.cpfMascarado, b.cpfMascarado),
      },
      contato: {
        tipo: "direcional",
        rotulo: "Contato",
        comparar: (a, b) => compararTexto(a.contato, b.contato),
      },
      termo: {
        tipo: "direcional",
        rotulo: "Termo LGPD",
        sentidos: SENTIDOS_DATA,
        comparar: (a, b) => a.consentimentoEm.localeCompare(b.consentimentoEm),
      },
    },
    (descricao) => {
      estado.paginaDoadores = 1;
      atualizarTabelaDoadores();
      anunciarStatus(descricao);
    },
  );

  const colunasBolsa = {
    codigo: {
      tipo: "direcional",
      rotulo: "Código",
      sentidos: SENTIDOS_NUMERO,
      comparar: (a: BolsaDTO, b: BolsaDTO) => a.id - b.id,
    },
    tipo: {
      tipo: "direcional",
      rotulo: "Tipo",
      comparar: (a: BolsaDTO, b: BolsaDTO) => compararTexto(a.tipo, b.tipo),
    },
    volume: {
      tipo: "direcional",
      rotulo: "Volume",
      sentidos: SENTIDOS_NUMERO,
      comparar: (a: BolsaDTO, b: BolsaDTO) => a.volumeMl - b.volumeMl,
    },
    coleta: {
      tipo: "direcional",
      rotulo: "Coleta",
      sentidos: SENTIDOS_DATA,
      comparar: (a: BolsaDTO, b: BolsaDTO) => a.dataColeta.localeCompare(b.dataColeta),
    },
    validade: {
      tipo: "direcional",
      rotulo: "Validade",
      sentidos: SENTIDOS_DATA,
      comparar: (a: BolsaDTO, b: BolsaDTO) => a.validade.localeCompare(b.validade),
    },
  } as const;

  ordenacao.bolsas = criarOrdenacaoTabela<BolsaDTO>(
    "lista-bolsas",
    {
      ...colunasBolsa,
      status: {
        tipo: "prioridade",
        rotulo: "Status",
        valores: [
          { valor: "disponivel", rotulo: "Disponível" },
          { valor: "utilizada", rotulo: "Utilizada" },
          { valor: "descartada", rotulo: "Descartada" },
        ],
        obter: (b) => b.status,
      },
    },
    (descricao) => {
      estado.paginaBolsas = 1;
      atualizarTabelaBolsas();
      anunciarStatus(descricao);
    },
  );

  ordenacao.saida = criarOrdenacaoTabela<BolsaDTO>(
    "tabela-saida-bolsas",
    {
      codigo: { ...colunasBolsa.codigo, rotulo: "Bolsa" },
      tipo: { ...colunasBolsa.tipo, rotulo: "Tipagem" },
      volume: colunasBolsa.volume,
      validade: colunasBolsa.validade,
      situacao: {
        tipo: "direcional",
        rotulo: "Situação",
        sentidos: SENTIDOS_VENCIMENTO,
        comparar: (a, b) => a.diasParaVencer - b.diasParaVencer,
      },
    },
    (descricao) => {
      estado.paginaSaida = 1;
      atualizarSecaoSaida();
      anunciarStatus(descricao);
    },
  );

  ordenacao.auditoria = criarOrdenacaoTabela<RegistroAuditoriaDTO>(
    "lista-auditoria",
    {
      id: {
        tipo: "direcional",
        rotulo: "ID",
        sentidos: SENTIDOS_NUMERO,
        comparar: (a, b) => a.id - b.id,
      },
      data: {
        tipo: "direcional",
        rotulo: "Data / Hora",
        sentidos: SENTIDOS_DATA,
        comparar: (a, b) => a.criadoEm.localeCompare(b.criadoEm),
      },
      funcionario: {
        tipo: "direcional",
        rotulo: "Funcionário",
        comparar: (a, b) => compararTexto(nomeFuncionarioAuditoria(a), nomeFuncionarioAuditoria(b)),
      },
      perfil: {
        tipo: "prioridade",
        rotulo: "Perfil",
        valores: CICLO_PERFIL,
        obter: (r) => r.funcionarioPerfil,
      },
      acao: {
        tipo: "direcional",
        rotulo: "Ação",
        comparar: (a, b) => compararTexto(a.acao, b.acao),
      },
      entidade: {
        tipo: "direcional",
        rotulo: "Entidade",
        comparar: (a, b) => compararTexto(a.entidade, b.entidade),
      },
      registro: {
        tipo: "direcional",
        rotulo: "Registro",
        sentidos: SENTIDOS_NUMERO,
        comparar: (a, b) => (a.entidadeId ?? 0) - (b.entidadeId ?? 0),
      },
    },
    (descricao) => {
      estado.paginaAuditoria = 1;
      atualizarTabelaAuditoria();
      anunciarStatus(descricao);
    },
  );

  ordenacao.funcionarios = criarOrdenacaoTabela<FuncionarioPublicoDTO>(
    "lista-funcionarios",
    {
      id: {
        tipo: "direcional",
        rotulo: "ID",
        sentidos: SENTIDOS_NUMERO,
        comparar: (a, b) => a.id - b.id,
      },
      nome: {
        tipo: "direcional",
        rotulo: "Nome",
        comparar: (a, b) => compararTexto(a.nome, b.nome),
      },
      cpf: {
        tipo: "direcional",
        rotulo: "CPF",
        comparar: (a, b) => compararTexto(a.cpfMascarado, b.cpfMascarado),
      },
      email: {
        tipo: "direcional",
        rotulo: "E-mail",
        comparar: (a, b) => compararTexto(a.email ?? "", b.email ?? ""),
      },
      telefone: {
        tipo: "direcional",
        rotulo: "Telefone",
        comparar: (a, b) => compararTexto(a.contato, b.contato),
      },
      perfil: {
        tipo: "prioridade",
        rotulo: "Perfil",
        valores: CICLO_PERFIL,
        obter: (f) => f.perfil,
      },
      situacao: {
        tipo: "prioridade",
        rotulo: "Situação",
        valores: [
          { valor: "ativo", rotulo: "Ativo" },
          { valor: "inativo", rotulo: "Inativo" },
        ],
        obter: (f) => (f.ativo ? "ativo" : "inativo"),
      },
    },
    (descricao) => {
      estado.paginaFuncionarios = 1;
      atualizarTabelaFuncionarios();
      anunciarStatus(descricao);
    },
  );
}

function atualizarTabelaAuditoria(): void {
  const tbody = document.getElementById("lista-auditoria");
  const contagem = document.getElementById("contagem-auditoria");
  const paginacaoEl = document.getElementById("paginacao-auditoria");
  if (!tbody) return;

  const termo = estado.buscaAuditoria.trim().toLowerCase();
  const filtrados = estado.auditoria.filter((r) => {
    if (estado.filtroAuditoriaEntidade && r.entidade !== estado.filtroAuditoriaEntidade) {
      return false;
    }
    if (!termo) return true;
    const alvo = [
      String(r.id),
      r.acao,
      r.entidade,
      r.funcionarioNome ?? "",
      r.funcionarioPerfil ?? "",
      r.entidadeId !== null ? String(r.entidadeId) : "",
    ]
      .join(" ")
      .toLowerCase();
    return alvo.includes(termo);
  });

  const ordenados = aplicarOrdenacao(ordenacao.auditoria, filtrados);

  const pagina = paginarLista(ordenados, estado.paginaAuditoria, ITENS_POR_PAGINA);
  estado.paginaAuditoria = pagina.paginaAtual;

  if (contagem) {
    if (pagina.totalPaginas > 1) {
      const sufixoTotal =
        filtrados.length !== estado.auditoria.length
          ? ` (${String(estado.auditoria.length)} no total)`
          : "";
      contagem.textContent = `Exibindo ${String(pagina.inicio)}–${String(pagina.fim)} de ${String(filtrados.length)} evento(s)${sufixoTotal}`;
    } else {
      contagem.textContent = `${String(filtrados.length)} de ${String(estado.auditoria.length)} evento(s) exibido(s)`;
    }
  }

  renderizarAuditoria(tbody, pagina.itens);

  renderizarPaginacao(paginacaoEl, pagina, "evento(s)", (novaPagina) => {
    estado.paginaAuditoria = novaPagina;
    atualizarTabelaAuditoria();
    anunciarStatus(`Página ${String(novaPagina)} de ${String(pagina.totalPaginas)} de auditoria.`);
    rolarParaListaSeNecessario("titulo-tabela-auditoria");
  });
}

function atualizarTabelaFuncionarios(): void {
  const tbody = document.getElementById("lista-funcionarios");
  const contagem = document.getElementById("contagem-funcionarios");
  const paginacaoEl = document.getElementById("paginacao-funcionarios");
  if (!tbody || !estado.usuario) return;

  const ordenados = aplicarOrdenacao(ordenacao.funcionarios, estado.funcionarios);
  const pagina = paginarLista(ordenados, estado.paginaFuncionarios, ITENS_POR_PAGINA);
  estado.paginaFuncionarios = pagina.paginaAtual;

  if (contagem) {
    const ativos = estado.funcionarios.filter((f) => f.ativo).length;
    if (pagina.totalPaginas > 1) {
      contagem.textContent = `Exibindo ${String(pagina.inicio)}–${String(pagina.fim)} de ${String(estado.funcionarios.length)} funcionário(s) (${String(ativos)} ativo(s))`;
    } else {
      contagem.textContent = `${String(estado.funcionarios.length)} funcionário(s) (${String(ativos)} ativo(s))`;
    }
  }

  renderizarFuncionarios(
    tbody,
    pagina.itens,
    estado.usuario.id,
    (func) => {
      abrirModalEditarFuncionario(func);
    },
    async (func) => {
      const novoEstado = !func.ativo;
      const ok = await confirmarEmModal(
        novoEstado ? `Reativar ${func.nome}?` : `Desativar ${func.nome}?`,
        novoEstado
          ? `O acesso do perfil "${ROTULOS_PERFIL[func.perfil]}" será reativado imediatamente.`
          : `A conta de ${func.nome} será bloqueada imediatamente para novas requisições.`,
        novoEstado ? "Reativar acesso" : "Desativar acesso",
      );
      if (!ok) return;

      try {
        await api.alterarAtivoFuncionario(func.id, novoEstado);
        exibirToast(
          "sucesso",
          `Funcionário ${func.nome} ${novoEstado ? "reativado" : "desativado"} com sucesso.`,
        );
        await recarregarDados(true);
      } catch (erro: unknown) {
        exibirToast(
          "erro",
          erro instanceof ErroHttp ? erro.message : "Não foi possível alterar o status.",
        );
      }
    },
  );

  renderizarPaginacao(paginacaoEl, pagina, "funcionário(s)", (novaPagina) => {
    estado.paginaFuncionarios = novaPagina;
    atualizarTabelaFuncionarios();
    anunciarStatus(
      `Página ${String(novaPagina)} de ${String(pagina.totalPaginas)} de funcionários.`,
    );
    rolarParaListaSeNecessario("titulo-lista-funcionarios");
  });
}

function atualizarSecaoSaida(): void {
  const tbody = document.getElementById("tabela-saida-bolsas");
  const paginacaoEl = document.getElementById("paginacao-saida");
  if (!tbody || !estado.usuario) return;

  const disponiveis = estado.bolsas.filter((b) => {
    if (b.status !== "disponivel") return false;
    if (estado.saidaFiltroTipo && b.tipo !== estado.saidaFiltroTipo) return false;
    return true;
  });

  const idsValidos = new Set(
    disponiveis.filter((b) => !(estado.saidaMotivo === "cirurgia" && b.vencida)).map((b) => b.id),
  );
  for (const id of [...estado.saidaSelecionadas]) {
    if (!idsValidos.has(id)) estado.saidaSelecionadas.delete(id);
  }

  const ordenadas = aplicarOrdenacao(ordenacao.saida, disponiveis);
  const pagina = paginarLista(ordenadas, estado.paginaSaida, ITENS_POR_PAGINA);
  estado.paginaSaida = pagina.paginaAtual;

  const podeBaixar = podeBaixarBolsas(estado.usuario.perfil);
  renderizarTabelaSaida(
    tbody,
    pagina.itens,
    estado.saidaMotivo,
    estado.saidaSelecionadas,
    podeBaixar,
    (bolsaId, marcada) => {
      if (marcada) {
        estado.saidaSelecionadas.add(bolsaId);
      } else {
        estado.saidaSelecionadas.delete(bolsaId);
      }
      atualizarResumoSaida();
      atualizarSecaoSaida();
    },
  );

  renderizarPaginacao(paginacaoEl, pagina, "bolsa(s) disponível(is)", (novaPagina) => {
    estado.paginaSaida = novaPagina;
    atualizarSecaoSaida();
    anunciarStatus(
      `Página ${String(novaPagina)} de ${String(pagina.totalPaginas)} de bolsas disponíveis.`,
    );
    rolarParaListaSeNecessario("titulo-selecionar-bolsas");
  });

  atualizarResumoSaida();
}

function atualizarResumoSaida(): void {
  const selecionadas = estado.bolsas.filter((b) => estado.saidaSelecionadas.has(b.id));
  const totalVol = selecionadas.reduce((acc, b) => acc + b.volumeMl, 0);
  const tipos = [...new Set(selecionadas.map((b) => b.tipo))];

  const setText = (id: string, texto: string) => {
    const el = document.getElementById(id);
    if (el) el.textContent = texto;
  };

  setText("saida-selecionadas-badge", `${String(selecionadas.length)} selecionada(s)`);
  setText(
    "resumo-saida-qtd",
    selecionadas.length === 1 ? "1 bolsa" : `${String(selecionadas.length)} bolsas`,
  );
  setText("resumo-saida-volume", `${String(totalVol)} mL no total`);
  setText("resumo-saida-motivo", ROTULOS_MOTIVO[estado.saidaMotivo]);
  setText("resumo-saida-tipos", tipos.length > 0 ? tipos.join(", ") : "—");

  const check = document.getElementById("saida-conferencia");
  const btn = document.getElementById("btn-confirmar-saida");
  const podeBaixar = estado.usuario ? podeBaixarBolsas(estado.usuario.perfil) : false;
  const conferido = check instanceof HTMLInputElement && check.checked;

  if (btn instanceof HTMLButtonElement) {
    btn.disabled = !podeBaixar || selecionadas.length === 0 || !conferido;
    btn.textContent =
      selecionadas.length > 0
        ? `Confirmar baixa de ${String(selecionadas.length)} bolsa(s)`
        : "Confirmar baixa";
  }
}

async function recarregarDados(silencioso = false): Promise<void> {
  if (!estado.usuario) return;
  const perfil = estado.usuario.perfil;
  const statusConexao = document.getElementById("status-conexao");
  const alerta = document.getElementById("alerta-global");

  const tarefas: Array<Promise<void>> = [];

  if (podeVerOperacao(perfil)) {
    tarefas.push(
      api.obterEstoque().then((res) => {
        estado.estoque = res;
        atualizarPainelVisaoGeral();
      }),
      api.listarBolsas().then((res) => {
        estado.bolsas = res.bolsas;
        atualizarPainelVisaoGeral();
        atualizarTabelaBolsas();
        atualizarSecaoSaida();
      }),
    );
  }

  if (podeGerenciarDoadores(perfil)) {
    tarefas.push(
      api.listarDoadores().then((res) => {
        estado.doadores = res.doadores;
        atualizarTabelaDoadores();
        popularSelectDoadores();
      }),
    );
  }

  if (podeAuditar(perfil)) {
    tarefas.push(
      api.listarAuditoria().then((res) => {
        estado.auditoria = res.registros;
        atualizarTabelaAuditoria();
      }),
    );
  }

  if (ehAdmin(perfil)) {
    tarefas.push(
      api.listarFuncionarios().then((res) => {
        estado.funcionarios = res.funcionarios;
        atualizarTabelaFuncionarios();
      }),
      api.obterLimites().then((res) => {
        estado.limites = res.limites;
        aplicarLimitesNosFormularios();
      }),
    );
  }

  const resultados = await Promise.allSettled(tarefas);
  const erros = resultados
    .filter((r): r is PromiseRejectedResult => r.status === "rejected")
    .map((r) => r.reason as unknown);

  if (erros.some((e) => e instanceof ErroHttp && e.status === 401)) {
    // O tratador global do api-client já iniciou o logout; aqui só garante a parada.
    pararPolling();
    tratarSessaoInvalida();
    return;
  }

  if (erros.length === 0) {
    if (statusConexao) statusConexao.textContent = "API conectada · Polling ativo";
    if (!silencioso && estado.estoque) {
      anunciarStatus(
        `Estoque atualizado: ${String(estado.estoque.totalBolsasDisponiveis)} bolsas válidas disponíveis.`,
      );
    }
    return;
  }

  if (statusConexao) statusConexao.textContent = "Atualização parcial (verifique aviso)";
  if (!silencioso) {
    const primeiro = erros[0];
    exibirAlertaBanner(
      alerta,
      "erro",
      primeiro instanceof ErroHttp ? primeiro.message : "Erro ao atualizar parte dos dados.",
      true,
    );
  }
}

function iniciarPolling(): void {
  pararPolling();
  estado.pollingId = window.setInterval(() => {
    if (!document.hidden) {
      void recarregarDados(true);
    }
  }, INTERVALO_POLLING_MS);
}

function pararPolling(): void {
  if (estado.pollingId !== null) {
    window.clearInterval(estado.pollingId);
    estado.pollingId = null;
  }
}

async function lidarExportarLgpd(doador: DoadorPublicoDTO): Promise<void> {
  const alerta = document.getElementById("alerta-global");
  ocultarAlertaBanner(alerta);
  try {
    const dados = await api.exportarDadosDoador(doador.id);
    baixarArquivoJson(`hemovida-lgpd-doador-${String(doador.id)}.json`, dados);
    exibirAlertaBanner(
      alerta,
      "sucesso",
      `Relatório LGPD (Art. 18) do titular #${String(doador.id)} exportado em JSON.`,
    );
    anunciarStatus(`Dados do doador ${doador.nome} exportados.`);
  } catch (erro: unknown) {
    exibirAlertaBanner(
      alerta,
      "erro",
      erro instanceof ErroHttp ? erro.message : "Não foi possível exportar os dados do titular.",
      true,
    );
  }
}

async function lidarAnonimizarLgpd(doador: DoadorPublicoDTO): Promise<void> {
  const confirmado = await confirmarEmModal(
    `Anonimizar titular #${String(doador.id)}?`,
    `Os dados identificáveis de "${doador.nome}" (nome, CPF e contato) serão anonimizados de forma irreversível conforme o Art. 18 da LGPD, mantendo apenas a rastreabilidade técnica das bolsas.`,
    "Sim, anonimizar titular",
  );
  if (!confirmado) return;

  const alerta = document.getElementById("alerta-global");
  ocultarAlertaBanner(alerta);
  try {
    const res = await api.anonimizarDoador(doador.id);
    exibirAlertaBanner(alerta, "sucesso", res.mensagem);
    anunciarStatus("Titular anonimizado com sucesso.");
    await recarregarDados(true);
  } catch (erro: unknown) {
    exibirAlertaBanner(
      alerta,
      "erro",
      erro instanceof ErroHttp ? erro.message : "Falha ao anonimizar titular.",
      true,
    );
  }
}

function configurarFormularioDoador(): void {
  const form = document.getElementById("form-doador");
  const cpfInput = document.getElementById("doador-cpf");
  const contatoInput = document.getElementById("doador-contato");
  const btnSalvar = document.getElementById("btn-salvar-doador");
  const alerta = document.getElementById("alerta-global");

  if (cpfInput instanceof HTMLInputElement) {
    cpfInput.addEventListener("input", () => {
      cpfInput.value = formatarCpfInput(cpfInput.value);
    });
  }

  if (contatoInput instanceof HTMLInputElement) {
    contatoInput.addEventListener("input", () => {
      contatoInput.value = formatarContatoInput(contatoInput.value);
    });
  }

  if (!(form instanceof HTMLFormElement)) return;
  vincularLimpezaErroAoEditar(form);

  form.addEventListener("reset", () => {
    limparErrosFormulario(form);
  });

  form.addEventListener("submit", (ev) => {
    ev.preventDefault();
    void (async () => {
      limparErrosFormulario(form);
      ocultarAlertaBanner(alerta);

      const nomeEl = document.getElementById("doador-nome");
      const cpfEl = document.getElementById("doador-cpf");
      const tipoEl = document.getElementById("doador-tipo");
      const contatoEl = document.getElementById("doador-contato");
      const consentEl = document.getElementById("doador-consentimento");

      if (
        !(nomeEl instanceof HTMLInputElement) ||
        !(cpfEl instanceof HTMLInputElement) ||
        !(tipoEl instanceof HTMLSelectElement) ||
        !(contatoEl instanceof HTMLInputElement) ||
        !(consentEl instanceof HTMLInputElement)
      ) {
        return;
      }

      let valido = true;
      const nome = nomeEl.value.trim();
      const cpf = cpfEl.value.trim();
      const tipo = tipoEl.value as TipoSanguineo | "";
      const contato = contatoEl.value.trim();
      const consentimentoLgpd = consentEl.checked;

      if (nome.length < 3 || nome.length > 120) {
        exibirErroCampo(
          nomeEl,
          "erro-doador-nome",
          "Informe o nome completo (3 a 120 caracteres).",
        );
        valido = false;
      }
      if (!validarCpf(cpf)) {
        exibirErroCampo(cpfEl, "erro-doador-cpf", "Informe um CPF válido (11 dígitos).");
        valido = false;
      }
      if (!tipo) {
        exibirErroCampo(tipoEl, "erro-doador-tipo", "Selecione o tipo sanguíneo.");
        valido = false;
      }
      if (!validarContato(contato)) {
        exibirErroCampo(
          contatoEl,
          "erro-doador-contato",
          "Informe um telefone válido ((DD) 9 XXXX-XXXX) ou e-mail válido.",
        );
        valido = false;
      }
      if (!consentimentoLgpd) {
        exibirErroCampo(
          consentEl,
          "erro-doador-consentimento",
          "O consentimento expresso LGPD (Art. 11) é obrigatório para concluir o cadastro.",
        );
        valido = false;
      }

      if (!valido) {
        focarPrimeiroErro(form);
        return;
      }

      if (btnSalvar instanceof HTMLButtonElement) {
        btnSalvar.disabled = true;
        btnSalvar.textContent = "Salvando...";
      }

      try {
        const res = await api.cadastrarDoador({
          nome,
          cpf,
          tipoSanguineo: tipo as TipoSanguineo,
          contato,
          consentimentoLgpd: true,
          versaoTermo: VERSAO_TERMO_LGPD_ATUAL,
        });
        form.reset();
        exibirAlertaBanner(
          alerta,
          "sucesso",
          `Doador #${String(res.doador.id)} (${res.doador.nome}) cadastrado com CPF mascarado ${res.doador.cpfMascarado}.`,
        );
        anunciarStatus(`Doador ${res.doador.nome} cadastrado com sucesso.`);
        await recarregarDados(true);
      } catch (erro: unknown) {
        exibirAlertaBanner(
          alerta,
          "erro",
          erro instanceof ErroHttp ? erro.message : "Erro ao cadastrar doador.",
          true,
        );
      } finally {
        if (btnSalvar instanceof HTMLButtonElement) {
          btnSalvar.disabled = false;
          btnSalvar.textContent = "Salvar doador";
        }
      }
    })();
  });
}

function configurarFormularioBolsa(): void {
  const form = document.getElementById("form-bolsa");
  const selectDoador = document.getElementById("bolsa-doador-select");
  const inputVol = document.getElementById("bolsa-volume");
  const inputColeta = document.getElementById("bolsa-data-coleta");
  const inputVal = document.getElementById("bolsa-validade");
  const btnRegistrar = document.getElementById("btn-registrar-bolsa");
  const alerta = document.getElementById("alerta-global");

  const preencherDatasPadrao = () => {
    const hoje = formatarDataIso(new Date());
    if (inputColeta instanceof HTMLInputElement && !inputColeta.value) {
      inputColeta.value = hoje;
    }
    if (inputVal instanceof HTMLInputElement && !inputVal.value) {
      inputVal.value = adicionarDiasIso(hoje, estado.limites.prazoValidadeDias);
    }
    atualizarResumoNovaBolsa();
  };

  preencherDatasPadrao();

  selectDoador?.addEventListener("change", atualizarResumoNovaBolsa);
  inputVol?.addEventListener("input", atualizarResumoNovaBolsa);
  inputColeta?.addEventListener("change", () => {
    if (inputColeta instanceof HTMLInputElement && inputVal instanceof HTMLInputElement) {
      if (inputColeta.value) {
        inputVal.value = adicionarDiasIso(inputColeta.value, estado.limites.prazoValidadeDias);
      }
    }
    atualizarResumoNovaBolsa();
  });
  inputVal?.addEventListener("change", atualizarResumoNovaBolsa);

  if (!(form instanceof HTMLFormElement)) return;
  vincularLimpezaErroAoEditar(form);

  form.addEventListener("reset", () => {
    limparErrosFormulario(form);
    window.setTimeout(preencherDatasPadrao, 0);
  });

  form.addEventListener("submit", (ev) => {
    ev.preventDefault();
    void (async () => {
      limparErrosFormulario(form);
      ocultarAlertaBanner(alerta);

      if (
        !(selectDoador instanceof HTMLSelectElement) ||
        !(inputVol instanceof HTMLInputElement) ||
        !(inputColeta instanceof HTMLInputElement) ||
        !(inputVal instanceof HTMLInputElement)
      ) {
        return;
      }

      let valido = true;
      const doadorId = Number(selectDoador.value);
      const volumeMl = Number(inputVol.value);
      const dataColeta = inputColeta.value.trim();
      const validade = inputVal.value.trim();
      const { volumeMinimoMl, volumeMaximoMl } = estado.limites;

      if (!Number.isInteger(doadorId) || doadorId <= 0) {
        exibirErroCampo(selectDoador, "erro-bolsa-doador", "Selecione um doador cadastrado.");
        valido = false;
      }
      if (!Number.isInteger(volumeMl) || volumeMl < volumeMinimoMl || volumeMl > volumeMaximoMl) {
        exibirErroCampo(
          inputVol,
          "erro-bolsa-volume",
          `Informe um volume inteiro entre ${String(volumeMinimoMl)} e ${String(volumeMaximoMl)} mL.`,
        );
        valido = false;
      }
      if (dataColeta && validade && validade < dataColeta) {
        exibirErroCampo(
          inputVal,
          "erro-bolsa-validade",
          "A validade não pode ser anterior à data de coleta.",
        );
        valido = false;
      }

      if (!valido) {
        focarPrimeiroErro(form);
        return;
      }

      if (btnRegistrar instanceof HTMLButtonElement) {
        btnRegistrar.disabled = true;
        btnRegistrar.textContent = "Registrando...";
      }

      try {
        const doador = estado.doadores.find((d) => d.id === doadorId);
        const payload: {
          doadorId: number;
          volumeMl: number;
          tipo?: TipoSanguineo;
          dataColeta?: string;
          validade?: string;
        } = {
          doadorId,
          volumeMl,
        };
        if (doador) payload.tipo = doador.tipoSanguineo;
        if (dataColeta) payload.dataColeta = dataColeta;
        if (validade) payload.validade = validade;

        const res = await api.registrarBolsa(payload);
        form.reset();
        preencherDatasPadrao();
        exibirAlertaBanner(
          alerta,
          "sucesso",
          `Bolsa ${formatarCodigoBolsa(res.bolsa.id)} (${res.bolsa.tipo} · ${String(res.bolsa.volumeMl)} mL) registrada em estoque.`,
        );
        anunciarStatus(`Coleta ${formatarCodigoBolsa(res.bolsa.id)} registrada.`);
        await recarregarDados(true);
      } catch (erro: unknown) {
        exibirAlertaBanner(
          alerta,
          "erro",
          erro instanceof ErroHttp ? erro.message : "Erro ao registrar coleta.",
          true,
        );
      } finally {
        if (btnRegistrar instanceof HTMLButtonElement) {
          btnRegistrar.disabled = false;
          btnRegistrar.textContent = "Registrar coleta";
        }
      }
    })();
  });
}

function configurarFormularioFuncionario(): void {
  const form = document.getElementById("form-funcionario");
  const cpfInput = document.getElementById("func-cpf");
  const contatoInput = document.getElementById("func-contato");
  const btnSalvar = document.getElementById("btn-salvar-funcionario");
  const alerta = document.getElementById("alerta-global");

  if (cpfInput instanceof HTMLInputElement) {
    cpfInput.addEventListener("input", () => {
      cpfInput.value = formatarCpfInput(cpfInput.value);
    });
  }

  if (contatoInput instanceof HTMLInputElement) {
    contatoInput.addEventListener("input", () => {
      contatoInput.value = formatarTelefoneInput(contatoInput.value);
    });
  }

  if (!(form instanceof HTMLFormElement)) return;
  vincularLimpezaErroAoEditar(form);

  form.addEventListener("reset", () => {
    limparErrosFormulario(form);
  });

  form.addEventListener("submit", (ev) => {
    ev.preventDefault();
    void (async () => {
      limparErrosFormulario(form);
      ocultarAlertaBanner(alerta);

      const nomeEl = document.getElementById("func-nome");
      const cpfEl = document.getElementById("func-cpf");
      const emailEl = document.getElementById("func-email");
      const senhaEl = document.getElementById("func-senha");
      const contatoEl = document.getElementById("func-contato");
      const perfilEl = document.getElementById("func-perfil");

      if (
        !(nomeEl instanceof HTMLInputElement) ||
        !(cpfEl instanceof HTMLInputElement) ||
        !(emailEl instanceof HTMLInputElement) ||
        !(senhaEl instanceof HTMLInputElement) ||
        !(contatoEl instanceof HTMLInputElement) ||
        !(perfilEl instanceof HTMLSelectElement)
      ) {
        return;
      }

      let valido = true;
      const nome = nomeEl.value.trim();
      const cpf = cpfEl.value.trim();
      const email = emailEl.value.trim().toLowerCase();
      const senha = senhaEl.value;
      const contato = contatoEl.value.trim();
      const perfil = perfilEl.value as PerfilFuncionario | "";

      if (nome.length < 3 || nome.length > 120) {
        exibirErroCampo(nomeEl, "erro-func-nome", "Informe o nome completo (3 a 120 caracteres).");
        valido = false;
      }
      if (!validarCpf(cpf)) {
        exibirErroCampo(cpfEl, "erro-func-cpf", "Informe um CPF válido (11 dígitos).");
        valido = false;
      }
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        exibirErroCampo(emailEl, "erro-func-email", "Informe um e-mail institucional válido.");
        valido = false;
      }
      if (senha.length < 8 || senha.length > 128) {
        exibirErroCampo(senhaEl, "erro-func-senha", "A senha deve ter entre 8 e 128 caracteres.");
        valido = false;
      }
      if (!validarTelefone(contato)) {
        exibirErroCampo(
          contatoEl,
          "erro-func-contato",
          "Informe um telefone válido ((DD) 9 XXXX-XXXX).",
        );
        valido = false;
      }
      if (!perfil) {
        exibirErroCampo(perfilEl, "erro-func-perfil", "Selecione o perfil de acesso.");
        valido = false;
      }

      if (!valido) {
        focarPrimeiroErro(form);
        return;
      }

      if (btnSalvar instanceof HTMLButtonElement) {
        btnSalvar.disabled = true;
        btnSalvar.textContent = "Cadastrando...";
      }

      try {
        const res = await api.cadastrarFuncionario({
          nome,
          cpf,
          email,
          senha,
          contato,
          perfil: perfil as PerfilFuncionario,
        });
        form.reset();
        exibirAlertaBanner(
          alerta,
          "sucesso",
          `Funcionário ${res.funcionario.nome} (${ROTULOS_PERFIL[res.funcionario.perfil]}) cadastrado com sucesso.`,
        );
        await recarregarDados(true);
      } catch (erro: unknown) {
        exibirAlertaBanner(
          alerta,
          "erro",
          erro instanceof ErroHttp ? erro.message : "Erro ao cadastrar funcionário.",
          true,
        );
      } finally {
        if (btnSalvar instanceof HTMLButtonElement) {
          btnSalvar.disabled = false;
          btnSalvar.textContent = "Cadastrar funcionário";
        }
      }
    })();
  });
}

function configurarFormularioLimites(): void {
  construirInputsMinimosTipo();
  const form = document.getElementById("form-limites");
  const btnRestaurar = document.getElementById("btn-restaurar-limites");
  const btnSalvar = document.getElementById("btn-salvar-limites");
  const alerta = document.getElementById("alerta-global");

  btnRestaurar?.addEventListener("click", () => {
    estado.limites = {
      ...LIMITES_ESTOQUE_PADRAO,
      minimosPorTipo: { ...LIMITES_ESTOQUE_PADRAO.minimosPorTipo },
    };
    aplicarLimitesNosFormularios();
    exibirToast("info", 'Valores padrão preenchidos. Clique em "Salvar limites" para gravar.');
  });

  if (!(form instanceof HTMLFormElement)) return;

  form.addEventListener("submit", (ev) => {
    ev.preventDefault();
    void (async () => {
      ocultarAlertaBanner(alerta);

      const minEl = document.getElementById("limite-volume-min");
      const maxEl = document.getElementById("limite-volume-max");
      const valEl = document.getElementById("limite-validade-dias");
      const alertaEl = document.getElementById("limite-alerta-dias");

      if (
        !(minEl instanceof HTMLInputElement) ||
        !(maxEl instanceof HTMLInputElement) ||
        !(valEl instanceof HTMLInputElement) ||
        !(alertaEl instanceof HTMLInputElement)
      ) {
        return;
      }

      const minimosPorTipo = { ...LIMITES_ESTOQUE_PADRAO.minimosPorTipo };
      for (const tipo of TIPOS_SANGUINEOS) {
        const el = document.getElementById(`limite-tipo-${tipo}`);
        if (el instanceof HTMLInputElement) {
          minimosPorTipo[tipo] = Number(el.value);
        }
      }

      const payload: LimitesEstoqueDTO = {
        volumeMinimoMl: Number(minEl.value),
        volumeMaximoMl: Number(maxEl.value),
        prazoValidadeDias: Number(valEl.value),
        diasAlertaVencimento: Number(alertaEl.value),
        minimosPorTipo,
        atualizadoEm: null,
        atualizadoPor: null,
      };

      if (btnSalvar instanceof HTMLButtonElement) {
        btnSalvar.disabled = true;
        btnSalvar.textContent = "Salvando...";
      }

      try {
        const res = await api.salvarLimites(payload);
        estado.limites = res.limites;
        aplicarLimitesNosFormularios();
        exibirAlertaBanner(
          alerta,
          "sucesso",
          "Limites operacionais das bolsas atualizados e aplicados ao painel.",
        );
        await recarregarDados(true);
      } catch (erro: unknown) {
        exibirAlertaBanner(
          alerta,
          "erro",
          erro instanceof ErroHttp ? erro.message : "Erro ao salvar limites de estoque.",
          true,
        );
      } finally {
        if (btnSalvar instanceof HTMLButtonElement) {
          btnSalvar.disabled = false;
          btnSalvar.textContent = "Salvar limites";
        }
      }
    })();
  });
}

function configurarSaidaBolsas(): void {
  const selectMotivo = document.getElementById("saida-motivo");
  const selectTipo = document.getElementById("saida-filtro-tipo");
  const checkConferencia = document.getElementById("saida-conferencia");
  const btnConfirmar = document.getElementById("btn-confirmar-saida");
  const alerta = document.getElementById("alerta-global");

  if (selectMotivo instanceof HTMLSelectElement) {
    selectMotivo.addEventListener("change", () => {
      estado.saidaMotivo = selectMotivo.value as MotivoBaixa;
      estado.paginaSaida = 1;
      atualizarSecaoSaida();
    });
  }

  if (selectTipo instanceof HTMLSelectElement) {
    selectTipo.addEventListener("change", () => {
      estado.saidaFiltroTipo = selectTipo.value as TipoSanguineo | "";
      estado.paginaSaida = 1;
      atualizarSecaoSaida();
    });
  }

  checkConferencia?.addEventListener("change", atualizarResumoSaida);

  if (btnConfirmar instanceof HTMLButtonElement) {
    btnConfirmar.addEventListener("click", () => {
      void (async () => {
        const ids = [...estado.saidaSelecionadas];
        if (ids.length === 0) return;

        ocultarAlertaBanner(alerta);
        btnConfirmar.disabled = true;
        btnConfirmar.textContent = "Efetivando baixa...";

        let sucesso = 0;
        let primeiroErro: string | null = null;

        for (const id of ids) {
          try {
            await api.baixarBolsa(id, { motivo: estado.saidaMotivo });
            sucesso += 1;
            estado.saidaSelecionadas.delete(id);
          } catch (erro: unknown) {
            if (!primeiroErro) {
              primeiroErro =
                erro instanceof ErroHttp
                  ? erro.message
                  : `Falha na bolsa ${formatarCodigoBolsa(id)}.`;
            }
          }
        }

        if (checkConferencia instanceof HTMLInputElement) {
          checkConferencia.checked = false;
        }

        await recarregarDados(true);

        if (primeiroErro && sucesso === 0) {
          exibirAlertaBanner(alerta, "erro", primeiroErro, true);
        } else if (primeiroErro) {
          exibirAlertaBanner(
            alerta,
            "aviso",
            `${String(sucesso)} bolsa(s) baixada(s). Aviso: ${primeiroErro}`,
            true,
          );
        } else {
          exibirAlertaBanner(
            alerta,
            "sucesso",
            `${String(sucesso)} bolsa(s) baixada(s) como "${ROTULOS_MOTIVO[estado.saidaMotivo]}".`,
          );
          anunciarStatus(`Baixa efetivada para ${String(sucesso)} bolsa(s).`);
        }
      })();
    });
  }
}

function aplicarPermissoesInterface(usuario: UsuarioSessaoDTO): void {
  const perfil = usuario.perfil;
  const setHidden = (id: string, ocultar: boolean) => {
    const el = document.getElementById(id);
    if (el) el.hidden = ocultar;
  };

  const elNome = document.getElementById("usuario-nome");
  const elPerfil = document.getElementById("usuario-perfil");
  const elSaudacao = document.getElementById("titulo-saudacao");
  const elSub = document.getElementById("subtitulo-saudacao");
  const elRespBolsa = document.getElementById("resumo-bolsa-responsavel");
  const elRespSaida = document.getElementById("resumo-saida-responsavel");

  if (elNome) elNome.textContent = usuario.nome;
  if (elPerfil) elPerfil.textContent = ROTULOS_PERFIL[perfil];
  if (elSaudacao) elSaudacao.textContent = obterSaudacao(usuario.nome);
  if (elSub) {
    elSub.textContent = `Uma visão do cuidado que acontece hoje · ${formatarDataExtenso()}`;
  }
  if (elRespBolsa) elRespBolsa.textContent = usuario.nome;
  if (elRespSaida) elRespSaida.textContent = usuario.nome;

  const permiteOperacao = podeVerOperacao(perfil);
  const permiteDoadores = podeGerenciarDoadores(perfil);
  const permiteRegistrar = podeRegistrarBolsas(perfil);
  const permiteBaixar = podeBaixarBolsas(perfil);
  const permiteAuditoria = podeAuditar(perfil);
  const admin = ehAdmin(perfil);

  setHidden("nav-grupo-operacao", !permiteOperacao);
  setHidden("nav-item-doadores", !permiteDoadores);
  setHidden("nav-grupo-cadastros", !permiteRegistrar);
  setHidden("nav-grupo-admin", !permiteAuditoria && !admin);
  setHidden("nav-item-auditoria", !permiteAuditoria);
  setHidden("nav-item-funcionarios", !admin);
  setHidden("nav-item-limites", !admin);
  setHidden("notificacoes-wrapper", !permiteOperacao);

  setHidden("aviso-rbac-doadores", permiteDoadores);
  setHidden("conteudo-doadores", !permiteDoadores);
  setHidden("aviso-rbac-saida", permiteBaixar);

  setHidden("btn-atalho-bolsa", !permiteRegistrar);
  setHidden("btn-atalho-nova-bolsa", !permiteRegistrar);
  setHidden("btn-atalho-novo-doador", !permiteDoadores);
  setHidden("btn-atalho-saida", !permiteBaixar);
}

function configurarNavegacaoEControles(): void {
  inicializarBotaoTema();
  construirFiltrosTipoBolsa();

  document.querySelectorAll<HTMLButtonElement>(".sidebar-nav button[data-view]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const alvo = btn.dataset["view"] as ViewId | undefined;
      if (alvo) {
        ocultarAlertaBanner(document.getElementById("alerta-global"));
        navegarPara(alvo, true, true);
      }
    });
  });

  document.querySelectorAll<HTMLButtonElement>("button[data-nav-alvo]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const alvo = btn.dataset["navAlvo"] as ViewId | undefined;
      if (alvo) {
        ocultarAlertaBanner(document.getElementById("alerta-global"));
        navegarPara(alvo, true, true);
      }
    });
  });

  document
    .querySelectorAll<HTMLButtonElement>("#filtros-bolsas-status button[data-filtro-status]")
    .forEach((btn) => {
      btn.addEventListener("click", () => {
        const valor = btn.dataset["filtroStatus"] as FiltroStatusBolsa | undefined;
        if (!valor) return;
        estado.filtroStatusBolsa = valor;
        estado.paginaBolsas = 1;
        atualizarBotoesFiltroBolsas();
        atualizarTabelaBolsas();
      });
    });

  // Busca e filtros internos de Doadores
  const buscaDoadoresInput = document.getElementById("busca-doadores");
  if (buscaDoadoresInput instanceof HTMLInputElement) {
    buscaDoadoresInput.addEventListener("input", () => {
      estado.buscaDoadores = buscaDoadoresInput.value;
      estado.paginaDoadores = 1;
      atualizarTabelaDoadores();
    });
  }
  const filtroDoadoresTipo = document.getElementById("filtro-doadores-tipo");
  if (filtroDoadoresTipo instanceof HTMLSelectElement) {
    filtroDoadoresTipo.addEventListener("change", () => {
      estado.filtroDoadoresTipo = filtroDoadoresTipo.value as TipoSanguineo | "";
      estado.paginaDoadores = 1;
      atualizarTabelaDoadores();
    });
  }
  document.getElementById("btn-limpar-filtro-doadores")?.addEventListener("click", () => {
    estado.buscaDoadores = "";
    estado.filtroDoadoresTipo = "";
    estado.paginaDoadores = 1;
    if (buscaDoadoresInput instanceof HTMLInputElement) buscaDoadoresInput.value = "";
    if (filtroDoadoresTipo instanceof HTMLSelectElement) filtroDoadoresTipo.value = "";
    atualizarTabelaDoadores();
  });

  // Busca e filtros internos de Estoque de bolsas
  const buscaBolsasInput = document.getElementById("busca-bolsas");
  if (buscaBolsasInput instanceof HTMLInputElement) {
    buscaBolsasInput.addEventListener("input", () => {
      estado.buscaBolsas = buscaBolsasInput.value;
      estado.paginaBolsas = 1;
      atualizarTabelaBolsas();
    });
  }
  document.getElementById("btn-limpar-filtro-bolsas")?.addEventListener("click", () => {
    estado.buscaBolsas = "";
    estado.filtroStatusBolsa = "todas";
    estado.filtroTipoBolsa = "";
    estado.paginaBolsas = 1;
    if (buscaBolsasInput instanceof HTMLInputElement) buscaBolsasInput.value = "";
    atualizarBotoesFiltroBolsas();
    atualizarTabelaBolsas();
  });

  // Busca e filtros internos de Auditoria
  const buscaAuditoriaInput = document.getElementById("busca-auditoria");
  if (buscaAuditoriaInput instanceof HTMLInputElement) {
    buscaAuditoriaInput.addEventListener("input", () => {
      estado.buscaAuditoria = buscaAuditoriaInput.value;
      estado.paginaAuditoria = 1;
      atualizarTabelaAuditoria();
    });
  }
  const filtroAuditoriaEntidade = document.getElementById("filtro-auditoria-entidade");
  if (filtroAuditoriaEntidade instanceof HTMLSelectElement) {
    filtroAuditoriaEntidade.addEventListener("change", () => {
      estado.filtroAuditoriaEntidade = filtroAuditoriaEntidade.value;
      estado.paginaAuditoria = 1;
      atualizarTabelaAuditoria();
    });
  }
  inicializarOrdenacaoTabelas();
  document.getElementById("btn-limpar-filtro-auditoria")?.addEventListener("click", () => {
    estado.buscaAuditoria = "";
    estado.filtroAuditoriaEntidade = "";
    estado.paginaAuditoria = 1;
    if (buscaAuditoriaInput instanceof HTMLInputElement) buscaAuditoriaInput.value = "";
    if (filtroAuditoriaEntidade instanceof HTMLSelectElement) filtroAuditoriaEntidade.value = "";
    atualizarTabelaAuditoria();
  });
  document.getElementById("btn-atualizar-auditoria")?.addEventListener("click", () => {
    void recarregarDados(false);
  });

  // Popover de notificações do sino
  const btnAlertas = document.getElementById("btn-alertas");
  const popoverAlertas = document.getElementById("popover-alertas");
  const btnFecharPopover = document.getElementById("btn-fechar-popover");

  btnAlertas?.addEventListener("click", (ev) => {
    ev.stopPropagation();
    if (!popoverAlertas) return;
    const abrir = popoverAlertas.hidden;
    popoverAlertas.hidden = !abrir;
    btnAlertas.setAttribute("aria-expanded", String(abrir));
    if (abrir) {
      if (estado.assinaturaAlertasAtual) {
        estado.alertasLidosAssinatura = estado.assinaturaAlertasAtual;
        salvarAlertasLidos(estado.assinaturaAlertasAtual);
      }
      const badgeTop = document.getElementById("badge-alertas");
      if (badgeTop) badgeTop.hidden = true;

      const primeiroItem = popoverAlertas.querySelector<HTMLElement>("button");
      primeiroItem?.focus();
    }
  });

  btnFecharPopover?.addEventListener("click", () => {
    fecharPopoverAlertas(true);
  });

  document.addEventListener("click", (ev) => {
    if (!popoverAlertas || popoverAlertas.hidden) return;
    const alvo = ev.target;
    if (alvo instanceof Node && !popoverAlertas.contains(alvo) && !btnAlertas?.contains(alvo)) {
      fecharPopoverAlertas(false);
    }
  });

  document.addEventListener("keydown", (ev) => {
    if (ev.key === "Escape" && popoverAlertas && !popoverAlertas.hidden) {
      fecharPopoverAlertas(true);
      return;
    }
    if (ev.key === "Escape" && sidebar?.classList.contains("aberta")) {
      fecharSidebarMobile();
      if (btnMenu instanceof HTMLElement) btnMenu.focus();
    }
  });

  const btnAtualizar = document.getElementById("btn-atualizar-agora");
  btnAtualizar?.addEventListener("click", () => {
    void (async () => {
      if (btnAtualizar instanceof HTMLButtonElement) {
        btnAtualizar.disabled = true;
        btnAtualizar.classList.add("atualizando");
      }
      try {
        await recarregarDados(false);
      } finally {
        if (btnAtualizar instanceof HTMLButtonElement) {
          btnAtualizar.disabled = false;
          btnAtualizar.classList.remove("atualizando");
        }
      }
    })();
  });

  document.getElementById("btn-logout")?.addEventListener("click", () => {
    void (async () => {
      pararPolling();
      if (controleSessao) {
        await controleSessao.encerrar("logout");
        return;
      }
      try {
        await api.logout();
      } catch {
        // Continua redirecionamento mesmo em falha de rede.
      }
      window.location.replace(ROTA_LOGIN);
    })();
  });

  const btnMenu = document.getElementById("btn-menu-mobile");
  const sidebar = document.getElementById("sidebar");
  const backdrop = document.getElementById("sidebar-backdrop");
  btnMenu?.addEventListener("click", () => {
    const aberta = sidebar?.classList.toggle("aberta") ?? false;
    if (backdrop) backdrop.hidden = !aberta;
    btnMenu.setAttribute("aria-expanded", String(aberta));
  });
  backdrop?.addEventListener("click", fecharSidebarMobile);

  document.addEventListener("visibilitychange", () => {
    if (!document.hidden && estado.usuario) {
      void recarregarDados(true);
    }
  });
}

let doadorEmEdicaoId: number | null = null;
let funcionarioEmEdicaoId: number | null = null;
let focoAntesModalEdicao: HTMLElement | null = null;

function abrirModalEditarDoador(doador: DoadorPublicoDTO): void {
  const dialog = document.getElementById("modal-editar-doador");
  const form = document.getElementById("form-editar-doador");
  const meta = document.getElementById("editar-doador-meta");
  const nomeEl = document.getElementById("editar-doador-nome");
  const contatoEl = document.getElementById("editar-doador-contato");
  const tipoEl = document.getElementById("editar-doador-tipo");
  const ajudaTipo = document.getElementById("ajuda-editar-doador-tipo");

  if (
    !(dialog instanceof HTMLDialogElement) ||
    !(form instanceof HTMLFormElement) ||
    !(nomeEl instanceof HTMLInputElement) ||
    !(contatoEl instanceof HTMLInputElement) ||
    !(tipoEl instanceof HTMLSelectElement)
  ) {
    return;
  }

  limparErrosFormulario(form);
  doadorEmEdicaoId = doador.id;
  focoAntesModalEdicao =
    document.activeElement instanceof HTMLElement ? document.activeElement : null;

  const possuiBolsas = estado.bolsas.some((b) => b.doadorId === doador.id);

  if (meta) {
    meta.textContent = `CPF: ${doador.cpfMascarado} · Termo LGPD v${doador.versaoTermo} (${formatarDataBr(doador.consentimentoEm)})`;
  }
  nomeEl.value = doador.nome;
  contatoEl.value = formatarContatoInput(doador.contato);
  tipoEl.value = doador.tipoSanguineo;
  tipoEl.disabled = possuiBolsas;
  if (ajudaTipo) {
    ajudaTipo.textContent = possuiBolsas
      ? "Bloqueado porque este doador já possui bolsas registradas (rastreabilidade sanitária)."
      : "Editável enquanto não houver bolsas vinculadas a este doador.";
  }

  dialog.showModal();
  nomeEl.focus();
}

function configurarModalEditarDoador(): void {
  const dialog = document.getElementById("modal-editar-doador");
  const form = document.getElementById("form-editar-doador");
  const contatoEl = document.getElementById("editar-doador-contato");
  const btnCancelar = document.getElementById("btn-cancelar-editar-doador");
  const btnSalvar = document.getElementById("btn-salvar-editar-doador");
  const alerta = document.getElementById("alerta-global");

  if (!(dialog instanceof HTMLDialogElement) || !(form instanceof HTMLFormElement)) return;
  vincularLimpezaErroAoEditar(form);

  if (contatoEl instanceof HTMLInputElement) {
    contatoEl.addEventListener("input", () => {
      contatoEl.value = formatarContatoInput(contatoEl.value);
    });
  }

  const fechar = () => {
    doadorEmEdicaoId = null;
    if (dialog.open) dialog.close();
    focoAntesModalEdicao?.focus();
    focoAntesModalEdicao = null;
  };

  btnCancelar?.addEventListener("click", fechar);
  dialog.addEventListener("cancel", (ev) => {
    ev.preventDefault();
    fechar();
  });

  form.addEventListener("submit", (ev) => {
    ev.preventDefault();
    void (async () => {
      if (doadorEmEdicaoId === null) return;
      limparErrosFormulario(form);
      ocultarAlertaBanner(alerta);

      const nomeEl = document.getElementById("editar-doador-nome");
      const tipoEl = document.getElementById("editar-doador-tipo");
      if (
        !(nomeEl instanceof HTMLInputElement) ||
        !(contatoEl instanceof HTMLInputElement) ||
        !(tipoEl instanceof HTMLSelectElement)
      ) {
        return;
      }

      let valido = true;
      const nome = nomeEl.value.trim();
      const contato = contatoEl.value.trim();
      const tipo = tipoEl.value as TipoSanguineo;

      if (nome.length < 3 || nome.length > 120) {
        exibirErroCampo(
          nomeEl,
          "erro-editar-doador-nome",
          "Informe o nome completo (3 a 120 caracteres).",
        );
        valido = false;
      }
      if (!validarContato(contato)) {
        exibirErroCampo(
          contatoEl,
          "erro-editar-doador-contato",
          "Informe um telefone válido ((DD) 9 XXXX-XXXX) ou e-mail válido.",
        );
        valido = false;
      }
      if (!valido) {
        focarPrimeiroErro(form);
        return;
      }

      if (btnSalvar instanceof HTMLButtonElement) {
        btnSalvar.disabled = true;
        btnSalvar.textContent = "Salvando...";
      }

      try {
        const payload = tipoEl.disabled
          ? { nome, contato }
          : { nome, contato, tipoSanguineo: tipo };
        const res = await api.atualizarDoador(doadorEmEdicaoId, payload);
        fechar();
        exibirAlertaBanner(
          alerta,
          "sucesso",
          `Cadastro do doador ${res.doador.nome} atualizado com sucesso.`,
        );
        anunciarStatus(`Cadastro do doador ${res.doador.nome} atualizado.`);
        await recarregarDados(true);
      } catch (erro: unknown) {
        exibirToast(
          "erro",
          erro instanceof ErroHttp ? erro.message : "Não foi possível atualizar o doador.",
        );
      } finally {
        if (btnSalvar instanceof HTMLButtonElement) {
          btnSalvar.disabled = false;
          btnSalvar.textContent = "Salvar alterações";
        }
      }
    })();
  });
}

function abrirModalEditarFuncionario(func: FuncionarioPublicoDTO): void {
  const dialog = document.getElementById("modal-editar-funcionario");
  const form = document.getElementById("form-editar-funcionario");
  const meta = document.getElementById("editar-func-meta");
  const nomeEl = document.getElementById("editar-func-nome");
  const contatoEl = document.getElementById("editar-func-contato");
  const perfilEl = document.getElementById("editar-func-perfil");
  const ajudaPerfil = document.getElementById("ajuda-editar-func-perfil");

  if (
    !(dialog instanceof HTMLDialogElement) ||
    !(form instanceof HTMLFormElement) ||
    !(nomeEl instanceof HTMLInputElement) ||
    !(contatoEl instanceof HTMLInputElement) ||
    !(perfilEl instanceof HTMLSelectElement)
  ) {
    return;
  }

  limparErrosFormulario(form);
  funcionarioEmEdicaoId = func.id;
  focoAntesModalEdicao =
    document.activeElement instanceof HTMLElement ? document.activeElement : null;

  const ehPropriaSessao = estado.usuario?.id === func.id;
  const emailExibido = func.email ?? (func.contato.includes("@") ? func.contato : null);

  if (meta) {
    meta.textContent = emailExibido
      ? `Funcionário #${String(func.id)} · ${emailExibido} · CPF: ${func.cpfMascarado}`
      : `Funcionário #${String(func.id)} · CPF: ${func.cpfMascarado}`;
  }
  nomeEl.value = func.nome;
  contatoEl.value = func.contato.includes("@") ? "" : formatarTelefoneInput(func.contato);
  perfilEl.value = func.perfil;
  perfilEl.disabled = ehPropriaSessao;
  if (ajudaPerfil) {
    ajudaPerfil.textContent = ehPropriaSessao
      ? "Não é possível alterar o perfil da própria conta de administrador."
      : "A mudança de perfil entra em vigor na próxima requisição do usuário.";
  }

  dialog.showModal();
  nomeEl.focus();
}

function configurarModalEditarFuncionario(): void {
  const dialog = document.getElementById("modal-editar-funcionario");
  const form = document.getElementById("form-editar-funcionario");
  const contatoEl = document.getElementById("editar-func-contato");
  const btnCancelar = document.getElementById("btn-cancelar-editar-func");
  const btnSalvar = document.getElementById("btn-salvar-editar-func");
  const alerta = document.getElementById("alerta-global");

  if (!(dialog instanceof HTMLDialogElement) || !(form instanceof HTMLFormElement)) return;
  vincularLimpezaErroAoEditar(form);

  if (contatoEl instanceof HTMLInputElement) {
    contatoEl.addEventListener("input", () => {
      contatoEl.value = formatarTelefoneInput(contatoEl.value);
    });
  }

  const fechar = () => {
    funcionarioEmEdicaoId = null;
    if (dialog.open) dialog.close();
    focoAntesModalEdicao?.focus();
    focoAntesModalEdicao = null;
  };

  btnCancelar?.addEventListener("click", fechar);
  dialog.addEventListener("cancel", (ev) => {
    ev.preventDefault();
    fechar();
  });

  form.addEventListener("submit", (ev) => {
    ev.preventDefault();
    void (async () => {
      if (funcionarioEmEdicaoId === null) return;
      limparErrosFormulario(form);
      ocultarAlertaBanner(alerta);

      const nomeEl = document.getElementById("editar-func-nome");
      const perfilEl = document.getElementById("editar-func-perfil");
      if (
        !(nomeEl instanceof HTMLInputElement) ||
        !(contatoEl instanceof HTMLInputElement) ||
        !(perfilEl instanceof HTMLSelectElement)
      ) {
        return;
      }

      let valido = true;
      const nome = nomeEl.value.trim();
      const contato = contatoEl.value.trim();
      const perfil = perfilEl.value as PerfilFuncionario;

      if (nome.length < 3 || nome.length > 120) {
        exibirErroCampo(
          nomeEl,
          "erro-editar-func-nome",
          "Informe o nome completo (3 a 120 caracteres).",
        );
        valido = false;
      }
      if (!validarTelefone(contato)) {
        exibirErroCampo(
          contatoEl,
          "erro-editar-func-contato",
          "Informe um telefone válido ((DD) 9 XXXX-XXXX).",
        );
        valido = false;
      }
      if (!valido) {
        focarPrimeiroErro(form);
        return;
      }

      if (btnSalvar instanceof HTMLButtonElement) {
        btnSalvar.disabled = true;
        btnSalvar.textContent = "Salvando...";
      }

      try {
        const res = await api.atualizarFuncionario(funcionarioEmEdicaoId, {
          nome,
          contato,
          perfil,
        });
        if (estado.usuario && res.funcionario.id === estado.usuario.id) {
          estado.usuario = { ...estado.usuario, nome: res.funcionario.nome };
          aplicarPermissoesInterface(estado.usuario);
        }
        fechar();
        exibirAlertaBanner(
          alerta,
          "sucesso",
          `Cadastro de ${res.funcionario.nome} atualizado com sucesso.`,
        );
        anunciarStatus(`Cadastro do funcionário ${res.funcionario.nome} atualizado.`);
        await recarregarDados(true);
      } catch (erro: unknown) {
        exibirToast(
          "erro",
          erro instanceof ErroHttp ? erro.message : "Não foi possível atualizar o funcionário.",
        );
      } finally {
        if (btnSalvar instanceof HTMLButtonElement) {
          btnSalvar.disabled = false;
          btnSalvar.textContent = "Salvar alterações";
        }
      }
    })();
  });
}

/** Controle de expiração por inatividade; só existe após a sessão ser validada. */
let controleSessao: ControleSessao | null = null;

function tratarSessaoInvalida(): void {
  if (controleSessao) {
    void controleSessao.encerrar("sessao-invalida");
  } else {
    window.location.replace(ROTA_LOGIN);
  }
}

async function inicializar(): Promise<void> {
  configurarNavegacaoEControles();
  configurarFormularioDoador();
  configurarFormularioBolsa();
  configurarFormularioFuncionario();
  configurarFormularioLimites();
  configurarSaidaBolsas();
  configurarModalEditarDoador();
  configurarModalEditarFuncionario();

  try {
    const sessao = await api.me();
    estado.usuario = sessao.usuario;
    controleSessao = iniciarControleSessao({ aoEncerrar: pararPolling });
    aplicarPermissoesInterface(sessao.usuario);

    const hash = window.location.hash.replace("#", "") as ViewId;
    const padrao: ViewId = sessao.usuario.perfil === "gestor" ? "auditoria" : "visao-geral";
    navegarPara(TODAS_VIEWS.includes(hash) ? hash : padrao, false, true);

    await recarregarDados(false);
    iniciarPolling();
  } catch {
    if (controleSessao) {
      tratarSessaoInvalida();
    } else {
      window.location.replace(ROTA_LOGIN);
    }
  }
}

void inicializar();
