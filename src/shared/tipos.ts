/**
 * DONO: P1 (fundação), em parceria com P3.
 * Tipos e DTOs compartilhados entre navegador e servidor.
 */
export const TIPOS_SANGUINEOS = ["A+", "A-", "B+", "B-", "AB+", "AB-", "O+", "O-"] as const;
export type TipoSanguineo = (typeof TIPOS_SANGUINEOS)[number];
export const PERFIS_FUNCIONARIO = ["admin", "coletor", "estoquista"] as const;
export type PerfilFuncionario = (typeof PERFIS_FUNCIONARIO)[number];
export const STATUS_BOLSA = ["disponivel", "utilizada", "descartada"] as const;
export type StatusBolsa = (typeof STATUS_BOLSA)[number];
export const MOTIVOS_BAIXA = ["cirurgia", "descarte_vencimento", "descarte_inaptidao"] as const;
export type MotivoBaixa = (typeof MOTIVOS_BAIXA)[number];
export const VERSAO_TERMO_LGPD_ATUAL = "1.0";
export type AcaoSistema =
  | "doadores:listar"
  | "doadores:cadastrar"
  | "doadores:lgpd"
  | "bolsas:listar"
  | "bolsas:registrar"
  | "bolsas:baixar"
  | "estoque:visualizar";
/** Formato único de erro da API: código e mensagem curta, sem detalhes internos. */
export interface ErroApi {
  erro: { codigo: string; mensagem: string };
}
export interface RespostaSaude {
  status: "ok";
  hora: string;
}
export interface CriarDoadorDTO {
  nome: string;
  cpf: string;
  contato: string;
  tipoSanguineo: TipoSanguineo;
  consentimentoLgpd: boolean;
  versaoTermo?: string;
}
export interface DoadorPublicoDTO {
  id: number;
  nome: string;
  tipoSanguineo: TipoSanguineo;
  cpfMascarado: string;
  contato: string;
  consentimentoLgpd: true;
  consentimentoEm: string;
  versaoTermo: string;
}
export interface RegistrarBolsaDTO {
  doadorId: number;
  tipo?: TipoSanguineo;
  volumeMl: number;
  dataColeta?: string;
  validade?: string;
}
export interface BolsaDTO {
  id: number;
  tipo: TipoSanguineo;
  volumeMl: number;
  status: StatusBolsa;
  doadorId: number;
  dataColeta: string;
  validade: string;
  diasParaVencer: number;
  vencida: boolean;
  proximaVencimento: boolean;
  motivoBaixa: MotivoBaixa | null;
  baixadaEm: string | null;
  baixadaPor: number | null;
}
export interface BolsasAgrupadasResponseDTO {
  total: number;
  bolsas: BolsaDTO[];
  porTipo: Record<TipoSanguineo, BolsaDTO[]>;
}
export interface ItemEstoqueTipoDTO {
  tipo: TipoSanguineo;
  quantidadeDisponivel: number;
  volumeTotalMl: number;
  proximasVencimento: number;
  vencidasDisponiveis: number;
  nivelCritico: boolean;
}
export interface EstoqueResponseDTO {
  atualizadoEm: string;
  totalBolsasDisponiveis: number;
  volumeTotalMl: number;
  itens: ItemEstoqueTipoDTO[];
}
