/**
 * DONO: P1 (handlers; chamam services do P3).
 * Endpoint GET /api/estoque (todos os logados — volume total e indicadores por tipo sanguíneo).
 */
import { autenticarRequisicao, type ValidadorSessao } from "../middleware/auth.ts";
import {
  repositorioBolsasSupabase,
  repositorioConfiguracoesSupabase,
} from "../repositories/index.ts";
import { json } from "../respostas.ts";
import type { Handler } from "../router.ts";
import {
  criarEstoqueService,
  type DependenciasEstoqueService,
} from "../services/estoque-service.ts";

export interface DependenciasEstoqueHandlers {
  service?: ReturnType<typeof criarEstoqueService>;
  validadorSessao?: ValidadorSessao;
}

const servicoPadraoDeps: DependenciasEstoqueService = {
  bolsas: repositorioBolsasSupabase,
  configuracoes: repositorioConfiguracoesSupabase,
};

export function criarHandlersEstoque(deps: DependenciasEstoqueHandlers = {}) {
  const service = deps.service ?? criarEstoqueService(servicoPadraoDeps);

  const obterEstoque: Handler = async ({ req }) => {
    const funcionario = await autenticarRequisicao(req, deps.validadorSessao);
    const painel = await service.obterPainelEstoque(funcionario);
    return json(painel, 200);
  };

  return { obterEstoque };
}

export const handlersEstoque = criarHandlersEstoque();
