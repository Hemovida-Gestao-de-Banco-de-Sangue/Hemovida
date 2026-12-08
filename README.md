# Hemovida

Plataforma web para registrar doadores voluntários, controlar coletas e monitorar o estoque de
bolsas de sangue por tipo sanguíneo. **TypeScript puro**, API em **Netlify Functions**, banco no
**Supabase**, com **LGPD**, segurança e **acessibilidade** (WCAG 2.2 AA).

## Requisitos

- Node.js 20 ou superior e npm (Windows ou Linux)
- Git
- Conta no GitHub, na Netlify e no Supabase

## Passo a passo para atualizar e executar localmente (`feature/Hemovida-Final`)

Siga estes passos sempre que puxar as atualizações desta branch na sua máquina:

### 1. Clonar ou atualizar o repositório

Se ainda **não** tem o projeto na máquina:

```bash
git clone -b feature/Hemovida-Final <URL-DO-REPOSITORIO>
cd Hemovida
```

Se **já** tem o projeto clonado e quer puxar a atualização da branch:

```bash
git fetch origin
git checkout feature/Hemovida-Final
git pull origin feature/Hemovida-Final
```

### 2. Instalar/atualizar as dependências

```bash
npm install
```

### 3. Configurar as variáveis de ambiente (`.env`)

Se ainda não criou o arquivo `.env` na raiz do projeto, copie o modelo:

- **Linux / macOS:**
  ```bash
  cp .env.example .env
  ```
- **Windows (PowerShell):**
  ```powershell
  Copy-Item .env.example .env
  ```

Abra o `.env` e preencha com as chaves do seu projeto Supabase:

```env
SUPABASE_URL=https://SEU-PROJETO.supabase.co
SUPABASE_ANON_KEY=sua_chave_anon
SUPABASE_SERVICE_ROLE_KEY=sua_chave_service_role
```

> **Atenção:** nunca faça commit do arquivo `.env`. A `SUPABASE_SERVICE_ROLE_KEY` roda apenas no servidor (Netlify Functions).

### 4. Preparar ou atualizar o banco no Supabase

- **Se o banco é novo (primeira execução):**
  1. No painel do Supabase, abra **SQL Editor** e execute o arquivo `supabase/schema.sql`.
  2. Em **Authentication → Users**, crie os usuários de teste (`admin@hemovida.org`, `coletor@hemovida.org`, `estoquista@hemovida.org` e `gestor@hemovida.org`).
  3. Execute o arquivo `supabase/seed.sql` no **SQL Editor** para popular os dados iniciais.
- **Se o banco já estava configurado antes desta atualização:**
  - Caso ainda não tenha rodado a v2, execute `supabase/migration_v2.sql` no **SQL Editor** (migração idempotente e não-destrutiva: adiciona o perfil `gestor`, amplia o limite configurável de volume das bolsas e cria `configuracoes_estoque`).
  - As melhorias de paginação, interface, máscara de contato e edição de cadastros pelo admin **não exigem nova migração SQL**.

### 5. Compilar o frontend

Sempre que puxar mudanças em `src/web/`, gere novamente o bundle em `public/js/`:

```bash
npm run build:web
```

> Dica: se for desenvolver continuamente, você pode abrir um segundo terminal e rodar `npm run watch:web` para recompilar automaticamente ao salvar.

### 6. Subir a aplicação localmente

```bash
npm run dev
```

O servidor local (`netlify dev`) ficará disponível em:

- **Aplicação:** `http://localhost:8888`
- **Verificação da API (healthcheck):** `http://localhost:8888/api/saude` — deve responder `{"status":"ok",...}`.

### 7. Validar tipos, lint e testes (recomendado)

```bash
npm run typecheck
npm run lint
npm test
```

## Scripts

| Script                 | Função                                                     |
| ---------------------- | ---------------------------------------------------------- |
| `npm run dev`          | `netlify dev`: frontend, função e variáveis de ambiente    |
| `npm start`            | inicia o servidor Node (`dist/server.mjs`) usado na Render |
| `npm run build:web`    | esbuild: `src/web` → `public/js`                           |
| `npm run build:server` | esbuild: `src/server/node-server.ts` → `dist/server.mjs`   |
| `npm run build:render` | compila frontend e servidor Node para deploy na Render     |
| `npm run watch:web`    | recompila o frontend ao salvar (use em outro terminal)     |
| `npm run typecheck`    | `tsc --noEmit` em todo o projeto                           |
| `npm run lint`         | ESLint (sem `any`)                                         |
| `npm run format`       | Prettier                                                   |
| `npm test`             | Vitest (domínio e servidor)                                |

## Estrutura e donos

| Pasta                                                                         | Dono |
| ----------------------------------------------------------------------------- | ---- |
| `netlify/`, `src/server/router.ts`, `handlers/`, `middleware/`, `src/shared/` | P1   |
| `supabase/`, `src/server/repositories/`, `src/server/lib/`                    | P2   |
| `src/domain/`, `src/server/services/`, `tests/`                               | P3   |
| `src/web/`, `public/` (exceto `public/js`, gerado)                            | P4   |

Alterações em pasta de outra pessoa passam por pull request com revisão do dono.

## Fluxo de trabalho

- Branch `main` protegida. Crie `feature/pN-descricao` e abra pull request com 1 revisão.
- PRs pequenos e frequentes. Cada PR gera um Deploy Preview na Netlify.

## Regras importantes

- **Nunca** faça commit do `.env`. A `SUPABASE_SERVICE_ROLE_KEY` nunca vai ao navegador.
- **Nunca** deixe o compilador gerar `.js` em `netlify/functions/` (a Netlify usaria o `.js` e
  ignoraria o `.ts`). O `tsconfig` usa `noEmit` e o `.gitignore` bloqueia esses arquivos.
- Texto no DOM sempre com `textContent`; nunca `innerHTML` com dados da API.
- Sem `any`. Sem dados pessoais reais no seed ou nos logs.

## Deploy na Netlify

1. Import from Git, escolha o repositório.
2. Build command: `npm run build:web`. Publish directory: `public`. Functions: `netlify/functions`.
3. Em Site configuration → Environment variables, cadastre `SUPABASE_URL`, `SUPABASE_ANON_KEY` e
   `SUPABASE_SERVICE_ROLE_KEY`.
4. Confirme `https://SEU-SITE.netlify.app/api/saude`.

## Deploy na Render (Web Service Node.js)

Esta branch inclui suporte completo à **Render** via servidor Node nativo (`src/server/node-server.ts` + `render.yaml`), mantendo compatibilidade com a Netlify.

### Opção rápida (Blueprint `render.yaml`)

1. No painel da Render, clique em **New + → Blueprint** e selecione este repositório (branch `feature/deploy-render`).
2. Preencha as variáveis de ambiente solicitadas:
   - `SUPABASE_URL`
   - `SUPABASE_ANON_KEY`
   - `SUPABASE_SERVICE_ROLE_KEY`
3. Clique em **Apply** e confirme `https://SEU-APP.onrender.com/api/saude`.

### Opção manual (Web Service)

1. Clique em **New + → Web Service** e conecte o repositório GitHub.
2. Configure:
   - **Runtime:** `Node`
   - **Branch:** `feature/deploy-render`
   - **Build Command:** `npm ci && npm run build:render`
   - **Start Command:** `npm start`
   - **Health Check Path:** `/api/saude`
3. Em **Environment Variables**, adicione `NODE_VERSION=20`, `SUPABASE_URL`, `SUPABASE_ANON_KEY` e `SUPABASE_SERVICE_ROLE_KEY`.
4. Após o deploy, confirme `https://SEU-APP.onrender.com/api/saude`.

> **Observação (plano Free da Render):** o serviço hiberna após ~15 min de inatividade; a primeira requisição após hibernar leva cerca de 30–50 segundos para responder.
