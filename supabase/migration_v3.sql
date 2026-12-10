-- Migração não-destrutiva v3 (idempotente):
-- Cria tabela public.tentativas_login para persistir controle de força bruta no login
-- (armazena apenas hashes SHA-256/HMAC-SHA256, sem e-mail ou IP em claro) com RLS ativado.

CREATE TABLE IF NOT EXISTS public.tentativas_login (
  chave VARCHAR(90) PRIMARY KEY,
  tentativas INTEGER NOT NULL DEFAULT 0 CHECK (tentativas >= 0),
  janela_inicio TIMESTAMPTZ NOT NULL,
  bloqueado_ate TIMESTAMPTZ NULL,
  atualizado_em TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_tentativas_login_atualizado_em
  ON public.tentativas_login (atualizado_em);

ALTER TABLE public.tentativas_login ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.tentativas_login FROM anon, authenticated;
