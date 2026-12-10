/**
 * DONO: P2 (dados e Supabase).
 * Adaptadores concretos de persistência no Supabase para os contratos de src/server/services/portas.ts.
 */
import type {
  RepositorioAuditoria,
  RepositorioBolsas,
  RepositorioConfiguracoes,
  RepositorioDoadores,
  RepositorioFuncionarios,
} from "../services/portas.ts";
import { listarAuditoriaDB, registrarAuditoria } from "./auditoria-repository.ts";
import {
  atualizarBaixaBolsaSeDisponivelDB,
  buscarBolsaPorIdDB,
  inserirBolsaDB,
  listarBolsasDB,
  listarBolsasPorDoadorDB,
} from "./bolsa-repository.ts";
import { obterLimitesEstoqueDB, salvarLimitesEstoqueDB } from "./configuracao-repository.ts";
import {
  anonimizarDoadorDB,
  atualizarDoadorDB,
  buscarDoadorPorIdDB,
  inserirDoadorDB,
  listarDoadoresDB,
} from "./doador-repository.ts";
import {
  atualizarAtivoFuncionarioDB,
  atualizarFuncionarioDB,
  buscarFuncionarioPorIdDB,
  criarUsuarioAuthAdmin,
  inserirFuncionarioDB,
  listarFuncionariosDB,
  removerUsuarioAuthAdmin,
} from "./funcionario-repository.ts";

export { buscarFuncionarioPorAuthUserId } from "./funcionario-repository.ts";
export { listarAuditoriaDB, registrarAuditoria } from "./auditoria-repository.ts";

export const repositorioDoadoresSupabase: RepositorioDoadores = {
  listar: listarDoadoresDB,
  buscarPorId: buscarDoadorPorIdDB,
  inserir: inserirDoadorDB,
  atualizar: atualizarDoadorDB,
  anonimizar: anonimizarDoadorDB,
};

export const repositorioBolsasSupabase: RepositorioBolsas = {
  listar: listarBolsasDB,
  listarPorDoador: listarBolsasPorDoadorDB,
  buscarPorId: buscarBolsaPorIdDB,
  inserir: inserirBolsaDB,
  baixarSeDisponivel: atualizarBaixaBolsaSeDisponivelDB,
};

export const repositorioAuditoriaSupabase: RepositorioAuditoria = {
  registrar: async (evento) => {
    await registrarAuditoria({
      funcionarioId: evento.funcionarioId,
      acao: evento.acao,
      entidade: evento.entidade,
      entidadeId: evento.entidadeId,
      resumoMudancas: evento.resumoMudancas ?? null,
    });
  },
  listar: listarAuditoriaDB,
};

export const repositorioFuncionariosSupabase: RepositorioFuncionarios = {
  listar: listarFuncionariosDB,
  buscarPorId: buscarFuncionarioPorIdDB,
  inserir: inserirFuncionarioDB,
  atualizar: atualizarFuncionarioDB,
  atualizarAtivo: atualizarAtivoFuncionarioDB,
  criarUsuarioAuth: criarUsuarioAuthAdmin,
  removerUsuarioAuth: removerUsuarioAuthAdmin,
};

export const repositorioConfiguracoesSupabase: RepositorioConfiguracoes = {
  obterLimites: obterLimitesEstoqueDB,
  salvarLimites: salvarLimitesEstoqueDB,
};
