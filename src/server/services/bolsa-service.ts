import { BolsaSangue } from "../../domain/bolsa-sangue.ts";
import type { Funcionario } from "../../domain/funcionario.ts";
import {
  LIMITES_ESTOQUE_PADRAO,
  TIPOS_SANGUINEOS,
  type BolsaDTO,
  type BolsasAgrupadasResponseDTO,
  type LimitesEstoqueDTO,
  type RegistrarBolsaDTO,
  type TipoSanguineo,
} from "../../shared/tipos.ts";
import {
  adicionarDiasIso,
  ehMotivoBaixaValido,
  formatarDataIso,
  validarDataIso,
} from "../../domain/validadores.ts";
import { comErroDeDominio, ErroAplicacao } from "../middleware/erros.ts";
import { validarIdPositivo } from "../middleware/validacao.ts";
import { construirResumoCriacao, construirResumoMudancas } from "./auditoria-diff.ts";
import type {
  AcaoAuditoria,
  BolsaRegistroDB,
  RepositorioAuditoria,
  RepositorioBolsas,
  RepositorioConfiguracoes,
  RepositorioDoadores,
} from "./portas.ts";

export const PRAZO_VALIDADE_BOLSA_DIAS = 35;

export interface DependenciasBolsaService {
  bolsas: RepositorioBolsas;
  doadores: Pick<RepositorioDoadores, "buscarPorId">;
  auditoria: RepositorioAuditoria;
  configuracoes?: Pick<RepositorioConfiguracoes, "obterLimites">;
  agora?: () => Date;
}

function hidratarBolsa(r: BolsaRegistroDB, volumeMaximoPermitido = 1000): BolsaSangue {
  return comErroDeDominio(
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
        volumeMaximoPermitido,
      }),
  );
}

function exigirPermissao(
  funcionario: Funcionario,
  acao: "bolsas:listar" | "bolsas:registrar" | "bolsas:baixar",
): void {
  if (!funcionario.podeExecutar(acao)) {
    throw new ErroAplicacao(
      403,
      "ACESSO_NEGADO",
      "Seu perfil não tem permissão para esta operação.",
    );
  }
}

function validarRegistrarBolsaDTO(entrada: unknown): RegistrarBolsaDTO {
  if (entrada === null || typeof entrada !== "object" || Array.isArray(entrada)) {
    throw new ErroAplicacao(400, "PAYLOAD_INVALIDO", "Dados da coleta são obrigatórios.");
  }
  const obj = entrada as Record<string, unknown>;
  const dto: RegistrarBolsaDTO = {
    doadorId: validarIdPositivo(obj.doadorId, "doadorId"),
    volumeMl: typeof obj.volumeMl === "number" ? obj.volumeMl : Number.NaN,
  };
  if (obj.tipo !== undefined) dto.tipo = obj.tipo as TipoSanguineo;
  if (obj.dataColeta !== undefined) {
    if (typeof obj.dataColeta !== "string") {
      throw new ErroAplicacao(400, "DATA_INVALIDA", "Data de coleta inválida.");
    }
    dto.dataColeta = obj.dataColeta;
  }
  if (obj.validade !== undefined) {
    if (typeof obj.validade !== "string") {
      throw new ErroAplicacao(400, "DATA_INVALIDA", "Data de validade inválida.");
    }
    dto.validade = obj.validade;
  }
  return dto;
}

export function criarBolsaService(deps: DependenciasBolsaService) {
  const agora = deps.agora ?? (() => new Date());
  const obterLimites = async (): Promise<LimitesEstoqueDTO> =>
    deps.configuracoes ? deps.configuracoes.obterLimites() : LIMITES_ESTOQUE_PADRAO;

  return {
    async listarBolsasAgrupadas(funcionario: Funcionario): Promise<BolsasAgrupadasResponseDTO> {
      exigirPermissao(funcionario, "bolsas:listar");
      const [registros, limites] = await Promise.all([deps.bolsas.listar(), obterLimites()]);
      const referencia = agora();
      const bolsas = registros.map((r) =>
        hidratarBolsa(r).toDTO(referencia, limites.diasAlertaVencimento),
      );
      const porTipo = Object.fromEntries(
        TIPOS_SANGUINEOS.map((tipo) => [tipo, [] as BolsaDTO[]]),
      ) as Record<TipoSanguineo, BolsaDTO[]>;
      for (const bolsa of bolsas) porTipo[bolsa.tipo].push(bolsa);
      return { total: bolsas.length, bolsas, porTipo };
    },

    async registrarBolsa(entrada: unknown, funcionario: Funcionario): Promise<BolsaDTO> {
      exigirPermissao(funcionario, "bolsas:registrar");
      const dto = validarRegistrarBolsaDTO(entrada);
      const [doador, limites] = await Promise.all([
        deps.doadores.buscarPorId(dto.doadorId),
        obterLimites(),
      ]);
      if (!doador) {
        throw new ErroAplicacao(404, "DOADOR_NAO_ENCONTRADO", "Doador informado não existe.");
      }
      if (!doador.consentimento_lgpd || doador.anonimizado) {
        throw new ErroAplicacao(
          409,
          "DOADOR_SEM_CONSENTIMENTO",
          "Não é possível registrar coleta para doador sem consentimento ativo.",
        );
      }
      if (dto.tipo !== undefined && dto.tipo !== doador.tipo_sanguineo) {
        throw new ErroAplicacao(
          400,
          "TIPO_SANGUINEO_DIVERGENTE",
          "O tipo sanguíneo da bolsa deve corresponder ao cadastro do doador.",
        );
      }
      if (
        !Number.isInteger(dto.volumeMl) ||
        dto.volumeMl < limites.volumeMinimoMl ||
        dto.volumeMl > limites.volumeMaximoMl
      ) {
        throw new ErroAplicacao(
          400,
          "VOLUME_INVALIDO",
          `O volume da bolsa deve ser um número inteiro entre ${String(limites.volumeMinimoMl)} e ${String(limites.volumeMaximoMl)} mL.`,
        );
      }

      const dataColeta = dto.dataColeta ?? formatarDataIso(agora());
      if (!validarDataIso(dataColeta)) {
        throw new ErroAplicacao(400, "DATA_INVALIDA", "Data de coleta inválida.");
      }
      const validade = dto.validade ?? adicionarDiasIso(dataColeta, limites.prazoValidadeDias);
      if (!validarDataIso(validade)) {
        throw new ErroAplicacao(400, "DATA_INVALIDA", "Data de validade inválida.");
      }
      const bolsa = comErroDeDominio(
        () =>
          new BolsaSangue({
            id: 0,
            tipo: doador.tipo_sanguineo,
            volumeMl: dto.volumeMl,
            status: "disponivel",
            doadorId: doador.id,
            dataColeta,
            validade,
            volumeMaximoPermitido: limites.volumeMaximoMl,
          }),
      );
      const salva = await deps.bolsas.inserir({
        tipo: bolsa.tipo,
        volume_ml: bolsa.volumeMl,
        status: bolsa.status,
        doador_id: bolsa.doadorId,
        data_coleta: bolsa.dataColeta,
        validade: bolsa.validade,
      });
      await deps.auditoria.registrar({
        funcionarioId: funcionario.id,
        acao: "REGISTRO_BOLSA",
        entidade: "bolsas_sangue",
        entidadeId: salva.id,
        resumoMudancas: construirResumoCriacao({
          tipo: salva.tipo,
          volumeMl: salva.volume_ml,
          status: salva.status,
          validade: salva.validade,
        }),
      });
      return hidratarBolsa(salva).toDTO(agora(), limites.diasAlertaVencimento);
    },

    async baixarBolsa(
      bolsaId: number,
      entrada: unknown,
      funcionario: Funcionario,
    ): Promise<BolsaDTO> {
      exigirPermissao(funcionario, "bolsas:baixar");
      const id = validarIdPositivo(bolsaId, "bolsaId");
      if (entrada === null || typeof entrada !== "object" || Array.isArray(entrada)) {
        throw new ErroAplicacao(400, "PAYLOAD_INVALIDO", "Informe o motivo da baixa.");
      }
      const motivo = (entrada as Record<string, unknown>).motivo;
      if (!ehMotivoBaixaValido(motivo)) {
        throw new ErroAplicacao(400, "MOTIVO_BAIXA_INVALIDO", "Motivo de baixa inválido.");
      }
      const registro = await deps.bolsas.buscarPorId(id);
      if (!registro) {
        throw new ErroAplicacao(404, "BOLSA_NAO_ENCONTRADA", "Bolsa de sangue não encontrada.");
      }
      const referencia = agora();
      const bolsa = hidratarBolsa(registro);
      comErroDeDominio(() => {
        bolsa.baixar(motivo, funcionario.id, referencia);
      });
      const atualizada = await deps.bolsas.baixarSeDisponivel(bolsa.id, {
        status: bolsa.status,
        motivo_baixa: bolsa.motivoBaixa,
        baixada_em: bolsa.baixadaEm,
        baixada_por: bolsa.baixadaPor,
      });
      if (!atualizada) {
        throw new ErroAplicacao(
          409,
          "BOLSA_JA_BAIXADA",
          "A bolsa já foi baixada por outra operação.",
        );
      }
      await deps.auditoria.registrar({
        funcionarioId: funcionario.id,
        acao: ("BAIXA_BOLSA_" + motivo.toUpperCase()) as AcaoAuditoria,
        entidade: "bolsas_sangue",
        entidadeId: bolsa.id,
        resumoMudancas: construirResumoMudancas(
          { status: registro.status, motivoBaixa: registro.motivo_baixa },
          { status: atualizada.status, motivoBaixa: atualizada.motivo_baixa },
        ),
      });
      return hidratarBolsa(atualizada).toDTO(referencia);
    },
  };
}
