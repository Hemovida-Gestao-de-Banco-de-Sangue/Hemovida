import { obterSupabaseAdmin } from "../lib/supabase.js";

export interface NovaAuditoriaInput {
  funcionarioId: number | null;
  acao: string;
  entidade: string;
  entidadeId: number | null;
}

export async function registrarAuditoria(entrada: NovaAuditoriaInput): Promise<void> {
  const supabase = obterSupabaseAdmin();
  const { error } = await supabase.from("auditoria").insert({
    funcionario_id: entrada.funcionarioId,
    acao: entrada.acao,
    entidade: entrada.entidade,
    entidade_id: entrada.entidadeId,
  });

  if (error) {
    // Loga internamente sem expor dados pessoais
    console.error("[AUDITORIA_ERRO]", error.code);
  }
}
