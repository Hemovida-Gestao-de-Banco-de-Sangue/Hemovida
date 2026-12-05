// Empacota src/web em public/js com esbuild (ferramenta de build, não framework).
// Funciona igual no Windows e no Linux. Use --watch para recompilar ao salvar.
import { build, context } from "esbuild";

const watch = process.argv.includes("--watch");

/** @type {import("esbuild").BuildOptions} */
const options = {
  entryPoints: {
    main: "src/web/main.ts",
    login: "src/web/login.ts",
  },
  outdir: "public/js",
  bundle: true,
  format: "esm",
  target: "es2022",
  sourcemap: true,
  minify: !watch,
  logLevel: "info",
};

if (watch) {
  const ctx = await context(options);
  await ctx.watch();
  console.log("Observando src/web ... (Ctrl+C para sair)");
} else {
  await build(options);
}
