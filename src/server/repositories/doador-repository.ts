import type { TipoSanguineo } from "../../shared/tipos.ts";
import { obterSupabaseAdmin } from "../lib/supabase.ts";
import { ErroAplicacao } from "../middleware/erros.ts";
import type { AtualizarDoadorDB } from "../services/portas.ts";

export interface DoadorRowDB {
  id: number;
  nome: string;
  tipo_sanguineo: TipoSanguineo;
  cpf: string;
  contato: string;
  consentimento_lgpd: boolean;
  consentimento_em: string;
  versao_termo: string;
}

export interface DoadorRegistroDB extends DoadorRowDB {
  anonimizado: boolean;
}

export interface InserirDoadorDB {
  nome: string;
  tipo_sanguineo: TipoSanguineo;
  cpf: string;
  contato: string;
  consentimento_lgpd: boolean;
  consentimento_em: string;
  versao_termo: string;
}

function mapearDoador(row: DoadorRowDB): DoadorRegistroDB {
  const anonimizado =
    row.contato === "anonimizado" ||
    row.nome.startsWith("Titular Anonimizado") ||
    /^00000\d{6}$/.test(row.cpf);
  return { ...row, anonimizado };
}

export async function listarDoadoresDB(): Promise<DoadorRegistroDB[]> {
  const supabase = obterSupabaseAdmin();
  const { data, error } = await supabase
    .from("doadores")
    .select(
      "id, nome, tipo_sanguineo, cpf, contato, consentimento_lgpd, consentimento_em, versao_termo",
    )
    .order("id", { ascending: false })
    .overrideTypes<DoadorRowDB[], { merge: false }>();

  if (error) {
    throw new ErroAplicacao(500, "ERRO_BANCO", "Falha ao listar doadores.");
  }

  return data.map(mapearDoador);
}

export async function buscarDoadorPorIdDB(id: number): Promise<DoadorRegistroDB | null> {
  const supabase = obterSupabaseAdmin();
  const { data, error } = await supabase
    .from("doadores")
    .select(
      "id, nome, tipo_sanguineo, cpf, contato, consentimento_lgpd, consentimento_em, versao_termo",
    )
    .eq("id", id)
    .maybeSingle<DoadorRowDB>();

  if (error) {
    throw new ErroAplicacao(500, "ERRO_BANCO", "Falha ao consultar doador.");
  }

  return data ? mapearDoador(data) : null;
}

export async function inserirDoadorDB(novo: InserirDoadorDB): Promise<DoadorRegistroDB> {
  const supabase = obterSupabaseAdmin();
  const { data, error } = await supabase
    .from("doadores")
    .insert(novo)
    .select(
      "id, nome, tipo_sanguineo, cpf, contato, consentimento_lgpd, consentimento_em, versao_termo",
    )
    .single<DoadorRowDB>();

  if (error) {
    if (error.code === "23505") {
      throw new ErroAplicacao(409, "CPF_DUPLICADO", "Já existe um doador cadastrado com este CPF.");
    }
    throw new ErroAplicacao(500, "ERRO_BANCO", "Falha ao cadastrar doador.");
  }

  return mapearDoador(data);
}

export async function atualizarDoadorDB(
  id: number,
  dados: AtualizarDoadorDB,
): Promise<DoadorRegistroDB | null> {
  const supabase = obterSupabaseAdmin();
  const { data, error } = await supabase
    .from("doadores")
    .update({
      nome: dados.nome,
      contato: dados.contato,
      tipo_sanguineo: dados.tipo_sanguineo,
    })
    .eq("id", id)
    .select(
      "id, nome, tipo_sanguineo, cpf, contato, consentimento_lgpd, consentimento_em, versao_termo",
    )
    .maybeSingle<DoadorRowDB>();

  if (error) {
    throw new ErroAplicacao(500, "ERRO_BANCO", "Falha ao atualizar cadastro do doador.");
  }

  return data ? mapearDoador(data) : null;
}

/**
 * LGPD Art. 18: Anonimização de dados pessoais do titular mantendo a integridade
 * referencial e a rastreabilidade exigida para registros de hemoterapia.
 */
export async function anonimizarDoadorDB(id: number): Promise<boolean> {
  const supabase = obterSupabaseAdmin();
  const cpfAnonimo = `00000${String(id).padStart(6, "0")}`.slice(-11);

  const { data, error } = await supabase
    .from("doadores")
    .update({
      nome: `Titular Anonimizado #${String(id)}`,
      cpf: cpfAnonimo,
      contato: "anonimizado",
    })
    .eq("id", id)
    .select("id")
    .maybeSingle<{ id: number }>();

  if (error) {
    throw new ErroAplicacao(500, "ERRO_BANCO", "Falha ao anonimizar dados do titular.");
  }

  return Boolean(data);
}
