import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type {
  MotivoBaixa,
  PerfilFuncionario,
  ResumoMudancasAuditoria,
  StatusBolsa,
  TipoSanguineo,
} from "../../shared/tipos.ts";
import { ErroAplicacao } from "../middleware/erros.ts";

export interface SupabaseDatabase {
  public: {
    Tables: {
      funcionarios: {
        Row: {
          id: number;
          auth_user_id: string;
          nome: string;
          cpf: string;
          cpf_hash: string | null;
          contato: string;
          perfil: PerfilFuncionario;
          ativo: boolean;
          criado_em: string;
        };
        Insert: {
          id?: number;
          auth_user_id: string;
          nome: string;
          cpf: string;
          cpf_hash?: string | null;
          contato: string;
          perfil: PerfilFuncionario;
          ativo?: boolean;
          criado_em?: string;
        };
        Update: {
          id?: number;
          auth_user_id?: string;
          nome?: string;
          cpf?: string;
          cpf_hash?: string | null;
          contato?: string;
          perfil?: PerfilFuncionario;
          ativo?: boolean;
          criado_em?: string;
        };
        Relationships: [];
      };
      doadores: {
        Row: {
          id: number;
          nome: string;
          tipo_sanguineo: TipoSanguineo;
          cpf: string;
          cpf_hash: string | null;
          contato: string;
          consentimento_lgpd: boolean;
          consentimento_em: string;
          versao_termo: string;
        };
        Insert: {
          id?: number;
          nome: string;
          tipo_sanguineo: TipoSanguineo;
          cpf: string;
          cpf_hash?: string | null;
          contato: string;
          consentimento_lgpd: boolean;
          consentimento_em?: string;
          versao_termo?: string;
        };
        Update: {
          id?: number;
          nome?: string;
          tipo_sanguineo?: TipoSanguineo;
          cpf?: string;
          cpf_hash?: string | null;
          contato?: string;
          consentimento_lgpd?: boolean;
          consentimento_em?: string;
          versao_termo?: string;
        };
        Relationships: [];
      };
      bolsas_sangue: {
        Row: {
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
        };
        Insert: {
          id?: number;
          tipo: TipoSanguineo;
          volume_ml: number;
          status?: StatusBolsa;
          doador_id: number;
          data_coleta?: string;
          validade: string;
          motivo_baixa?: MotivoBaixa | null;
          baixada_em?: string | null;
          baixada_por?: number | null;
        };
        Update: {
          id?: number;
          tipo?: TipoSanguineo;
          volume_ml?: number;
          status?: StatusBolsa;
          doador_id?: number;
          data_coleta?: string;
          validade?: string;
          motivo_baixa?: MotivoBaixa | null;
          baixada_em?: string | null;
          baixada_por?: number | null;
        };
        Relationships: [];
      };
      auditoria: {
        Row: {
          id: number;
          funcionario_id: number | null;
          acao: string;
          entidade: string;
          entidade_id: number | null;
          resumo_mudancas: ResumoMudancasAuditoria | null;
          criado_em: string;
        };
        Insert: {
          id?: number;
          funcionario_id?: number | null;
          acao: string;
          entidade: string;
          entidade_id?: number | null;
          resumo_mudancas?: ResumoMudancasAuditoria | null;
          criado_em?: string;
        };
        Update: {
          id?: number;
          funcionario_id?: number | null;
          acao?: string;
          entidade?: string;
          entidade_id?: number | null;
          resumo_mudancas?: ResumoMudancasAuditoria | null;
          criado_em?: string;
        };
        Relationships: [];
      };
      configuracoes_estoque: {
        Row: {
          id: number;
          volume_minimo_ml: number;
          volume_maximo_ml: number;
          prazo_validade_dias: number;
          dias_alerta_vencimento: number;
          minimos_por_tipo: Record<TipoSanguineo, number>;
          atualizado_em: string;
          atualizado_por: number | null;
        };
        Insert: {
          id?: number;
          volume_minimo_ml?: number;
          volume_maximo_ml?: number;
          prazo_validade_dias?: number;
          dias_alerta_vencimento?: number;
          minimos_por_tipo?: Record<TipoSanguineo, number>;
          atualizado_em?: string;
          atualizado_por?: number | null;
        };
        Update: {
          id?: number;
          volume_minimo_ml?: number;
          volume_maximo_ml?: number;
          prazo_validade_dias?: number;
          dias_alerta_vencimento?: number;
          minimos_por_tipo?: Record<TipoSanguineo, number>;
          atualizado_em?: string;
          atualizado_por?: number | null;
        };
        Relationships: [];
      };
      tentativas_login: {
        Row: {
          chave: string;
          tentativas: number;
          janela_inicio: string;
          bloqueado_ate: string | null;
          atualizado_em: string;
        };
        Insert: {
          chave: string;
          tentativas?: number;
          janela_inicio: string;
          bloqueado_ate?: string | null;
          atualizado_em?: string;
        };
        Update: {
          chave?: string;
          tentativas?: number;
          janela_inicio?: string;
          bloqueado_ate?: string | null;
          atualizado_em?: string;
        };
        Relationships: [];
      };
    };
    Views: Record<string, never>;
    Functions: Record<string, never>;
  };
}

export type ClienteSupabase = SupabaseClient<SupabaseDatabase, "public">;

let clienteAdminCache: ClienteSupabase | null = null;

function exigirEnv(nome: string): string {
  const valor = process.env[nome];
  if (!valor) {
    throw new ErroAplicacao(500, "CONFIG_AUSENTE", "Configuração do servidor incompleta.");
  }
  return valor;
}

export function obterSupabaseAdmin(): ClienteSupabase {
  if (!clienteAdminCache) {
    clienteAdminCache = createClient<SupabaseDatabase>(
      exigirEnv("SUPABASE_URL"),
      exigirEnv("SUPABASE_SERVICE_ROLE_KEY"),
      {
        auth: {
          autoRefreshToken: false,
          persistSession: false,
        },
      },
    );
  }
  return clienteAdminCache;
}

export function criarClienteSupabaseAuth(): ClienteSupabase {
  return createClient<SupabaseDatabase>(exigirEnv("SUPABASE_URL"), exigirEnv("SUPABASE_ANON_KEY"), {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  });
}
