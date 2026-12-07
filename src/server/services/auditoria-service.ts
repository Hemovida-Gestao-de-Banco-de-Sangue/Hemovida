import type { Funcionario } from "../../domain/funcionario.ts";
import type { RegistroAuditoriaDTO } from "../../shared/tipos.ts";
import { ErroAplicacao } from "../middleware/erros.ts";
import type { RepositorioAuditoria } from "./portas.ts";

export interface DependenciasAuditoriaService {
  auditoria: RepositorioAuditoria;
}

export interface FiltrosAuditoria {
  acao?: string;
  entidade?: string;
  busca?: string;
  limite?: number;
}

export function criarAuditoriaService(deps: DependenciasAuditoriaService) {
  return {
    async listarLogs(
      ator: Funcionario,
      filtros: FiltrosAuditoria = {},
    ): Promise<RegistroAuditoriaDTO[]> {
      if (!ator.podeExecutar("auditoria:listar")) {
        throw new ErroAplicacao(
          403,
          "ACESSO_NEGADO",
          "Seu perfil não tem permissão para consultar a auditoria.",
        );
      }

      if (!deps.auditoria.listar) {
        return [];
      }

      const registros = await deps.auditoria.listar(filtros.limite ?? 200);
      const acaoFiltro = filtros.acao?.trim().toUpperCase() ?? "";
      const entidadeFiltro = filtros.entidade?.trim().toLowerCase() ?? "";
      const buscaFiltro = filtros.busca?.trim().toLowerCase() ?? "";

      return registros.filter((r) => {
        if (acaoFiltro && r.acao.toUpperCase() !== acaoFiltro) return false;
        if (entidadeFiltro && r.entidade.toLowerCase() !== entidadeFiltro) return false;
        if (buscaFiltro) {
          const alvo = [
            r.acao,
            r.entidade,
            r.funcionarioNome ?? "",
            r.funcionarioPerfil ?? "",
            r.entidadeId !== null ? String(r.entidadeId) : "",
          ]
            .join(" ")
            .toLowerCase();
          return alvo.includes(buscaFiltro);
        }
        return true;
      });
    },
  };
}
