/** DONO: P1. GET /api/saude — verificação de funcionamento (pública). */
import type { RespostaSaude } from "../../shared/tipos.ts";
import { json } from "../respostas.ts";
import type { Handler } from "../router.ts";

export const saude: Handler = () => {
  const corpo: RespostaSaude = { status: "ok", hora: new Date().toISOString() };
  return json(corpo);
};
