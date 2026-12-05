import type { Context } from "@netlify/functions";

export const config = {
  path: "/api/*",
};

export default async (request: Request, _context: Context): Promise<Response> => {
  const url = new URL(request.url);

  if (request.method === "GET" && (url.pathname === "/api/saude" || url.pathname === "/api/saude/")) {
    return new Response(
      JSON.stringify({
        status: "ok",
        service: "hemovida-api",
        timestamp: new Date().toISOString(),
      }),
      {
        status: 200,
        headers: { "Content-Type": "application/json; charset=utf-8" },
      }
    );
  }

  return new Response(
    JSON.stringify({ erro: "Rota não encontrada", codigo: "NOT_FOUND" }),
    { status: 404, headers: { "Content-Type": "application/json" } }
  );
};
