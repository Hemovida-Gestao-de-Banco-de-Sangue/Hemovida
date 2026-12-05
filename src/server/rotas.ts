/**
 * DONO: P1 (router e middleware).
 * Tabela única de rotas. Cada dono registra aqui o handler da sua parte via PR.
 *
 * Pendentes (Fase 2/3):
 *   GET    /api/doadores              admin, coletor
 *   POST   /api/doadores              admin, coletor (exige consentimento)
 *   GET    /api/bolsas                todos os logados
 *   POST   /api/bolsas                admin, coletor
 *   PATCH  /api/bolsas/:id/baixar     admin, estoquista
 *   GET    /api/estoque               todos os logados
 *   POST   /api/auth/login | logout   público / logado
 *   GET|DELETE /api/doadores/:id/dados  admin (desejável)
 */
import { saude } from "./handlers/saude.ts";
import type { Rota } from "./router.ts";

export const rotas: readonly Rota[] = [{ metodo: "GET", caminho: "/api/saude", handler: saude }];
