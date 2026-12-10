import { cifrarCpf, decifrarCpf, gerarHashCpf } from "../lib/criptografia-cpf.ts";
import { obterSupabaseAdmin } from "../lib/supabase.ts";
import { ErroAplicacao } from "../middleware/erros.ts";
import type {
  AtualizarFuncionarioDB,
  FuncionarioRegistroDB,
  NovoFuncionarioDB,
} from "../services/portas.ts";

export type { FuncionarioRegistroDB, NovoFuncionarioDB };

function mapearFuncionario(row: FuncionarioRegistroDB): FuncionarioRegistroDB {
  return { ...row, cpf: decifrarCpf(row.cpf) };
}

export async function buscarFuncionarioPorAuthUserId(
  authUserId: string,
): Promise<FuncionarioRegistroDB | null> {
  const supabase = obterSupabaseAdmin();
  const { data, error } = await supabase
    .from("funcionarios")
    .select("id, auth_user_id, nome, cpf, contato, perfil, ativo, criado_em")
    .eq("auth_user_id", authUserId)
    .maybeSingle<FuncionarioRegistroDB>();

  if (error) {
    throw new ErroAplicacao(500, "ERRO_BANCO", "Falha ao consultar dados do funcionário.");
  }

  return data ? mapearFuncionario(data) : null;
}

async function buscarEmailAuthPorId(authUserId: string): Promise<string | undefined> {
  try {
    const supabase = obterSupabaseAdmin();
    const { data, error } = await supabase.auth.admin.getUserById(authUserId);
    if (error) return undefined;
    return data.user.email ?? undefined;
  } catch {
    return undefined;
  }
}

async function mapearEmailsAuth(): Promise<Map<string, string>> {
  const mapa = new Map<string, string>();
  try {
    const supabase = obterSupabaseAdmin();
    const { data, error } = await supabase.auth.admin.listUsers({ page: 1, perPage: 1000 });
    if (error) return mapa;
    for (const user of data.users) {
      if (user.email) {
        mapa.set(user.id, user.email);
      }
    }
  } catch {
    // Fallback individual abaixo via getUserById.
  }
  return mapa;
}

export async function listarFuncionariosDB(): Promise<FuncionarioRegistroDB[]> {
  const supabase = obterSupabaseAdmin();
  const [res, mapaEmails] = await Promise.all([
    supabase
      .from("funcionarios")
      .select("id, auth_user_id, nome, cpf, contato, perfil, ativo, criado_em")
      .order("id", { ascending: true })
      .overrideTypes<FuncionarioRegistroDB[], { merge: false }>(),
    mapearEmailsAuth(),
  ]);

  if (res.error) {
    throw new ErroAplicacao(500, "ERRO_BANCO", "Falha ao listar funcionários.");
  }

  return Promise.all(
    res.data.map(async (f) => {
      const decifrado = mapearFuncionario(f);
      const email =
        mapaEmails.get(decifrado.auth_user_id) ??
        (await buscarEmailAuthPorId(decifrado.auth_user_id));
      return email ? { ...decifrado, email } : decifrado;
    }),
  );
}

export async function buscarFuncionarioPorIdDB(id: number): Promise<FuncionarioRegistroDB | null> {
  const supabase = obterSupabaseAdmin();
  const { data, error } = await supabase
    .from("funcionarios")
    .select("id, auth_user_id, nome, cpf, contato, perfil, ativo, criado_em")
    .eq("id", id)
    .maybeSingle<FuncionarioRegistroDB>();

  if (error) {
    throw new ErroAplicacao(500, "ERRO_BANCO", "Falha ao consultar funcionário.");
  }

  return data ? mapearFuncionario(data) : null;
}

export async function inserirFuncionarioDB(
  novo: NovoFuncionarioDB,
): Promise<FuncionarioRegistroDB> {
  const supabase = obterSupabaseAdmin();
  const { data, error } = await supabase
    .from("funcionarios")
    .insert({
      auth_user_id: novo.auth_user_id,
      nome: novo.nome,
      cpf: cifrarCpf(novo.cpf),
      cpf_hash: novo.cpf_hash ?? gerarHashCpf(novo.cpf),
      contato: novo.contato,
      perfil: novo.perfil,
      ativo: novo.ativo,
    })
    .select("id, auth_user_id, nome, cpf, contato, perfil, ativo, criado_em")
    .single<FuncionarioRegistroDB>();

  if (error) {
    if (error.code === "23505") {
      throw new ErroAplicacao(
        409,
        "FUNCIONARIO_DUPLICADO",
        "Já existe um funcionário cadastrado com este CPF ou vínculo.",
      );
    }
    if (error.code === "22001" || error.code === "PGRST204" || error.code === "42703") {
      throw new ErroAplicacao(
        503,
        "MIGRACAO_PENDENTE",
        "Execute supabase/migration_v4.sql no Supabase para habilitar criptografia de CPF.",
      );
    }
    if (error.code === "23514") {
      throw new ErroAplicacao(
        503,
        "MIGRACAO_PENDENTE",
        "Execute supabase/migration_v2.sql no Supabase para habilitar o perfil gestor.",
      );
    }
    throw new ErroAplicacao(500, "ERRO_BANCO", "Falha ao cadastrar funcionário.");
  }

  return mapearFuncionario(data);
}

export async function atualizarFuncionarioDB(
  id: number,
  dados: AtualizarFuncionarioDB,
): Promise<FuncionarioRegistroDB | null> {
  const supabase = obterSupabaseAdmin();
  const { data, error } = await supabase
    .from("funcionarios")
    .update({
      nome: dados.nome,
      contato: dados.contato,
      perfil: dados.perfil,
    })
    .eq("id", id)
    .select("id, auth_user_id, nome, cpf, contato, perfil, ativo, criado_em")
    .maybeSingle<FuncionarioRegistroDB>();

  if (error) {
    if (error.code === "23514") {
      throw new ErroAplicacao(
        503,
        "MIGRACAO_PENDENTE",
        "Execute supabase/migration_v2.sql no Supabase para habilitar o perfil gestor.",
      );
    }
    throw new ErroAplicacao(500, "ERRO_BANCO", "Falha ao atualizar cadastro do funcionário.");
  }

  if (!data) return null;
  const decifrado = mapearFuncionario(data);
  const email = await buscarEmailAuthPorId(decifrado.auth_user_id);
  return email ? { ...decifrado, email } : decifrado;
}

export async function atualizarAtivoFuncionarioDB(
  id: number,
  ativo: boolean,
): Promise<FuncionarioRegistroDB | null> {
  const supabase = obterSupabaseAdmin();
  const { data, error } = await supabase
    .from("funcionarios")
    .update({ ativo })
    .eq("id", id)
    .select("id, auth_user_id, nome, cpf, contato, perfil, ativo, criado_em")
    .maybeSingle<FuncionarioRegistroDB>();

  if (error) {
    throw new ErroAplicacao(500, "ERRO_BANCO", "Falha ao atualizar status do funcionário.");
  }

  if (!data) return null;
  const decifrado = mapearFuncionario(data);
  const email = await buscarEmailAuthPorId(decifrado.auth_user_id);
  return email ? { ...decifrado, email } : decifrado;
}

export async function criarUsuarioAuthAdmin(email: string, senha: string): Promise<string> {
  const supabase = obterSupabaseAdmin();
  const { data, error } = await supabase.auth.admin.createUser({
    email,
    password: senha,
    email_confirm: true,
  });

  if (error) {
    const msg = error.message.toLowerCase();
    if (msg.includes("already") || msg.includes("registered") || msg.includes("exists")) {
      throw new ErroAplicacao(
        409,
        "EMAIL_DUPLICADO",
        "Já existe uma conta cadastrada com este e-mail.",
      );
    }
    throw new ErroAplicacao(500, "ERRO_AUTH", "Não foi possível criar a conta de autenticação.");
  }

  return data.user.id;
}

export async function removerUsuarioAuthAdmin(authUserId: string): Promise<void> {
  const supabase = obterSupabaseAdmin();
  await supabase.auth.admin.deleteUser(authUserId);
}
