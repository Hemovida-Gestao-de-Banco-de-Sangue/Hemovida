# Hemovida

Plataforma web para registrar doadores voluntários, controlar coletas e monitorar o estoque de
bolsas de sangue por tipo sanguíneo. **TypeScript puro**, API em **Netlify Functions**, banco no
**Supabase**, com **LGPD**, segurança e **acessibilidade** (WCAG 2.1 AA).

## Requisitos

- Node.js 20 ou superior e npm (Windows ou Linux)
- Git
- Conta no GitHub, na Netlify e no Supabase

## Começando

```bash
git clone <URL-DO-REPOSITORIO>
cd hemovida
npm install
cp .env.example .env        # Windows (PowerShell): Copy-Item .env.example .env
# edite o .env com as chaves do projeto Supabase
npm run build:web
npm run dev                 # abre em http://localhost:8888
```

Teste: `http://localhost:8888/api/saude` deve responder `{"status":"ok",...}`.

## Scripts

| Script              | Função                                                  |
| ------------------- | ------------------------------------------------------- |
| `npm run dev`       | `netlify dev`: frontend, função e variáveis de ambiente |
| `npm run build:web` | esbuild: `src/web` → `public/js`                        |
| `npm run watch:web` | recompila o frontend ao salvar (use em outro terminal)  |
| `npm run typecheck` | `tsc --noEmit` em todo o projeto                        |
| `npm run lint`      | ESLint (sem `any`)                                      |
| `npm run format`    | Prettier                                                |
| `npm test`          | Vitest (domínio e servidor)                             |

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
