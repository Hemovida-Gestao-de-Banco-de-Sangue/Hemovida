/**
 * DONO: P4 (frontend).
 * Cliente HTTP tipado para a API Hemovida. Envia cookies HttpOnly automaticamente
 * via credentials: "same-origin" e converte erros no formato padrão ErroApi.
 */
import type {
  AtualizarDoadorDTO,
  AtualizarFuncionarioDTO,
  BaixarBolsaDTO,
  BolsaDTO,
  BolsasAgrupadasResponseDTO,
  CriarDoadorDTO,
  CriarFuncionarioDTO,
  DoadorPublicoDTO,
  ErroApi,
  EstoqueResponseDTO,
  ExportacaoTitularLGPD,
  FuncionarioPublicoDTO,
  LimitesEstoqueDTO,
  LoginRequestDTO,
  RegistrarBolsaDTO,
  RegistroAuditoriaDTO,
  RespostaSaude,
  SessaoResponseDTO,
} from "../shared/tipos.ts";
import type { MotivoFimSessao, RenovarSessaoResponseDTO } from "../shared/sessao.ts";

export class ErroHttp extends Error {
  public readonly status: number;
  public readonly codigo: string;
  public readonly retryAfterSegundos: number | undefined;

  public constructor(
    status: number,
    codigo: string,
    mensagem: string,
    retryAfterSegundos?: number,
  ) {
    super(mensagem);
    this.name = "ErroHttp";
    this.status = status;
    this.codigo = codigo;
    this.retryAfterSegundos = retryAfterSegundos;
  }
}

function lerRetryAfterSegundos(res: Response): number | undefined {
  const bruto = res.headers.get("Retry-After");
  if (!bruto || !/^\d+$/.test(bruto.trim())) return undefined;
  const segundos = Number(bruto.trim());
  return Number.isFinite(segundos) && segundos > 0 ? segundos : undefined;
}

/**
 * Tratador global de sessão inválida (401). Registrado apenas no painel autenticado;
 * a tela de login não registra, então seus 401 (credenciais/checagem de sessão) não redirecionam.
 */
type TratadorSessaoInvalida = (erro: ErroHttp) => void;
let tratadorSessaoInvalida: TratadorSessaoInvalida | null = null;

/** Rotas cujo 401 nunca dispara o tratador global (evita laços de logout). */
const ROTAS_SEM_TRATAMENTO_401 = new Set(["/api/auth/login", "/api/auth/logout"]);

export function definirTratadorSessaoInvalida(tratador: TratadorSessaoInvalida | null): void {
  tratadorSessaoInvalida = tratador;
}

function caminhoSemQuery(caminho: string): string {
  const indice = caminho.indexOf("?");
  return indice === -1 ? caminho : caminho.slice(0, indice);
}

async function requisicao<T>(caminho: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers);
  if (init.body && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }

  const res = await fetch(caminho, {
    ...init,
    headers,
    credentials: "same-origin",
  });

  if (!res.ok) {
    let codigo = "ERRO_HTTP";
    let mensagem = "Não foi possível concluir a operação.";
    try {
      const corpo = (await res.json()) as Partial<ErroApi>;
      if (corpo.erro?.codigo) codigo = corpo.erro.codigo;
      if (corpo.erro?.mensagem) mensagem = corpo.erro.mensagem;
    } catch {
      // Mantém mensagem genérica quando a resposta não é JSON.
    }
    const erroHttp = new ErroHttp(res.status, codigo, mensagem, lerRetryAfterSegundos(res));
    if (
      res.status === 401 &&
      tratadorSessaoInvalida &&
      !ROTAS_SEM_TRATAMENTO_401.has(caminhoSemQuery(caminho))
    ) {
      tratadorSessaoInvalida(erroHttp);
    }
    throw erroHttp;
  }

  return (await res.json()) as T;
}

export const api = {
  saude: (): Promise<RespostaSaude> => requisicao<RespostaSaude>("/api/saude"),

  login: (dados: LoginRequestDTO): Promise<SessaoResponseDTO> =>
    requisicao<SessaoResponseDTO>("/api/auth/login", {
      method: "POST",
      body: JSON.stringify(dados),
    }),

  logout: (motivo?: MotivoFimSessao): Promise<{ mensagem: string }> =>
    requisicao<{ mensagem: string }>(
      motivo === "inatividade" ? "/api/auth/logout?motivo=inatividade" : "/api/auth/logout",
      // keepalive: a requisição conclui mesmo se a página for redirecionada em seguida.
      { method: "POST", keepalive: true },
    ),

  /** Renova o prazo de inatividade do cookie HttpOnly (atividade real ou "Continuar"). */
  renovarSessao: (): Promise<RenovarSessaoResponseDTO> =>
    requisicao<RenovarSessaoResponseDTO>("/api/auth/refresh", { method: "POST" }),

  me: (): Promise<SessaoResponseDTO> => requisicao<SessaoResponseDTO>("/api/auth/me"),

  listarDoadores: (): Promise<{ doadores: DoadorPublicoDTO[] }> =>
    requisicao<{ doadores: DoadorPublicoDTO[] }>("/api/doadores"),

  cadastrarDoador: (dados: CriarDoadorDTO): Promise<{ doador: DoadorPublicoDTO }> =>
    requisicao<{ doador: DoadorPublicoDTO }>("/api/doadores", {
      method: "POST",
      body: JSON.stringify(dados),
    }),

  atualizarDoador: (id: number, dados: AtualizarDoadorDTO): Promise<{ doador: DoadorPublicoDTO }> =>
    requisicao<{ doador: DoadorPublicoDTO }>(`/api/doadores/${String(id)}`, {
      method: "PATCH",
      body: JSON.stringify(dados),
    }),

  exportarDadosDoador: (id: number): Promise<ExportacaoTitularLGPD> =>
    requisicao<ExportacaoTitularLGPD>(`/api/doadores/${String(id)}/dados`),

  anonimizarDoador: (id: number): Promise<{ mensagem: string }> =>
    requisicao<{ mensagem: string }>(`/api/doadores/${String(id)}/dados`, {
      method: "DELETE",
    }),

  listarBolsas: (): Promise<BolsasAgrupadasResponseDTO> =>
    requisicao<BolsasAgrupadasResponseDTO>("/api/bolsas"),

  registrarBolsa: (dados: RegistrarBolsaDTO): Promise<{ bolsa: BolsaDTO }> =>
    requisicao<{ bolsa: BolsaDTO }>("/api/bolsas", {
      method: "POST",
      body: JSON.stringify(dados),
    }),

  baixarBolsa: (id: number, dados: BaixarBolsaDTO): Promise<{ bolsa: BolsaDTO }> =>
    requisicao<{ bolsa: BolsaDTO }>(`/api/bolsas/${String(id)}/baixar`, {
      method: "PATCH",
      body: JSON.stringify(dados),
    }),

  obterEstoque: (): Promise<EstoqueResponseDTO> => requisicao<EstoqueResponseDTO>("/api/estoque"),

  listarAuditoria: (): Promise<{ registros: RegistroAuditoriaDTO[] }> =>
    requisicao<{ registros: RegistroAuditoriaDTO[] }>("/api/auditoria"),

  listarFuncionarios: (): Promise<{ funcionarios: FuncionarioPublicoDTO[] }> =>
    requisicao<{ funcionarios: FuncionarioPublicoDTO[] }>("/api/funcionarios"),

  cadastrarFuncionario: (
    dados: CriarFuncionarioDTO,
  ): Promise<{ funcionario: FuncionarioPublicoDTO }> =>
    requisicao<{ funcionario: FuncionarioPublicoDTO }>("/api/funcionarios", {
      method: "POST",
      body: JSON.stringify(dados),
    }),

  atualizarFuncionario: (
    id: number,
    dados: AtualizarFuncionarioDTO,
  ): Promise<{ funcionario: FuncionarioPublicoDTO }> =>
    requisicao<{ funcionario: FuncionarioPublicoDTO }>(`/api/funcionarios/${String(id)}`, {
      method: "PATCH",
      body: JSON.stringify(dados),
    }),

  alterarAtivoFuncionario: (
    id: number,
    ativo: boolean,
  ): Promise<{ funcionario: FuncionarioPublicoDTO }> =>
    requisicao<{ funcionario: FuncionarioPublicoDTO }>(`/api/funcionarios/${String(id)}/ativo`, {
      method: "PATCH",
      body: JSON.stringify({ ativo }),
    }),

  obterLimites: (): Promise<{ limites: LimitesEstoqueDTO }> =>
    requisicao<{ limites: LimitesEstoqueDTO }>("/api/configuracoes/limites"),

  salvarLimites: (dados: LimitesEstoqueDTO): Promise<{ limites: LimitesEstoqueDTO }> =>
    requisicao<{ limites: LimitesEstoqueDTO }>("/api/configuracoes/limites", {
      method: "PUT",
      body: JSON.stringify(dados),
    }),
};
