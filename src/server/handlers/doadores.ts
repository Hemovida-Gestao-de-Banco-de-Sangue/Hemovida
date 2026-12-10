/**
 * DONO: P1 (handlers; chamam services do P3).
 * Endpoints de doadores e direitos do titular LGPD Art. 18:
 *   GET    /api/doadores            (admin, coletor, gestor)
 *   POST   /api/doadores            (admin, coletor, gestor; exige consentimento LGPD)
 *   PATCH  /api/doadores/:id        (admin, gestor; retificação cadastral com auditoria)
 *   GET    /api/doadores/:id/dados  (admin, gestor; exportação LGPD)
 *   DELETE /api/doadores/:id/dados  (admin, gestor; anonimização LGPD)
 */
import { autenticarRequisicao, exigirPerfis, type ValidadorSessao } from "../middleware/auth.ts";
import { lerObjetoJson, validarIdPositivo } from "../middleware/validacao.ts";
import {
  repositorioAuditoriaSupabase,
  repositorioBolsasSupabase,
  repositorioDoadoresSupabase,
} from "../repositories/index.ts";
import { json } from "../respostas.ts";
import type { Handler } from "../router.ts";
import { criarDoadorService, type DependenciasDoadorService } from "../services/doador-service.ts";

export interface DependenciasDoadoresHandlers {
  service?: ReturnType<typeof criarDoadorService>;
  validadorSessao?: ValidadorSessao;
}

const servicoPadraoDeps: DependenciasDoadorService = {
  doadores: repositorioDoadoresSupabase,
  bolsas: repositorioBolsasSupabase,
  auditoria: repositorioAuditoriaSupabase,
};

export function criarHandlersDoadores(deps: DependenciasDoadoresHandlers = {}) {
  const service = deps.service ?? criarDoadorService(servicoPadraoDeps);

  const listar: Handler = async ({ req }) => {
    const funcionario = await autenticarRequisicao(req, deps.validadorSessao);
    exigirPerfis(funcionario, ["admin", "coletor", "gestor"]);
    const doadores = await service.listarDoadores(funcionario);
    return json({ doadores }, 200);
  };

  const cadastrar: Handler = async ({ req }) => {
    const funcionario = await autenticarRequisicao(req, deps.validadorSessao);
    exigirPerfis(funcionario, ["admin", "coletor", "gestor"]);
    const corpo = await lerObjetoJson(req);
    const doador = await service.cadastrarDoador(corpo, funcionario);
    return json({ doador }, 201);
  };

  const atualizar: Handler = async ({ req, params }) => {
    const funcionario = await autenticarRequisicao(req, deps.validadorSessao);
    exigirPerfis(funcionario, ["admin", "gestor"]);
    const id = validarIdPositivo(params["id"], "id");
    const corpo = await lerObjetoJson(req);
    const doador = await service.atualizarDoador(id, corpo, funcionario);
    return json({ doador }, 200);
  };

  const exportarDados: Handler = async ({ req, params, url }) => {
    const funcionario = await autenticarRequisicao(req, deps.validadorSessao);
    exigirPerfis(funcionario, ["admin", "gestor"]);
    const id = validarIdPositivo(params["id"], "id");
    const completo = url.searchParams.get("completo") === "1";
    const dados = await service.exportarDadosDoador(id, funcionario, { completo });
    return json(dados, 200);
  };

  const eliminarDados: Handler = async ({ req, params }) => {
    const funcionario = await autenticarRequisicao(req, deps.validadorSessao);
    exigirPerfis(funcionario, ["admin", "gestor"]);
    const id = validarIdPositivo(params["id"], "id");
    const resultado = await service.eliminarDadosDoador(id, funcionario);
    return json(resultado, 200);
  };

  return { listar, cadastrar, atualizar, exportarDados, eliminarDados };
}

export const handlersDoadores = criarHandlersDoadores();
