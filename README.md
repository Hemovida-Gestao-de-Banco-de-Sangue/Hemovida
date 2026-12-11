# Hemovida

Sistema web para gestão de um banco de sangue, desenvolvido como projeto Full Stack. O Hemovida reúne em uma única aplicação recursos para cadastro de doadores, registro de coletas, acompanhamento do estoque de bolsas de sangue e administração de usuários.

O projeto foi construído com foco em organização de processos, integridade dos dados, controle de acesso e segurança das informações.

> **Status:** projeto acadêmico / portfólio em desenvolvimento contínuo.  
> **Equipe:** HemoTech.

## Visão geral

O Hemovida busca apoiar a rotina operacional de um banco de sangue, permitindo que colaboradores autorizados registrem e acompanhem informações importantes para a gestão de doações e do estoque.

### Principais funcionalidades

- **Doadores:** cadastro e consulta de doadores, com registro de tipo sanguíneo e consentimento para tratamento de dados.
- **Coletas e bolsas:** registro de coletas, volume, validade e situação das bolsas.
- **Controle de estoque:** acompanhamento das bolsas por tipo sanguíneo, consulta de disponibilidade e alertas relacionados ao estoque e à validade.
- **Baixa de bolsas:** registro de utilização ou descarte, com motivo e identificação do responsável.
- **Autenticação:** login de funcionários e gerenciamento de sessão.
- **Perfis de acesso:** permissões organizadas por função (administrador, gestor, coletor e estoquista).
- **Auditoria:** histórico de ações relevantes realizadas no sistema.
- **Configurações administrativas:** parâmetros para limites e acompanhamento do estoque.

## Tecnologias

| Camada | Tecnologias |
| --- | --- |
| Linguagem | TypeScript |
| Interface | HTML, CSS e TypeScript |
| Backend | Node.js e TypeScript |
| API / execução local | Netlify Functions e servidor Node.js |
| Banco de dados | PostgreSQL (Supabase) |
| Autenticação | Supabase Auth |
| Build | esbuild |
| Testes | Vitest |
| Qualidade de código | ESLint e Prettier |
| Publicação | Render |

## Arquitetura

O projeto utiliza uma organização em camadas para separar responsabilidades e facilitar a manutenção:

- **Frontend (src/web/):** interface e interação com o usuário.
- **Domínio (src/domain/):** entidades e regras centrais do negócio.
- **Backend (src/server/):** roteamento, handlers, middlewares, serviços e acesso a dados.
- **Camada compartilhada (src/shared/):** tipos e contratos utilizados entre as partes da aplicação.
- **Banco de dados (supabase/):** estrutura SQL, dados iniciais e migrações.
- **Funções Netlify (netlify/):** integração para execução da API no ambiente Netlify.

O backend pode ser executado por meio das Netlify Functions ou pelo servidor Node.js utilizado na publicação pela Render.

## Segurança e privacidade

A segurança foi considerada em diferentes partes da aplicação. Entre os mecanismos implementados estão:

- Autenticação integrada ao Supabase Auth.
- Controle de acesso baseado em papéis (**RBAC**).
- Sessão mantida em cookie com atributos de proteção, como HttpOnly, Secure e SameSite.
- Proteção contra tentativas excessivas de login.
- Registro de eventos relevantes para auditoria.
- Row Level Security (RLS) e restrições de acesso às tabelas no Supabase.
- Separação entre configurações públicas e segredos utilizados exclusivamente no servidor.
- Registro de consentimento para tratamento de dados pessoais.

**Importante:** o Hemovida é um projeto de demonstração/portfólio. Não deve ser utilizado para operações reais de hemoterapia ou para armazenar dados pessoais ou clínicos reais sem avaliação técnica, validação regulatória e controles institucionais apropriados.

## Executar localmente

### Pré-requisitos

- Node.js 20 ou superior.
- npm.
- Git.
- Projeto Supabase configurado.

### 1. Clonar o repositório

~~~bash
git clone https://github.com/Hemovida-Gestao-de-Banco-de-Sangue/Hemovida.git
cd Hemovida
~~~

### 2. Instalar as dependências

~~~bash
npm install
~~~

### 3. Configurar as variáveis de ambiente

Crie seu arquivo local a partir do modelo:

**Linux / macOS**
~~~bash
cp .env.example .env
~~~

**Windows (PowerShell)**
~~~powershell
Copy-Item .env.example .env
~~~

Configure no arquivo .env os dados do seu projeto Supabase:

~~~env
SUPABASE_URL=https://SEU-PROJETO.supabase.co
SUPABASE_ANON_KEY=SUA_CHAVE_PUBLICA
SUPABASE_SERVICE_ROLE_KEY=SUA_CHAVE_PRIVADA
~~~

As chaves de segredo adicionais previstas no .env.example, como SESSAO_SEGREDO, CPF_CRIPTO_CHAVE e CPF_HASH_SEGREDO, devem ser configuradas conforme a necessidade do ambiente. Utilize valores fortes e independentes em produção.

> **Nunca publique o arquivo .env ou compartilhe a chave SUPABASE_SERVICE_ROLE_KEY.** Essa chave deve permanecer exclusivamente no ambiente do servidor.

### 4. Preparar o banco de dados

No painel do Supabase:

1. Abra o **SQL Editor**.
2. Execute supabase/schema.sql para criar a estrutura do banco.
3. Execute supabase/seed.sql se desejar inserir os dados iniciais de demonstração.
4. Se estiver atualizando uma instalação existente, confira e aplique, quando necessário, as migrações disponíveis em supabase/.

A criação de usuários de acesso deve ser feita no Supabase Auth e vinculada aos respectivos registros de funcionários, conforme a estrutura do projeto.

### 5. Iniciar a aplicação

~~~bash
npm run dev
~~~

A aplicação ficará disponível em:

- **Aplicação:** http://localhost:8888
- **Health check da API:** http://localhost:8888/api/saude

### 6. Verificações de qualidade

Para validar o código e executar os testes:

~~~bash
npm run typecheck
npm run lint
npm test
~~~

## Scripts disponíveis

| Comando | Descrição |
| --- | --- |
| npm run dev | Inicia o ambiente local com Netlify Dev. |
| npm run build:web | Compila o frontend. |
| npm run build:server | Compila o servidor Node.js. |
| npm run build:render | Compila frontend e servidor para a Render. |
| npm start | Inicia o servidor Node.js compilado. |
| npm run typecheck | Verifica os tipos TypeScript. |
| npm run lint | Executa o ESLint. |
| npm test | Executa os testes automatizados com Vitest. |
| npm run format:check | Verifica a formatação com Prettier. |
| npm run audit | Executa a auditoria de dependências de produção. |

## Publicação na Render

O repositório contém um arquivo render.yaml para configuração do serviço.

Para configurar um Web Service manualmente:

- **Runtime:** Node
- **Branch:** main
- **Build Command:** npm ci && npm run build:render
- **Start Command:** npm start
- **Health Check Path:** /api/saude

Configure no painel da Render as variáveis de ambiente necessárias ao Supabase e os segredos exigidos pela aplicação. Não armazene credenciais no repositório.

## Contribuição

Sugestões, identificação de problemas e melhorias são bem-vindas. Para contribuir:

1. Faça um fork do repositório.
2. Crie uma branch para sua alteração.
3. Descreva claramente a mudança realizada.
4. Execute as verificações e os testes disponíveis.
5. Abra um Pull Request com o contexto da contribuição.

## Equipe

**HemoTech** — equipe responsável pelo desenvolvimento do projeto Hemovida.

## Licença

Este repositório está público para consulta. Até que uma licença seja adicionada ao projeto, os direitos de reutilização, distribuição e modificação permanecem reservados aos titulares dos direitos autorais.
