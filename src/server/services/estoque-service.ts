import { BolsaSangue } from "../../domain/bolsa-sangue.ts";
import type { Funcionario } from "../../domain/funcionario.ts";
import {
  TIPOS_SANGUINEOS,
  type EstoqueResponseDTO,
  type ItemEstoqueTipoDTO,
} from "../../shared/tipos.ts";
import { comErroDeDominio, ErroAplicacao } from "../middleware/erros.ts";
import type { RepositorioBolsas } from "./portas.ts";

export interface DependenciasEstoqueService {
  bolsas: Pick<RepositorioBolsas, "listar">;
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

  return {
    async obterPainelEstoque(funcionario: Funcionario): Promise<EstoqueResponseDTO> {
      exigirPermissao(funcionario);
      const referencia = agora();
      const registros = await deps.bolsas.listar();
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
            }),
        ),
      );

      let totalBolsasDisponiveis = 0;
      let volumeTotalMl = 0;
      const itens: ItemEstoqueTipoDTO[] = TIPOS_SANGUINEOS.map((tipo) => {
        const doTipo = bolsas.filter((b) => b.tipo === tipo && b.status === "disponivel");
        const validas = doTipo.filter((b) => !b.estaVencida(referencia));
        const vencidasDisponiveis = doTipo.length - validas.length;
        const proximasVencimento = validas.filter((b) =>
          b.estaProximaVencimento(referencia),
        ).length;
        const volumeTipo = validas.reduce((acc, b) => acc + b.volumeMl, 0);
        totalBolsasDisponiveis += validas.length;
        volumeTotalMl += volumeTipo;
        return {
          tipo,
          quantidadeDisponivel: validas.length,
          volumeTotalMl: volumeTipo,
          proximasVencimento,
          vencidasDisponiveis,
          nivelCritico: validas.length <= 1,
        };
      });
      return {
        atualizadoEm: referencia.toISOString(),
        totalBolsasDisponiveis,
        volumeTotalMl,
        itens,
      };
    },
  };
}
