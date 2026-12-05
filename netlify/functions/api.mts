/**
 * DONO: P1. Entrada da API na Netlify, publicada em /api/*.
 * Regra: NÃO deixe o compilador gerar .js aqui (se houver .js e .ts com o mesmo nome,
 * a Netlify usa o .js e ignora o .ts). O tsconfig usa noEmit.
 */
import type { Config } from "@netlify/functions";
import { criarRoteador } from "../../src/server/router.ts";
import { rotas } from "../../src/server/rotas.ts";

const rotear = criarRoteador(rotas);

export default async (req: Request): Promise<Response> => rotear(req);

export const config: Config = { path: "/api/*" };
