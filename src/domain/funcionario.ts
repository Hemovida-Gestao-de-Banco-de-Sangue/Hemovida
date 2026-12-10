import type { AcaoSistema, PerfilFuncionario } from "../shared/tipos.ts";
import { ErroDominio } from "./erro-dominio.ts";
import { Pessoa, type PessoaProps } from "./pessoa.ts";
import { ehPerfilValido } from "./validadores.ts";

export interface FuncionarioProps extends PessoaProps {
  perfil: PerfilFuncionario;
  ativo: boolean;
  authUserId: string;
}

const MATRIZ_PERMISSOES: Record<PerfilFuncionario, readonly AcaoSistema[]> = {
  admin: [
    "doadores:listar",
    "doadores:cadastrar",
    "doadores:editar",
    "doadores:lgpd",
    "doadores:exportar_completo",
    "bolsas:listar",
    "bolsas:registrar",
    "bolsas:baixar",
    "estoque:visualizar",
    "auditoria:listar",
    "funcionarios:gerenciar",
    "configuracoes:gerenciar",
  ],
  coletor: [
    "doadores:listar",
    "doadores:cadastrar",
    "bolsas:listar",
    "bolsas:registrar",
    "estoque:visualizar",
  ],
  estoquista: ["bolsas:listar", "bolsas:baixar", "estoque:visualizar"],
  gestor: [
    "doadores:listar",
    "doadores:cadastrar",
    "doadores:editar",
    "doadores:lgpd",
    "bolsas:listar",
    "bolsas:registrar",
    "bolsas:baixar",
    "estoque:visualizar",
    "auditoria:listar",
  ],
};

export class Funcionario extends Pessoa {
  private readonly _perfil: PerfilFuncionario;
  private readonly _ativo: boolean;
  private readonly _authUserId: string;

  public constructor(props: FuncionarioProps) {
    super(props);
    if (!ehPerfilValido(props.perfil)) {
      throw new ErroDominio("PERFIL_INVALIDO", "Perfil de funcionário inválido.");
    }
    if (typeof props.ativo !== "boolean") {
      throw new ErroDominio("STATUS_FUNCIONARIO_INVALIDO", "Estado do funcionário inválido.");
    }
    const authUserId = props.authUserId.trim();
    if (authUserId.length === 0) {
      throw new ErroDominio("AUTH_USER_OBRIGATORIO", "Vínculo de autenticação ausente.");
    }
    this._perfil = props.perfil;
    this._ativo = props.ativo;
    this._authUserId = authUserId;
  }
  public get perfil(): PerfilFuncionario {
    return this._perfil;
  }
  public get ativo(): boolean {
    return this._ativo;
  }
  public get authUserId(): string {
    return this._authUserId;
  }
  public podeExecutar(acao: AcaoSistema): boolean {
    if (!this._ativo) return false;
    return MATRIZ_PERMISSOES[this._perfil].includes(acao);
  }
}
