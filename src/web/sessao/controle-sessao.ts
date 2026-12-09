/**
 * DONO: P4 (frontend).
 * Orquestra a expiração de sessão por inatividade no painel autenticado:
 * idle timer → modal "Você está aí?" → renovar (POST /api/auth/refresh) ou logout automático.
 * Também centraliza o tratamento de 401 vindo de qualquer chamada da API.
 *
 * O token nunca é lido pelo JavaScript: a sessão vive só no cookie HttpOnly; aqui lidamos
 * apenas com o resultado (200/401) das chamadas.
 */
import { WARNING_COUNTDOWN_MS, type MotivoFimSessao } from "../../shared/sessao.ts";
import { anunciarStatus } from "../a11y/index.ts";
import { api, definirTratadorSessaoInvalida, ErroHttp } from "../api-client.ts";
import { GerenciadorInatividade } from "./idle-manager.ts";
import { criarModalInatividade, type ModalInatividade } from "./modal-inatividade.ts";

export const ROTA_LOGIN = "/login.html";
const TEMPO_MAXIMO_LOGOUT_MS = 3000;

export interface OpcoesControleSessao {
  /** Limpeza do estado local da página antes do redirecionamento (ex.: parar polling). */
  aoEncerrar?: () => void;
}

export interface ControleSessao {
  encerrar(motivo: MotivoFimSessao): Promise<void>;
  parar(): void;
}

export function urlLogin(motivo?: MotivoFimSessao): string {
  return motivo ? `${ROTA_LOGIN}?motivo=${encodeURIComponent(motivo)}` : ROTA_LOGIN;
}

function obterArmazenamento(): Storage | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

export function iniciarControleSessao(opcoes: OpcoesControleSessao = {}): ControleSessao {
  let encerrando = false;
  let renovando = false;
  let modal: ModalInatividade | null = null;
  const estaEncerrando = (): boolean => encerrando;

  const limparEstadoLocal = (): void => {
    gerenciador.parar();
    definirTratadorSessaoInvalida(null);
    modal?.destruir();
    modal = null;
    try {
      opcoes.aoEncerrar?.();
    } catch {
      // A limpeza local nunca deve impedir o redirecionamento.
    }
  };

  /** Logout definitivo: servidor limpa o cookie/revoga o token; front limpa estado e redireciona. */
  const encerrar = async (motivo: MotivoFimSessao, avisarOutrasAbas = true): Promise<void> => {
    if (encerrando) return;
    encerrando = true;
    if (avisarOutrasAbas) gerenciador.anunciarEncerramento(motivo);
    limparEstadoLocal();
    try {
      await Promise.race([
        api.logout(motivo),
        new Promise((resolve) => window.setTimeout(resolve, TEMPO_MAXIMO_LOGOUT_MS)),
      ]);
    } catch {
      // Falha de rede: o cookie expira sozinho no servidor (prazo assinado + Max-Age).
    }
    window.location.replace(urlLogin(motivo));
  };

  const obterModal = (): ModalInatividade => {
    modal ??= criarModalInatividade({
      duracaoTotalMs: WARNING_COUNTDOWN_MS,
      aoContinuar: () => {
        void continuar();
      },
      aoSair: () => {
        void encerrar("logout");
      },
    });
    return modal;
  };

  const continuar = async (): Promise<void> => {
    if (renovando || estaEncerrando()) return;
    renovando = true;
    const m = obterModal();
    m.definirOcupado(true);
    try {
      await api.renovarSessao();
      if (estaEncerrando()) return;
      gerenciador.confirmarPresenca();
      m.fechar();
      anunciarStatus("Sessão renovada. Você continua conectado.");
    } catch (erro: unknown) {
      if (erro instanceof ErroHttp && erro.status === 401) {
        void encerrar("sessao-invalida");
        return;
      }
      m.mostrarErro(
        "Não foi possível renovar a sessão. Verifique sua conexão e tente novamente antes que o tempo acabe.",
      );
    } finally {
      renovando = false;
      if (!estaEncerrando()) modal?.definirOcupado(false);
    }
  };

  const gerenciador = new GerenciadorInatividade({
    alvo: window,
    documento: document,
    armazenamento: obterArmazenamento(),
    aoAvisar: (restanteMs) => {
      obterModal().abrir(restanteMs);
    },
    aoTique: (restanteMs) => {
      modal?.atualizar(restanteMs);
    },
    aoExpirar: () => {
      void encerrar("inatividade");
    },
    aoRenovarPorAtividade: () => {
      // 401 aqui é tratado pelo tratador global; outras falhas (rede) são toleradas:
      // a próxima atividade tenta de novo e a janela do servidor tem folga.
      api.renovarSessao().catch(() => undefined);
    },
    aoRetomar: () => {
      modal?.fechar();
    },
    aoEncerrarEmOutraAba: (motivo) => {
      void encerrar(motivo, false);
    },
  });

  definirTratadorSessaoInvalida(() => {
    void encerrar("sessao-invalida");
  });

  gerenciador.iniciar();
  // A abertura do painel é atividade explícita: sincroniza o prazo do servidor com o do front.
  api.renovarSessao().catch(() => undefined);

  return {
    encerrar: (motivo) => encerrar(motivo),
    parar: () => {
      limparEstadoLocal();
    },
  };
}
