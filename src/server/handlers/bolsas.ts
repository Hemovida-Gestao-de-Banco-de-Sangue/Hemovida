/**
 * DONO: P1 (handlers; chamam services do P3).
 * Endpoints de bolsas de sangue:
 *   GET   /api/bolsas            (todos os logados — agrupadas por tipo)
 *   POST  /api/bolsas            (admin, coletor, gestor — registra coleta)
 *   PATCH /api/bolsas/:id/baixar (admin, estoquista, gestor — baixa por cirurgia ou descarte)
 */
import { autenticarRequisicao, exigirPerfis, type ValidadorSessao } from "../middleware/auth.ts";
import { lerObjetoJson, validarIdPositivo } from "../middleware/validacao.ts";
import {
  repositorioAuditoriaSupabase,
  repositorioBolsasSupabase,
  repositorioConfiguracoesSupabase,
  repositorioDoadoresSupabase,
} from "../repositories/index.ts";
import { json } from "../respostas.ts";
import type { Handler } from "../router.ts";
import { criarBolsaService, type DependenciasBolsaService } from "../services/bolsa-service.ts";

export interface DependenciasBolsasHandlers {
  service?: ReturnType<typeof criarBolsaService>;
  validadorSessao?: ValidadorSessao;
}

const servicoPadraoDeps: DependenciasBolsaService = {
  bolsas: repositorioBolsasSupabase,
  doadores: repositorioDoadoresSupabase,
  auditoria: repositorioAuditoriaSupabase,
  configuracoes: repositorioConfiguracoesSupabase,
};

export function criarHandlersBolsas(deps: DependenciasBolsasHandlers = {}) {
  const service = deps.service ?? criarBolsaService(servicoPadraoDeps);

  const listar: Handler = async ({ req }) => {
    const funcionario = await autenticarRequisicao(req, deps.validadorSessao);
    const resultado = await service.listarBolsasAgrupadas(funcionario);
    return json(resultado, 200);
  };

  const registrar: Handler = async ({ req }) => {
    const funcionario = await autenticarRequisicao(req, deps.validadorSessao);
    exigirPerfis(funcionario, ["admin", "coletor", "gestor"]);
    const corpo = await lerObjetoJson(req);
    const bolsa = await service.registrarBolsa(corpo, funcionario);
    return json({ bolsa }, 201);
  };

  const baixar: Handler = async ({ req, params }) => {
    const funcionario = await autenticarRequisicao(req, deps.validadorSessao);
    exigirPerfis(funcionario, ["admin", "estoquista", "gestor"]);
    const id = validarIdPositivo(params["id"], "id");
    const corpo = await lerObjetoJson(req);
    const bolsa = await service.baixarBolsa(id, corpo, funcionario);
    return json({ bolsa }, 200);
  };

  return { listar, registrar, baixar };
}

export const handlersBolsas = criarHandlersBolsas();
