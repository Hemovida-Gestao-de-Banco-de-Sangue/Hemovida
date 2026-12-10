/**
 * Adaptador HTTP nativo em Node.js para deploy na Render (sem frameworks).
 * Serve os arquivos estáticos de public/ com os mesmos cabeçalhos defensivos do netlify.toml
 * e encaminha todas as rotas /api/* para o roteador padrão da aplicação.
 */
import { readFile, stat } from "node:fs/promises";
import {
  createServer,
  type IncomingHttpHeaders,
  type IncomingMessage,
  type Server,
  type ServerResponse,
} from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { criarRoteador } from "./router.ts";
import { rotas } from "./rotas.ts";

const LIMITE_CORPO_BYTES = 1_048_576; // 1 MiB

const MIME_POR_EXTENSAO: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".mjs": "application/javascript; charset=utf-8",
  ".map": "application/json; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".ico": "image/x-icon",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
  ".txt": "text/plain; charset=utf-8",
};

const CABECALHOS_SEGURANCA_ESTATICOS: Readonly<Record<string, string>> = {
  "X-Content-Type-Options": "nosniff",
  "X-Frame-Options": "DENY",
  "Referrer-Policy": "strict-origin-when-cross-origin",
  "Strict-Transport-Security": "max-age=63072000; includeSubDomains; preload",
  "Permissions-Policy": "geolocation=(), microphone=(), camera=()",
  "Content-Security-Policy":
    "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; font-src 'self'; connect-src 'self'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'",
};

export interface OpcoesServidorNode {
  diretorioPublico?: string;
  rotear?: (req: Request) => Promise<Response>;
}

function primeiroValorCabecalho(valor: string | string[] | undefined): string {
  const bruto = Array.isArray(valor) ? (valor[0] ?? "") : (valor ?? "");
  return bruto.split(",")[0]?.trim() ?? "";
}

function construirUrlRequisicao(req: IncomingMessage): URL {
  const protoHeader = primeiroValorCabecalho(req.headers["x-forwarded-proto"]).toLowerCase();
  const proto = protoHeader === "https" || protoHeader === "http" ? protoHeader : "http";
  const host =
    primeiroValorCabecalho(req.headers["x-forwarded-host"]) ||
    primeiroValorCabecalho(req.headers.host) ||
    "localhost";
  const caminho = req.url ?? "/";
  return new URL(caminho, `${proto}://${host}`);
}

function converterHeaders(entrada: IncomingHttpHeaders): Headers {
  const headers = new Headers();
  for (const [chave, valor] of Object.entries(entrada)) {
    if (valor === undefined) continue;
    if (Array.isArray(valor)) {
      for (const item of valor) {
        headers.append(chave, item);
      }
    } else {
      headers.set(chave, valor);
    }
  }
  return headers;
}

async function lerCorpoRequisicao(req: IncomingMessage): Promise<Buffer> {
  const chunks: Buffer[] = [];
  let total = 0;

  for await (const chunk of req) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk as string);
    total += buf.length;
    if (total > LIMITE_CORPO_BYTES) {
      throw new Error("CORPO_EXCEDE_LIMITE");
    }
    chunks.push(buf);
  }
  return Buffer.concat(chunks);
}

async function responderApi(
  req: IncomingMessage,
  res: ServerResponse,
  url: URL,
  rotear: (r: Request) => Promise<Response>,
): Promise<void> {
  const metodo = (req.method ?? "GET").toUpperCase();
  let corpo: Uint8Array<ArrayBuffer> | undefined;

  if (metodo !== "GET" && metodo !== "HEAD") {
    try {
      const buf = await lerCorpoRequisicao(req);
      if (buf.length > 0) {
        corpo = new Uint8Array(buf);
      }
    } catch (erro) {
      if (erro instanceof Error && erro.message === "CORPO_EXCEDE_LIMITE") {
        res.writeHead(413, {
          "Content-Type": "application/json; charset=utf-8",
          "X-Content-Type-Options": "nosniff",
        });
        res.end(
          JSON.stringify({
            erro: {
              codigo: "PAYLOAD_MUITO_GRANDE",
              mensagem: "Corpo da requisição excede o limite.",
            },
          }),
        );
        return;
      }
      throw erro;
    }
  }

  const headers = converterHeaders(req.headers);
  if (!headers.has("x-forwarded-for") && req.socket.remoteAddress) {
    headers.set("x-forwarded-for", req.socket.remoteAddress);
  }

  const init: RequestInit = {
    method: metodo,
    headers,
  };
  if (corpo !== undefined) {
    init.body = new Blob([corpo]);
  }

  const webReq = new Request(url, init);
  const webRes = await rotear(webReq);

  res.statusCode = webRes.status;
  for (const [chave, valor] of webRes.headers.entries()) {
    if (chave.toLowerCase() === "set-cookie") continue;
    res.setHeader(chave, valor);
  }

  const cookies = webRes.headers.getSetCookie();
  if (cookies.length > 0) {
    res.setHeader("Set-Cookie", cookies);
  }

  if (metodo === "HEAD") {
    res.end();
    return;
  }

  const dados = Buffer.from(await webRes.arrayBuffer());
  res.end(dados);
}

function resolverCaminhoEstatico(diretorioPublico: string, pathname: string): string | null {
  let decodificado: string;
  try {
    decodificado = decodeURIComponent(pathname);
  } catch {
    return null;
  }

  if (decodificado.includes("\0")) return null;

  const relativo = decodificado === "/" ? "/index.html" : decodificado;
  const raiz = path.resolve(diretorioPublico);
  const resolvido = path.resolve(raiz, `.${relativo}`);

  if (resolvido !== raiz && !resolvido.startsWith(`${raiz}${path.sep}`)) {
    return null;
  }
  return resolvido;
}

async function responderEstatico(
  req: IncomingMessage,
  res: ServerResponse,
  url: URL,
  diretorioPublico: string,
): Promise<void> {
  const metodo = (req.method ?? "GET").toUpperCase();
  if (metodo !== "GET" && metodo !== "HEAD") {
    res.writeHead(405, {
      ...CABECALHOS_SEGURANCA_ESTATICOS,
      "Content-Type": "text/plain; charset=utf-8",
      Allow: "GET, HEAD",
    });
    res.end("Método não permitido.");
    return;
  }

  const caminhoArquivo = resolverCaminhoEstatico(diretorioPublico, url.pathname);
  if (!caminhoArquivo) {
    res.writeHead(400, {
      ...CABECALHOS_SEGURANCA_ESTATICOS,
      "Content-Type": "text/plain; charset=utf-8",
    });
    res.end("Caminho inválido.");
    return;
  }

  try {
    const info = await stat(caminhoArquivo);
    if (!info.isFile()) {
      res.writeHead(404, {
        ...CABECALHOS_SEGURANCA_ESTATICOS,
        "Content-Type": "text/plain; charset=utf-8",
      });
      res.end("Recurso não encontrado.");
      return;
    }

    const ext = path.extname(caminhoArquivo).toLowerCase();
    const contentType = MIME_POR_EXTENSAO[ext] ?? "application/octet-stream";
    const cacheControl = url.pathname.startsWith("/fonts/")
      ? "public, max-age=31536000, immutable"
      : ext === ".html"
        ? "no-cache"
        : "public, max-age=300";

    const conteudo = await readFile(caminhoArquivo);
    res.writeHead(200, {
      ...CABECALHOS_SEGURANCA_ESTATICOS,
      "Content-Type": contentType,
      "Content-Length": String(conteudo.byteLength),
      "Cache-Control": cacheControl,
    });

    if (metodo === "HEAD") {
      res.end();
      return;
    }
    res.end(conteudo);
  } catch {
    res.writeHead(404, {
      ...CABECALHOS_SEGURANCA_ESTATICOS,
      "Content-Type": "text/plain; charset=utf-8",
    });
    res.end("Recurso não encontrado.");
  }
}

export function criarServidorNode(opcoes: OpcoesServidorNode = {}): Server {
  const diretorioPublico = opcoes.diretorioPublico ?? path.resolve(process.cwd(), "public");
  const rotear = opcoes.rotear ?? criarRoteador(rotas);

  return createServer((req, res) => {
    void (async () => {
      try {
        const url = construirUrlRequisicao(req);
        if (url.pathname === "/api" || url.pathname.startsWith("/api/")) {
          await responderApi(req, res, url, rotear);
        } else {
          await responderEstatico(req, res, url, diretorioPublico);
        }
      } catch (erro) {
        console.error(
          "Erro inesperado no servidor HTTP:",
          erro instanceof Error ? erro.name : "desconhecido",
        );
        if (!res.headersSent) {
          res.writeHead(500, {
            "Content-Type": "application/json; charset=utf-8",
            "X-Content-Type-Options": "nosniff",
          });
        }
        if (!res.writableEnded) {
          res.end(
            JSON.stringify({
              erro: { codigo: "erro_interno", mensagem: "Não foi possível concluir a operação." },
            }),
          );
        }
      }
    })();
  });
}

function ehExecucaoDireta(): boolean {
  const argv1 = process.argv[1];
  if (!argv1) return false;
  return path.resolve(argv1) === path.resolve(fileURLToPath(import.meta.url));
}

if (ehExecucaoDireta()) {
  const host = process.env["HOST"] ?? "0.0.0.0";
  const portaEnv = Number(process.env["PORT"]);
  const porta = Number.isInteger(portaEnv) && portaEnv > 0 ? portaEnv : 3000;
  const servidor = criarServidorNode();

  servidor.listen(porta, host, () => {
    console.log(`Hemovida ativo em http://${host}:${String(porta)}`);
  });

  const encerrar = () => {
    servidor.close(() => {
      process.exit(0);
    });
  };
  process.on("SIGTERM", encerrar);
  process.on("SIGINT", encerrar);
}
