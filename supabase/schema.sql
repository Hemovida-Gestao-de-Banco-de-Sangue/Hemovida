CREATE TABLE IF NOT EXISTS public.funcionarios (
  id SERIAL PRIMARY KEY,
  auth_user_id UUID NOT NULL UNIQUE REFERENCES auth.users(id) ON DELETE RESTRICT,
  nome VARCHAR(120) NOT NULL,
  cpf VARCHAR(180) NOT NULL,
  cpf_hash VARCHAR(64) UNIQUE,
  contato VARCHAR(120) NOT NULL,
  perfil VARCHAR(20) NOT NULL CHECK (perfil IN ('admin', 'coletor', 'estoquista', 'gestor')),
  ativo BOOLEAN NOT NULL DEFAULT TRUE,
  criado_em TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.doadores (
  id SERIAL PRIMARY KEY,
  nome VARCHAR(120) NOT NULL,
  tipo_sanguineo VARCHAR(3) NOT NULL CHECK (
    tipo_sanguineo IN ('A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-')
  ),
  cpf VARCHAR(180) NOT NULL,
  cpf_hash VARCHAR(64) UNIQUE,
  contato VARCHAR(120) NOT NULL,
  consentimento_lgpd BOOLEAN NOT NULL CHECK (consentimento_lgpd = TRUE),
  consentimento_em TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  versao_termo VARCHAR(20) NOT NULL DEFAULT '1.0.0'
);

CREATE TABLE IF NOT EXISTS public.bolsas_sangue (
  id SERIAL PRIMARY KEY,
  tipo VARCHAR(3) NOT NULL CHECK (
    tipo IN ('A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-')
  ),
  volume_ml INTEGER NOT NULL CHECK (volume_ml > 0 AND volume_ml <= 1000),
  status VARCHAR(20) NOT NULL DEFAULT 'disponivel' CHECK (
    status IN ('disponivel', 'utilizada', 'descartada')
  ),
  doador_id INTEGER NOT NULL REFERENCES public.doadores(id) ON DELETE RESTRICT,
  data_coleta DATE NOT NULL DEFAULT CURRENT_DATE,
  validade DATE NOT NULL,
  motivo_baixa VARCHAR(30) NULL CHECK (
    motivo_baixa IS NULL OR motivo_baixa IN ('cirurgia', 'descarte_vencimento', 'descarte_inaptidao')
  ),
  baixada_em TIMESTAMPTZ NULL,
  baixada_por INTEGER NULL REFERENCES public.funcionarios(id) ON DELETE RESTRICT,
  CONSTRAINT chk_validade_apos_coleta CHECK (validade >= data_coleta)
);

CREATE TABLE IF NOT EXISTS public.auditoria (
  id BIGSERIAL PRIMARY KEY,
  funcionario_id INTEGER NULL REFERENCES public.funcionarios(id) ON DELETE SET NULL,
  acao VARCHAR(60) NOT NULL,
  entidade VARCHAR(40) NOT NULL,
  entidade_id INTEGER NULL,
  resumo_mudancas JSONB NULL,
  criado_em TIMESTAMPTZ NOT NULL DEFAULT NOW()
);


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

CREATE INDEX IF NOT EXISTS idx_bolsas_status_tipo ON public.bolsas_sangue (status, tipo);
CREATE INDEX IF NOT EXISTS idx_bolsas_validade ON public.bolsas_sangue (validade);
CREATE INDEX IF NOT EXISTS idx_auditoria_criado_em ON public.auditoria (criado_em DESC);


ALTER TABLE public.funcionarios ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.doadores ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.bolsas_sangue ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.auditoria ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.configuracoes_estoque ENABLE ROW LEVEL SECURITY;


REVOKE ALL ON public.funcionarios FROM anon, authenticated;
REVOKE ALL ON public.doadores FROM anon, authenticated;
REVOKE ALL ON public.bolsas_sangue FROM anon, authenticated;
REVOKE ALL ON public.auditoria FROM anon, authenticated;
REVOKE ALL ON public.configuracoes_estoque FROM anon, authenticated;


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
