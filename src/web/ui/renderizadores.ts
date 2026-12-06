import { MOTIVOS_BAIXA } from '../../shared/tipos.js';

type MotivoBaixa = (typeof MOTIVOS_BAIXA)[number];

const ROTULOS_MOTIVO: Record<string, string> = {
  cirurgia: 'Cirurgia (utilizada)',
  descarte_vencimento: 'Descarte por vencimento',
  descarte_inaptidao: 'Descarte por inaptidão',
};

interface ItemEstoqueVisual {
  tipo: string;
  nivelCritico?: boolean;
  proximasVencimento: number;
  vencidasDisponiveis: number;
  quantidadeDisponivel: number;
  volumeTotalMl: number;
}

interface EstoqueVisual {
  itens: ItemEstoqueVisual[];
}

interface DoadorVisual {
  id: string | number;
  nome: string;
  tipoSanguineo: string;
  cpfMascarado: string;
  contato: string;
}

interface BolsaVisual {
  id: number;
  tipo: string;
  volumeMl: number;
  status: string;
  vencida?: boolean;
  proximaVencimento?: boolean;
  diasParaVencer?: number;
  validade: string;
  motivoBaixa?: string | null;
}

export function renderizarEstoque(
  container: HTMLElement,
  estoque: EstoqueVisual,
): void {
  container.replaceChildren();
  container.setAttribute('aria-busy', 'false');

  for (const item of estoque.itens) {
    const card = document.createElement('article');
    card.className = 'card-tipo';
    if (item.nivelCritico) card.classList.add('critico');
    else if (item.proximasVencimento > 0) card.classList.add('aviso-vencimento');

    const titulo = document.createElement('h3');
    titulo.className = 'tipo-titulo';
    titulo.textContent = item.tipo;

    const qtd = document.createElement('p');
    qtd.textContent = `Bolsas válidas: ${String(item.quantidadeDisponivel)} (${String(item.volumeTotalMl)} mL)`;

    card.append(titulo, qtd);

    if (item.nivelCritico) {
      const badge = document.createElement('span');
      badge.className = 'badge badge-erro';
      badge.textContent = '⚠ Estoque crítico';
      card.appendChild(badge);
    }

    if (item.proximasVencimento > 0) {
      const badge = document.createElement('span');
      badge.className = 'badge badge-alerta';
      badge.textContent = `⏰ ${String(item.proximasVencimento)} próxima(s) do vencimento`;
      card.appendChild(badge);
    }

    if (item.vencidasDisponiveis > 0) {
      const badge = document.createElement('span');
      badge.className = 'badge badge-erro';
      badge.textContent = `✖ ${String(item.vencidasDisponiveis)} vencida(s) pendente(s) de descarte`;
      card.appendChild(badge);
    }

    container.appendChild(card);
  }
}

export function renderizarDoadores(
  tbody: HTMLElement,
  doadores: DoadorVisual[],
): void {
  tbody.replaceChildren();

  for (const d of doadores) {
    const tr = document.createElement('tr');
    const valores = [
      String(d.id),
      d.nome,
      d.tipoSanguineo,
      d.cpfMascarado,
      d.contato,
    ];
    for (const texto of valores) {
      const td = document.createElement('td');
      td.textContent = texto;
      tr.appendChild(td);
    }
    tbody.appendChild(tr);
  }
}

export function renderizarBolsas(
  tbody: HTMLElement,
  bolsas: BolsaVisual[],
  podeBaixar: boolean,
  aoBaixar: (bolsaId: number, motivo: MotivoBaixa) => Promise<void>,
): void {
  tbody.replaceChildren();

  const motivosLista = Array.isArray(MOTIVOS_BAIXA)
    ? (MOTIVOS_BAIXA as unknown as string[])
    : ['cirurgia', 'descarte_vencimento', 'descarte_inaptidao'];

  for (const b of bolsas) {
    const tr = document.createElement('tr');

    const rotuloValidade =
      b.vencida && b.status === 'disponivel'
        ? `${b.validade} (VENCIDA)`
        : b.proximaVencimento
          ? `${b.validade} (vence em ${String(b.diasParaVencer ?? 0)}d)`
          : b.validade;

    const celulas = [
      String(b.id),
      b.tipo,
      `${String(b.volumeMl)} mL`,
      b.status,
      rotuloValidade,
    ];

    for (const texto of celulas) {
      const td = document.createElement('td');
      td.textContent = texto;
      tr.appendChild(td);
    }

    const tdAcao = document.createElement('td');
    if (b.status === 'disponivel' && podeBaixar) {
      const select = document.createElement('select');
      select.setAttribute('aria-label', `Motivo da baixa para bolsa ${String(b.id)}`);
      for (const motivo of motivosLista) {
        const opt = document.createElement('option');
        opt.value = motivo;
        opt.textContent = ROTULOS_MOTIVO[motivo] ?? motivo;
        select.appendChild(opt);
      }

      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'btn btn-primario';
      btn.textContent = 'Dar baixa';
      btn.addEventListener('click', () => {
        void aoBaixar(b.id, select.value as MotivoBaixa);
      });

      tdAcao.append(select, document.createTextNode(' '), btn);
    } else {
      const motivoAtual = b.motivoBaixa ?? '';
      tdAcao.textContent = motivoAtual ? (ROTULOS_MOTIVO[motivoAtual] ?? motivoAtual) : '—';
    }

    tr.appendChild(tdAcao);
    tbody.appendChild(tr);
  }
}