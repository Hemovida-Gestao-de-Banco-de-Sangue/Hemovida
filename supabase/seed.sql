TRUNCATE TABLE public.auditoria, public.bolsas_sangue, public.doadores, public.funcionarios
RESTART IDENTITY CASCADE;

INSERT INTO public.funcionarios (auth_user_id, nome, cpf, contato, perfil, ativo)
SELECT id, 'Dra. Helena Martins', '11144477735', 'admin@hemovida.org', 'admin', TRUE
FROM auth.users WHERE email = 'admin@hemovida.org';

INSERT INTO public.funcionarios (auth_user_id, nome, cpf, contato, perfil, ativo)
SELECT id, 'Carlos Eduardo Lima', '52998224725', 'coletor@hemovida.org', 'coletor', TRUE
FROM auth.users WHERE email = 'coletor@hemovida.org';

INSERT INTO public.funcionarios (auth_user_id, nome, cpf, contato, perfil, ativo)
SELECT id, 'Mariana Souza', '93541134780', 'estoquista@hemovida.org', 'estoquista', TRUE
FROM auth.users WHERE email = 'estoquista@hemovida.org';

INSERT INTO public.funcionarios (auth_user_id, nome, cpf, contato, perfil, ativo)
SELECT id, 'Roberto Azevedo', '71428793860', 'gestor@hemovida.org', 'gestor', TRUE
FROM auth.users WHERE email = 'gestor@hemovida.org';

INSERT INTO public.configuracoes_estoque (id)
VALUES (1)
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.doadores (nome, tipo_sanguineo, cpf, contato, consentimento_lgpd, consentimento_em, versao_termo) VALUES
  ('Ana Beatriz Oliveira', 'A+',  '12345678909', '(11) 99999-0001', TRUE, NOW() - INTERVAL '20 days', '1.0.0'),
  ('Bruno Henrique Costa', 'A-',  '98765432100', '(11) 99999-0002', TRUE, NOW() - INTERVAL '18 days', '1.0.0'),
  ('Camila Fernandes',     'B+',  '39053344705', '(11) 99999-0003', TRUE, NOW() - INTERVAL '15 days', '1.0.0'),
  ('Diego Almeida Santos', 'B-',  '71428793860', '(11) 99999-0004', TRUE, NOW() - INTERVAL '12 days', '1.0.0'),
  ('Eduarda Rocha',        'AB+', '40562987002', '(11) 99999-0005', TRUE, NOW() - INTERVAL '10 days', '1.0.0'),
  ('Felipe Nogueira',      'AB-', '62835419098', '(11) 99999-0006', TRUE, NOW() - INTERVAL '8 days',  '1.0.0'),
  ('Gabriela Ribeiro',     'O+',  '85296374100', '(11) 99999-0007', TRUE, NOW() - INTERVAL '5 days',  '1.0.0'),
  ('Henrique Carvalho',    'O-',  '14725836982', '(11) 99999-0008', TRUE, NOW() - INTERVAL '3 days',  '1.0.0');

INSERT INTO public.bolsas_sangue (
  tipo, volume_ml, status, doador_id, data_coleta, validade, motivo_baixa, baixada_em, baixada_por
) VALUES

  ('A+',  450, 'disponivel', 1, CURRENT_DATE - 5,  CURRENT_DATE + 30, NULL, NULL, NULL),
  ('A+',  450, 'disponivel', 1, CURRENT_DATE - 2,  CURRENT_DATE + 33, NULL, NULL, NULL),
  ('A-',  450, 'disponivel', 2, CURRENT_DATE - 6,  CURRENT_DATE + 29, NULL, NULL, NULL),
  ('B+',  450, 'disponivel', 3, CURRENT_DATE - 4,  CURRENT_DATE + 31, NULL, NULL, NULL),
  ('B-',  420, 'disponivel', 4, CURRENT_DATE - 7,  CURRENT_DATE + 28, NULL, NULL, NULL),
  ('AB+', 450, 'disponivel', 5, CURRENT_DATE - 3,  CURRENT_DATE + 32, NULL, NULL, NULL),
  ('AB-', 400, 'disponivel', 6, CURRENT_DATE - 8,  CURRENT_DATE + 27, NULL, NULL, NULL),
  ('O+',  450, 'disponivel', 7, CURRENT_DATE,      CURRENT_DATE + 35, NULL, NULL, NULL),
  ('O+',  450, 'disponivel', 7, CURRENT_DATE - 2,  CURRENT_DATE + 33, NULL, NULL, NULL),
  ('O-',  450, 'disponivel', 8, CURRENT_DATE - 4,  CURRENT_DATE + 31, NULL, NULL, NULL),

  ('O-',  450, 'disponivel', 8, CURRENT_DATE - 33, CURRENT_DATE + 2,  NULL, NULL, NULL),

  ('A-',  450, 'disponivel', 2, CURRENT_DATE - 40, CURRENT_DATE - 5,  NULL, NULL, NULL),

  ('B+',  450, 'descartada', 3, CURRENT_DATE - 10, CURRENT_DATE + 25, 'descarte_inaptidao', NOW() - INTERVAL '2 days', (SELECT id FROM public.funcionarios WHERE perfil = 'admin' LIMIT 1)),

  ('O+',  450, 'utilizada',  7, CURRENT_DATE - 12, CURRENT_DATE + 23, 'cirurgia', NOW() - INTERVAL '1 day', (SELECT id FROM public.funcionarios WHERE perfil = 'estoquista' LIMIT 1));
