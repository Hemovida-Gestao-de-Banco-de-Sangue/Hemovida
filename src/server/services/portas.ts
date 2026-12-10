import type {
  LimitesEstoqueDTO,
  MotivoBaixa,
  PerfilFuncionario,
  RegistroAuditoriaDTO,
  ResumoMudancasAuditoria,
  StatusBolsa,
  TipoSanguineo,
} from "../../shared/tipos.ts";

export interface DoadorRegistroDB {
  id: number;
  nome: string;
  cpf: string;
  cpf_hash?: string | null;
  contato: string;
  tipo_sanguineo: TipoSanguineo;
  consentimento_lgpd: boolean;
  consentimento_em: string;
  versao_termo: string;
  anonimizado: boolean;
}

export type NovoDoadorDB = Omit<DoadorRegistroDB, "id" | "anonimizado">;

export interface AtualizarDoadorDB {
  nome: string;
  contato: string;
  tipo_sanguineo: TipoSanguineo;
}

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

export interface FuncionarioRegistroDB {
  id: number;
  auth_user_id: string;
  nome: string;
  cpf: string;
  cpf_hash?: string | null;
  email?: string;
  contato: string;
  perfil: PerfilFuncionario;
  ativo: boolean;
  criado_em?: string;
}

export interface NovoFuncionarioDB {
  auth_user_id: string;
  nome: string;
  cpf: string;
  cpf_hash?: string | null;
  contato: string;
  perfil: PerfilFuncionario;
  ativo: boolean;
}

export interface AtualizarFuncionarioDB {
  nome: string;
  contato: string;
  perfil: PerfilFuncionario;
}

export interface RepositorioDoadores {
  listar(): Promise<DoadorRegistroDB[]>;
  buscarPorId(id: number): Promise<DoadorRegistroDB | null>;
  inserir(doador: NovoDoadorDB): Promise<DoadorRegistroDB>;
  atualizar(id: number, dados: AtualizarDoadorDB): Promise<DoadorRegistroDB | null>;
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

export interface RepositorioFuncionarios {
  listar(): Promise<FuncionarioRegistroDB[]>;
  buscarPorId(id: number): Promise<FuncionarioRegistroDB | null>;
  inserir(novo: NovoFuncionarioDB): Promise<FuncionarioRegistroDB>;
  atualizar(id: number, dados: AtualizarFuncionarioDB): Promise<FuncionarioRegistroDB | null>;
  atualizarAtivo(id: number, ativo: boolean): Promise<FuncionarioRegistroDB | null>;
  criarUsuarioAuth(email: string, senha: string): Promise<string>;
  removerUsuarioAuth(authUserId: string): Promise<void>;
}

export interface RepositorioConfiguracoes {
  obterLimites(): Promise<LimitesEstoqueDTO>;
  salvarLimites(limites: LimitesEstoqueDTO, funcionarioId: number): Promise<LimitesEstoqueDTO>;
}

export type AcaoAuditoria =
  | "LEITURA_DOADORES"
  | "CADASTRO_DOADOR"
  | "ATUALIZACAO_DOADOR"
  | "LGPD_EXPORTACAO_TITULAR"
  | "LGPD_ANONIMIZACAO_TITULAR"
  | "REGISTRO_BOLSA"
  | "BAIXA_BOLSA_CIRURGIA"
  | "BAIXA_BOLSA_DESCARTE_VENCIMENTO"
  | "BAIXA_BOLSA_DESCARTE_INAPTIDAO"
  | "CADASTRO_FUNCIONARIO"
  | "ATUALIZACAO_FUNCIONARIO"
  | "ALTERACAO_STATUS_FUNCIONARIO"
  | "ATUALIZACAO_LIMITES_ESTOQUE"
  | "LEITURA_AUDITORIA";

export interface EventoAuditoria {
  funcionarioId: number;
  acao: AcaoAuditoria;
  entidade: "doadores" | "bolsas_sangue" | "funcionarios" | "configuracoes_estoque" | "auditoria";
  entidadeId: number | null;
  resumoMudancas?: ResumoMudancasAuditoria | null;
}

export interface RepositorioAuditoria {
  registrar(evento: EventoAuditoria): Promise<void>;
  listar?(limite?: number): Promise<RegistroAuditoriaDTO[]>;
}
