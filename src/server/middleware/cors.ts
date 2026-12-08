/**
 * DONO: P1 (segurança e CORS).
 * Política restrita de CORS, verificação de Origin (defesa CSRF adicional)
 * e cabeçalhos defensivos em todas as respostas da API.
 */
import { ErroAplicacao } from "./erros.ts";

const METODOS_MUTACAO = new Set(["POST", "PUT", "PATCH", "DELETE"]);

function obterOrigensPermitidas(urlRequisicao: URL): Set<string> {
  const permitidas = new Set<string>([urlRequisicao.origin]);
  const extra = process.env["ALLOWED_ORIGINS"] ?? "";
  for (const item of extra.split(",")) {
    const limpa = item.trim();
    if (limpa.length > 0) permitidas.add(limpa);
  }
  return permitidas;
}

export function validarOrigemRequisicao(req: Request, url: URL): string | null {
  const origin = req.headers.get("origin");
  if (!origin) return null;

  const permitidas = obterOrigensPermitidas(url);
  if (!permitidas.has(origin)) {
    if (METODOS_MUTACAO.has(req.method) || req.method === "OPTIONS") {
      throw new ErroAplicacao(403, "ORIGEM_NAO_PERMITIDA", "Origem da requisição não autorizada.");
    }
    return null;
  }
  return origin;
}

export function aplicarCabecalhosSeguranca(
  res: Response,
  origemAutorizada: string | null,
): Response {
  const headers = new Headers(res.headers);
  headers.set("X-Content-Type-Options", "nosniff");
  headers.set("X-Frame-Options", "DENY");
  headers.set("Referrer-Policy", "strict-origin-when-cross-origin");
  headers.set("Cache-Control", "no-store");
  headers.set("Pragma", "no-cache");

  if (origemAutorizada) {
    headers.set("Access-Control-Allow-Origin", origemAutorizada);
    headers.set("Access-Control-Allow-Credentials", "true");
    headers.set("Vary", "Origin");
  }

  return new Response(res.body, {
    status: res.status,
    statusText: res.statusText,
    headers,
  });
}

export function responderPreflight(req: Request, url: URL): Response {
  const origemAutorizada = validarOrigemRequisicao(req, url);
  const headers = new Headers({
    "Access-Control-Allow-Methods": "GET, POST, PUT, PATCH, DELETE, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
    "Access-Control-Max-Age": "600",
  });
  return aplicarCabecalhosSeguranca(new Response(null, { status: 204, headers }), origemAutorizada);
}
