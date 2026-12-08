import type { BolsaDTO, MotivoBaixa, StatusBolsa, TipoSanguineo } from "../shared/tipos.ts";
import { ErroDominio } from "./erro-dominio.ts";
import {
  ehMotivoBaixaValido,
  ehStatusBolsaValido,
  ehTipoSanguineoValido,
  validarDataIso,
} from "./validadores.ts";

export interface BolsaSangueProps {
  id: number;
  tipo: TipoSanguineo;
  volumeMl: number;
  status: StatusBolsa;
  doadorId: number;
  dataColeta: string;
  validade: string;
  motivoBaixa?: MotivoBaixa | null;
  baixadaEm?: string | null;
  baixadaPor?: number | null;
  volumeMaximoPermitido?: number;
}

/** Valor demonstrativo do guia do projeto; deve ser validado pela equipe de Hemoterapia. */
export const DIAS_ALERTA_VENCIMENTO = 5;
const MS_POR_DIA = 86_400_000;

export class BolsaSangue {
  private readonly _id: number;
  private readonly _tipo: TipoSanguineo;
  private readonly _volumeMl: number;
  private _status: StatusBolsa;
  private readonly _doadorId: number;
  private readonly _dataColeta: string;
  private readonly _validade: string;
  private _motivoBaixa: MotivoBaixa | null;
  private _baixadaEm: string | null;
  private _baixadaPor: number | null;

  public constructor(props: BolsaSangueProps) {
    if (!Number.isInteger(props.id) || props.id < 0) {
      throw new ErroDominio("ID_INVALIDO", "Identificador da bolsa inválido.");
    }
    if (!ehTipoSanguineoValido(props.tipo)) {
      throw new ErroDominio("TIPO_SANGUINEO_INVALIDO", "Tipo sanguíneo da bolsa inválido.");
    }
    const limiteMaxVolume = props.volumeMaximoPermitido ?? 600;
    if (
      !Number.isInteger(props.volumeMl) ||
      props.volumeMl <= 0 ||
      props.volumeMl > limiteMaxVolume
    ) {
      throw new ErroDominio(
        "VOLUME_INVALIDO",
        `O volume da bolsa deve ser um número inteiro entre 1 e ${String(limiteMaxVolume)} mL.`,
      );
    }
    if (!Number.isInteger(props.doadorId) || props.doadorId <= 0) {
      throw new ErroDominio("DOADOR_INVALIDO", "Identificador do doador inválido.");
    }
    if (!ehStatusBolsaValido(props.status)) {
      throw new ErroDominio("STATUS_BOLSA_INVALIDO", "Status da bolsa inválido.");
    }
    if (!validarDataIso(props.dataColeta) || !validarDataIso(props.validade)) {
      throw new ErroDominio(
        "DATA_INVALIDA",
        "Datas de coleta e validade devem estar no formato YYYY-MM-DD.",
      );
    }
    if (props.validade < props.dataColeta) {
      throw new ErroDominio(
        "VALIDADE_ANTERIOR_COLETA",
        "A data de validade não pode ser anterior à data de coleta.",
      );
    }
    const motivoBaixa = props.motivoBaixa ?? null;
    if (motivoBaixa !== null && !ehMotivoBaixaValido(motivoBaixa)) {
      throw new ErroDominio("MOTIVO_BAIXA_INVALIDO", "Motivo de baixa inválido.");
    }

    this._id = props.id;
    this._tipo = props.tipo;
    this._volumeMl = props.volumeMl;
    this._status = props.status;
    this._doadorId = props.doadorId;
    this._dataColeta = props.dataColeta;
    this._validade = props.validade;
    this._motivoBaixa = motivoBaixa;
    this._baixadaEm = props.baixadaEm ?? null;
    this._baixadaPor = props.baixadaPor ?? null;
  }

  public get id(): number {
    return this._id;
  }
  public get tipo(): TipoSanguineo {
    return this._tipo;
  }
  public get volumeMl(): number {
    return this._volumeMl;
  }
  public get status(): StatusBolsa {
    return this._status;
  }
  public get doadorId(): number {
    return this._doadorId;
  }
  public get dataColeta(): string {
    return this._dataColeta;
  }
  public get validade(): string {
    return this._validade;
  }
  public get motivoBaixa(): MotivoBaixa | null {
    return this._motivoBaixa;
  }
  public get baixadaEm(): string | null {
    return this._baixadaEm;
  }
  public get baixadaPor(): number | null {
    return this._baixadaPor;
  }

  public diasParaVencer(referencia: Date = new Date()): number {
    if (Number.isNaN(referencia.getTime())) throw new RangeError("Data de referência inválida.");
    const hojeUtc = Date.UTC(
      referencia.getUTCFullYear(),
      referencia.getUTCMonth(),
      referencia.getUTCDate(),
    );
    const validadeUtc = Date.parse(this._validade + "T00:00:00Z");
    return Math.floor((validadeUtc - hojeUtc) / MS_POR_DIA);
  }

  public estaVencida(referencia: Date = new Date()): boolean {
    return this.diasParaVencer(referencia) < 0;
  }

  public estaProximaVencimento(
    referencia: Date = new Date(),
    diasAlerta = DIAS_ALERTA_VENCIMENTO,
  ): boolean {
    const dias = this.diasParaVencer(referencia);
    return this._status === "disponivel" && dias >= 0 && dias <= diasAlerta;
  }

  public baixar(motivo: MotivoBaixa, funcionarioId: number, referencia: Date = new Date()): void {
    if (!ehMotivoBaixaValido(motivo)) {
      throw new ErroDominio("MOTIVO_BAIXA_INVALIDO", "Motivo de baixa inválido.");
    }
    if (!Number.isInteger(funcionarioId) || funcionarioId <= 0) {
      throw new ErroDominio("FUNCIONARIO_INVALIDO", "Identificador do funcionário inválido.");
    }
    if (Number.isNaN(referencia.getTime())) throw new RangeError("Data de referência inválida.");
    if (this._status !== "disponivel") {
      throw new ErroDominio(
        "BOLSA_JA_BAIXADA",
        "Esta bolsa já foi baixada anteriormente e não pode ser alterada.",
      );
    }
    if (motivo === "cirurgia" && this.estaVencida(referencia)) {
      throw new ErroDominio(
        "BOLSA_VENCIDA_CIRURGIA",
        "Bolsa vencida não pode ser baixada para cirurgia. Utilize descarte por vencimento.",
      );
    }

    this._status = motivo === "cirurgia" ? "utilizada" : "descartada";
    this._motivoBaixa = motivo;
    this._baixadaEm = referencia.toISOString();
    this._baixadaPor = funcionarioId;
  }

  public toDTO(referencia: Date = new Date(), diasAlerta = DIAS_ALERTA_VENCIMENTO): BolsaDTO {
    return {
      id: this._id,
      tipo: this._tipo,
      volumeMl: this._volumeMl,
      status: this._status,
      doadorId: this._doadorId,
      dataColeta: this._dataColeta,
      validade: this._validade,
      diasParaVencer: this.diasParaVencer(referencia),
      vencida: this.estaVencida(referencia),
      proximaVencimento: this.estaProximaVencimento(referencia, diasAlerta),
      motivoBaixa: this._motivoBaixa,
      baixadaEm: this._baixadaEm,
      baixadaPor: this._baixadaPor,
    };
  }
}
