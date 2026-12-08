// Empacota o servidor Node.js (src/server/node-server.ts) em dist/server.mjs para deploy na Render.
// Não gera arquivos em netlify/functions/ para manter 100% de compatibilidade com a Netlify.
import { build } from "esbuild";

await build({
  entryPoints: ["src/server/node-server.ts"],
  outfile: "dist/server.mjs",
  bundle: true,
  platform: "node",
  format: "esm",
  target: "node20",
  packages: "external",
  sourcemap: true,
  logLevel: "info",
});
