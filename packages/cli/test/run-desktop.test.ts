import { describe, it, expect, vi } from "vitest";
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { run } from "../src/run";
import { loadStripTypes, startDesktopServer } from "../src/run-desktop-server";
import {
  parseDesktopArgs, isDesktopRun, runDesktop, resolveMainFile, describeDesktopBuildFailure, buildDesktop, createMainRunner,
  stopMainHandle, isMainSource, importStripped, loadMainHost, RUN_DESKTOP_USAGE, DEFAULT_DESKTOP_BUILD,
} from "../src/run-desktop";

const tmp = (p = "run-desktop-") => mkdtempSync(join(tmpdir(), p));

describe("parseDesktopArgs", () => {
  it("reads the OS and every option", () => {
    expect(parseDesktopArgs(["windows"])).toEqual({ os: "windows", open: true, port: undefined, dir: undefined, build: undefined, main: undefined, noMain: false });
    expect(parseDesktopArgs(["mac", "--no-open", "--port", "5000", "--dir", "out", "--main", "electron/main.js"])).toEqual({ os: "mac", open: false, port: 5000, dir: "out", build: undefined, main: "electron/main.js", noMain: false });
    expect(parseDesktopArgs(["--build", "npm run build:web", "linux", "--no-main"])).toMatchObject({ os: "linux", build: "npm run build:web", noMain: true });
    expect(parseDesktopArgs(["linux", "--port", "0"]).port).toBe(0);
  });
  it("rejects bad input with a plain message", () => {
    expect(() => parseDesktopArgs([])).toThrow(/Try: shipvo run windows/);
    expect(() => parseDesktopArgs(["windows", "mac"])).toThrow(/one desktop/);
    expect(() => parseDesktopArgs(["windows", "--port", "abc"])).toThrow(/--port/);
    expect(() => parseDesktopArgs(["windows", "--port", "70000"])).toThrow(/--port/);
    expect(() => parseDesktopArgs(["windows", "--port"])).toThrow(/--port/);
    expect(() => parseDesktopArgs(["windows", "--dir"])).toThrow(/--dir needs/);
    expect(() => parseDesktopArgs(["windows", "--build", "--no-open"])).toThrow(/--build needs/);
    expect(() => parseDesktopArgs(["windows", "--main"])).toThrow(/--main needs/);
    expect(() => parseDesktopArgs(["windows", "--bogus"])).toThrow(/Unknown argument "--bogus"/);
    expect(() => parseDesktopArgs(["windows", "--dir", "a", "--build", "b"])).toThrow(/cannot be combined/);
    expect(() => parseDesktopArgs(["windows", "--main", "m.js", "--no-main"])).toThrow(/contradict/);
  });
  it("builds with the contract's default command", () => {
    expect(DEFAULT_DESKTOP_BUILD).toBe("npx vite build --outDir .shipvo/desktop-dist --base ./");
  });
});

describe("dispatch", () => {
  it("sends windows, mac and linux to the desktop and leaves android and ios to the phone", () => {
    for (const os of ["windows", "mac", "linux"]) expect(isDesktopRun([os, "--no-open"])).toBe(true);
    expect(isDesktopRun(["--no-open", "mac"])).toBe(true);
    for (const p of ["android", "ios"]) expect(isDesktopRun([p, "--no-open"])).toBe(false);
    expect(isDesktopRun(["--main", "windows"])).toBe(false); // a flag's value, not a desktop
    expect(isDesktopRun([])).toBe(false);
  });
  it("cli.ts routes through isDesktopRun and keeps the phone call", () => {
    const src = readFileSync(join(__dirname, "../src/cli.ts"), "utf8");
    expect(src).toMatch(/case "run": process\.exitCode = isDesktopRun\(rest\) \? await runDesktop\(rest\) : await run\(rest\)/);
  });
  it("a phone name is not a desktop", () => {
    expect(() => parseDesktopArgs(["ios"])).toThrow(/Unknown argument "ios"/);
  });
  it("prints desktop usage for --help and exits 0", async () => {
    const out: string[] = [];
    const spy = vi.spyOn(console, "log").mockImplementation((...a) => { out.push(a.join(" ")); });
    try { expect(await runDesktop(["windows", "--help"])).toBe(0); } finally { spy.mockRestore(); }
    expect(out.join("\n")).toBe(RUN_DESKTOP_USAGE);
    expect(RUN_DESKTOP_USAGE).toMatch(/Windows, macOS or Linux/);
    for (const f of ["--no-open", "--port", "--dir", "--build", "--main", "--no-main"]) expect(RUN_DESKTOP_USAGE).toContain(f);
  });
  it("exits 2 on bad arguments without starting anything", async () => {
    const err = vi.spyOn(console, "error").mockImplementation(() => {});
    try { expect(await runDesktop(["windows", "--port", "x"])).toBe(2); } finally { err.mockRestore(); }
  });
  it("the phone's own usage is unchanged", async () => {
    const out: string[] = [];
    const spy = vi.spyOn(console, "log").mockImplementation((...a) => { out.push(a.join(" ")); });
    try { expect(await run(["--help"])).toBe(0); } finally { spy.mockRestore(); }
    expect(out.join("\n")).toMatch(/Usage: shipvo run android\|ios/);
  });
});

describe("resolveMainFile", () => {
  const project = (pkg: object, files: string[] = ["electron/main.js"]) => {
    const d = tmp();
    writeFileSync(join(d, "package.json"), JSON.stringify(pkg));
    for (const f of files) { mkdirSync(join(d, f, ".."), { recursive: true }); writeFileSync(join(d, f), "// main"); }
    return d;
  };
  it("uses package.json main when electron is a dependency", () => {
    const d = project({ main: "electron/main.js", devDependencies: { electron: "^30" } });
    expect(resolveMainFile(d, {})).toBe(join(d, "electron", "main.js"));
  });
  it("uses nothing when electron is not a dependency, or main is missing", () => {
    expect(resolveMainFile(project({ main: "electron/main.js" }), {})).toBeUndefined();
    expect(resolveMainFile(project({ main: "nope.js", dependencies: { electron: "1" } }), {})).toBeUndefined();
    expect(resolveMainFile(tmp(), {})).toBeUndefined();
  });
  it("--main wins, --no-main disables, and a missing --main file is an error", () => {
    const d = project({ main: "electron/main.js", dependencies: { electron: "1" } }, ["electron/main.js", "other.js"]);
    expect(resolveMainFile(d, { main: "other.js" })).toBe(join(d, "other.js"));
    expect(resolveMainFile(d, { noMain: true })).toBeUndefined();
    expect(() => resolveMainFile(d, { main: "missing.js" })).toThrow(/no such file/);
  });
  it("tells the main process's files from the rest", () => {
    const m = join(tmp(), "electron", "main.js");
    expect(isMainSource(m, m)).toBe(true);
    expect(isMainSource(m, join(m, "..", "ipc.ts"))).toBe(true);
    expect(isMainSource(m, join(m, "..", "notes.md"))).toBe(false);
    expect(isMainSource(m, join(m, "..", "..", "src", "App.tsx"))).toBe(false);
  });
});

describe("describeDesktopBuildFailure", () => {
  it("names the cause in plain words", () => {
    expect(describeDesktopBuildFailure("'vite' is not recognized as an internal or external command")).toMatch(/Vite and it is not installed/);
    expect(describeDesktopBuildFailure("sh: 1: vite: not found")).toMatch(/npm i -D vite/);
    expect(describeDesktopBuildFailure('Could not resolve "keytar" from "src/main.ts"')).toMatch(/keytar fails to resolve \(from src\/main\.ts\)/);
    expect(describeDesktopBuildFailure("Failed to resolve import \"./nope\" from \"src/App.tsx\". Does the file exist?")).toMatch(/\.\/nope fails to resolve \(from src\/App\.tsx\)/);
    expect(describeDesktopBuildFailure('Invalid semver version "22.x" does not match "v18.0.0" for "runtime"')).toMatch(/needs Node 22\.x and this machine runs Node 18\.0\.0/);
    expect(describeDesktopBuildFailure("something odd\nlast line")).toMatch(/last line/);
  });
});

describe("buildDesktop", () => {
  const script = (root: string, body: string) => { writeFileSync(join(root, "build.cjs"), body); return `node build.cjs`; };
  it("runs the command with SHIPVO_DESKTOP=1 and leaves the build in .shipvo/desktop-dist", async () => {
    const root = tmp();
    const cmd = script(root, `const fs=require("fs");fs.mkdirSync(".shipvo/desktop-dist",{recursive:true});fs.writeFileSync(".shipvo/desktop-dist/index.html","flag="+process.env.SHIPVO_DESKTOP)`);
    await buildDesktop(root, cmd, false);
    expect(readFileSync(join(root, ".shipvo/desktop-dist/index.html"), "utf8")).toBe("flag=1");
  });
  it("fails with a plain message and keeps the last good build", async () => {
    const root = tmp();
    const dist = join(root, ".shipvo", "desktop-dist");
    mkdirSync(dist, { recursive: true }); writeFileSync(join(dist, "index.html"), "good");
    const cmd = script(root, `require("fs").rmSync(".shipvo/desktop-dist",{recursive:true});console.error('Could not resolve "left-pad" from "src/a.ts"');process.exit(1)`);
    await expect(buildDesktop(root, cmd, false)).rejects.toThrow(/left-pad fails to resolve/);
    expect(readFileSync(join(dist, "index.html"), "utf8")).toBe("good");
    expect(existsSync(join(root, ".shipvo", "desktop-prev"))).toBe(false);
  });
  it("fails when the command succeeds but writes no index.html", async () => {
    const root = tmp();
    await expect(buildDesktop(root, script(root, "// nothing"), false)).rejects.toThrow(/does not exist/);
  });
});

describe("main process runner", () => {
  it("stops what startMainHost returned, whatever its shape", async () => {
    const calls: string[] = [];
    await stopMainHandle(() => { calls.push("fn"); });
    await stopMainHandle({ stop: () => { calls.push("stop"); } });
    await stopMainHandle({ close: () => { calls.push("close"); } });
    await stopMainHandle({ kill: () => { calls.push("kill"); } });
    await stopMainHandle(Promise.resolve({ stop: () => { calls.push("async"); } }));
    await stopMainHandle(undefined);
    expect(calls).toEqual(["fn", "stop", "close", "kill", "async"]);
  });
  it("restarts by stopping the old host before starting the new one", async () => {
    const events: string[] = []; let n = 0;
    const r = createMainRunner({ start: () => { const id = ++n; events.push("start" + id); return { stop: async () => { events.push("stop" + id); } }; } });
    await r.start(); await r.restart(); await r.stop();
    expect(events).toEqual(["start1", "stop1", "start2", "stop2"]);
    expect(r.isRunning()).toBe(false);
  });
  it("reports a main host that fails to start and carries on", async () => {
    const lines: string[] = [];
    const r = createMainRunner({ start: () => { throw new Error("boom"); }, log: (l) => lines.push(l) });
    await r.start();
    expect(lines.join("\n")).toMatch(/main process did not start: boom/);
    expect(r.isRunning()).toBe(false);
  });
});

describe("loading @shipvo/desktop's main host", () => {
  it("imports a .ts file with its types removed, keeping sibling imports and import.meta.url pointed at the original folder", async () => {
    const strip = await loadStripTypes();
    const dir = tmp("run-desktop-mh-");
    writeFileSync(join(dir, "sibling.mjs"), "export const SIBLING = 'sib';\n");
    writeFileSync(join(dir, "index.ts"), [
      'import { SIBLING } from "./sibling.mjs";',
      'import type { Thing } from "../types.ts";',
      "export const here = import.meta.url;",
      "export function startMainHost(o: { main: string }): { pid: number | undefined } { return { pid: o.main.length }; }",
      "export const sib: string = SIBLING;",
      "const t: Thing | undefined = undefined; void t;",
    ].join("\n"));
    const tmpRoot = tmp("run-desktop-mh-tmp-");
    const mod = (await importStripped(join(dir, "index.ts"), (c) => strip!(c, "index.ts"), tmpRoot)) as { here: string; sib: string; startMainHost: (o: { main: string }) => { pid: number } };
    expect(mod.sib).toBe("sib");
    expect(mod.here).toBe(pathToFileURL(join(dir, "index.ts")).href);
    expect(mod.here.endsWith("index.ts")).toBe(true);
    expect(mod.startMainHost({ main: "abc" }).pid).toBe(3);
    expect(readdirSync(tmpRoot)).toEqual([]); // the temporary copy is removed
  });
  it("reports why it cannot load, and carries on", async () => {
    const strip = await loadStripTypes();
    const pkg = join(tmp("run-desktop-mh-"), "package.json");
    expect(await loadMainHost(pkg, (c) => strip!(c, "x"))).toEqual({ error: expect.stringMatching(/no main-process host/) });
    mkdirSync(join(pkg, "..", "src", "main-host"), { recursive: true });
    writeFileSync(join(pkg, "..", "src", "main-host", "index.ts"), "export const nothing: number = 1;\n");
    expect(await loadMainHost(pkg, (c) => strip!(c, "x"))).toEqual({ error: expect.stringMatching(/no startMainHost/) });
    writeFileSync(join(pkg, "..", "src", "main-host", "index.ts"), "throw new Error('kaput');\n");
    expect(await loadMainHost(pkg, (c) => strip!(c, "x"))).toEqual({ error: expect.stringMatching(/kaput/) });
  });
  const real = join(__dirname, "../../desktop/package.json");
  it.skipIf(!existsSync(join(__dirname, "../../desktop/src/main-host/index.ts")))("loads the real main host, starts it on a main file and it joins the relay as main", async () => {
    const strip = await loadStripTypes();
    const loaded = await loadMainHost(real, (c) => strip!(c, "index.ts"));
    expect("mod" in loaded, JSON.stringify(loaded)).toBe(true);
    const mod = (loaded as { mod: import("../src/run-desktop").MainHostModule }).mod;
    expect(mod.mainPageScript({ token: "T", expectMain: true })).toContain("__SHIPVO_DESKTOP_MAIN__");
    const project = tmp("run-desktop-proj-");
    mkdirSync(join(project, "build"));
    writeFileSync(join(project, "build", "index.html"), "<html><head></head><body>x</body></html>");
    writeFileSync(join(project, "main.js"), "console.log('main up'); setInterval(() => {}, 1000);\n");
    const s = await startDesktopServer({ dir: join(project, "build"), os: "mac", name: "Real", projectDir: project, frameFile: join(__dirname, "../../sim/desktop-frame.mjs"), desktopSrc: join(__dirname, "../../desktop/src"), stripTypes: strip!, mainScript: (token) => mod.mainPageScript({ token, expectMain: true }) });
    const lines: string[] = [];
    const h = mod.startMainHost({ main: "main.js", projectDir: project, port: s.port, token: s.mainToken, os: "mac", onOutput: (l) => lines.push(l) });
    try {
      for (let i = 0; i < 100 && !s.connected().main.includes("main"); i++) await new Promise((r) => setTimeout(r, 100));
      expect(s.connected().main).toContain("main");
      const html = await (await fetch(`http://127.0.0.1:${s.port}/`)).text();
      expect(html).toContain("__SHIPVO_DESKTOP_MAIN__");
      expect(html).not.toContain("host.windows.create");
    } finally { await h.stop(); await s.close(); }
  }, 30000);
});
