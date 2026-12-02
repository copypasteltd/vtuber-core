import { readdir } from "node:fs/promises";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { execFileSync } from "node:child_process";
const root = dirname(fileURLToPath(import.meta.url));
let files = [];
for (const dir of [".", "web", "desktop", "tests"])
  for (const f of await readdir(resolve(root, dir)))
    if (/\.(mjs|cjs)$/.test(f)) files.push(resolve(root, dir, f));
for (const file of files)
  execFileSync(process.execPath, ["--check", file], { stdio: "pipe" });
console.log(JSON.stringify({ syntaxFiles: files.length, status: "passed" }));
