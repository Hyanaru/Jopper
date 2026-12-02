import { copyFileSync, mkdirSync, rmSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

const root = path.dirname(fileURLToPath(import.meta.url));
const out = path.join(root, "dist");
rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });

await build({
  entryPoints: [path.join(root, "src/popup.ts"), path.join(root, "src/background.ts")],
  outdir: out,
  bundle: true,
  format: "esm",
  target: "chrome120",
  minify: false,
  logLevel: "info",
});

for (const file of ["manifest.json", "popup.html", "popup.css", "icon.png"]) copyFileSync(path.join(root, "src", file), path.join(out, file));
copyFileSync(path.join(root, "../../packages/autofill/page/copilot.js"), path.join(out, "copilot.js"));
console.log(`Estensione pronta in ${out} — caricala da chrome://extensions (Modalità sviluppatore > Carica estensione non pacchettizzata)`);
