/**
 * DONO: P1 (handlers; chamam services do P3).
 * Endpoint GET /api/auditoria (perfis: admin e gestor).
 */
import { autenticarRequisicao, exigirPerfis, type ValidadorSessao } from "../middleware/auth.ts";
import { repositorioAuditoriaSupabase } from "../repositories/index.ts";
import { json } from "../respostas.ts";
import type { Handler } from "../router.ts";
import {
  criarAuditoriaService,
  type DependenciasAuditoriaService,
  type FiltrosAuditoria,
} from "../services/auditoria-service.ts";

export interface DependenciasAuditoriaHandlers {
  service?: ReturnType<typeof criarAuditoriaService>;
  validadorSessao?: ValidadorSessao;
}

const servicoPadraoDeps: DependenciasAuditoriaService = {
  auditoria: repositorioAuditoriaSupabase,
};

export function criarHandlersAuditoria(deps: DependenciasAuditoriaHandlers = {}) {
  const service = deps.service ?? criarAuditoriaService(servicoPadraoDeps);

  const listar: Handler = async ({ req, url }) => {
    const ator = await autenticarRequisicao(req, deps.validadorSessao);
    exigirPerfis(ator, ["admin", "gestor"]);

    const filtros: FiltrosAuditoria = {};
    const acao = url.searchParams.get("acao");
    const entidade = url.searchParams.get("entidade");
    const busca = url.searchParams.get("busca");
    const limiteRaw = url.searchParams.get("limite");
    if (acao) filtros.acao = acao;
    if (entidade) filtros.entidade = entidade;
    if (busca) filtros.busca = busca;
    if (limiteRaw && /^\d+$/.test(limiteRaw)) {
      filtros.limite = Number(limiteRaw);
    }

    const registros = await service.listarLogs(ator, filtros);
    return json({ registros }, 200);
  };

  return { listar };
}

export const handlersAuditoria = criarHandlersAuditoria();
