# Decisões técnicas (dono: P1)

- TypeScript puro (`strict: true`) em frontend e backend. Sem React, Angular, Vue ou Express.
- esbuild empacota `src/web` em `public/js`; `tsc --noEmit` só verifica tipos.
- API: uma Netlify Function (`netlify/functions/api.mts`) com mini-roteador próprio em `/api/*`.
- Banco: Supabase na nuvem (sem Supabase local, sem Docker). RLS em todas as tabelas.
- Sessão: cookie HttpOnly, Secure, SameSite=Strict. A chave `service_role` nunca vai ao navegador.
- Estoque "em tempo real": polling a cada poucos segundos (Realtime é opcional).
