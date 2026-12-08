# Decisões técnicas (dono: P1)

- **TypeScript puro (`strict: true`, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`):** usado no frontend e no backend, sem React, Angular, Vue ou Express.
- **Empacotamento:** `esbuild` empacota `src/web` (`main`, `login`, `privacidade`, `theme-init`) em `public/js`; `tsc --noEmit` verifica tipos sem emitir `.js` dentro de `netlify/functions/`.
- **API Serverless:** uma Netlify Function (`netlify/functions/api.mts`) com mini-roteador próprio em `/api/*`, validação de `Origin` (defesa CSRF/CORS), validação de `Content-Type` + limite de payload (16 KB) e cabeçalhos defensivos (`no-store`, `nosniff`, `DENY`).
- **Banco de dados e isolamento:** Supabase (PostgreSQL hospedado) com RLS ativado em todas as tabelas e `REVOKE ALL ... FROM anon, authenticated`. Somente os repositórios no servidor acessam o banco usando `SUPABASE_SERVICE_ROLE_KEY`.
- **Atomicidade na baixa de bolsas:** `atualizarBaixaBolsaSeDisponivelDB` executa update condicional com `.eq("status", "disponivel")`, impedindo condição de corrida em baixas concorrentes.
- **Sessão e RBAC:** Supabase Auth no login; JWT salvo exclusivamente em cookie `HttpOnly`, `SameSite=Strict` e `Secure` (em HTTPS/produção), com expiração curta (máx. 1 hora) e verificação de perfil via `Funcionario.podeExecutar(acao)`.
- **Design System e CSP estrita:** tokens e telas baseados no Figma `designsystemHemovida` (modos claro e escuro) com zero atributos `style=""` inline no HTML e zero `innerHTML` no DOM, atendendo à CSP `style-src 'self'; script-src 'self'`.
- **Estoque dinâmico:** polling moderado a cada 15 segundos com pausa automática quando a aba está inativa (`document.hidden`), respeitando a cota gratuita da Netlify.
