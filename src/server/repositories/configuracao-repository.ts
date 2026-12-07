import {
  LIMITES_ESTOQUE_PADRAO,
  TIPOS_SANGUINEOS,
  type LimitesEstoqueDTO,
  type TipoSanguineo,
} from "../../shared/tipos.ts";
import { obterSupabaseAdmin } from "../lib/supabase.ts";
import { ErroAplicacao } from "../middleware/erros.ts";

interface ConfiguracaoRowDB {
  id: number;
  volume_minimo_ml: number;
  volume_maximo_ml: number;
  prazo_validade_dias: number;
  dias_alerta_vencimento: number;
  minimos_por_tipo: Record<string, unknown>;
  atualizado_em: string;
  atualizado_por: number | null;
}

function normalizarMinimos(
  bruto: Record<string, unknown> | null | undefined,
): Record<TipoSanguineo, number> {
  const resultado = { ...LIMITES_ESTOQUE_PADRAO.minimosPorTipo };
  if (!bruto) return resultado;
  for (const tipo of TIPOS_SANGUINEOS) {
    const val = bruto[tipo];
    if (typeof val === "number" && Number.isInteger(val) && val >= 1 && val <= 500) {
      resultado[tipo] = val;
    }
  }
  return resultado;
}

function clonarPadrao(): LimitesEstoqueDTO {
  return {
    ...LIMITES_ESTOQUE_PADRAO,
    minimosPorTipo: { ...LIMITES_ESTOQUE_PADRAO.minimosPorTipo },
  };
}

function mapearRow(row: ConfiguracaoRowDB): LimitesEstoqueDTO {
  return {
    volumeMinimoMl: row.volume_minimo_ml,
    volumeMaximoMl: row.volume_maximo_ml,
    prazoValidadeDias: row.prazo_validade_dias,
    diasAlertaVencimento: row.dias_alerta_vencimento,
    minimosPorTipo: normalizarMinimos(row.minimos_por_tipo),
    atualizadoEm: row.atualizado_em,
    atualizadoPor: row.atualizado_por,
  };
}

function ehTabelaAusente(codigo?: string): boolean {
  return codigo === "42P01" || codigo === "PGRST205";
}

export async function obterLimitesEstoqueDB(): Promise<LimitesEstoqueDTO> {
  const supabase = obterSupabaseAdmin();
  const { data, error } = await supabase
    .from("configuracoes_estoque")
    .select(
      "id, volume_minimo_ml, volume_maximo_ml, prazo_validade_dias, dias_alerta_vencimento, minimos_por_tipo, atualizado_em, atualizado_por",
    )
    .eq("id", 1)
    .maybeSingle<ConfiguracaoRowDB>();

  if (error) {
    if (ehTabelaAusente(error.code)) {
      return clonarPadrao();
    }
    throw new ErroAplicacao(500, "ERRO_BANCO", "Falha ao carregar limites de estoque.");
  }

  return data ? mapearRow(data) : clonarPadrao();
}

export async function salvarLimitesEstoqueDB(
  limites: LimitesEstoqueDTO,
  funcionarioId: number,
): Promise<LimitesEstoqueDTO> {
  const supabase = obterSupabaseAdmin();
  const agoraIso = new Date().toISOString();
  const { data, error } = await supabase
    .from("configuracoes_estoque")
    .upsert(
      {
        id: 1,
        volume_minimo_ml: limites.volumeMinimoMl,
        volume_maximo_ml: limites.volumeMaximoMl,
        prazo_validade_dias: limites.prazoValidadeDias,
        dias_alerta_vencimento: limites.diasAlertaVencimento,
        minimos_por_tipo: limites.minimosPorTipo,
        atualizado_em: agoraIso,
        atualizado_por: funcionarioId,
      },
      { onConflict: "id" },
    )
    .select(
      "id, volume_minimo_ml, volume_maximo_ml, prazo_validade_dias, dias_alerta_vencimento, minimos_por_tipo, atualizado_em, atualizado_por",
    )
    .single<ConfiguracaoRowDB>();

  if (error) {
    if (ehTabelaAusente(error.code)) {
      throw new ErroAplicacao(
        503,
        "MIGRACAO_PENDENTE",
        "Execute supabase/migration_v2.sql no Supabase SQL Editor para persistir limites customizados.",
      );
    }
    throw new ErroAplicacao(500, "ERRO_BANCO", "Falha ao salvar limites de estoque.");
  }

  return mapearRow(data);
}
