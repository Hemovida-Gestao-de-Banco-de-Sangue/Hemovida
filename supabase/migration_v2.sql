-- Migração não-destrutiva v2 (idempotente):
-- 1) Adiciona perfil 'gestor' (somente auditoria) em public.funcionarios
-- 2) Amplia limite máximo configurável de volume_ml em public.bolsas_sangue (até 1000 mL)
-- 3) Cria tabela public.configuracoes_estoque com RLS ativado e acesso bloqueado para anon/authenticated

ALTER TABLE public.funcionarios
  DROP CONSTRAINT IF EXISTS funcionarios_perfil_check;

ALTER TABLE public.funcionarios
  ADD CONSTRAINT funcionarios_perfil_check
  CHECK (perfil IN ('admin', 'coletor', 'estoquista', 'gestor'));

ALTER TABLE public.bolsas_sangue
  DROP CONSTRAINT IF EXISTS bolsas_sangue_volume_ml_check;

ALTER TABLE public.bolsas_sangue
  ADD CONSTRAINT bolsas_sangue_volume_ml_check
  CHECK (volume_ml > 0 AND volume_ml <= 1000);

CREATE TABLE IF NOT EXISTS public.configuracoes_estoque (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  volume_minimo_ml INTEGER NOT NULL DEFAULT 50 CHECK (volume_minimo_ml >= 50 AND volume_minimo_ml <= 300),
  volume_maximo_ml INTEGER NOT NULL DEFAULT 600 CHECK (volume_maximo_ml >= 300 AND volume_maximo_ml <= 1000),
  prazo_validade_dias INTEGER NOT NULL DEFAULT 35 CHECK (prazo_validade_dias >= 7 AND prazo_validade_dias <= 90),
  dias_alerta_vencimento INTEGER NOT NULL DEFAULT 5 CHECK (dias_alerta_vencimento >= 1 AND dias_alerta_vencimento <= 30),
  minimos_por_tipo JSONB NOT NULL DEFAULT '{"A+":2,"A-":2,"B+":2,"B-":2,"AB+":2,"AB-":2,"O+":2,"O-":2}'::jsonb,
  atualizado_em TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  atualizado_por INTEGER NULL REFERENCES public.funcionarios(id) ON DELETE SET NULL,
  CONSTRAINT chk_volume_min_menor_max CHECK (volume_minimo_ml < volume_maximo_ml)
);

INSERT INTO public.configuracoes_estoque (id)
VALUES (1)
ON CONFLICT (id) DO NOTHING;

ALTER TABLE public.configuracoes_estoque ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.configuracoes_estoque FROM anon, authenticated;
