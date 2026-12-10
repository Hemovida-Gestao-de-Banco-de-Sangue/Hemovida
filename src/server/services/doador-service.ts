import { Doador } from "../../domain/doador.ts";
import { ehTipoSanguineoValido } from "../../domain/validadores.ts";
import { comErroDeDominio, ErroAplicacao } from "../middleware/erros.ts";
import { construirResumoCriacao, construirResumoMudancas } from "./auditoria-diff.ts";
import type { AtualizarDoadorDTO, DoadorPublicoDTO } from "../../shared/tipos.ts";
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

function validarAtualizarDoadorDTO(entrada: unknown): AtualizarDoadorDTO {
  if (entrada === null || typeof entrada !== "object" || Array.isArray(entrada)) {
    throw new ErroAplicacao(400, "PAYLOAD_INVALIDO", "Dados para atualização são obrigatórios.");
  }
  const obj = entrada as Record<string, unknown>;
  const nome = typeof obj["nome"] === "string" ? obj["nome"].trim() : "";
  const contato = typeof obj["contato"] === "string" ? obj["contato"].trim() : "";
  const tipoRaw = obj["tipoSanguineo"];

  if (nome.length < 3 || nome.length > 120) {
    throw new ErroAplicacao(
      400,
      "NOME_INVALIDO",
      "O nome completo deve ter entre 3 e 120 caracteres.",
    );
  }
  if (contato.length < 5 || contato.length > 120) {
    throw new ErroAplicacao(
      400,
      "CONTATO_INVALIDO",
      "O contato deve ter entre 5 e 120 caracteres.",
    );
  }

  const dto: AtualizarDoadorDTO = { nome, contato };
  if (tipoRaw !== undefined && tipoRaw !== null && tipoRaw !== "") {
    if (!ehTipoSanguineoValido(tipoRaw)) {
      throw new ErroAplicacao(400, "TIPO_SANGUINEO_INVALIDO", "Tipo sanguíneo inválido.");
    }
    dto.tipoSanguineo = tipoRaw;
  }
  return dto;
}

function exigirPermissao(
  funcionario: Funcionario,
  acao: "doadores:listar" | "doadores:cadastrar" | "doadores:editar" | "doadores:lgpd",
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
        resumoMudancas: construirResumoCriacao({
          tipoSanguineo: salvo.tipo_sanguineo,
          consentimentoLgpd: salvo.consentimento_lgpd,
          versaoTermo: salvo.versao_termo,
        }),
      });
      return converterDoador(salvo);
    },

    async atualizarDoador(
      doadorId: number,
      entrada: unknown,
      funcionario: Funcionario,
    ): Promise<DoadorPublicoDTO> {
      exigirPermissao(funcionario, "doadores:editar");
      if (!Number.isSafeInteger(doadorId) || doadorId <= 0) {
        throw new ErroAplicacao(400, "ID_INVALIDO", "Identificador do doador inválido.");
      }
      const existente = await deps.doadores.buscarPorId(doadorId);
      if (!existente) {
        throw new ErroAplicacao(404, "DOADOR_NAO_ENCONTRADO", "Doador não encontrado.");
      }
      if (existente.anonimizado) {
        throw new ErroAplicacao(
          409,
          "DOADOR_ANONIMIZADO",
          "Não é possível alterar dados pessoais de um titular já anonimizado (LGPD Art. 18).",
        );
      }

      const dto = validarAtualizarDoadorDTO(entrada);
      const novoTipo = dto.tipoSanguineo ?? existente.tipo_sanguineo;

      if (novoTipo !== existente.tipo_sanguineo) {
        const bolsasVinculadas = await deps.bolsas.listarPorDoador(doadorId);
        if (bolsasVinculadas.length > 0) {
          throw new ErroAplicacao(
            409,
            "TIPO_SANGUINEO_BLOQUEADO_COM_BOLSAS",
            "Não é possível alterar o tipo sanguíneo de um doador que já possui bolsas registradas (rastreabilidade sanitária).",
          );
        }
      }

      const entidade = comErroDeDominio(
        () =>
          new Doador({
            id: existente.id,
            nome: dto.nome,
            cpf: existente.cpf,
            ignorarValidacaoCpfLegado: true,
            contato: dto.contato,
            tipoSanguineo: novoTipo,
            consentimentoLgpd: existente.consentimento_lgpd,
            consentimentoEm: existente.consentimento_em,
            versaoTermo: existente.versao_termo,
          }),
      );

      const atualizado = await deps.doadores.atualizar(doadorId, {
        nome: entidade.nome,
        contato: entidade.contato,
        tipo_sanguineo: entidade.tipoSanguineo,
      });
      if (!atualizado) {
        throw new ErroAplicacao(404, "DOADOR_NAO_ENCONTRADO", "Doador não encontrado.");
      }

      await deps.auditoria.registrar({
        funcionarioId: funcionario.id,
        acao: "ATUALIZACAO_DOADOR",
        entidade: "doadores",
        entidadeId: doadorId,
        resumoMudancas: construirResumoMudancas(
          {
            nome: existente.nome,
            contato: existente.contato,
            tipoSanguineo: existente.tipo_sanguineo,
          },
          {
            nome: atualizado.nome,
            contato: atualizado.contato,
            tipoSanguineo: atualizado.tipo_sanguineo,
          },
        ),
      });
      return converterDoador(atualizado);
    },

    async exportarDadosDoador(
      doadorId: number,
      funcionario: Funcionario,
      opcoes: { completo?: boolean } = {},
    ) {
      exigirPermissao(funcionario, "doadores:lgpd");
      const incluirCompletos = opcoes.completo === true;
      if (incluirCompletos && !funcionario.podeExecutar("doadores:exportar_completo")) {
        throw new ErroAplicacao(
          403,
          "ACESSO_NEGADO",
          "Apenas administradores podem consultar dados pessoais completos sem máscara.",
        );
      }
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
        resumoMudancas: construirResumoCriacao({
          escopoExportacao: incluirCompletos ? "dados_completos" : "dados_mascarados",
        }),
      });
      const cpfMascarado = converterDoador(doador).cpfMascarado;
      return {
        exportadoEm: new Date().toISOString(),
        titular: {
          id: doador.id,
          nome: doador.nome,
          cpf: doador.anonimizado ? null : incluirCompletos ? doador.cpf : cpfMascarado,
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
      const anterior = await deps.doadores.buscarPorId(doadorId);
      const ok = await deps.doadores.anonimizar(doadorId);
      if (!ok) {
        throw new ErroAplicacao(404, "DOADOR_NAO_ENCONTRADO", "Doador não encontrado.");
      }
      await deps.auditoria.registrar({
        funcionarioId: funcionario.id,
        acao: "LGPD_ANONIMIZACAO_TITULAR",
        entidade: "doadores",
        entidadeId: doadorId,
        resumoMudancas: construirResumoMudancas(
          {
            anonimizado: anterior?.anonimizado ?? false,
            nome: "anterior",
            cpf: "anterior",
            contato: "anterior",
          },
          { anonimizado: true, nome: null, cpf: null, contato: null },
        ),
      });
      return {
        mensagem:
          "Dados identificáveis do titular anonimizados; a preservação de registros depende das obrigações legais de hemoterapia.",
      };
    },
  };
}
