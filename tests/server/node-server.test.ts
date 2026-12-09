import type { AddressInfo } from "node:net";
import { afterEach, describe, expect, it } from "vitest";
import { saude } from "../../src/server/handlers/saude.ts";
import { criarCookieSessao } from "../../src/server/middleware/auth.ts";
import { criarServidorNode } from "../../src/server/node-server.ts";
import { json } from "../../src/server/respostas.ts";
import { criarRoteador } from "../../src/server/router.ts";

describe("servidor Node para Render (src/server/node-server.ts)", () => {
  let servidor: ReturnType<typeof criarServidorNode> | null = null;

  afterEach(async () => {
    if (!servidor) return;
    const s = servidor;
    servidor = null;
    await new Promise<void>((resolve, reject) => {
      s.close((err) => {
        if (err) reject(err);
        else resolve();
      });
    });
  });

  async function iniciarTeste() {
    const rotear = criarRoteador([
      { metodo: "GET", caminho: "/api/saude", handler: saude },
      {
        metodo: "POST",
        caminho: "/api/eco",
        handler: async ({ req, url }) => {
          const corpo = (await req.json()) as Record<string, unknown>;
          const headers = new Headers();
          headers.append("Set-Cookie", criarCookieSessao("token-teste", req));
          headers.append("Set-Cookie", "hemovida_aux=1; Path=/");
          return json({ origin: url.origin, corpo }, 200, headers);
        },
      },
    ]);

    servidor = criarServidorNode({ rotear });
    await new Promise<void>((resolve) => {
      servidor?.listen(0, "127.0.0.1", () => {
        resolve();
      });
    });
    const addr = servidor.address() as AddressInfo;
    return `http://127.0.0.1:${String(addr.port)}`;
  }

  it("responde /api/saude com JSON e cabeçalhos defensivos", async () => {
    const base = await iniciarTeste();
    const res = await fetch(`${base}/api/saude`);
    expect(res.status).toBe(200);
    expect(res.headers.get("x-content-type-options")).toBe("nosniff");
    expect(res.headers.get("x-frame-options")).toBe("DENY");
    const dados = (await res.json()) as { status: string };
    expect(dados.status).toBe("ok");
  });

  it("respeita proxy HTTPS da Render (x-forwarded-proto/host) na checagem de Origin e cookies Secure", async () => {
    const base = await iniciarTeste();
    const res = await fetch(`${base}/api/eco`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-forwarded-proto": "https",
        "x-forwarded-host": "hemovida.onrender.com",
        origin: "https://hemovida.onrender.com",
      },
      body: JSON.stringify({ ok: true }),
    });

    expect(res.status).toBe(200);
    const dados = (await res.json()) as { origin: string; corpo: { ok: boolean } };
    expect(dados.origin).toBe("https://hemovida.onrender.com");
    expect(dados.corpo.ok).toBe(true);

    const cookies = res.headers.getSetCookie();
    expect(cookies).toHaveLength(2);
    expect(cookies[0]).toMatch(/^hemovida_session=v1\.\d+\.[\w-]+\.token-teste;/);
    expect(cookies[0]).toContain("Secure");
    expect(cookies[0]).toContain("HttpOnly");
  });

  it("serve arquivos estáticos de public/ com CSP e bloqueia path traversal", async () => {
    const base = await iniciarTeste();

    const home = await fetch(`${base}/`);
    expect(home.status).toBe(200);
    expect(home.headers.get("content-type")).toContain("text/html");
    expect(home.headers.get("content-security-policy")).toContain("default-src 'self'");
    expect(home.headers.get("x-frame-options")).toBe("DENY");
    const html = await home.text();
    expect(html).toContain("Hemovida");

    const traversal = await fetch(`${base}/..%2Fpackage.json`);
    expect(traversal.status).toBe(400);
  });
});
