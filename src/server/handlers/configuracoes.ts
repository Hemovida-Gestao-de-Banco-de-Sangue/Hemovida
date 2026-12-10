/**
 * DONO: P1 (handlers; chamam services do P3).
 * Endpoints de configuração de limites das bolsas de sangue:
 *   GET /api/configuracoes/limites (admin, coletor, estoquista, gestor)
 *   PUT /api/configuracoes/limites (exclusivo admin)
 */
import { autenticarRequisicao, exigirPerfis, type ValidadorSessao } from "../middleware/auth.ts";
import { lerObjetoJson } from "../middleware/validacao.ts";
import {
  repositorioAuditoriaSupabase,
  repositorioConfiguracoesSupabase,
} from "../repositories/index.ts";
import { json } from "../respostas.ts";
import type { Handler } from "../router.ts";
import {
  criarConfiguracaoService,
  type DependenciasConfiguracaoService,
} from "../services/configuracao-service.ts";

export interface DependenciasConfiguracoesHandlers {
  service?: ReturnType<typeof criarConfiguracaoService>;
  validadorSessao?: ValidadorSessao;
}

const servicoPadraoDeps: DependenciasConfiguracaoService = {
  configuracoes: repositorioConfiguracoesSupabase,
  auditoria: repositorioAuditoriaSupabase,
};

export function criarHandlersConfiguracoes(deps: DependenciasConfiguracoesHandlers = {}) {
  const service = deps.service ?? criarConfiguracaoService(servicoPadraoDeps);

  const obterLimites: Handler = async ({ req }) => {
    const ator = await autenticarRequisicao(req, deps.validadorSessao);
    exigirPerfis(ator, ["admin", "coletor", "estoquista", "gestor"]);
    const limites = await service.obterLimites(ator);
    return json({ limites }, 200);
  };

  const atualizarLimites: Handler = async ({ req }) => {
    const ator = await autenticarRequisicao(req, deps.validadorSessao);
    exigirPerfis(ator, ["admin"]);
    const corpo = await lerObjetoJson(req);
    const limites = await service.atualizarLimites(corpo, ator);
    return json({ limites }, 200);
  };

  return { obterLimites, atualizarLimites };
}

export const handlersConfiguracoes = criarHandlersConfiguracoes();
