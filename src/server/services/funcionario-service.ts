import { Funcionario } from "../../domain/funcionario.ts";
import { ehPerfilValido, limparCpf, validarCpf } from "../../domain/validadores.ts";
import type {
  AtualizarFuncionarioDTO,
  CriarFuncionarioDTO,
  FuncionarioPublicoDTO,
} from "../../shared/tipos.ts";
import { comErroDeDominio, ErroAplicacao } from "../middleware/erros.ts";
import { validarIdPositivo } from "../middleware/validacao.ts";
import { construirResumoCriacao, construirResumoMudancas } from "./auditoria-diff.ts";
import type {
  FuncionarioRegistroDB,
  RepositorioAuditoria,
  RepositorioFuncionarios,
} from "./portas.ts";

export interface DependenciasFuncionarioService {
  funcionarios: RepositorioFuncionarios;
  auditoria: RepositorioAuditoria;
}

const REGEX_EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function exigirAdmin(funcionario: Funcionario): void {
  if (!funcionario.podeExecutar("funcionarios:gerenciar")) {
    throw new ErroAplicacao(
      403,
      "ACESSO_NEGADO",
      "Apenas administradores podem gerenciar funcionários.",
    );
  }
}

function validarCriarFuncionarioDTO(entrada: unknown): CriarFuncionarioDTO {
  if (entrada === null || typeof entrada !== "object" || Array.isArray(entrada)) {
    throw new ErroAplicacao(400, "PAYLOAD_INVALIDO", "Dados do funcionário são obrigatórios.");
  }
  const obj = entrada as Record<string, unknown>;
  const nome = typeof obj["nome"] === "string" ? obj["nome"].trim() : "";
  const cpf = typeof obj["cpf"] === "string" ? limparCpf(obj["cpf"]) : "";
  const contato = typeof obj["contato"] === "string" ? obj["contato"].trim() : "";
  const email = typeof obj["email"] === "string" ? obj["email"].trim().toLowerCase() : "";
  const senha = typeof obj["senha"] === "string" ? obj["senha"] : "";
  const perfil = obj["perfil"];

  if (nome.length < 3 || nome.length > 120) {
    throw new ErroAplicacao(
      400,
      "NOME_INVALIDO",
      "O nome completo deve ter entre 3 e 120 caracteres.",
    );
  }
  if (!validarCpf(cpf)) {
    throw new ErroAplicacao(400, "CPF_INVALIDO", "CPF inválido.");
  }
  if (contato.length < 5 || contato.length > 120) {
    throw new ErroAplicacao(
      400,
      "CONTATO_INVALIDO",
      "O contato deve ter entre 5 e 120 caracteres.",
    );
  }
  if (!REGEX_EMAIL.test(email)) {
    throw new ErroAplicacao(400, "EMAIL_INVALIDO", "Informe um e-mail institucional válido.");
  }
  if (senha.length < 8 || senha.length > 128) {
    throw new ErroAplicacao(
      400,
      "SENHA_FRACA",
      "A senha inicial deve ter entre 8 e 128 caracteres.",
    );
  }
  if (!ehPerfilValido(perfil)) {
    throw new ErroAplicacao(400, "PERFIL_INVALIDO", "Perfil de funcionário inválido.");
  }

  return { nome, cpf, contato, email, senha, perfil };
}

function validarAtualizarFuncionarioDTO(entrada: unknown): AtualizarFuncionarioDTO {
  if (entrada === null || typeof entrada !== "object" || Array.isArray(entrada)) {
    throw new ErroAplicacao(400, "PAYLOAD_INVALIDO", "Dados para atualização são obrigatórios.");
  }
  const obj = entrada as Record<string, unknown>;
  const nome = typeof obj["nome"] === "string" ? obj["nome"].trim() : "";
  const contato = typeof obj["contato"] === "string" ? obj["contato"].trim() : "";
  const perfil = obj["perfil"];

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
  if (!ehPerfilValido(perfil)) {
    throw new ErroAplicacao(400, "PERFIL_INVALIDO", "Perfil de funcionário inválido.");
  }

  return { nome, contato, perfil };
}

function paraPublicoDTO(reg: FuncionarioRegistroDB): FuncionarioPublicoDTO {
  const entidade = comErroDeDominio(
    () =>
      new Funcionario({
        id: reg.id,
        nome: reg.nome,
        cpf: reg.cpf,
        contato: reg.contato,
        perfil: reg.perfil,
        ativo: reg.ativo,
        authUserId: reg.auth_user_id,
        ignorarValidacaoCpfLegado: true,
      }),
  );
  const dto: FuncionarioPublicoDTO = {
    id: entidade.id,
    nome: entidade.nome,
    cpfMascarado: entidade.cpfMascarado(),
    contato: entidade.contato,
    perfil: entidade.perfil,
    ativo: entidade.ativo,
  };
  if (reg.email) dto.email = reg.email;
  if (reg.criado_em) dto.criadoEm = reg.criado_em;
  return dto;
}

export function criarFuncionarioService(deps: DependenciasFuncionarioService) {
  return {
    async listarFuncionarios(ator: Funcionario): Promise<FuncionarioPublicoDTO[]> {
      exigirAdmin(ator);
      const registros = await deps.funcionarios.listar();
      return registros.map(paraPublicoDTO);
    },

    async cadastrarFuncionario(
      entrada: unknown,
      ator: Funcionario,
    ): Promise<FuncionarioPublicoDTO> {
      exigirAdmin(ator);
      const dto = validarCriarFuncionarioDTO(entrada);

      // Valida invariantes da entidade antes de criar usuário no Auth.
      comErroDeDominio(
        () =>
          new Funcionario({
            id: 0,
            nome: dto.nome,
            cpf: dto.cpf,
            contato: dto.contato,
            perfil: dto.perfil,
            ativo: true,
            authUserId: "pendente",
          }),
      );

      const authUserId = await deps.funcionarios.criarUsuarioAuth(dto.email, dto.senha);
      try {
        const salvo = await deps.funcionarios.inserir({
          auth_user_id: authUserId,
          nome: dto.nome,
          cpf: dto.cpf,
          contato: dto.contato,
          perfil: dto.perfil,
          ativo: true,
        });
        await deps.auditoria.registrar({
          funcionarioId: ator.id,
          acao: "CADASTRO_FUNCIONARIO",
          entidade: "funcionarios",
          entidadeId: salvo.id,
          resumoMudancas: construirResumoCriacao({
            perfil: salvo.perfil,
            ativo: salvo.ativo,
          }),
        });
        return paraPublicoDTO({ ...salvo, email: salvo.email ?? dto.email });
      } catch (erro) {
        // Reverte a criação no Supabase Auth para não deixar usuário órfão.
        await deps.funcionarios.removerUsuarioAuth(authUserId).catch(() => undefined);
        throw erro;
      }
    },

    async atualizarFuncionario(
      funcionarioId: number,
      entrada: unknown,
      ator: Funcionario,
    ): Promise<FuncionarioPublicoDTO> {
      exigirAdmin(ator);
      const id = validarIdPositivo(funcionarioId, "id");
      const dto = validarAtualizarFuncionarioDTO(entrada);

      if (id === ator.id && dto.perfil !== "admin") {
        throw new ErroAplicacao(
          400,
          "AUTORREBAIXAMENTO_PROIBIDO",
          "Você não pode alterar o perfil da própria conta de administrador.",
        );
      }

      const existente = await deps.funcionarios.buscarPorId(id);
      if (!existente) {
        throw new ErroAplicacao(404, "FUNCIONARIO_NAO_ENCONTRADO", "Funcionário não encontrado.");
      }

      const entidade = comErroDeDominio(
        () =>
          new Funcionario({
            id: existente.id,
            nome: dto.nome,
            cpf: existente.cpf,
            contato: dto.contato,
            perfil: dto.perfil,
            ativo: existente.ativo,
            authUserId: existente.auth_user_id,
            ignorarValidacaoCpfLegado: true,
          }),
      );

      const atualizado = await deps.funcionarios.atualizar(id, {
        nome: entidade.nome,
        contato: entidade.contato,
        perfil: entidade.perfil,
      });
      if (!atualizado) {
        throw new ErroAplicacao(404, "FUNCIONARIO_NAO_ENCONTRADO", "Funcionário não encontrado.");
      }

      await deps.auditoria.registrar({
        funcionarioId: ator.id,
        acao: "ATUALIZACAO_FUNCIONARIO",
        entidade: "funcionarios",
        entidadeId: id,
        resumoMudancas: construirResumoMudancas(
          {
            nome: existente.nome,
            contato: existente.contato,
            perfil: existente.perfil,
          },
          {
            nome: atualizado.nome,
            contato: atualizado.contato,
            perfil: atualizado.perfil,
          },
        ),
      });
      return paraPublicoDTO(atualizado);
    },

    async alterarStatusAtivo(
      funcionarioId: number,
      entrada: unknown,
      ator: Funcionario,
    ): Promise<FuncionarioPublicoDTO> {
      exigirAdmin(ator);
      const id = validarIdPositivo(funcionarioId, "id");
      if (entrada === null || typeof entrada !== "object" || Array.isArray(entrada)) {
        throw new ErroAplicacao(400, "PAYLOAD_INVALIDO", "Informe o campo ativo (true/false).");
      }
      const ativo = (entrada as Record<string, unknown>)["ativo"];
      if (typeof ativo !== "boolean") {
        throw new ErroAplicacao(400, "STATUS_INVALIDO", "O campo ativo deve ser booleano.");
      }
      if (id === ator.id && !ativo) {
        throw new ErroAplicacao(
          400,
          "AUTODESATIVACAO_PROIBIDA",
          "Você não pode desativar a própria conta de administrador.",
        );
      }

      const anterior = await deps.funcionarios.buscarPorId(id);
      if (!anterior) {
        throw new ErroAplicacao(404, "FUNCIONARIO_NAO_ENCONTRADO", "Funcionário não encontrado.");
      }
      const atualizado = await deps.funcionarios.atualizarAtivo(id, ativo);
      if (!atualizado) {
        throw new ErroAplicacao(404, "FUNCIONARIO_NAO_ENCONTRADO", "Funcionário não encontrado.");
      }
      await deps.auditoria.registrar({
        funcionarioId: ator.id,
        acao: "ALTERACAO_STATUS_FUNCIONARIO",
        entidade: "funcionarios",
        entidadeId: id,
        resumoMudancas: construirResumoMudancas(
          { ativo: anterior.ativo },
          { ativo: atualizado.ativo },
        ),
      });
      return paraPublicoDTO(atualizado);
    },
  };
}
