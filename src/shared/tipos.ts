/**
 * DONO: P1 (fundação), em parceria com P3.
 * Tipos e DTOs compartilhados entre navegador e servidor.
 */
export const TIPOS_SANGUINEOS = ["A+", "A-", "B+", "B-", "AB+", "AB-", "O+", "O-"] as const;
export type TipoSanguineo = (typeof TIPOS_SANGUINEOS)[number];
export const PERFIS_FUNCIONARIO = ["admin", "coletor", "estoquista", "gestor"] as const;
export type PerfilFuncionario = (typeof PERFIS_FUNCIONARIO)[number];
export const STATUS_BOLSA = ["disponivel", "utilizada", "descartada"] as const;
export type StatusBolsa = (typeof STATUS_BOLSA)[number];
export const MOTIVOS_BAIXA = ["cirurgia", "descarte_vencimento", "descarte_inaptidao"] as const;
export type MotivoBaixa = (typeof MOTIVOS_BAIXA)[number];
export const VERSAO_TERMO_LGPD_ATUAL = "1.0.0";
export type AcaoSistema =
  | "doadores:listar"
  | "doadores:cadastrar"
  | "doadores:editar"
  | "doadores:lgpd"
  | "doadores:exportar_completo"
  | "bolsas:listar"
  | "bolsas:registrar"
  | "bolsas:baixar"
  | "estoque:visualizar"
  | "auditoria:listar"
  | "funcionarios:gerenciar"
  | "configuracoes:gerenciar";
/** Formato único de erro da API: código e mensagem curta, sem detalhes internos. */
export interface ErroApi {
  erro: { codigo: string; mensagem: string };
}
export interface RespostaSaude {
  status: "ok";
  hora: string;
}
export interface UsuarioSessaoDTO {
  id: number;
  nome: string;
  perfil: PerfilFuncionario;
}
export interface SessaoResponseDTO {
  usuario: UsuarioSessaoDTO;
}
export interface LoginRequestDTO {
  email: string;
  senha: string;
}
export interface CriarDoadorDTO {
  nome: string;
  cpf: string;
  contato: string;
  tipoSanguineo: TipoSanguineo;
  consentimentoLgpd: boolean;
  versaoTermo?: string;
}
export interface AtualizarDoadorDTO {
  nome: string;
  contato: string;
  tipoSanguineo?: TipoSanguineo;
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
export interface BaixarBolsaDTO {
  motivo: MotivoBaixa;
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
  referenciaMinima?: number;
}
export interface LimitesEstoqueDTO {
  volumeMinimoMl: number;
  volumeMaximoMl: number;
  prazoValidadeDias: number;
  diasAlertaVencimento: number;
  minimosPorTipo: Record<TipoSanguineo, number>;
  atualizadoEm: string | null;
  atualizadoPor: number | null;
}
export const LIMITES_ESTOQUE_PADRAO: LimitesEstoqueDTO = {
  volumeMinimoMl: 50,
  volumeMaximoMl: 600,
  prazoValidadeDias: 35,
  diasAlertaVencimento: 5,
  minimosPorTipo: {
    "A+": 2,
    "A-": 2,
    "B+": 2,
    "B-": 2,
    "AB+": 2,
    "AB-": 2,
    "O+": 2,
    "O-": 2,
  },
  atualizadoEm: null,
  atualizadoPor: null,
};
export interface EstoqueResponseDTO {
  atualizadoEm: string;
  totalBolsasDisponiveis: number;
  volumeTotalMl: number;
  doacoesHoje: number;
  vencemEm48h: number;
  vencidasDisponiveis: number;
  totalUtilizadas: number;
  totalDescartadas: number;
  limites?: LimitesEstoqueDTO;
  itens: ItemEstoqueTipoDTO[];
}
export interface CriarFuncionarioDTO {
  nome: string;
  cpf: string;
  contato: string;
  email: string;
  senha: string;
  perfil: PerfilFuncionario;
}
export interface AtualizarFuncionarioDTO {
  nome: string;
  contato: string;
  perfil: PerfilFuncionario;
}
export interface FuncionarioPublicoDTO {
  id: number;
  nome: string;
  cpfMascarado: string;
  email?: string;
  contato: string;
  perfil: PerfilFuncionario;
  ativo: boolean;
  criadoEm?: string;
}
export interface ResumoMudancasAuditoria {
  camposAlterados: string[];
  antes?: Record<string, unknown>;
  depois?: Record<string, unknown>;
}
export interface RegistroAuditoriaDTO {
  id: number;
  funcionarioId: number | null;
  funcionarioNome: string | null;
  funcionarioPerfil: PerfilFuncionario | null;
  acao: string;
  entidade: string;
  entidadeId: number | null;
  resumoMudancas?: ResumoMudancasAuditoria | null;
  criadoEm: string;
}
export interface ExportacaoTitularLGPD {
  exportadoEm: string;
  titular: {
    id: number;
    nome: string;
    cpf: string | null;
    tipoSanguineo: TipoSanguineo;
    contato: string | null;
    consentimentoLgpd: boolean;
    consentimentoEm: string;
    versaoTermo: string;
    anonimizado: boolean;
  };
  coletas: Array<{
    id: number;
    tipo: TipoSanguineo;
    volumeMl: number;
    status: StatusBolsa;
    dataColeta: string;
    validade: string;
    motivoBaixa: MotivoBaixa | null;
    baixadaEm: string | null;
    baixadaPor: number | null;
  }>;
}
