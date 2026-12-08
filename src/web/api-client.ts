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

export class ErroHttp extends Error {
  public readonly status: number;
  public readonly codigo: string;

  public constructor(status: number, codigo: string, mensagem: string) {
    super(mensagem);
    this.name = "ErroHttp";
    this.status = status;
    this.codigo = codigo;
  }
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
    throw new ErroHttp(res.status, codigo, mensagem);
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

  logout: (): Promise<{ mensagem: string }> =>
    requisicao<{ mensagem: string }>("/api/auth/logout", { method: "POST" }),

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
