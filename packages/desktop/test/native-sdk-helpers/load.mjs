// Helpers for the Native SDK stand-in tests: load a core's TypeScript source as a module, with `@native-sdk/core`
// pointed at the simulator's core-shim.ts (what the Vite plugin's alias does in a real run).
import { stripTypeScriptTypes } from "node:module";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
export const SRC = join(here, "..", "..", "src", "native-sdk");
const shim = pathToFileURL(join(SRC, "core-shim.ts")).href;
let dir = null;
let n = 0;

export async function loadCore(source) {
  dir ??= mkdtempSync(join(tmpdir(), "shipvo-nsdk-"));
  const js = stripTypeScriptTypes(source.replace(/from\s+"@native-sdk\/core(?:\/text|\/events)?"/g, `from "${shim}"`));
  const file = join(dir, `core-${n++}.mjs`);
  writeFileSync(file, js);
  return import(pathToFileURL(file).href);
}

export const flush = async () => { for (let i = 0; i < 6; i++) await Promise.resolve(); };
