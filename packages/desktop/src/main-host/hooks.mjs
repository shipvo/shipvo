// Module hooks for the Electron main host's child process: `electron` resolves to the main stand-in, the stand-in's own
// TypeScript is stripped here (Node will not strip types inside node_modules), `process.platform` reports the simulated
// OS in the app's own files, and a native addon (.node) stops with a plain error that names the module.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { stripTypeScriptTypes } from "node:module";
import { rewriteProcessPlatform } from "../../vite.mjs";

export const ELECTRON_SPECIFIERS = new Set(["electron", "electron/main", "electron/common"]);
/** What `process.platform` reads in the app's own files. The main stand-in keeps the global current. */
export const PLATFORM_EXPR = "(globalThis.__SHIPVO_PLATFORM__ ?? process.platform)";

/** The package a file belongs to, for a message: `node_modules/better-sqlite3/build/x.node` is "better-sqlite3". */
export function moduleNameOf(file) {
  const parts = String(file).replace(/\\/g, "/").split("/node_modules/");
  if (parts.length > 1) {
    const segs = parts[parts.length - 1].split("/");
    return segs[0].startsWith("@") ? `${segs[0]}/${segs[1]}` : segs[0];
  }
  return path.basename(String(file));
}

export function nativeAddonError(file) {
  const name = moduleNameOf(file);
  const err = new Error(`Cannot load native module "${name}" (${path.basename(String(file))}): it is a native addon (.node) and has no simulator build. Mock it, or load it only when process.env.SHIPVO_DESKTOP is not "1".`);
  err.code = "SHIPVO_NATIVE_ADDON";
  return err;
}

const inside = (root, file) => { const rel = path.relative(root, file); return rel === "" || (!rel.startsWith("..") && !path.isAbsolute(rel)); };

/** @param {{ standinUrl: string, desktopSrc: string }} o  the main stand-in's file url and the folder of this package's `src`. */
export function createHooks({ standinUrl, desktopSrc }) {
  function resolve(specifier, context, nextResolve) {
    if (ELECTRON_SPECIFIERS.has(specifier)) return { url: standinUrl, format: "module", shortCircuit: true };
    if (specifier.endsWith(".node")) {
      let file = specifier;
      if (specifier.startsWith(".") && context?.parentURL?.startsWith("file:")) file = path.resolve(path.dirname(fileURLToPath(context.parentURL)), specifier);
      throw nativeAddonError(file);
    }
    return nextResolve(specifier, context);
  }
  function load(url, context, nextLoad) {
    if (!url.startsWith("file:")) return nextLoad(url, context);
    const file = fileURLToPath(url);
    if (file.endsWith(".node")) throw nativeAddonError(file);
    if (inside(desktopSrc, file)) {
      if (!/\.[cm]?ts$/.test(file)) return nextLoad(url, context);
      return { format: "module", source: stripTypeScriptTypes(fs.readFileSync(file, "utf8")), shortCircuit: true };
    }
    if (/[\\/]node_modules[\\/]/.test(file)) return nextLoad(url, context);
    const finish = (r) => {
      if (!r || !/^(?:module|commonjs)(?:-typescript)?$/.test(r.format ?? "")) return r;
      const source = r.source != null ? String(r.source) : fs.readFileSync(file, "utf8");
      const out = rewriteProcessPlatform(source, PLATFORM_EXPR);
      return out === null ? r : { ...r, source: out };
    };
    const r = nextLoad(url, context);
    return r && typeof r.then === "function" ? r.then(finish) : finish(r);
  }
  return { resolve, load };
}
