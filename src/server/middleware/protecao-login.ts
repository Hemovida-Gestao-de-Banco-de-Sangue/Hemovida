/**
 * DONO: P1 (segurança e autenticação).
 * Proteção contra força bruta e password spraying em POST /api/auth/login.
 *
 * - Camada 1 (por conta): 5 falhas em 15 min bloqueiam a conta por 15 min (mesmo se o IP mudar).
 *   Qualquer tentativa durante o bloqueio retorna 429 + Retry-After antes de consultar o Supabase Auth.
 * - Camada 2 (por IP, quando identificável): 15 falhas em 15 min bloqueiam o IP por 15 min
 *   (protege contra password spraying em várias contas sem derrubar colegas por poucos erros de digitação).
 * - LGPD: e-mail e IP nunca são armazenados em claro; viram hashes SHA-256/HMAC-SHA256 com chave do servidor.
 */
import { createHash, createHmac } from "node:crypto";
import { obterSupabaseAdmin } from "../lib/supabase.ts";

export const MAX_TENTATIVAS_CONTA = 5;
export const MAX_TENTATIVAS_IP = 15;
export const JANELA_TENTATIVAS_MS = 15 * 60 * 1000;
export const DURACAO_BLOQUEIO_MS = 15 * 60 * 1000;
const LIMITE_ENTRADAS_MEMORIA = 5000;

export interface RegistroTentativa {
  chave: string;
  tentativas: number;
  janelaInicioMs: number;
  bloqueadoAteMs: number | null;
}

export interface RepositorioTentativasLogin {
  buscar(chave: string, agoraMs: number): Promise<RegistroTentativa | null>;
  salvar(registro: RegistroTentativa, agoraMs: number): Promise<void>;
  remover(chave: string): Promise<void>;
}

export interface EstadoBloqueio {
  bloqueado: boolean;
  retryAfterSegundos: number;
  escopo?: "conta" | "ip";
}

export interface ResultadoFalhaLogin {
  bloqueadoAgora: boolean;
  retryAfterSegundos: number;
  tentativasRestantesConta: number;
}

export interface ProtecaoLogin {
  verificarBloqueio(email: string, req: Request): Promise<EstadoBloqueio>;
  registrarFalha(email: string, req: Request): Promise<ResultadoFalhaLogin>;
  registrarSucesso(email: string): Promise<void>;
}

export interface OpcoesProtecaoLogin {
  repositorio?: RepositorioTentativasLogin;
  agora?: () => number;
  maxTentativasConta?: number;
  maxTentativasIp?: number;
  janelaMs?: number;
  bloqueioMs?: number;
}

/**
 * Extrai o IP do cliente priorizando cabeçalhos confiáveis da plataforma
 * (Netlify `x-nf-client-connection-ip`, Cloudflare `cf-connecting-ip`) e o último salto
 * de `x-forwarded-for` (anexado pelo proxy reverso), evitando spoofing à esquerda.
 */
export function extrairIpCliente(req: Request): string | null {
  const direto =
    req.headers.get("x-nf-client-connection-ip") ??
    req.headers.get("cf-connecting-ip") ??
    req.headers.get("x-real-ip");
  if (direto && direto.trim().length > 0) {
    return normalizarIp(direto.trim());
  }

  const forwarded = req.headers.get("x-forwarded-for");
  if (!forwarded) return null;
  const partes = forwarded
    .split(",")
    .map((p) => p.trim())
    .filter(Boolean);
  const ultimo = partes.at(-1);
  return ultimo ? normalizarIp(ultimo) : null;
}

function normalizarIp(ip: string): string {
  return ip.startsWith("::ffff:") ? ip.slice(7) : ip;
}

function gerarChaveHash(escopo: "conta" | "ip", valorBruto: string): string {
  const segredo = process.env["SESSAO_SEGREDO"] ?? process.env["SUPABASE_SERVICE_ROLE_KEY"];
  const digest = segredo
    ? createHmac("sha256", segredo).update(`${escopo}:${valorBruto}`).digest("hex")
    : createHash("sha256").update(`hemovida:${escopo}:${valorBruto}`).digest("hex");
  return `${escopo}:${digest}`;
}

export function formatarMensagemBloqueio(retryAfterSegundos: number): string {
  const segundos = Math.max(1, Math.ceil(retryAfterSegundos));
  if (segundos < 60) {
    return `Muitas tentativas de login inválidas. Aguarde ${String(segundos)} segundo(s) e tente novamente.`;
  }
  const minutos = Math.ceil(segundos / 60);
  return `Muitas tentativas de login inválidas. Aguarde ${String(minutos)} minuto(s) e tente novamente.`;
}

function registroExpirado(registro: RegistroTentativa, janelaMs: number, agoraMs: number): boolean {
  if (registro.bloqueadoAteMs !== null && registro.bloqueadoAteMs > agoraMs) {
    return false;
  }
  return agoraMs - registro.janelaInicioMs >= janelaMs;
}

export function criarRepositorioTentativasMemoria(
  janelaMs = JANELA_TENTATIVAS_MS,
): RepositorioTentativasLogin {
  const mapa = new Map<string, RegistroTentativa>();

  const podar = (agoraMs: number): void => {
    if (mapa.size < LIMITE_ENTRADAS_MEMORIA) return;
    for (const [chave, reg] of mapa.entries()) {
      if (registroExpirado(reg, janelaMs, agoraMs)) {
        mapa.delete(chave);
      }
    }
    if (mapa.size >= LIMITE_ENTRADAS_MEMORIA) {
      const maisAntiga = mapa.keys().next().value;
      if (maisAntiga !== undefined) mapa.delete(maisAntiga);
    }
  };

  return {
    buscar(chave, agoraMs) {
      const reg = mapa.get(chave);
      if (!reg) return Promise.resolve(null);
      if (registroExpirado(reg, janelaMs, agoraMs)) {
        mapa.delete(chave);
        return Promise.resolve(null);
      }
      return Promise.resolve({ ...reg });
    },
    salvar(registro, agoraMs) {
      podar(agoraMs);
      mapa.set(registro.chave, { ...registro });
      return Promise.resolve();
    },
    remover(chave) {
      mapa.delete(chave);
      return Promise.resolve();
    },
  };
}

let avisoFallbackEmitido = false;

/**
 * Repositório persistente no Supabase (compartilhado entre invocações serverless na Netlify).
 * Se a tabela `tentativas_login` ainda não existir no banco ou houver falha transitória,
 * degrada graciosamente para o repositório em memória sem bloquear o login legítimo.
 */
export function criarRepositorioTentativasSupabase(
  fallback = criarRepositorioTentativasMemoria(),
): RepositorioTentativasLogin {
  const lidarErroDb = (erro: { code?: string; message?: string }): void => {
    if (!avisoFallbackEmitido) {
      avisoFallbackEmitido = true;
      console.warn(
        "Fallback para memória na proteção de login (verifique supabase/migration_v3.sql):",
        erro.code ?? "ERRO_DB",
      );
    }
  };

  return {
    async buscar(chave, agoraMs) {
      try {
        const { data, error } = await obterSupabaseAdmin()
          .from("tentativas_login")
          .select("chave, tentativas, janela_inicio, bloqueado_ate")
          .eq("chave", chave)
          .maybeSingle();

        if (error) {
          lidarErroDb(error);
          return await fallback.buscar(chave, agoraMs);
        }
        if (!data) return null;

        return {
          chave: data.chave,
          tentativas: data.tentativas,
          janelaInicioMs: Date.parse(data.janela_inicio),
          bloqueadoAteMs: data.bloqueado_ate ? Date.parse(data.bloqueado_ate) : null,
        };
      } catch {
        return fallback.buscar(chave, agoraMs);
      }
    },

    async salvar(registro, agoraMs) {
      try {
        const { error } = await obterSupabaseAdmin()
          .from("tentativas_login")
          .upsert(
            {
              chave: registro.chave,
              tentativas: registro.tentativas,
              janela_inicio: new Date(registro.janelaInicioMs).toISOString(),
              bloqueado_ate:
                registro.bloqueadoAteMs !== null
                  ? new Date(registro.bloqueadoAteMs).toISOString()
                  : null,
              atualizado_em: new Date(agoraMs).toISOString(),
            },
            { onConflict: "chave" },
          );

        if (error) {
          lidarErroDb(error);
          await fallback.salvar(registro, agoraMs);
        }
      } catch {
        await fallback.salvar(registro, agoraMs);
      }
    },

    async remover(chave) {
      try {
        const { error } = await obterSupabaseAdmin()
          .from("tentativas_login")
          .delete()
          .eq("chave", chave);

        if (error) {
          lidarErroDb(error);
          await fallback.remover(chave);
        }
      } catch {
        await fallback.remover(chave);
      }
    },
  };
}

function criarRepositorioPadrao(janelaMs: number): RepositorioTentativasLogin {
  const memoria = criarRepositorioTentativasMemoria(janelaMs);
  if (process.env["SUPABASE_URL"] && process.env["SUPABASE_SERVICE_ROLE_KEY"]) {
    return criarRepositorioTentativasSupabase(memoria);
  }
  return memoria;
}

export function criarProtecaoLogin(opcoes: OpcoesProtecaoLogin = {}): ProtecaoLogin {
  const agora = opcoes.agora ?? (() => Date.now());
  const maxConta = opcoes.maxTentativasConta ?? MAX_TENTATIVAS_CONTA;
  const maxIp = opcoes.maxTentativasIp ?? MAX_TENTATIVAS_IP;
  const janelaMs = opcoes.janelaMs ?? JANELA_TENTATIVAS_MS;
  const bloqueioMs = opcoes.bloqueioMs ?? DURACAO_BLOQUEIO_MS;
  const repo = opcoes.repositorio ?? criarRepositorioPadrao(janelaMs);

  const lerEstado = async (chave: string, agoraMs: number): Promise<RegistroTentativa | null> => {
    const reg = await repo.buscar(chave, agoraMs);
    if (!reg) return null;
    if (registroExpirado(reg, janelaMs, agoraMs)) {
      await repo.remover(chave);
      return null;
    }
    return reg;
  };

  const incrementar = async (
    chave: string,
    limite: number,
    agoraMs: number,
  ): Promise<{ bloqueadoAgora: boolean; retryAfterSegundos: number; tentativas: number }> => {
    const atual = await lerEstado(chave, agoraMs);
    const dentroDaJanela = atual !== null && agoraMs - atual.janelaInicioMs < janelaMs;
    const tentativas = dentroDaJanela ? atual.tentativas + 1 : 1;
    const janelaInicioMs = dentroDaJanela ? atual.janelaInicioMs : agoraMs;

    const bloqueadoAteAtual = atual?.bloqueadoAteMs ?? null;
    const jaBloqueado = bloqueadoAteAtual !== null && bloqueadoAteAtual > agoraMs;
    const atingiuLimite = tentativas >= limite;
    const bloqueadoAteMs = jaBloqueado
      ? bloqueadoAteAtual
      : atingiuLimite
        ? agoraMs + bloqueioMs
        : null;

    await repo.salvar({ chave, tentativas, janelaInicioMs, bloqueadoAteMs }, agoraMs);

    return {
      bloqueadoAgora: !jaBloqueado && atingiuLimite,
      retryAfterSegundos:
        bloqueadoAteMs !== null ? Math.max(1, Math.ceil((bloqueadoAteMs - agoraMs) / 1000)) : 0,
      tentativas,
    };
  };

  return {
    async verificarBloqueio(email, req) {
      const agoraMs = agora();
      const chaveConta = gerarChaveHash("conta", email.trim().toLowerCase());
      const regConta = await lerEstado(chaveConta, agoraMs);
      if (regConta && regConta.bloqueadoAteMs !== null && regConta.bloqueadoAteMs > agoraMs) {
        return {
          bloqueado: true,
          retryAfterSegundos: Math.max(1, Math.ceil((regConta.bloqueadoAteMs - agoraMs) / 1000)),
          escopo: "conta",
        };
      }

      const ip = extrairIpCliente(req);
      if (ip) {
        const regIp = await lerEstado(gerarChaveHash("ip", ip), agoraMs);
        if (regIp && regIp.bloqueadoAteMs !== null && regIp.bloqueadoAteMs > agoraMs) {
          return {
            bloqueado: true,
            retryAfterSegundos: Math.max(1, Math.ceil((regIp.bloqueadoAteMs - agoraMs) / 1000)),
            escopo: "ip",
          };
        }
      }

      return { bloqueado: false, retryAfterSegundos: 0 };
    },

    async registrarFalha(email, req) {
      const agoraMs = agora();
      const chaveConta = gerarChaveHash("conta", email.trim().toLowerCase());
      const resConta = await incrementar(chaveConta, maxConta, agoraMs);

      const ip = extrairIpCliente(req);
      let resIp = { bloqueadoAgora: false, retryAfterSegundos: 0, tentativas: 0 };
      if (ip) {
        resIp = await incrementar(gerarChaveHash("ip", ip), maxIp, agoraMs);
      }

      return {
        bloqueadoAgora: resConta.bloqueadoAgora || resIp.bloqueadoAgora,
        retryAfterSegundos: Math.max(resConta.retryAfterSegundos, resIp.retryAfterSegundos),
        tentativasRestantesConta: Math.max(0, maxConta - resConta.tentativas),
      };
    },

    async registrarSucesso(email) {
      const chaveConta = gerarChaveHash("conta", email.trim().toLowerCase());
      await repo.remover(chaveConta);
    },
  };
}
