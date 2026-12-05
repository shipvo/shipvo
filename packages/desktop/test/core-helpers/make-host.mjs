import { makeDom } from "./fake-dom.mjs";
import { createDesktopHost } from "../../src/host/index.ts";

/** A host on a fake page. `os` defaults to windows. */
export function makeHost(opts = {}) {
  const dom = makeDom(opts);
  const host = createDesktopHost({ root: dom.root, os: opts.os ?? "windows", dark: opts.dark, app: opts.app ?? "Notes", chrome: opts.chrome, appUrl: opts.appUrl });
  return { ...dom, host };
}
export const flush = () => new Promise((r) => setImmediate(r));
