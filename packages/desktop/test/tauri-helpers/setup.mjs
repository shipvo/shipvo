import { registerHooks } from "node:module";
import { pathToFileURL, fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const here = dirname(fileURLToPath(import.meta.url));
const stub = pathToFileURL(join(here, "stub-index.mjs")).href;
let registered = false;

/** Import a file under src/tauri with `../index.ts` replaced by the stub. */
export async function load(name) {
  if (!registered) {
    registered = true;
    registerHooks({
      resolve(specifier, context, next) {
        if (specifier === "../index.ts" && context.parentURL?.includes("/src/tauri/")) {
          return { url: stub, shortCircuit: true };
        }
        return next(specifier, context);
      },
    });
  }
  const url = pathToFileURL(join(here, "..", "..", "src", "tauri", name)).href;
  return import(url);
}
