import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  IDLE_TIMEOUT_MS,
  INTERVALO_PING_ATIVIDADE_MS,
  JANELA_SESSAO_SERVIDOR_MS,
  WARNING_COUNTDOWN_MS,
} from "../src/shared/sessao.ts";
import {
  CHAVE_ULTIMA_ATIVIDADE,
  GerenciadorInatividade,
  type ArmazenamentoCompartilhado,
} from "../src/web/sessao/idle-manager.ts";

function criarArmazenamento(): ArmazenamentoCompartilhado & { dados: Map<string, string> } {
  const dados = new Map<string, string>();
  return {
    dados,
    getItem: (chave) => dados.get(chave) ?? null,
    setItem: (chave, valor) => {
      dados.set(chave, valor);
    },
  };
}

function montar() {
  const alvo = new EventTarget();
  const armazenamento = criarArmazenamento();
  const chamadas = {
    avisos: [] as number[],
    tiques: [] as number[],
    expirou: 0,
    renovacoes: 0,
    retomadas: 0,
  };
  const gerenciador = new GerenciadorInatividade({
    alvo,
    armazenamento,
    aoAvisar: (ms) => chamadas.avisos.push(ms),
    aoTique: (ms) => chamadas.tiques.push(ms),
    aoExpirar: () => {
      chamadas.expirou += 1;
    },
    aoRenovarPorAtividade: () => {
      chamadas.renovacoes += 1;
    },
    aoRetomar: () => {
      chamadas.retomadas += 1;
    },
  });
  const atividade = (tipo = "mousemove") => alvo.dispatchEvent(new Event(tipo));
  return { gerenciador, chamadas, atividade, armazenamento };
}

describe("GerenciadorInatividade (idle timer do frontend)", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-09T15:00:00.000Z"));
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("abre o aviso após 5 min sem atividade e expira após o cronômetro de 60 s", () => {
    const { gerenciador, chamadas } = montar();
    gerenciador.iniciar();

    vi.advanceTimersByTime(IDLE_TIMEOUT_MS - 1000);
    expect(chamadas.avisos).toHaveLength(0);

    vi.advanceTimersByTime(1000);
    expect(gerenciador.estado).toBe("aviso");
    expect(chamadas.avisos).toEqual([WARNING_COUNTDOWN_MS]);

    vi.advanceTimersByTime(WARNING_COUNTDOWN_MS - 1000);
    expect(chamadas.expirou).toBe(0);
    expect(chamadas.tiques.at(-1)).toBe(1000);

    vi.advanceTimersByTime(1000);
    expect(chamadas.expirou).toBe(1);
    expect(gerenciador.estado).toBe("expirado");
  });

  it("atividade reinicia o contador, com throttle de 1 s", () => {
    const { gerenciador, chamadas, atividade, armazenamento } = montar();
    gerenciador.iniciar();

    vi.advanceTimersByTime(IDLE_TIMEOUT_MS - 10_000);
    atividade("keydown");
    const registrado = armazenamento.dados.get(CHAVE_ULTIMA_ATIVIDADE);
    vi.advanceTimersByTime(500);
    atividade("mousemove"); // dentro do throttle: ignorado
    expect(armazenamento.dados.get(CHAVE_ULTIMA_ATIVIDADE)).toBe(registrado);

    vi.advanceTimersByTime(IDLE_TIMEOUT_MS - 1000);
    expect(chamadas.avisos).toHaveLength(0);
    vi.advanceTimersByTime(1000);
    expect(chamadas.avisos).toHaveLength(1);
  });

  it("durante o aviso, eventos de atividade NÃO renovam a sessão; só confirmarPresenca", () => {
    const { gerenciador, chamadas, atividade } = montar();
    gerenciador.iniciar();
    vi.advanceTimersByTime(IDLE_TIMEOUT_MS);
    expect(gerenciador.estado).toBe("aviso");

    atividade("click");
    atividade("keydown");
    vi.advanceTimersByTime(2000);
    expect(gerenciador.estado).toBe("aviso");

    gerenciador.confirmarPresenca();
    expect(gerenciador.estado).toBe("ativo");
    vi.advanceTimersByTime(WARNING_COUNTDOWN_MS + 5000);
    expect(chamadas.expirou).toBe(0);
  });

  it("solicita renovação no servidor no máximo uma vez por intervalo de ping", () => {
    const { gerenciador, chamadas, atividade } = montar();
    gerenciador.iniciar();
    for (let i = 0; i < 10; i++) {
      vi.advanceTimersByTime(10_000);
      atividade();
    }
    // 100 s de atividade contínua → 1 renovação (em 60 s)
    expect(chamadas.renovacoes).toBe(Math.floor(100_000 / INTERVALO_PING_ATIVIDADE_MS));
  });

  it("aba congelada que volta após o prazo expira imediatamente, sem ressuscitar por mousemove", () => {
    const { gerenciador, chamadas, atividade } = montar();
    gerenciador.iniciar();
    // Simula relógio avançando sem tiques (aba suspensa).
    vi.setSystemTime(Date.now() + IDLE_TIMEOUT_MS + WARNING_COUNTDOWN_MS + 1000);
    atividade();
    expect(chamadas.expirou).toBe(1);
    expect(chamadas.renovacoes).toBe(0);
  });

  it("atividade em outra aba adia o aviso e fecha um aviso aberto", () => {
    const { gerenciador, chamadas } = montar();
    gerenciador.iniciar();
    vi.advanceTimersByTime(IDLE_TIMEOUT_MS);
    expect(gerenciador.estado).toBe("aviso");

    gerenciador.aoAtividadeExterna(Date.now());
    expect(gerenciador.estado).toBe("ativo");
    expect(chamadas.retomadas).toBe(1);
  });

  it("janela do servidor cobre inatividade + aviso + intervalo de ping (Continuar não recebe 401)", () => {
    // Pior caso: último ping 1 intervalo antes da última atividade.
    const ultimoPing = 0;
    const ultimaAtividade = INTERVALO_PING_ATIVIDADE_MS - 1;
    const logoutNoFront = ultimaAtividade + IDLE_TIMEOUT_MS + WARNING_COUNTDOWN_MS;
    expect(ultimoPing + JANELA_SESSAO_SERVIDOR_MS).toBeGreaterThan(logoutNoFront);
  });
});
