import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { createReferenceCvTemplate } from "../src/docx-builders";

const out = process.argv[2];
if (!out) throw new Error("path required");
mkdirSync(path.dirname(out), { recursive: true });
writeFileSync(out, await createReferenceCvTemplate());
console.log(out);
