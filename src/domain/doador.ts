import {
  VERSAO_TERMO_LGPD_ATUAL,
  type DoadorPublicoDTO,
  type TipoSanguineo,
} from "../shared/tipos.ts";
import { ErroDominio } from "./erro-dominio.ts";
import { Pessoa, type PessoaProps } from "./pessoa.ts";
import { ehTipoSanguineoValido } from "./validadores.ts";

export interface DoadorProps extends PessoaProps {
  tipoSanguineo: TipoSanguineo;
  consentimentoLgpd: boolean;
  consentimentoEm?: string;
  versaoTermo?: string;
}

export class Doador extends Pessoa {
  private readonly _tipoSanguineo: TipoSanguineo;
  private readonly _consentimentoLgpd = true;
  private readonly _consentimentoEm: string;
  private readonly _versaoTermo: string;

  public constructor(props: DoadorProps) {
    super(props);
    if (!ehTipoSanguineoValido(props.tipoSanguineo)) {
      throw new ErroDominio("TIPO_SANGUINEO_INVALIDO", "Tipo sanguíneo inválido.");
    }
    if (!props.consentimentoLgpd) {
      throw new ErroDominio(
        "CONSENTIMENTO_LGPD_OBRIGATORIO",
        "O consentimento expresso para tratamento de dados sensíveis (LGPD) é obrigatório.",
      );
    }
    const versaoTermo = (props.versaoTermo ?? VERSAO_TERMO_LGPD_ATUAL).trim();
    if (versaoTermo.length === 0) {
      throw new ErroDominio("VERSAO_TERMO_INVALIDA", "A versão do termo LGPD é obrigatória.");
    }
    this._tipoSanguineo = props.tipoSanguineo;
    this._consentimentoEm = props.consentimentoEm ?? new Date().toISOString();
    this._versaoTermo = versaoTermo;
  }
  public get tipoSanguineo(): TipoSanguineo {
    return this._tipoSanguineo;
  }
  public get consentimentoLgpd(): true {
    return this._consentimentoLgpd;
  }
  public get consentimentoEm(): string {
    return this._consentimentoEm;
  }
  public get versaoTermo(): string {
    return this._versaoTermo;
  }
  public toPublicDTO(): DoadorPublicoDTO {
    return {
      id: this.id,
      nome: this.nome,
      tipoSanguineo: this._tipoSanguineo,
      cpfMascarado: this.cpfMascarado(),
      contato: this.contato,
      consentimentoLgpd: this._consentimentoLgpd,
      consentimentoEm: this._consentimentoEm,
      versaoTermo: this._versaoTermo,
    };
  }
}
