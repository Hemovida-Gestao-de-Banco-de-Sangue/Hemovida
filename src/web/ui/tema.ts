/**
 * DONO: P4 (frontend).
 * Controle compartilhado de alternância de tema claro/escuro com persistência em localStorage.
 */
const CHAVE_TEMA = "hemovida_tema";

function obterTemaAtual(): "light" | "dark" {
  return document.documentElement.getAttribute("data-theme") === "dark" ? "dark" : "light";
}

function atualizarRotuloBotao(botao: HTMLButtonElement, tema: "light" | "dark"): void {
  const escuro = tema === "dark";
  botao.setAttribute("aria-pressed", String(escuro));
  botao.textContent = escuro ? "☀ Tema claro" : "☾ Tema escuro";
}

export function inicializarBotaoTema(idBotao = "btn-tema"): void {
  const el = document.getElementById(idBotao);
  if (!(el instanceof HTMLButtonElement)) return;

  atualizarRotuloBotao(el, obterTemaAtual());

  el.addEventListener("click", () => {
    const proximo: "light" | "dark" = obterTemaAtual() === "dark" ? "light" : "dark";
    document.documentElement.setAttribute("data-theme", proximo);
    try {
      localStorage.setItem(CHAVE_TEMA, proximo);
    } catch {
      // Ignora erro caso localStorage esteja indisponível.
    }
    atualizarRotuloBotao(el, proximo);
  });
}
