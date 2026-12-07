// Empacota src/web em public/js com esbuild (ferramenta de build, não framework).
// Funciona igual no Windows e no Linux. Use --watch para recompilar ao salvar.
import { build, context } from "esbuild";

const watch = process.argv.includes("--watch");

/** @type {import("esbuild").BuildOptions} */
const pagesOptions = {
  entryPoints: {
    main: "src/web/main.ts",
    login: "src/web/login.ts",
    privacidade: "src/web/privacidade.ts",
  },
  outdir: "public/js",
  bundle: true,
  format: "esm",
  target: "es2022",
  sourcemap: true,
  minify: !watch,
  logLevel: "info",
};

/** @type {import("esbuild").BuildOptions} */
const themeInitOptions = {
  entryPoints: ["src/web/theme-init.ts"],
  outfile: "public/js/theme-init.js",
  bundle: true,
  format: "iife",
  target: "es2022",
  sourcemap: false,
  minify: !watch,
  logLevel: "info",
};

if (watch) {
  const [pagesCtx, themeCtx] = await Promise.all([
    context(pagesOptions),
    context(themeInitOptions),
  ]);
  await Promise.all([pagesCtx.watch(), themeCtx.watch()]);
  console.log("Observando src/web ... (Ctrl+C para sair)");
} else {
  await Promise.all([build(pagesOptions), build(themeInitOptions)]);
}
