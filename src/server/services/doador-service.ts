import { Doador } from "../../domain/doador.ts";
import { comErroDeDominio, ErroAplicacao } from "../middleware/erros.ts";
import type { DoadorPublicoDTO } from "../../shared/tipos.ts";
import type { Funcionario } from "../../domain/funcionario.ts";
import { VERSAO_TERMO_LGPD_ATUAL, type CriarDoadorDTO } from "../../shared/tipos.ts";
import type {
  BolsaRegistroDB,
  DoadorRegistroDB,
  RepositorioAuditoria,
  RepositorioBolsas,
  RepositorioDoadores,
} from "./portas.ts";

export interface DependenciasDoadorService {
  doadores: RepositorioDoadores;
  bolsas: Pick<RepositorioBolsas, "listarPorDoador">;
  auditoria: RepositorioAuditoria;
}

function validarCriarDoadorDTO(entrada: unknown): CriarDoadorDTO & { versaoTermo: string } {
  if (entrada === null || typeof entrada !== "object" || Array.isArray(entrada)) {
    throw new ErroAplicacao(400, "PAYLOAD_INVALIDO", "Dados do doador são obrigatórios.");
  }
  const obj = entrada as Record<string, unknown>;
  return {
    nome: typeof obj.nome === "string" ? obj.nome : "",
    cpf: typeof obj.cpf === "string" ? obj.cpf : "",
    contato: typeof obj.contato === "string" ? obj.contato : "",
    tipoSanguineo: obj.tipoSanguineo as CriarDoadorDTO["tipoSanguineo"],
    consentimentoLgpd: obj.consentimentoLgpd === true,
    versaoTermo:
      typeof obj.versaoTermo === "string" && obj.versaoTermo.trim().length > 0
        ? obj.versaoTermo.trim()
        : VERSAO_TERMO_LGPD_ATUAL,
  };
}

function exigirPermissao(
  funcionario: Funcionario,
  acao: "doadores:listar" | "doadores:cadastrar" | "doadores:lgpd",
): void {
  if (!funcionario.podeExecutar(acao)) {
    throw new ErroAplicacao(
      403,
      "ACESSO_NEGADO",
      "Seu perfil não tem permissão para esta operação.",
    );
  }
}

function converterDoador(registro: {
  id: number;
  nome: string;
  cpf: string;
  contato: string;
  tipo_sanguineo: DoadorRegistroDB["tipo_sanguineo"];
  consentimento_lgpd: boolean;
  consentimento_em: string;
  versao_termo: string;
  anonimizado: boolean;
}): DoadorPublicoDTO {
  return comErroDeDominio(() =>
    new Doador({
      id: registro.id,
      nome: registro.nome,
      cpf: registro.cpf,
      cpfAnonimizado: registro.anonimizado,
      ignorarValidacaoCpfLegado: true,
      contato: registro.anonimizado ? "anonimizado" : registro.contato,
      tipoSanguineo: registro.tipo_sanguineo,
      consentimentoLgpd: registro.consentimento_lgpd,
      consentimentoEm: registro.consentimento_em,
      versaoTermo: registro.versao_termo,
    }).toPublicDTO(),
  );
}

function converterBolsaParaExportacao(registro: BolsaRegistroDB): Record<string, unknown> {
  return {
    id: registro.id,
    tipo: registro.tipo,
    volumeMl: registro.volume_ml,
    status: registro.status,
    dataColeta: registro.data_coleta,
    validade: registro.validade,
    motivoBaixa: registro.motivo_baixa,
    baixadaEm: registro.baixada_em,
    baixadaPor: registro.baixada_por,
  };
}

export function criarDoadorService(deps: DependenciasDoadorService) {
  return {
    async listarDoadores(funcionario: Funcionario): Promise<DoadorPublicoDTO[]> {
      exigirPermissao(funcionario, "doadores:listar");
      const registros = await deps.doadores.listar();
      await deps.auditoria.registrar({
        funcionarioId: funcionario.id,
        acao: "LEITURA_DOADORES",
        entidade: "doadores",
        entidadeId: null,
      });
      return registros.map(converterDoador);
    },

    async cadastrarDoador(entrada: unknown, funcionario: Funcionario): Promise<DoadorPublicoDTO> {
      exigirPermissao(funcionario, "doadores:cadastrar");
      const dto = validarCriarDoadorDTO(entrada);
      const entidade = comErroDeDominio(
        () =>
          new Doador({
            id: 0,
            nome: dto.nome,
            cpf: dto.cpf,
            contato: dto.contato,
            tipoSanguineo: dto.tipoSanguineo,
            consentimentoLgpd: dto.consentimentoLgpd,
            versaoTermo: dto.versaoTermo,
          }),
      );
      const salvo = await deps.doadores.inserir({
        nome: entidade.nome,
        cpf: entidade.cpf,
        contato: entidade.contato,
        tipo_sanguineo: entidade.tipoSanguineo,
        consentimento_lgpd: entidade.consentimentoLgpd,
        consentimento_em: entidade.consentimentoEm,
        versao_termo: entidade.versaoTermo,
      });
      await deps.auditoria.registrar({
        funcionarioId: funcionario.id,
        acao: "CADASTRO_DOADOR",
        entidade: "doadores",
        entidadeId: salvo.id,
      });
      return converterDoador(salvo);
    },

    async exportarDadosDoador(doadorId: number, funcionario: Funcionario) {
      exigirPermissao(funcionario, "doadores:lgpd");
      if (!Number.isSafeInteger(doadorId) || doadorId <= 0) {
        throw new ErroAplicacao(400, "ID_INVALIDO", "Identificador do doador inválido.");
      }
      const doador = await deps.doadores.buscarPorId(doadorId);
      if (!doador) {
        throw new ErroAplicacao(404, "DOADOR_NAO_ENCONTRADO", "Doador não encontrado.");
      }
      const bolsas = await deps.bolsas.listarPorDoador(doadorId);
      await deps.auditoria.registrar({
        funcionarioId: funcionario.id,
        acao: "LGPD_EXPORTACAO_TITULAR",
        entidade: "doadores",
        entidadeId: doadorId,
      });
      return {
        exportadoEm: new Date().toISOString(),
        titular: {
          id: doador.id,
          nome: doador.nome,
          cpf: doador.anonimizado ? null : doador.cpf,
          tipoSanguineo: doador.tipo_sanguineo,
          contato: doador.anonimizado ? null : doador.contato,
          consentimentoLgpd: doador.consentimento_lgpd,
          consentimentoEm: doador.consentimento_em,
          versaoTermo: doador.versao_termo,
          anonimizado: doador.anonimizado,
        },
        coletas: bolsas.map(converterBolsaParaExportacao),
      };
    },

    async eliminarDadosDoador(doadorId: number, funcionario: Funcionario) {
      exigirPermissao(funcionario, "doadores:lgpd");
      if (!Number.isSafeInteger(doadorId) || doadorId <= 0) {
        throw new ErroAplicacao(400, "ID_INVALIDO", "Identificador do doador inválido.");
      }
      const ok = await deps.doadores.anonimizar(doadorId);
      if (!ok) {
        throw new ErroAplicacao(404, "DOADOR_NAO_ENCONTRADO", "Doador não encontrado.");
      }
      await deps.auditoria.registrar({
        funcionarioId: funcionario.id,
        acao: "LGPD_ANONIMIZACAO_TITULAR",
        entidade: "doadores",
        entidadeId: doadorId,
      });
      return {
        mensagem:
          "Dados identificáveis do titular anonimizados; a preservação de registros depende das obrigações legais de hemoterapia.",
      };
    },
  };
}
