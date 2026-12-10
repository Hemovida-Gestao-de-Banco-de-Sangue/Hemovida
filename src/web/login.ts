/**
 * DONO: P4 (frontend).
 * Controlador da tela de login (/login.html).
 * Valida campos no cliente com acessibilidade WCAG 2.2 AA, alterna tema e autentica via cookie HttpOnly.
 */
import {
  exibirAlertaBanner,
  exibirErroCampo,
  focarPrimeiroErro,
  limparErrosFormulario,
  ocultarAlertaBanner,
  vincularLimpezaErroAoEditar,
} from "./a11y/index.ts";
import { api, ErroHttp } from "./api-client.ts";
import { ehMotivoFimSessao, MENSAGENS_FIM_SESSAO } from "../shared/sessao.ts";
import { inicializarBotaoTema } from "./ui/tema.ts";

inicializarBotaoTema();

/**
 * Mensagem amigável após fim de sessão (/login.html?motivo=inatividade|sessao-invalida|logout).
 * Só aceita motivos de uma lista fechada (nada da URL é refletido no DOM) e remove o parâmetro
 * da barra de endereço para a mensagem não reaparecer ao recarregar.
 */
function exibirMotivoFimSessao(): void {
  const parametros = new URLSearchParams(window.location.search);
  const motivo = parametros.get("motivo");
  if (!ehMotivoFimSessao(motivo)) return;

  const alertaMotivo = document.getElementById("alerta-login");
  if (alertaMotivo) {
    alertaMotivo.className = `alerta ${motivo === "logout" ? "alerta-info" : "alerta-aviso"}`;
    alertaMotivo.textContent = MENSAGENS_FIM_SESSAO[motivo];
    alertaMotivo.hidden = false;
  }

  parametros.delete("motivo");
  const consulta = parametros.toString();
  window.history.replaceState(
    null,
    "",
    `${window.location.pathname}${consulta ? `?${consulta}` : ""}${window.location.hash}`,
  );
}

exibirMotivoFimSessao();

// Se já existe sessão válida, redireciona diretamente ao painel.
void (async () => {
  try {
    await api.me();
    window.location.replace("/");
  } catch {
    // Não autenticado: permanece na tela de login.
  }
})();

const btnMostrarSenha = document.getElementById("btn-mostrar-senha");
const campoSenha = document.getElementById("senha");

if (btnMostrarSenha instanceof HTMLButtonElement && campoSenha instanceof HTMLInputElement) {
  btnMostrarSenha.addEventListener("click", () => {
    const visivel = campoSenha.type === "text";
    campoSenha.type = visivel ? "password" : "text";
    btnMostrarSenha.setAttribute("aria-pressed", String(!visivel));
    btnMostrarSenha.textContent = visivel ? "Mostrar" : "Ocultar";
  });
}

const form = document.getElementById("form-login");
const alerta = document.getElementById("alerta-login");
const btnEntrar = document.getElementById("btn-entrar");

let bloqueioIntervalId: number | null = null;
let bloqueioAteMs = 0;

function formatarContagem(segundos: number): string {
  const min = Math.floor(segundos / 60);
  const seg = segundos % 60;
  return `${String(min).padStart(2, "0")}:${String(seg).padStart(2, "0")}`;
}

function iniciarContagemBloqueio(segundos: number): void {
  if (!(btnEntrar instanceof HTMLButtonElement)) return;
  if (bloqueioIntervalId !== null) {
    window.clearInterval(bloqueioIntervalId);
    bloqueioIntervalId = null;
  }

  bloqueioAteMs = Date.now() + segundos * 1000;
  const atualizar = (): void => {
    const restantes = Math.ceil((bloqueioAteMs - Date.now()) / 1000);
    if (restantes <= 0) {
      if (bloqueioIntervalId !== null) {
        window.clearInterval(bloqueioIntervalId);
        bloqueioIntervalId = null;
      }
      bloqueioAteMs = 0;
      btnEntrar.disabled = false;
      btnEntrar.textContent = "Login";
      return;
    }
    btnEntrar.disabled = true;
    btnEntrar.textContent = `Bloqueado (${formatarContagem(restantes)})`;
  };

  atualizar();
  bloqueioIntervalId = window.setInterval(atualizar, 1000);
}

if (form instanceof HTMLFormElement && alerta) {
  vincularLimpezaErroAoEditar(form);
  form.addEventListener("submit", (evento) => {
    evento.preventDefault();
    if (Date.now() < bloqueioAteMs) return;

    void (async () => {
      limparErrosFormulario(form);
      ocultarAlertaBanner(alerta);

      const emailInput = document.getElementById("email");
      const senhaInput = document.getElementById("senha");
      if (!(emailInput instanceof HTMLInputElement) || !(senhaInput instanceof HTMLInputElement)) {
        return;
      }

      const email = emailInput.value.trim();
      const senha = senhaInput.value;

      let valido = true;
      if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        exibirErroCampo(emailInput, "erro-email", "Informe um e-mail institucional válido.");
        valido = false;
      }
      if (!senha) {
        exibirErroCampo(senhaInput, "erro-senha", "Informe sua senha.");
        valido = false;
      }

      if (!valido) {
        focarPrimeiroErro(form);
        return;
      }

      if (btnEntrar instanceof HTMLButtonElement) {
        btnEntrar.disabled = true;
        btnEntrar.textContent = "Autenticando...";
      }

      try {
        await api.login({ email, senha });
        window.location.replace("/");
      } catch (erro: unknown) {
        const mensagem = erro instanceof ErroHttp ? erro.message : "Erro ao conectar ao servidor.";
        exibirAlertaBanner(alerta, "erro", mensagem, true);
        if (erro instanceof ErroHttp && erro.status === 429 && erro.retryAfterSegundos) {
          iniciarContagemBloqueio(erro.retryAfterSegundos);
        }
      } finally {
        if (btnEntrar instanceof HTMLButtonElement && Date.now() >= bloqueioAteMs) {
          btnEntrar.disabled = false;
          btnEntrar.textContent = "Login";
        }
      }
    })();
  });
}
