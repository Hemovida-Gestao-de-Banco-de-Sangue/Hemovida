import type { Funcionario } from "../../domain/funcionario.ts";
import {
  LIMITES_ESTOQUE_PADRAO,
  TIPOS_SANGUINEOS,
  type LimitesEstoqueDTO,
} from "../../shared/tipos.ts";
import { ErroAplicacao } from "../middleware/erros.ts";
import { construirResumoMudancas } from "./auditoria-diff.ts";
import type { RepositorioAuditoria, RepositorioConfiguracoes } from "./portas.ts";

export interface DependenciasConfiguracaoService {
  configuracoes: RepositorioConfiguracoes;
  auditoria: RepositorioAuditoria;
}

function validarInteiroIntervalo(valor: unknown, min: number, max: number, campo: string): number {
  if (typeof valor !== "number" || !Number.isInteger(valor) || valor < min || valor > max) {
    throw new ErroAplicacao(
      400,
      "LIMITE_INVALIDO",
      `O campo ${campo} deve ser um inteiro entre ${String(min)} e ${String(max)}.`,
    );
  }
  return valor;
}

function validarLimitesPayload(entrada: unknown): LimitesEstoqueDTO {
  if (entrada === null || typeof entrada !== "object" || Array.isArray(entrada)) {
    throw new ErroAplicacao(400, "PAYLOAD_INVALIDO", "Informe os limites operacionais.");
  }
  const obj = entrada as Record<string, unknown>;
  const volumeMinimoMl = validarInteiroIntervalo(obj["volumeMinimoMl"], 50, 300, "volumeMinimoMl");
  const volumeMaximoMl = validarInteiroIntervalo(
    obj["volumeMaximoMl"],
    300,
    1000,
    "volumeMaximoMl",
  );
  if (volumeMinimoMl >= volumeMaximoMl) {
    throw new ErroAplicacao(
      400,
      "INTERVALO_VOLUME_INVALIDO",
      "O volume mínimo deve ser menor que o volume máximo.",
    );
  }
  const prazoValidadeDias = validarInteiroIntervalo(
    obj["prazoValidadeDias"],
    7,
    90,
    "prazoValidadeDias",
  );
  const diasAlertaVencimento = validarInteiroIntervalo(
    obj["diasAlertaVencimento"],
    1,
    30,
    "diasAlertaVencimento",
  );
  if (diasAlertaVencimento >= prazoValidadeDias) {
    throw new ErroAplicacao(
      400,
      "INTERVALO_VALIDADE_INVALIDO",
      "Os dias de alerta devem ser menores que o prazo de validade padrão.",
    );
  }

  const minimosBruto = obj["minimosPorTipo"];
  const minimosPorTipo = { ...LIMITES_ESTOQUE_PADRAO.minimosPorTipo };
  if (minimosBruto !== undefined) {
    if (minimosBruto === null || typeof minimosBruto !== "object" || Array.isArray(minimosBruto)) {
      throw new ErroAplicacao(400, "MINIMOS_INVALIDOS", "Informe os mínimos por tipo sanguíneo.");
    }
    const mapa = minimosBruto as Record<string, unknown>;
    for (const tipo of TIPOS_SANGUINEOS) {
      if (mapa[tipo] !== undefined) {
        minimosPorTipo[tipo] = validarInteiroIntervalo(
          mapa[tipo],
          1,
          500,
          `minimosPorTipo.${tipo}`,
        );
      }
    }
  }

  return {
    volumeMinimoMl,
    volumeMaximoMl,
    prazoValidadeDias,
    diasAlertaVencimento,
    minimosPorTipo,
    atualizadoEm: null,
    atualizadoPor: null,
  };
}

export function criarConfiguracaoService(deps: DependenciasConfiguracaoService) {
  return {
    async obterLimites(ator: Funcionario): Promise<LimitesEstoqueDTO> {
      if (
        !ator.podeExecutar("estoque:visualizar") &&
        !ator.podeExecutar("configuracoes:gerenciar")
      ) {
        throw new ErroAplicacao(
          403,
          "ACESSO_NEGADO",
          "Seu perfil não tem permissão para consultar limites de estoque.",
        );
      }
      return deps.configuracoes.obterLimites();
    },

    async atualizarLimites(entrada: unknown, ator: Funcionario): Promise<LimitesEstoqueDTO> {
      if (!ator.podeExecutar("configuracoes:gerenciar")) {
        throw new ErroAplicacao(
          403,
          "ACESSO_NEGADO",
          "Apenas administradores podem alterar limites das bolsas de sangue.",
        );
      }
      const validado = validarLimitesPayload(entrada);
      const anterior = await deps.configuracoes.obterLimites();
      const salvo = await deps.configuracoes.salvarLimites(validado, ator.id);
      await deps.auditoria.registrar({
        funcionarioId: ator.id,
        acao: "ATUALIZACAO_LIMITES_ESTOQUE",
        entidade: "configuracoes_estoque",
        entidadeId: 1,
        resumoMudancas: construirResumoMudancas(
          {
            volumeMinimoMl: anterior.volumeMinimoMl,
            volumeMaximoMl: anterior.volumeMaximoMl,
            prazoValidadeDias: anterior.prazoValidadeDias,
            diasAlertaVencimento: anterior.diasAlertaVencimento,
            minimosPorTipo: anterior.minimosPorTipo,
          },
          {
            volumeMinimoMl: salvo.volumeMinimoMl,
            volumeMaximoMl: salvo.volumeMaximoMl,
            prazoValidadeDias: salvo.prazoValidadeDias,
            diasAlertaVencimento: salvo.diasAlertaVencimento,
            minimosPorTipo: salvo.minimosPorTipo,
          },
        ),
      });
      return salvo;
    },
  };
}
