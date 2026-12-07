import type { PerfilFuncionario, RegistroAuditoriaDTO } from "../../shared/tipos.ts";
import { obterSupabaseAdmin } from "../lib/supabase.ts";
import { ErroAplicacao } from "../middleware/erros.ts";

export interface NovaAuditoriaInput {
  funcionarioId: number | null;
  acao: string;
  entidade: string;
  entidadeId: number | null;
}

interface AuditoriaRowDB {
  id: number;
  funcionario_id: number | null;
  acao: string;
  entidade: string;
  entidade_id: number | null;
  criado_em: string;
}

interface FuncionarioResumoRow {
  id: number;
  nome: string;
  perfil: PerfilFuncionario;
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

export async function listarAuditoriaDB(limite = 150): Promise<RegistroAuditoriaDTO[]> {
  const supabase = obterSupabaseAdmin();
  const teto = Math.max(1, Math.min(Math.floor(limite), 500));

  const [auditoriaRes, funcsRes] = await Promise.all([
    supabase
      .from("auditoria")
      .select("id, funcionario_id, acao, entidade, entidade_id, criado_em")
      .order("criado_em", { ascending: false })
      .limit(teto)
      .overrideTypes<AuditoriaRowDB[], { merge: false }>(),
    supabase
      .from("funcionarios")
      .select("id, nome, perfil")
      .overrideTypes<FuncionarioResumoRow[], { merge: false }>(),
  ]);

  if (auditoriaRes.error) {
    throw new ErroAplicacao(500, "ERRO_BANCO", "Falha ao consultar trilha de auditoria.");
  }

  const mapaFunc = new Map<number, FuncionarioResumoRow>();
  if (!funcsRes.error) {
    for (const f of funcsRes.data) {
      mapaFunc.set(f.id, f);
    }
  }

  return auditoriaRes.data.map((r) => {
    const func = r.funcionario_id !== null ? mapaFunc.get(r.funcionario_id) : undefined;
    return {
      id: r.id,
      funcionarioId: r.funcionario_id,
      funcionarioNome: func ? func.nome : null,
      funcionarioPerfil: func ? func.perfil : null,
      acao: r.acao,
      entidade: r.entidade,
      entidadeId: r.entidade_id,
      criadoEm: r.criado_em,
    };
  });
}
