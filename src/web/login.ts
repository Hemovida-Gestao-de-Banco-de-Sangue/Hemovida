import { api, ErroHttp } from './api-client.js';

function exibirErroCampo(campo: HTMLElement, idErro: string, mensagem: string): void {
  campo.setAttribute('aria-invalid', 'true');
  const span = document.getElementById(idErro);
  if (span) {
    span.textContent = mensagem;
  }
}

function limparErrosFormulario(form: HTMLFormElement): void {
  const invalidos = form.querySelectorAll<HTMLElement>('[aria-invalid="true"]');
  invalidos.forEach((el) => {
    el.removeAttribute('aria-invalid');
  });

  const mensagens = form.querySelectorAll<HTMLElement>('.msg-erro');
  mensagens.forEach((el) => {
    el.textContent = '';
  });
}

function focarPrimeiroErro(form: HTMLFormElement): void {
  const primeiro = form.querySelector<HTMLElement>('[aria-invalid="true"]');
  if (primeiro) {
    primeiro.focus();
  }
}

const form = document.getElementById('form-login');
const alerta = document.getElementById('alerta-login');

if (form instanceof HTMLFormElement && alerta) {
  form.addEventListener('submit', (evento) => {
    evento.preventDefault();
    void (async () => {
      limparErrosFormulario(form);
      alerta.hidden = true;

      const emailInput = document.getElementById('email') as HTMLInputElement | null;
      const senhaInput = document.getElementById('senha') as HTMLInputElement | null;

      if (!emailInput || !senhaInput) {
        return;
      }

      let valido = true;
      if (!emailInput.value.trim()) {
        exibirErroCampo(emailInput, 'erro-email', 'Informe seu e-mail institucional.');
        valido = false;
      }
      if (!senhaInput.value) {
        exibirErroCampo(senhaInput, 'erro-senha', 'Informe sua senha.');
        valido = false;
      }

      if (!valido) {
        focarPrimeiroErro(form);
        return;
      }

      try {
        await api.login({
          email: emailInput.value.trim(),
          senha: senhaInput.value,
        });
        window.location.href = '/';
      } catch (erro: unknown) {
        alerta.textContent =
          erro instanceof ErroHttp ? erro.message : 'Erro ao conectar ao servidor.';
        alerta.hidden = false;
        alerta.focus();
      }
    })();
  });
}
