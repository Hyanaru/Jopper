import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { createDefaultCvTemplate } from "../src/docx-builders";

const out = path.resolve(process.argv[2] ?? "templates/cv-template-default.docx");
mkdirSync(path.dirname(out), { recursive: true });
writeFileSync(out, await createDefaultCvTemplate());
console.log(`Template scritto in ${out}`);
