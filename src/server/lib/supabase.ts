import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { ErroAplicacao } from '../middleware/erros.js';

let clienteAdminCache: SupabaseClient | null = null;

function exigirEnv(nome: string): string {
  const valor = process.env[nome];
  if (!valor) {
    throw new ErroAplicacao(500, 'CONFIG_AUSENTE', 'Configuração do servidor incompleta.');
  }
  return valor;
}


export function obterSupabaseAdmin(): SupabaseClient {
  if (!clienteAdminCache) {
    clienteAdminCache = createClient(
      exigirEnv('SUPABASE_URL'),
      exigirEnv('SUPABASE_SERVICE_ROLE_KEY'),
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


export function criarClienteSupabaseAuth(): SupabaseClient {
  return createClient(exigirEnv('SUPABASE_URL'), exigirEnv('SUPABASE_ANON_KEY'), {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  });
}