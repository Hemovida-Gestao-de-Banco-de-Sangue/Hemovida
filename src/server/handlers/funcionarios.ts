/**
 * DONO: P1 (handlers; chamam services do P3).
 * Endpoints de gestão de funcionários (exclusivo admin):
 *   GET   /api/funcionarios
 *   POST  /api/funcionarios
 *   PATCH /api/funcionarios/:id
 *   PATCH /api/funcionarios/:id/ativo
 */
import { autenticarRequisicao, exigirPerfis, type ValidadorSessao } from "../middleware/auth.ts";
import { lerObjetoJson, validarIdPositivo } from "../middleware/validacao.ts";
import {
  repositorioAuditoriaSupabase,
  repositorioFuncionariosSupabase,
} from "../repositories/index.ts";
import { json } from "../respostas.ts";
import type { Handler } from "../router.ts";
import {
  criarFuncionarioService,
  type DependenciasFuncionarioService,
} from "../services/funcionario-service.ts";

export interface DependenciasFuncionariosHandlers {
  service?: ReturnType<typeof criarFuncionarioService>;
  validadorSessao?: ValidadorSessao;
}

const servicoPadraoDeps: DependenciasFuncionarioService = {
  funcionarios: repositorioFuncionariosSupabase,
  auditoria: repositorioAuditoriaSupabase,
};

export function criarHandlersFuncionarios(deps: DependenciasFuncionariosHandlers = {}) {
  const service = deps.service ?? criarFuncionarioService(servicoPadraoDeps);

  const listar: Handler = async ({ req }) => {
    const ator = await autenticarRequisicao(req, deps.validadorSessao);
    exigirPerfis(ator, ["admin"]);
    const funcionarios = await service.listarFuncionarios(ator);
    return json({ funcionarios }, 200);
  };

  const cadastrar: Handler = async ({ req }) => {
    const ator = await autenticarRequisicao(req, deps.validadorSessao);
    exigirPerfis(ator, ["admin"]);
    const corpo = await lerObjetoJson(req);
    const funcionario = await service.cadastrarFuncionario(corpo, ator);
    return json({ funcionario }, 201);
  };

  const atualizar: Handler = async ({ req, params }) => {
    const ator = await autenticarRequisicao(req, deps.validadorSessao);
    exigirPerfis(ator, ["admin"]);
    const id = validarIdPositivo(params["id"], "id");
    const corpo = await lerObjetoJson(req);
    const funcionario = await service.atualizarFuncionario(id, corpo, ator);
    return json({ funcionario }, 200);
  };

  const alterarAtivo: Handler = async ({ req, params }) => {
    const ator = await autenticarRequisicao(req, deps.validadorSessao);
    exigirPerfis(ator, ["admin"]);
    const id = validarIdPositivo(params["id"], "id");
    const corpo = await lerObjetoJson(req);
    const funcionario = await service.alterarStatusAtivo(id, corpo, ator);
    return json({ funcionario }, 200);
  };

  return { listar, cadastrar, atualizar, alterarAtivo };
}

export const handlersFuncionarios = criarHandlersFuncionarios();
