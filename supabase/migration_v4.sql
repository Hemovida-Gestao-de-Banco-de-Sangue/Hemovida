-- Migração não-destrutiva v4 (idempotente):
-- 1) Adiciona coluna resumo_mudancas (JSONB) na tabela public.auditoria para registrar diff estruturado antes/depois sem dados pessoais.
-- 2) Amplia public.doadores.cpf e public.funcionarios.cpf para VARCHAR(180) (suporte a AES-256-GCM em repouso)
--    e adiciona cpf_hash VARCHAR(64) UNIQUE para verificação determinística de duplicidade via HMAC-SHA256.
-- 3) Substitui a constraint UNIQUE em texto claro (cpf) por UNIQUE em cpf_hash (permite NULL após anonimização).

ALTER TABLE public.auditoria
  ADD COLUMN IF NOT EXISTS resumo_mudancas JSONB NULL;

ALTER TABLE public.doadores
  DROP CONSTRAINT IF EXISTS doadores_cpf_key;

ALTER TABLE public.doadores
  ALTER COLUMN cpf TYPE VARCHAR(180);

ALTER TABLE public.doadores
  ADD COLUMN IF NOT EXISTS cpf_hash VARCHAR(64);

CREATE UNIQUE INDEX IF NOT EXISTS idx_doadores_cpf_hash_unique
  ON public.doadores (cpf_hash)
  WHERE cpf_hash IS NOT NULL;

ALTER TABLE public.funcionarios
  DROP CONSTRAINT IF EXISTS funcionarios_cpf_key;

ALTER TABLE public.funcionarios
  ALTER COLUMN cpf TYPE VARCHAR(180);

ALTER TABLE public.funcionarios
  ADD COLUMN IF NOT EXISTS cpf_hash VARCHAR(64);

CREATE UNIQUE INDEX IF NOT EXISTS idx_funcionarios_cpf_hash_unique
  ON public.funcionarios (cpf_hash)
  WHERE cpf_hash IS NOT NULL;
