/**
 * DONO: P4 (acessibilidade WCAG 2.1 AA).
 * Utilitários de foco previsível, associação de erros via aria-invalid/aria-describedby,
 * região aria-live, máscara de CPF e diálogo acessível de confirmação.
 */
import { limparCpf, validarCpf } from "../../domain/validadores.ts";

export { validarCpf };

export function formatarCpfInput(valor: string): string {
  const digitos = limparCpf(valor).slice(0, 11);
  if (digitos.length <= 3) return digitos;
  if (digitos.length <= 6) return `${digitos.slice(0, 3)}.${digitos.slice(3)}`;
  if (digitos.length <= 9) {
    return `${digitos.slice(0, 3)}.${digitos.slice(3, 6)}.${digitos.slice(6)}`;
  }
  return `${digitos.slice(0, 3)}.${digitos.slice(3, 6)}.${digitos.slice(6, 9)}-${digitos.slice(9)}`;
}

export function formatarTelefoneInput(valor: string): string {
  const digitos = valor.replace(/\D/g, "").slice(0, 11);
  if (digitos.length === 0) return "";
  if (digitos.length <= 2) return digitos;

  const ddd = digitos.slice(0, 2);
  const resto = digitos.slice(2);
  const ehCelular = resto.startsWith("9") || digitos.length === 11;

  if (ehCelular) {
    if (resto.length === 1) return `(${ddd}) ${resto}`;
    if (resto.length <= 5) return `(${ddd}) ${resto.slice(0, 1)} ${resto.slice(1)}`;
    return `(${ddd}) ${resto.slice(0, 1)} ${resto.slice(1, 5)}-${resto.slice(5)}`;
  }

  if (resto.length <= 4) return `(${ddd}) ${resto}`;
  return `(${ddd}) ${resto.slice(0, 4)}-${resto.slice(4)}`;
}

export function validarTelefone(valor: string): boolean {
  const limpo = valor.trim();
  if (!limpo || /[^\d()\s-]/.test(limpo)) return false;
  const digitos = limpo.replace(/\D/g, "");
  return digitos.length === 10 || digitos.length === 11;
}

/**
 * Máscara inteligente de contato:
 * - Quando contém apenas dígitos/caracteres de telefone, formata automaticamente como
 *   `(DD) 9 XXXX-XXXX` (celular) ou `(DD) XXXX-XXXX` (fixo).
 * - Quando contém letras, `@` ou outros caracteres de e-mail, preserva livremente sem máscara.
 */
export function formatarContatoInput(valor: string): string {
  if (!valor) return "";

  if (/[^\d()\s-]/.test(valor)) {
    return valor.replace(/^\((\d{2})\)\s(\d)\s/, "$1$2").replace(/^\((\d{2})\)\s*/, "$1");
  }

  return formatarTelefoneInput(valor);
}

export function validarContato(valor: string): boolean {
  const limpo = valor.trim();
  if (limpo.length < 5 || limpo.length > 120) return false;
  if (/[^\d()\s-]/.test(limpo)) {
    return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(limpo);
  }
  return validarTelefone(limpo);
}

export function exibirErroCampo(campo: HTMLElement, idErro: string, mensagem: string): void {
  campo.setAttribute("aria-invalid", "true");
  const span = document.getElementById(idErro);
  if (span) {
    span.textContent = mensagem;
  }
}

export function limparErrosFormulario(form: HTMLFormElement): void {
  const invalidos = form.querySelectorAll<HTMLElement>('[aria-invalid="true"]');
  invalidos.forEach((el) => {
    el.removeAttribute("aria-invalid");
  });

  const mensagens = form.querySelectorAll<HTMLElement>(".msg-erro");
  mensagens.forEach((el) => {
    el.textContent = "";
  });
}

export function focarPrimeiroErro(form: HTMLFormElement): void {
  const primeiro = form.querySelector<HTMLElement>('[aria-invalid="true"]');
  if (primeiro) {
    primeiro.focus();
  }
}

export function vincularLimpezaErroAoEditar(form: HTMLFormElement): void {
  const limparCampo = (ev: Event) => {
    const alvo = ev.target;
    if (!(alvo instanceof HTMLElement)) return;
    if (alvo.getAttribute("aria-invalid") !== "true") return;
    alvo.removeAttribute("aria-invalid");
    const ids = (alvo.getAttribute("aria-describedby") ?? "").split(/\s+/).filter(Boolean);
    for (const id of ids) {
      const el = document.getElementById(id);
      if (el?.classList.contains("msg-erro")) {
        el.textContent = "";
      }
    }
  };
  form.addEventListener("input", limparCampo);
  form.addEventListener("change", limparCampo);
}

export function anunciarStatus(mensagem: string): void {
  const regiao = document.getElementById("status-global");
  if (!regiao) return;
  regiao.textContent = "";
  window.setTimeout(() => {
    regiao.textContent = mensagem;
  }, 40);
}

const ROTULOS_TOAST: Record<
  "erro" | "sucesso" | "info" | "aviso",
  { icone: string; titulo: string }
> = {
  sucesso: { icone: "✓", titulo: "Operação concluída" },
  erro: { icone: "✕", titulo: "Atenção ao erro" },
  aviso: { icone: "!", titulo: "Aviso operacional" },
  info: { icone: "i", titulo: "Informação" },
};

export function exibirToast(tipo: "erro" | "sucesso" | "info" | "aviso", mensagem: string): void {
  const container = document.getElementById("toast-container");
  if (!container) return;

  // Mantém no máximo 3 toasts visíveis simultaneamente para não poluir a tela.
  while (container.children.length >= 3) {
    container.firstElementChild?.remove();
  }

  const meta = ROTULOS_TOAST[tipo];
  const toast = document.createElement("div");
  toast.className = `toast toast-${tipo}`;
  toast.setAttribute("role", tipo === "erro" ? "alert" : "status");

  const icone = document.createElement("span");
  icone.className = "toast-icone";
  icone.setAttribute("aria-hidden", "true");
  icone.textContent = meta.icone;

  const conteudo = document.createElement("div");
  conteudo.className = "toast-conteudo";

  const titulo = document.createElement("p");
  titulo.className = "toast-titulo";
  titulo.textContent = meta.titulo;

  const texto = document.createElement("p");
  texto.className = "toast-mensagem";
  texto.textContent = mensagem;
  conteudo.append(titulo, texto);

  const btnFechar = document.createElement("button");
  btnFechar.type = "button";
  btnFechar.className = "toast-fechar";
  btnFechar.setAttribute("aria-label", "Fechar aviso");
  btnFechar.textContent = "×";

  let timerId: number | null = null;
  const duracaoMs = tipo === "erro" ? 9000 : 6000;

  const remover = () => {
    if (timerId !== null) {
      window.clearTimeout(timerId);
      timerId = null;
    }
    toast.remove();
  };

  const agendarRemocao = () => {
    if (timerId !== null) window.clearTimeout(timerId);
    timerId = window.setTimeout(remover, duracaoMs);
  };

  btnFechar.addEventListener("click", remover);
  toast.addEventListener("mouseenter", () => {
    if (timerId !== null) {
      window.clearTimeout(timerId);
      timerId = null;
    }
  });
  toast.addEventListener("mouseleave", agendarRemocao);
  toast.addEventListener("focusin", () => {
    if (timerId !== null) {
      window.clearTimeout(timerId);
      timerId = null;
    }
  });
  toast.addEventListener("focusout", agendarRemocao);

  toast.append(icone, conteudo, btnFechar);
  container.appendChild(toast);
  agendarRemocao();
}

export function exibirAlertaBanner(
  elemento: HTMLElement | null,
  tipo: "erro" | "sucesso" | "info" | "aviso",
  mensagem: string,
  focar = false,
): void {
  exibirToast(tipo, mensagem);
  if (!elemento) return;
  elemento.className = `alerta alerta-${tipo}`;
  elemento.textContent = mensagem;
  elemento.hidden = false;
  if (focar) {
    elemento.scrollIntoView({ behavior: "smooth", block: "start" });
    elemento.focus();
  }
}

export function ocultarAlertaBanner(elemento: HTMLElement | null): void {
  if (!elemento) return;
  elemento.hidden = true;
  elemento.textContent = "";
}

export function confirmarEmModal(
  titulo: string,
  descricao: string,
  rotuloConfirmar = "Confirmar",
): Promise<boolean> {
  const dialog = document.getElementById("modal-confirmacao");
  const elTitulo = document.getElementById("modal-titulo");
  const elDescricao = document.getElementById("modal-descricao");
  const btnCancelar = document.getElementById("modal-btn-cancelar");
  const btnConfirmar = document.getElementById("modal-btn-confirmar");

  if (
    !(dialog instanceof HTMLDialogElement) ||
    !elTitulo ||
    !elDescricao ||
    !(btnCancelar instanceof HTMLButtonElement) ||
    !(btnConfirmar instanceof HTMLButtonElement)
  ) {
    return Promise.resolve(false);
  }

  const focoAnterior =
    document.activeElement instanceof HTMLElement ? document.activeElement : null;
  elTitulo.textContent = titulo;
  elDescricao.textContent = descricao;
  btnConfirmar.textContent = rotuloConfirmar;

  return new Promise<boolean>((resolve) => {
    let finalizado = false;

    const finalizar = (confirmado: boolean) => {
      if (finalizado) return;
      finalizado = true;
      btnCancelar.removeEventListener("click", aoCancelar);
      btnConfirmar.removeEventListener("click", aoConfirmar);
      dialog.removeEventListener("cancel", aoCancelar);
      if (dialog.open) dialog.close();
      focoAnterior?.focus();
      resolve(confirmado);
    };

    const aoCancelar = (ev: Event) => {
      ev.preventDefault();
      finalizar(false);
    };

    const aoConfirmar = () => {
      finalizar(true);
    };

    btnCancelar.addEventListener("click", aoCancelar);
    btnConfirmar.addEventListener("click", aoConfirmar);
    dialog.addEventListener("cancel", aoCancelar);

    dialog.showModal();
    btnCancelar.focus();
  });
}
