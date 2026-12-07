import { BolsaSangue } from "../../domain/bolsa-sangue.ts";
import type { Funcionario } from "../../domain/funcionario.ts";
import { formatarDataIso } from "../../domain/validadores.ts";
import {
  LIMITES_ESTOQUE_PADRAO,
  TIPOS_SANGUINEOS,
  type EstoqueResponseDTO,
  type ItemEstoqueTipoDTO,
  type LimitesEstoqueDTO,
} from "../../shared/tipos.ts";
import { comErroDeDominio, ErroAplicacao } from "../middleware/erros.ts";
import type { RepositorioBolsas, RepositorioConfiguracoes } from "./portas.ts";

export interface DependenciasEstoqueService {
  bolsas: Pick<RepositorioBolsas, "listar">;
  configuracoes?: Pick<RepositorioConfiguracoes, "obterLimites">;
  agora?: () => Date;
}

function exigirPermissao(funcionario: Funcionario): void {
  if (!funcionario.podeExecutar("estoque:visualizar")) {
    throw new ErroAplicacao(
      403,
      "ACESSO_NEGADO",
      "Seu perfil não tem permissão para ver o estoque.",
    );
  }
}

export function criarEstoqueService(deps: DependenciasEstoqueService) {
  const agora = deps.agora ?? (() => new Date());
  const obterLimites = async (): Promise<LimitesEstoqueDTO> =>
    deps.configuracoes ? deps.configuracoes.obterLimites() : LIMITES_ESTOQUE_PADRAO;

  return {
    async obterPainelEstoque(funcionario: Funcionario): Promise<EstoqueResponseDTO> {
      exigirPermissao(funcionario);
      const referencia = agora();
      const hojeIso = formatarDataIso(referencia);
      const [registros, limites] = await Promise.all([deps.bolsas.listar(), obterLimites()]);
      const bolsas = registros.map((r) =>
        comErroDeDominio(
          () =>
            new BolsaSangue({
              id: r.id,
              tipo: r.tipo,
              volumeMl: r.volume_ml,
              status: r.status,
              doadorId: r.doador_id,
              dataColeta: r.data_coleta,
              validade: r.validade,
              motivoBaixa: r.motivo_baixa,
              baixadaEm: r.baixada_em,
              baixadaPor: r.baixada_por,
              volumeMaximoPermitido: 1000,
            }),
        ),
      );

      let totalBolsasDisponiveis = 0;
      let volumeTotalMl = 0;
      let vencidasDisponiveisTotal = 0;
      let vencemEm48h = 0;
      const doacoesHoje = bolsas.filter((b) => b.dataColeta === hojeIso).length;
      const totalUtilizadas = bolsas.filter((b) => b.status === "utilizada").length;
      const totalDescartadas = bolsas.filter((b) => b.status === "descartada").length;

      const itens: ItemEstoqueTipoDTO[] = TIPOS_SANGUINEOS.map((tipo) => {
        const doTipo = bolsas.filter((b) => b.tipo === tipo && b.status === "disponivel");
        const validas = doTipo.filter((b) => !b.estaVencida(referencia));
        const vencidasDisponiveis = doTipo.length - validas.length;
        const proximasVencimento = validas.filter((b) =>
          b.estaProximaVencimento(referencia, limites.diasAlertaVencimento),
        ).length;
        vencemEm48h += validas.filter((b) => {
          const dias = b.diasParaVencer(referencia);
          return dias >= 0 && dias <= 2;
        }).length;
        const volumeTipo = validas.reduce((acc, b) => acc + b.volumeMl, 0);
        totalBolsasDisponiveis += validas.length;
        volumeTotalMl += volumeTipo;
        vencidasDisponiveisTotal += vencidasDisponiveis;
        const referenciaMinima = limites.minimosPorTipo[tipo];
        return {
          tipo,
          quantidadeDisponivel: validas.length,
          volumeTotalMl: volumeTipo,
          proximasVencimento,
          vencidasDisponiveis,
          nivelCritico: validas.length < referenciaMinima,
          referenciaMinima,
        };
      });
      return {
        atualizadoEm: referencia.toISOString(),
        totalBolsasDisponiveis,
        volumeTotalMl,
        doacoesHoje,
        vencemEm48h,
        vencidasDisponiveis: vencidasDisponiveisTotal,
        totalUtilizadas,
        totalDescartadas,
        limites,
        itens,
      };
    },
  };
}
