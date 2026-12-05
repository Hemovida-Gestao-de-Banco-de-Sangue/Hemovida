/** DONO: P4. Ponto de entrada da página principal (painel). */
import { obterSaude } from "./api-client.ts";

const indicador = document.querySelector<HTMLElement>("#status-api");

async function verificarApi(): Promise<void> {
  if (indicador === null) return;
  try {
    const r = await obterSaude();
    // textContent: nunca innerHTML com dados vindos da API (XSS).
    indicador.textContent = "status" in r ? "API conectada." : "API respondeu com erro.";
  } catch {
    indicador.textContent = "API indisponível.";
  }
}

void verificarApi();
