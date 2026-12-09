/**
 * DONO: P4 (frontend).
 * Gerenciador de inatividade (idle timer) independente de UI.
 *
 * - Baseado em prazos (timestamps), não em um único setTimeout: se a aba for congelada ou o
 *   navegador atrasar timers em segundo plano, o próximo tique recalcula o estado corretamente.
 * - Eventos de atividade passam por throttle (THROTTLE_ATIVIDADE_MS) e são IGNORADOS enquanto o
 *   aviso estiver aberto: só a confirmação explícita (`confirmarPresenca`) renova a sessão.
 * - Sincroniza a última atividade entre abas via localStorage (apenas timestamps, sem dados
 *   pessoais), para que trabalhar em uma aba não derrube a outra.
 */
import {
  IDLE_TIMEOUT_MS,
  INTERVALO_PING_ATIVIDADE_MS,
  THROTTLE_ATIVIDADE_MS,
  WARNING_COUNTDOWN_MS,
  type MotivoFimSessao,
  ehMotivoFimSessao,
} from "../../shared/sessao.ts";

export const EVENTOS_ATIVIDADE = [
  "mousemove",
  "mousedown",
  "keydown",
  "touchstart",
  "scroll",
  "click",
] as const;

export const CHAVE_ULTIMA_ATIVIDADE = "hemovida:sessao:ultima-atividade";
export const CHAVE_SESSAO_ENCERRADA = "hemovida:sessao:encerrada";

export type EstadoInatividade = "parado" | "ativo" | "aviso" | "expirado";

export interface ArmazenamentoCompartilhado {
  getItem(chave: string): string | null;
  setItem(chave: string, valor: string): void;
}

export interface OpcoesGerenciadorInatividade {
  /** Alvo dos eventos de atividade (normalmente `window`). */
  alvo: EventTarget;
  /** Documento para `visibilitychange` (opcional). */
  documento?: Pick<Document, "addEventListener" | "removeEventListener" | "hidden">;
  armazenamento?: ArmazenamentoCompartilhado | null;
  agora?: () => number;
  inatividadeMs?: number;
  avisoMs?: number;
  intervaloPingMs?: number;
  throttleMs?: number;
  intervaloTiqueMs?: number;
  /** Abre o aviso. `restanteMs` = tempo até o logout automático. */
  aoAvisar: (restanteMs: number) => void;
  /** Chamado a cada tique enquanto o aviso está aberto. */
  aoTique: (restanteMs: number) => void;
  /** Prazo de aviso esgotado sem confirmação. */
  aoExpirar: () => void;
  /** Atividade real detectada e a última renovação no servidor ficou "velha". */
  aoRenovarPorAtividade: () => void;
  /** Atividade em outra aba fechou o aviso desta aba. */
  aoRetomar?: () => void;
  /** Outra aba encerrou a sessão. */
  aoEncerrarEmOutraAba?: (motivo: MotivoFimSessao) => void;
}

export class GerenciadorInatividade {
  private estadoAtual: EstadoInatividade = "parado";
  private ultimaAtividade = 0;
  private ultimoRegistroAtividade = 0;
  private ultimaRenovacao = 0;
  private prazoExpiracao = 0;
  private tiqueId: ReturnType<typeof setInterval> | null = null;

  private readonly agora: () => number;
  private readonly inatividadeMs: number;
  private readonly avisoMs: number;
  private readonly intervaloPingMs: number;
  private readonly throttleMs: number;
  private readonly intervaloTiqueMs: number;
  private readonly armazenamento: ArmazenamentoCompartilhado | null;

  public constructor(private readonly opcoes: OpcoesGerenciadorInatividade) {
    this.agora = opcoes.agora ?? (() => Date.now());
    this.inatividadeMs = opcoes.inatividadeMs ?? IDLE_TIMEOUT_MS;
    this.avisoMs = opcoes.avisoMs ?? WARNING_COUNTDOWN_MS;
    this.intervaloPingMs = opcoes.intervaloPingMs ?? INTERVALO_PING_ATIVIDADE_MS;
    this.throttleMs = opcoes.throttleMs ?? THROTTLE_ATIVIDADE_MS;
    this.intervaloTiqueMs = opcoes.intervaloTiqueMs ?? 1000;
    this.armazenamento = opcoes.armazenamento ?? null;
  }

  public get estado(): EstadoInatividade {
    return this.estadoAtual;
  }

  /** Inicia após login/sessão validada. A própria carga da página conta como atividade. */
  public iniciar(): void {
    if (this.estadoAtual !== "parado") return;
    this.estadoAtual = "ativo";
    const agora = this.agora();
    this.ultimaAtividade = agora;
    this.ultimoRegistroAtividade = agora;
    this.ultimaRenovacao = agora;
    this.publicar(CHAVE_ULTIMA_ATIVIDADE, String(agora));

    for (const tipo of EVENTOS_ATIVIDADE) {
      this.opcoes.alvo.addEventListener(tipo, this.aoEventoAtividade, {
        capture: true,
        passive: true,
      });
    }
    this.opcoes.alvo.addEventListener("storage", this.aoStorage);
    this.opcoes.documento?.addEventListener("visibilitychange", this.aoVisibilidade);
    this.tiqueId = setInterval(this.tique, this.intervaloTiqueMs);
  }

  public parar(): void {
    for (const tipo of EVENTOS_ATIVIDADE) {
      this.opcoes.alvo.removeEventListener(tipo, this.aoEventoAtividade, { capture: true });
    }
    this.opcoes.alvo.removeEventListener("storage", this.aoStorage);
    this.opcoes.documento?.removeEventListener("visibilitychange", this.aoVisibilidade);
    if (this.tiqueId !== null) {
      clearInterval(this.tiqueId);
      this.tiqueId = null;
    }
    if (this.estadoAtual !== "expirado") this.estadoAtual = "parado";
  }

  /** Usuário confirmou presença e o servidor renovou a sessão com sucesso. */
  public confirmarPresenca(): void {
    if (this.estadoAtual === "parado" || this.estadoAtual === "expirado") return;
    const agora = this.agora();
    this.estadoAtual = "ativo";
    this.ultimaAtividade = agora;
    this.ultimoRegistroAtividade = agora;
    this.ultimaRenovacao = agora;
    this.publicar(CHAVE_ULTIMA_ATIVIDADE, String(agora));
  }

  /** Avisa as outras abas que a sessão terminou. */
  public anunciarEncerramento(motivo: MotivoFimSessao): void {
    this.publicar(CHAVE_SESSAO_ENCERRADA, JSON.stringify({ motivo, em: this.agora() }));
  }

  /** Tempo restante até o logout automático (útil para testes e depuração). */
  public restanteMs(): number {
    return Math.max(0, this.ultimaAtividade + this.inatividadeMs + this.avisoMs - this.agora());
  }

  // -------------------------------------------------------------------------

  private readonly aoEventoAtividade = (): void => {
    if (this.estadoAtual !== "ativo") return; // durante o aviso, só o botão conta
    const agora = this.agora();
    if (agora - this.ultimoRegistroAtividade < this.throttleMs) return;

    // Se o prazo já passou (ex.: aba congelada), não "ressuscita" a sessão com um mousemove.
    if (agora - this.ultimaAtividade >= this.inatividadeMs) {
      this.tique();
      return;
    }

    this.ultimoRegistroAtividade = agora;
    this.ultimaAtividade = agora;
    this.publicar(CHAVE_ULTIMA_ATIVIDADE, String(agora));

    if (agora - this.ultimaRenovacao >= this.intervaloPingMs) {
      this.ultimaRenovacao = agora;
      this.opcoes.aoRenovarPorAtividade();
    }
  };

  private readonly aoStorage = (evento: Event): void => {
    if (!(typeof StorageEvent !== "undefined" && evento instanceof StorageEvent)) return;
    if (evento.key === CHAVE_ULTIMA_ATIVIDADE && evento.newValue) {
      this.aoAtividadeExterna(Number(evento.newValue));
    } else if (evento.key === CHAVE_SESSAO_ENCERRADA && evento.newValue) {
      this.aoEncerramentoExterno(evento.newValue);
    }
  };

  /** Exposto para testes: aplica atividade registrada por outra aba. */
  public aoAtividadeExterna(instante: number): void {
    if (!Number.isFinite(instante) || instante <= this.ultimaAtividade) return;
    if (this.estadoAtual === "parado" || this.estadoAtual === "expirado") return;
    if (instante > this.agora() + 5_000) return; // ignora relógio adulterado/futuro
    this.ultimaAtividade = instante;
    this.ultimoRegistroAtividade = instante;
    // A outra aba é responsável pela renovação no servidor quando houve atividade nela.
    this.ultimaRenovacao = Math.max(this.ultimaRenovacao, instante);
    if (this.estadoAtual === "aviso") {
      this.estadoAtual = "ativo";
      this.opcoes.aoRetomar?.();
    }
  }

  private aoEncerramentoExterno(valor: string): void {
    if (this.estadoAtual === "parado" || this.estadoAtual === "expirado") return;
    let motivo: MotivoFimSessao = "sessao-invalida";
    try {
      const dados = JSON.parse(valor) as { motivo?: unknown };
      if (ehMotivoFimSessao(dados.motivo)) motivo = dados.motivo;
    } catch {
      // Valor inesperado: trata como sessão inválida.
    }
    this.estadoAtual = "expirado";
    this.parar();
    this.opcoes.aoEncerrarEmOutraAba?.(motivo);
  }

  private readonly aoVisibilidade = (): void => {
    if (!this.opcoes.documento?.hidden) this.tique();
  };

  private readonly tique = (): void => {
    if (this.estadoAtual === "parado" || this.estadoAtual === "expirado") return;
    this.sincronizarComOutrasAbas();

    const agora = this.agora();
    const ocioso = agora - this.ultimaAtividade;
    this.prazoExpiracao = this.ultimaAtividade + this.inatividadeMs + this.avisoMs;
    const restante = this.prazoExpiracao - agora;

    if (restante <= 0) {
      this.estadoAtual = "expirado";
      this.parar();
      this.opcoes.aoExpirar();
      return;
    }

    if (this.estadoAtual === "ativo" && ocioso >= this.inatividadeMs) {
      this.estadoAtual = "aviso";
      this.opcoes.aoAvisar(restante);
      return;
    }

    if (this.estadoAtual === "aviso") {
      this.opcoes.aoTique(restante);
    }
  };

  private sincronizarComOutrasAbas(): void {
    const valor = this.ler(CHAVE_ULTIMA_ATIVIDADE);
    if (valor) this.aoAtividadeExterna(Number(valor));
  }

  private publicar(chave: string, valor: string): void {
    try {
      this.armazenamento?.setItem(chave, valor);
    } catch {
      // Armazenamento indisponível (modo privado/cota): segue só com o estado local.
    }
  }

  private ler(chave: string): string | null {
    try {
      return this.armazenamento?.getItem(chave) ?? null;
    } catch {
      return null;
    }
  }
}
