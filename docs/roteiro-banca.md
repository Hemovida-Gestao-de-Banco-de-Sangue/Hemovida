# Roteiro de Apresentação da Banca — Hemovida (10 a 12 minutos)

## 1. Contexto, Requisitos (RF01–RF04) e Arquitetura (2 min)

- **Problema:** monitorar estoque de sangue por tipagem, registrar doadores com rastreabilidade e apoiar demandas cirúrgicas com segurança clínica e conformidade LGPD.
- **Arquitetura:** TypeScript puro (`strict: true`, sem frameworks), frontend estático empacotado com `esbuild` seguindo o Design System no Figma (`designsystemHemovida`), API em Netlify Function (`netlify/functions/api.mts`) com mini-roteador próprio e banco PostgreSQL hospedado no Supabase com RLS ativado.

## 2. Demonstração do Fluxo Regular (3 min)

1. Abrir `/login.html` (destacar identidade visual, tema claro/escuro e proteção por cookie `HttpOnly` + `Secure` + `SameSite=Strict`).
2. Autenticar com perfil **admin** ou **coletor**.
3. Mostrar **Visão geral / Estoque (RF03)**: 4 KPIs operacionais, 8 tipagens com barra de referência mínima, painel **Atenção agora** e atualização automática por polling (15s).
4. Em **Doadores (RF01)**: cadastrar novo doador com CPF válido (máscara e validação) e aceite explícito LGPD (versão `1.0.0`); comprovar CPF mascarado (`***.456.789-**`) na listagem.
5. Em **Registro de bolsas (RF02)**: vincular coleta ao doador recém-cadastrado (tipagem sincronizada e validade automática de +35 dias) e confirmar reflexo imediato no estoque e em `GET /api/bolsas`.

## 3. Cenários de Alerta e Regras de Domínio (3 min)

- **Alerta 1 (LGPD — Sem consentimento):** tentar cadastrar doador sem marcar o checkbox de consentimento; mostrar bloqueio acessível no frontend (foco no erro + `aria-invalid`) e comprovar que o servidor também recusa (`HTTP 400 · CONSENTIMENTO_LGPD_OBRIGATORIO`).
- **Alerta 2 (Validade e encapsulamento `BolsaSangue`):**
  - Mostrar bolsa `O-` próxima do vencimento destacada no painel e em **Atenção agora**.
  - Mostrar bolsa `A-` vencida pendente de descarte: comprovar que a baixa para **cirurgia** é bloqueada (`HTTP 422 · BOLSA_VENCIDA_CIRURGIA`), realizar baixa por **descarte por vencimento** (`RF04`) e mostrar que segunda tentativa retorna `HTTP 409 · BOLSA_JA_BAIXADA`.
- **Direitos do Titular (LGPD Art. 18):** com perfil **admin**, acionar **Exportar LGPD** (download JSON) e **Anonimizar** com modal de confirmação acessível, mantendo integridade referencial das bolsas.

## 4. Segurança, Cibersegurança e Acessibilidade (2 min)

- **Segurança:**
  - Chamar `/api/estoque` sem sessão → `HTTP 401`.
  - Autenticar como **coletor** e tentar `PATCH /api/bolsas/:id/baixar` → `HTTP 403`.
  - Mostrar headers em `netlify.toml` (CSP restritiva sem `unsafe-inline`, HSTS, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`) e RLS sem policies para `anon`/`authenticated`.
- **Acessibilidade (WCAG 2.2 AA):** demonstrar navegação completa por teclado (`Tab`, `Escape` fechando menus/popovers/modais, link "Pular para o conteúdo", foco visível nunca encoberto pela barra fixa — SC 2.4.11, alvos de clique mínimos de 24×24 px — SC 2.5.8, ajuda consistente — SC 3.2.6, autenticação acessível com `autocomplete` e sem bloqueio de colar — SC 3.3.8, `aria-live="polite"`, contraste >= 4.5:1 em tema claro e escuro, alertas com texto e ícone além da cor).

## 5. Modelagem OO, Testes e Próximos Passos (2 min)

- Mostrar herança (`Pessoa` → `Doador`, `Funcionario`) e encapsulamento (`BolsaSangue`) com `npm test` passando.
- Próximos passos: Supabase Realtime para push instantâneo, gestão de hospitais/solicitações e relatórios periódicos de hemoterapia.
