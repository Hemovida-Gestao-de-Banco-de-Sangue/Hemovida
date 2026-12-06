import type { ErroApi, RespostaSaude } from '../shared/tipos.js';

export interface LoginRequest {
  email?: string;
  login?: string;
  senha: string;
}

export interface UsuarioSessao {
  id: string | number;
  nome: string;
  perfil: string;
}

export interface LoginResponse {
  usuario?: UsuarioSessao;
  mensagem?: string;
}

export interface DoadorPublico {
  id: string | number;
  nome: string;
  tipoSanguineo: string;
  cpfMascarado: string;
  contato: string;
}

export interface CriarDoadorInput {
  nome: string;
  tipoSanguineo: string;
  cpf: string;
  contato: string;
}

export interface BolsaRegistro {
  id: number;
  tipo: string;
  volumeMl: number;
  status: string;
  validade: string;
  motivoBaixa?: string | null;
}

export interface BolsasAgrupadasResponse {
  bolsas: BolsaRegistro[];
}

export interface RegistrarBolsaInput {
  doadorId: number;
  tipo: string;
  volumeMl: number;
  validade: string;
}

export interface BaixarBolsaInput {
  motivo: string;
}

export interface ItemEstoqueResumo {
  tipo: string;
  quantidadeDisponivel: number;
  volumeTotalMl: number;
  proximasVencimento: number;
  vencidasDisponiveis: number;
  nivelCritico?: boolean;
}

export interface EstoqueResponse {
  itens: ItemEstoqueResumo[];
}

export class ErroHttp extends Error {
  public readonly status: number;
  public readonly codigo: string;

  constructor(status: number, codigo: string, mensagem: string) {
    super(mensagem);
    this.name = 'ErroHttp';
    this.status = status;
    this.codigo = codigo;
  }
}

async function requisicao<T>(caminho: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers);
  if (init.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  const res = await fetch(caminho, {
    ...init,
    headers,
    credentials: 'same-origin',
  });

  if (!res.ok) {
    let codigo = 'ERRO_HTTP';
    let mensagem = 'Não foi possível concluir a operação.';
    try {
      const corpo = (await res.json()) as Partial<ErroApi>;
      if (corpo.erro?.codigo) codigo = corpo.erro.codigo;
      if (corpo.erro?.mensagem) mensagem = corpo.erro.mensagem;
    } catch {
      // mantém mensagem genérica
    }
    throw new ErroHttp(res.status, codigo, mensagem);
  }

  return (await res.json()) as T;
}

export const api = {
  login: (dados: LoginRequest) =>
    requisicao<LoginResponse>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify(dados),
    }),

  logout: () => requisicao<{ mensagem: string }>('/api/auth/logout', { method: 'POST' }),

  me: () => requisicao<LoginResponse>('/api/auth/me'),

  listarDoadores: () => requisicao<{ doadores: DoadorPublico[] }>('/api/doadores'),

  cadastrarDoador: (dados: CriarDoadorInput) =>
    requisicao<{ doador: DoadorPublico }>('/api/doadores', {
      method: 'POST',
      body: JSON.stringify(dados),
    }),

  listarBolsas: () => requisicao<BolsasAgrupadasResponse>('/api/bolsas'),

  registrarBolsa: (dados: RegistrarBolsaInput) =>
    requisicao<{ bolsa: BolsaRegistro }>('/api/bolsas', {
      method: 'POST',
      body: JSON.stringify(dados),
    }),

  baixarBolsa: (id: number, dados: BaixarBolsaInput) =>
    requisicao<{ bolsa: BolsaRegistro }>(`/api/bolsas/${String(id)}/baixar`, {
      method: 'PATCH',
      body: JSON.stringify(dados),
    }),

  obterEstoque: () => requisicao<EstoqueResponse>('/api/estoque'),
};

export function obterSaude(): Promise<RespostaSaude> {
  return requisicao<RespostaSaude>('/api/saude');
}
