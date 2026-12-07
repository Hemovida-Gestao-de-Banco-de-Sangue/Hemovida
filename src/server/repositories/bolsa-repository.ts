import type { MotivoBaixa, StatusBolsa, TipoSanguineo } from "../../shared/tipos.ts";
import { obterSupabaseAdmin } from "../lib/supabase.ts";
import { ErroAplicacao } from "../middleware/erros.ts";

export interface BolsaRegistroDB {
  id: number;
  tipo: TipoSanguineo;
  volume_ml: number;
  status: StatusBolsa;
  doador_id: number;
  data_coleta: string;
  validade: string;
  motivo_baixa: MotivoBaixa | null;
  baixada_em: string | null;
  baixada_por: number | null;
}

export interface InserirBolsaDB {
  tipo: TipoSanguineo;
  volume_ml: number;
  status: StatusBolsa;
  doador_id: number;
  data_coleta: string;
  validade: string;
}

export interface AtualizarBaixaBolsaDB {
  status: StatusBolsa;
  motivo_baixa: MotivoBaixa | null;
  baixada_em: string | null;
  baixada_por: number | null;
}

export async function listarBolsasDB(): Promise<BolsaRegistroDB[]> {
  const supabase = obterSupabaseAdmin();
  const { data, error } = await supabase
    .from("bolsas_sangue")
    .select(
      "id, tipo, volume_ml, status, doador_id, data_coleta, validade, motivo_baixa, baixada_em, baixada_por",
    )
    .order("validade", { ascending: true })
    .overrideTypes<BolsaRegistroDB[], { merge: false }>();

  if (error) {
    throw new ErroAplicacao(500, "ERRO_BANCO", "Falha ao listar bolsas de sangue.");
  }

  return data;
}

export async function buscarBolsaPorIdDB(id: number): Promise<BolsaRegistroDB | null> {
  const supabase = obterSupabaseAdmin();
  const { data, error } = await supabase
    .from("bolsas_sangue")
    .select(
      "id, tipo, volume_ml, status, doador_id, data_coleta, validade, motivo_baixa, baixada_em, baixada_por",
    )
    .eq("id", id)
    .maybeSingle<BolsaRegistroDB>();

  if (error) {
    throw new ErroAplicacao(500, "ERRO_BANCO", "Falha ao buscar bolsa de sangue.");
  }

  return data;
}

export async function listarBolsasPorDoadorDB(doadorId: number): Promise<BolsaRegistroDB[]> {
  const supabase = obterSupabaseAdmin();
  const { data, error } = await supabase
    .from("bolsas_sangue")
    .select(
      "id, tipo, volume_ml, status, doador_id, data_coleta, validade, motivo_baixa, baixada_em, baixada_por",
    )
    .eq("doador_id", doadorId)
    .order("data_coleta", { ascending: false })
    .overrideTypes<BolsaRegistroDB[], { merge: false }>();

  if (error) {
    throw new ErroAplicacao(500, "ERRO_BANCO", "Falha ao listar bolsas do doador.");
  }

  return data;
}

export async function inserirBolsaDB(nova: InserirBolsaDB): Promise<BolsaRegistroDB> {
  const supabase = obterSupabaseAdmin();
  const { data, error } = await supabase
    .from("bolsas_sangue")
    .insert(nova)
    .select(
      "id, tipo, volume_ml, status, doador_id, data_coleta, validade, motivo_baixa, baixada_em, baixada_por",
    )
    .single<BolsaRegistroDB>();

  if (error) {
    throw new ErroAplicacao(500, "ERRO_BANCO", "Falha ao registrar coleta/bolsa.");
  }

  return data;
}

export async function atualizarBaixaBolsaSeDisponivelDB(
  id: number,
  dados: AtualizarBaixaBolsaDB,
): Promise<BolsaRegistroDB | null> {
  const supabase = obterSupabaseAdmin();
  const { data, error } = await supabase
    .from("bolsas_sangue")
    .update(dados)
    .eq("id", id)
    .eq("status", "disponivel")
    .select(
      "id, tipo, volume_ml, status, doador_id, data_coleta, validade, motivo_baixa, baixada_em, baixada_por",
    )
    .maybeSingle<BolsaRegistroDB>();

  if (error) {
    throw new ErroAplicacao(500, "ERRO_BANCO", "Falha ao atualizar baixa da bolsa.");
  }

  return data;
}
