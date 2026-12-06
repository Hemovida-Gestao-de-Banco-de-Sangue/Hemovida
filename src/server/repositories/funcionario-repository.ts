import type { PerfilFuncionario } from "../../shared/tipos.ts";
import { obterSupabaseAdmin } from "../lib/supabase.js";
import { ErroAplicacao } from "../middleware/erros.js";

export interface FuncionarioRegistroDB {
  id: number;
  auth_user_id: string;
  nome: string;
  cpf: string;
  contato: string;
  perfil: PerfilFuncionario;
  ativo: boolean;
}

export async function buscarFuncionarioPorAuthUserId(
  authUserId: string,
): Promise<FuncionarioRegistroDB | null> {
  const supabase = obterSupabaseAdmin();
  const { data, error } = await supabase
    .from("funcionarios")
    .select("id, auth_user_id, nome, cpf, contato, perfil, ativo")
    .eq("auth_user_id", authUserId)
    .maybeSingle<FuncionarioRegistroDB>();

  if (error) {
    throw new ErroAplicacao(500, "ERRO_BANCO", "Falha ao consultar dados do funcionário.");
  }

  return data;
}
