# Conformidade com a LGPD — Projeto Hemovida

> **Ressalva acadêmica:** Este documento tem finalidade estritamente educacional/acadêmica no contexto do Projeto 04 (Hemovida) e não substitui parecer ou orientação jurídica especializada.

---

## 1. Dado Pessoal Sensível e Base Legal (Arts. 5º, II e 11)

O **tipo sanguíneo** é um dado referente à saúde, sendo classificado pela Lei Geral de Proteção de Dados (Lei nº 13.709/2018) como **dado pessoal sensível** (Art. 5º, II).

- **Base legal adotada:** **consentimento expresso e destacado do titular** (Art. 11, I).
- **Garantia em três camadas:**
  1. **Frontend:** checkbox obrigatório de ciência e consentimento no formulário de cadastro de doador.
  2. **Backend:** validação no servidor recusando qualquer cadastro sem `consentimento_lgpd = true`.
  3. **Banco de dados (`supabase/schema.sql`):** constraint `CHECK (consentimento_lgpd = TRUE)` na tabela `public.doadores`, acompanhada das colunas de rastreabilidade `consentimento_em` (`TIMESTAMPTZ`) e `versao_termo` (ex.: `1.0.0`).

---

## 2. Finalidade, Necessidade e Minimização de Dados (Art. 6º)

O sistema coleta apenas os dados estritamente necessários para a gestão de doadores e rastreabilidade de bolsas de sangue:

- **Dados coletados do doador:** `nome`, `cpf`, `contato` e `tipo_sanguineo`.
- **Minimização na exibição:** listagens de doadores exibem o CPF de forma mascarada (`***.456.789-**`).
- **Logs limpos:** mensagens de erro e logs do servidor (inclusive em `auditoria-repository.ts`) registram apenas códigos técnicos (`error.code`), **sem gravar nome, CPF ou contato** em logs de console.

---

## 3. Transparência e Encarregado pelo Tratamento de Dados — DPO (Arts. 6º, VI e 41)

- **Política de Privacidade:** disponibilizada publicamente na rota `/privacidade.html` do sistema, detalhando finalidade, retenção, direitos do titular e canal de contato.
- **Encarregado (DPO) fictício para fins acadêmicos:**
  - **Canal de atendimento:** `dpo@hemovida.org`

---

## 4. Direitos do Titular (Art. 18) e Ressalva Regulatória de Hemoterapia

O sistema implementa endpoints dedicados para atender às solicitações do titular dos dados:

- **Acesso e portabilidade (`GET /api/doadores/:id/dados`):** exporta os dados cadastrais do titular e seu histórico vinculado.
- **Eliminação / Anonimização (`DELETE /api/doadores/:id/dados`):** executa a anonimização dos dados identificáveis do doador (`anonimizarDoadorDB`), substituindo `nome`, `cpf` e `contato` por valores anonimizados.

### Ressalva Regulatória (Hemoterapia)

A exclusão física (`DELETE`) de registros de doadores pode conflitar com obrigações legais e sanitárias de **rastreabilidade e guarda de registros de hemoterapia** (RDC ANVISA e Portaria de Consolidação nº 5/2017 do Ministério da Saúde), bem como com a integridade referencial do banco (`ON DELETE RESTRICT` em `bolsas_sangue.doador_id`). Por essa razão, o sistema adota a **anonimização** dos dados pessoais, preservando a rastreabilidade clínica das bolsas coletadas.

---

## 5. Segurança da Informação (Art. 46) e Prestação de Contas

Medidas técnicas e administrativas adotadas:

- **Trânsito e repouso:** tráfego sob **HTTPS** (Netlify) e criptografia em repouso gerenciada pelo **Supabase (PostgreSQL)**.
- **Isolamento de banco (RLS):** **Row Level Security** ativado em todas as tabelas (`funcionarios`, `doadores`, `bolsas_sangue`, `auditoria`), **sem policies para `anon` ou `authenticated`** e com `REVOKE ALL ... FROM anon, authenticated`.
  - _Evidência validada via `curl`:_ tentativa de leitura direta em `/rest/v1/doadores` com a chave `anon` retorna `HTTP 401` (`code: 42501` — `permission denied for table doadores`).
- **Acesso restrito ao servidor:** a chave `SUPABASE_SERVICE_ROLE_KEY` permanece exclusivamente nas variáveis de ambiente do servidor (`.env` ignorado pelo Git e Environment Variables na Netlify), nunca exposta ao navegador.
- **Sessão e autorização:** cookies com atributos `HttpOnly`, `Secure` e `SameSite=Strict`, além de controle de acesso baseado em perfis (`admin`, `coletor`, `estoquista`).
- **Auditoria (Prestação de contas):** a tabela `public.auditoria` registra `funcionario_id`, `acao`, `entidade`, `entidade_id` e `criado_em` para rastrear operações sensíveis realizadas no sistema.
