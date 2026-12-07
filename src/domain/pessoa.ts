import { ErroDominio } from "./erro-dominio.ts";
import { limparCpf, mascararCpf, validarCpf } from "./validadores.ts";

export interface PessoaProps {
  id: number;
  nome: string;
  cpf: string;
  contato: string;
  /** Usado somente ao hidratar um cadastro que já foi anonimizado. */
  cpfAnonimizado?: boolean;
  /** Usado somente ao hidratar registros legados do banco sem bloquear a listagem. */
  ignorarValidacaoCpfLegado?: boolean;
}

export abstract class Pessoa {
  private readonly _id: number;
  private readonly _nome: string;
  private readonly _cpf: string;
  private readonly _contato: string;
  private readonly _cpfAnonimizado: boolean;

  protected constructor(props: PessoaProps) {
    if (!Number.isInteger(props.id) || props.id < 0) {
      throw new ErroDominio("ID_INVALIDO", "Identificador de pessoa inválido.");
    }
    const nomeLimpo = props.nome.trim();
    if (nomeLimpo.length < 3 || nomeLimpo.length > 120) {
      throw new ErroDominio("NOME_INVALIDO", "O nome completo deve ter entre 3 e 120 caracteres.");
    }
    const cpfLimpo = limparCpf(props.cpf);
    if (!props.cpfAnonimizado && !props.ignorarValidacaoCpfLegado && !validarCpf(cpfLimpo)) {
      throw new ErroDominio("CPF_INVALIDO", "CPF inválido.");
    }
    const contatoLimpo = props.contato.trim();
    if (contatoLimpo.length < 5 || contatoLimpo.length > 120) {
      throw new ErroDominio("CONTATO_INVALIDO", "O contato deve ter entre 5 e 120 caracteres.");
    }
    this._id = props.id;
    this._nome = nomeLimpo;
    this._cpf = cpfLimpo;
    this._contato = contatoLimpo;
    this._cpfAnonimizado = Boolean(props.cpfAnonimizado);
  }
  public get id(): number {
    return this._id;
  }
  public get nome(): string {
    return this._nome;
  }
  public get cpf(): string {
    return this._cpf;
  }
  public get contato(): string {
    return this._contato;
  }
  public cpfMascarado(): string {
    if (this._cpfAnonimizado) return "***.***.***-**";
    return mascararCpf(this._cpf);
  }
}
