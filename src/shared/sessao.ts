/**
 * DONO: P1 (sessão) com P4 (frontend).
 * Política única de expiração de sessão por inatividade, compartilhada entre navegador e servidor.
 *
 * Linha do tempo (pior caso) a partir da última atividade do usuário (t0):
 *   t0 + IDLE_TIMEOUT_MS                          → modal "Você está aí?" com cronômetro
 *   t0 + IDLE_TIMEOUT_MS + WARNING_COUNTDOWN_MS   → logout automático no navegador
 *   último ping + JANELA_SESSAO_SERVIDOR_MS        → servidor passa a responder 401
 *
 * O navegador só renova a sessão no servidor (POST /api/auth/refresh) quando há atividade real,
 * no máximo uma vez a cada INTERVALO_PING_ATIVIDADE_MS. O polling automático do painel NÃO renova
 * a sessão. Por isso a janela do servidor precisa cobrir: inatividade + aviso + intervalo de ping
 * + uma folga para latência de rede e atraso de timers em abas em segundo plano.
 */

/** Tempo sem atividade até exibir o aviso: 5 minutos. */
export const IDLE_TIMEOUT_MS = 5 * 60 * 1000;

/** Duração do cronômetro regressivo do modal "Você está aí?": 60 segundos. */
export const WARNING_COUNTDOWN_MS = 60 * 1000;

/** Intervalo mínimo entre renovações de sessão disparadas por atividade do usuário. */
export const INTERVALO_PING_ATIVIDADE_MS = 60 * 1000;

/** Folga para latência e timers atrasados pelo navegador. */
export const FOLGA_SESSAO_MS = 30 * 1000;

/** Prazo máximo que o servidor aceita desde a última renovação (backstop do lado servidor). */
export const JANELA_SESSAO_SERVIDOR_MS =
  IDLE_TIMEOUT_MS + WARNING_COUNTDOWN_MS + INTERVALO_PING_ATIVIDADE_MS + FOLGA_SESSAO_MS;

/** Throttle dos eventos de atividade (mousemove, scroll...) para não processar cada pixel. */
export const THROTTLE_ATIVIDADE_MS = 1000;

/** Motivos aceitos em /login.html?motivo=... (lista fechada: nada é refletido da URL). */
export const MOTIVOS_FIM_SESSAO = ["inatividade", "sessao-invalida", "logout"] as const;
export type MotivoFimSessao = (typeof MOTIVOS_FIM_SESSAO)[number];

export const MENSAGENS_FIM_SESSAO: Readonly<Record<MotivoFimSessao, string>> = {
  inatividade: "Sessão expirada por inatividade. Faça login novamente.",
  "sessao-invalida": "Sua sessão expirou ou não é mais válida. Faça login novamente.",
  logout: "Você saiu do sistema com segurança.",
};

export function ehMotivoFimSessao(valor: unknown): valor is MotivoFimSessao {
  return typeof valor === "string" && (MOTIVOS_FIM_SESSAO as readonly string[]).includes(valor);
}

export interface RenovarSessaoResponseDTO {
  /** Instante (ISO 8601) em que o servidor deixará de aceitar a sessão sem nova renovação. */
  expiraEm: string;
}
