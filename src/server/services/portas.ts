import type { MotivoBaixa, StatusBolsa, TipoSanguineo } from "../../shared/tipos.ts";

export interface DoadorRegistroDB {
  id: number;
  nome: string;
  cpf: string;
  contato: string;
  tipo_sanguineo: TipoSanguineo;
  consentimento_lgpd: boolean;
  consentimento_em: string;
  versao_termo: string;
  anonimizado: boolean;
}

export type NovoDoadorDB = Omit<DoadorRegistroDB, "id" | "anonimizado">;

export interface BolsaRegistroDB {
  id: number;
  tipo: TipoSanguineo;
  volume_ml: number;
  status: StatusBolsa;
  doador_id: number;
  data_coleta: string;
  validade: string;
  motivo_baixa: MotivoBaixa | null;
  baixada_em: string | null;
  baixada_por: number | null;
}

export type NovaBolsaDB = Pick<
  BolsaRegistroDB,
  "tipo" | "volume_ml" | "status" | "doador_id" | "data_coleta" | "validade"
>;
export type BaixaBolsaDB = Pick<
  BolsaRegistroDB,
  "status" | "motivo_baixa" | "baixada_em" | "baixada_por"
>;

export interface RepositorioDoadores {
  listar(): Promise<DoadorRegistroDB[]>;
  buscarPorId(id: number): Promise<DoadorRegistroDB | null>;
  inserir(doador: NovoDoadorDB): Promise<DoadorRegistroDB>;
  anonimizar(id: number): Promise<boolean>;
}

export interface RepositorioBolsas {
  listar(): Promise<BolsaRegistroDB[]>;
  listarPorDoador(doadorId: number): Promise<BolsaRegistroDB[]>;
  buscarPorId(id: number): Promise<BolsaRegistroDB | null>;
  inserir(bolsa: NovaBolsaDB): Promise<BolsaRegistroDB>;
  /**
   * Atualização condicional: grava a baixa apenas se status ainda for "disponivel".
   * O adapter P2 deve implementar isso atomicamente no banco.
   */
  baixarSeDisponivel(id: number, baixa: BaixaBolsaDB): Promise<BolsaRegistroDB | null>;
}

export type AcaoAuditoria =
  | "LEITURA_DOADORES"
  | "CADASTRO_DOADOR"
  | "LGPD_EXPORTACAO_TITULAR"
  | "LGPD_ANONIMIZACAO_TITULAR"
  | "REGISTRO_BOLSA"
  | "BAIXA_BOLSA_CIRURGIA"
  | "BAIXA_BOLSA_DESCARTE_VENCIMENTO"
  | "BAIXA_BOLSA_DESCARTE_INAPTIDAO";

export interface EventoAuditoria {
  funcionarioId: number;
  acao: AcaoAuditoria;
  entidade: "doadores" | "bolsas_sangue";
  entidadeId: number | null;
}

export interface RepositorioAuditoria {
  registrar(evento: EventoAuditoria): Promise<void>;
}
