/**
 * DONO: P1 (router e middleware).
 * Tabela única de rotas da API Hemovida.
 *
 *   GET    /api/saude                  público
 *   POST   /api/auth/login             público
 *   POST   /api/auth/logout            público / logado (limpa cookie e revoga token)
 *   POST   /api/auth/refresh           todos os logados (renova prazo de inatividade)
 *   GET    /api/auth/me                todos os logados
 *   GET    /api/doadores               admin, coletor, gestor
 *   POST   /api/doadores               admin, coletor, gestor (exige consentimento LGPD)
 *   PATCH  /api/doadores/:id           admin, gestor (retificação cadastral)
 *   GET    /api/doadores/:id/dados     admin, gestor (LGPD art. 18 — exportação)
 *   DELETE /api/doadores/:id/dados     admin, gestor (LGPD art. 18 — anonimização)
 *   GET    /api/bolsas                 admin, coletor, estoquista, gestor (agrupamento por tipo)
 *   POST   /api/bolsas                 admin, coletor, gestor
 *   PATCH  /api/bolsas/:id/baixar      admin, estoquista, gestor
 *   GET    /api/estoque                admin, coletor, estoquista, gestor
 *   GET    /api/auditoria              admin, gestor
 *   GET    /api/funcionarios           admin
 *   POST   /api/funcionarios           admin
 *   PATCH  /api/funcionarios/:id       admin
 *   PATCH  /api/funcionarios/:id/ativo admin
 *   GET    /api/configuracoes/limites  admin, coletor, estoquista, gestor
 *   PUT    /api/configuracoes/limites  admin
 */
import { handlersAuditoria } from "./handlers/auditoria.ts";
import { handlersAuth } from "./handlers/auth.ts";
import { handlersBolsas } from "./handlers/bolsas.ts";
import { handlersConfiguracoes } from "./handlers/configuracoes.ts";
import { handlersDoadores } from "./handlers/doadores.ts";
import { handlersEstoque } from "./handlers/estoque.ts";
import { handlersFuncionarios } from "./handlers/funcionarios.ts";
import { saude } from "./handlers/saude.ts";
import type { Rota } from "./router.ts";

export const rotas: readonly Rota[] = [
  { metodo: "GET", caminho: "/api/saude", handler: saude },
  { metodo: "POST", caminho: "/api/auth/login", handler: handlersAuth.login },
  { metodo: "POST", caminho: "/api/auth/logout", handler: handlersAuth.logout },
  { metodo: "POST", caminho: "/api/auth/refresh", handler: handlersAuth.refresh },
  { metodo: "GET", caminho: "/api/auth/me", handler: handlersAuth.me },
  { metodo: "GET", caminho: "/api/doadores", handler: handlersDoadores.listar },
  { metodo: "POST", caminho: "/api/doadores", handler: handlersDoadores.cadastrar },
  { metodo: "PATCH", caminho: "/api/doadores/:id", handler: handlersDoadores.atualizar },
  { metodo: "GET", caminho: "/api/doadores/:id/dados", handler: handlersDoadores.exportarDados },
  { metodo: "DELETE", caminho: "/api/doadores/:id/dados", handler: handlersDoadores.eliminarDados },
  { metodo: "GET", caminho: "/api/bolsas", handler: handlersBolsas.listar },
  { metodo: "POST", caminho: "/api/bolsas", handler: handlersBolsas.registrar },
  { metodo: "PATCH", caminho: "/api/bolsas/:id/baixar", handler: handlersBolsas.baixar },
  { metodo: "GET", caminho: "/api/estoque", handler: handlersEstoque.obterEstoque },
  { metodo: "GET", caminho: "/api/auditoria", handler: handlersAuditoria.listar },
  { metodo: "GET", caminho: "/api/funcionarios", handler: handlersFuncionarios.listar },
  { metodo: "POST", caminho: "/api/funcionarios", handler: handlersFuncionarios.cadastrar },
  { metodo: "PATCH", caminho: "/api/funcionarios/:id", handler: handlersFuncionarios.atualizar },
  {
    metodo: "PATCH",
    caminho: "/api/funcionarios/:id/ativo",
    handler: handlersFuncionarios.alterarAtivo,
  },
  {
    metodo: "GET",
    caminho: "/api/configuracoes/limites",
    handler: handlersConfiguracoes.obterLimites,
  },
  {
    metodo: "PUT",
    caminho: "/api/configuracoes/limites",
    handler: handlersConfiguracoes.atualizarLimites,
  },
];
