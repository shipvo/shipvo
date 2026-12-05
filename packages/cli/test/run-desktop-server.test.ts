import { describe, it, expect, afterEach } from "vitest";
import { request } from "node:http";
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { desktopFramePage, startDesktopServer, safeJoin, modulePathOf, loadStripTypes, locateDesktopPackages, type DesktopServer, type StripTypes } from "../src/run-desktop-server";

const tmp = () => mkdtempSync(join(tmpdir(), "run-desktop-srv-"));
const identity: StripTypes = (src) => src.replace(/: number/g, "");

/** A project with a build, a fake @shipvo/desktop src folder, a fake frame module and a secret outside all of them. */
function fixture() {
  const base = tmp();
  const dir = join(base, "build"); mkdirSync(join(dir, "assets"), { recursive: true });
  writeFileSync(join(dir, "index.html"), "<!doctype html><html><head><title>t</title></head><body>app</body></html>");
  writeFileSync(join(dir, "assets", "a.js"), "console.log(1)");
  const src = join(base, "desktop-src"); mkdirSync(join(src, "host"), { recursive: true });
  writeFileSync(join(src, "host", "index.ts"), "export const answer: number = 42;\nexport const f = (a: number) => a;\n");
  writeFileSync(join(src, "plain.mjs"), "export const m = 1;\n");
  writeFileSync(join(src, "notes.md"), "# not a module");
  writeFileSync(join(base, "secret.txt"), "top secret");
  const frameFile = join(base, "desktop-frame.mjs");
  writeFileSync(frameFile, "export const renderDesktop = () => ({});\n");
  return { base, dir, src, frameFile };
}

let open: DesktopServer[] = [];
afterEach(async () => { for (const s of open) await s.close(); open = []; });
async function start(extra: Partial<Parameters<typeof startDesktopServer>[0]> = {}, strip: StripTypes = identity) {
  const f = fixture();
  const s = await startDesktopServer({ dir: f.dir, os: "windows", name: "Tide", appId: "tide", projectDir: f.base, frameFile: f.frameFile, desktopSrc: f.src, stripTypes: strip, ...extra });
  open.push(s);
  return { f, s, get: (p: string, init?: RequestInit) => fetch(`http://127.0.0.1:${s.port}${p}`, init) };
}

/** Raw upgrade request, so the test can choose Host and Origin. Resolves with the status: 101 when the upgrade is accepted. */
const upgrade = (port: number, path: string, headers: Record<string, string> = {}) => new Promise<{ status: number; socket?: import("node:net").Socket }>((ok) => {
  const req = request({ host: "127.0.0.1", port, path, headers: { Connection: "Upgrade", Upgrade: "websocket", "Sec-WebSocket-Key": "dGhlIHNhbXBsZSBub25jZQ==", "Sec-WebSocket-Version": "13", ...headers } });
  req.on("upgrade", (_res, socket) => ok({ status: 101, socket }));
  req.on("response", (res) => { res.resume(); ok({ status: res.statusCode ?? 0 }); });
  req.on("error", () => ok({ status: 0 }));
  req.end();
});

const wsUrl = (port: number, path: string, role: string, token: string) => `ws://127.0.0.1:${port}${path}?role=${role}&token=${token}`;
const openWs = (url: string) => new Promise<WebSocket>((ok, fail) => { const w = new WebSocket(url); w.onopen = () => ok(w); w.onerror = () => fail(new Error("refused")); });
const nextMsg = (w: WebSocket) => new Promise<string>((ok) => { w.onmessage = (e) => ok(String(e.data)); });

describe("frame page", () => {
  const html = desktopFramePage({ os: "mac", dark: true, name: "Tide <b>&", token: "tok" });
  it("sets the config the host and the app read", () => {
    expect(html).toContain('globalThis.__SHIPVO_DESKTOP__ = {"os":"mac","dark":true,"app":"Tide \\u003cb>&"}');
  });
  it("draws the frame from the served module and imports the host", () => {
    expect(html).toContain('from "/__shipvo/desktop-frame.mjs"');
    expect(html).toContain("renderDesktop");
    expect(html).toContain("desktopChrome");
    expect(html).toContain('import { createDesktopHost } from "/__shipvo/desktop/host/index.ts"');
    expect(html).toContain("globalThis.__SHIPVO_DESKTOP_HOST__ = host");
    expect(html).toContain('host.windows.create({ id: "main"');
    expect(html).toContain('url: "/app/"');
  });
  it("has the OS switcher with three buttons and a dark switch that call host.set", () => {
    for (const os of ["windows", "mac", "linux"]) expect(html).toContain(`data-os="${os}"`);
    expect(html).toContain('data-os="mac" aria-pressed="true"');
    expect(html).toContain('aria-label="Operating system"');
    expect(html).toContain('id="dark-switch"');
    expect(html).toContain("host.set({ os: b.dataset.os })");
    expect(html).toContain("host.set({ dark: !host.dark })");
  });
  it("scales the 1280x800 desktop to the tab, shows build errors and reloads every window", () => {
    expect(html).toContain("/ frame.width");
    expect(html).toContain('data-part="build-error"');
    expect(html).toContain("/__shipvo/reload");
    expect(html).toContain("host.windows.list()");
  });
  it("loads the bridge with the page token, and not without one", () => {
    expect(html).toContain('<script src="/__shipvo/bridge.js" data-token="tok"></script>');
    expect(desktopFramePage({ os: "linux", name: "x" })).not.toContain("bridge.js");
  });
  it("lets the main process create the windows when there is one", () => {
    const withMain = desktopFramePage({ os: "windows", name: "Tide", main: { script: "window.MAIN_PAGE=1;</script>" } });
    expect(withMain).toContain("window.MAIN_PAGE=1;\\u003c/script>");
    expect(withMain).not.toContain("host.windows.create");
    expect(withMain.match(/<\/script>/g)!.length).toBe(withMain.match(/<script/g)!.length); // the embedded script cannot close the page's script
  });
});

describe("static serving", () => {
  it("serves the frame page at / and honours ?os= and ?dark=1", async () => {
    const { get } = await start();
    const r = await get("/");
    expect(r.status).toBe(200);
    const t = await r.text();
    expect(t).toContain('"os":"windows"');
    expect(t).toContain('src="/__shipvo/bridge.js" data-token="');
    const m = await (await get("/?os=linux&dark=1")).text();
    expect(m).toContain('"os":"linux","dark":true');
  });
  it("serves the build under /app/ with an app-shell fallback for client routes", async () => {
    const { get } = await start();
    expect(await (await get("/app/")).text()).toContain("app");
    expect((await get("/app/assets/a.js")).headers.get("content-type")).toMatch(/javascript/);
    expect(await (await get("/app/assets/a.js")).text()).toBe("console.log(1)");
    expect(await (await get("/app/settings/profile")).text()).toContain("<title>t</title>");
    expect((await get("/app/assets/missing.js")).status).toBe(404);
    expect((await get("/app", { redirect: "manual" })).status).toBe(302);
  });
  it("serves the frame module from @shipvo/sim as is", async () => {
    const { get } = await start();
    const r = await get("/__shipvo/desktop-frame.mjs");
    expect(r.status).toBe(200);
    expect(r.headers.get("content-type")).toMatch(/javascript/);
    expect(await r.text()).toContain("renderDesktop");
  });
  it("serves .ts files under @shipvo/desktop's src with the types removed, as JavaScript", async () => {
    const { get } = await start();
    const r = await get("/__shipvo/desktop/host/index.ts");
    expect(r.status).toBe(200);
    expect(r.headers.get("content-type")).toMatch(/javascript/);
    const t = await r.text();
    expect(t).toContain("export const answer = 42;");
    expect(t).not.toContain(": number");
    expect((await get("/__shipvo/desktop/plain.mjs")).status).toBe(200);
    expect((await get("/__shipvo/desktop/nope.ts")).status).toBe(404);
  });
  it("strips types with node:module's stripTypeScriptTypes for real", async () => {
    const strip = await loadStripTypes();
    expect(strip).toBeTypeOf("function");
    const { get } = await start({}, strip!);
    const t = await (await get("/__shipvo/desktop/host/index.ts")).text();
    expect(t).toMatch(/export const answer *= 42;/);
    expect(t).not.toMatch(/: number/);
  });
  it("only serves modules from the package, not other file types", async () => {
    const { get } = await start();
    expect((await get("/__shipvo/desktop/notes.md")).status).toBe(403);
  });
  it("rejects traversal, encoded traversal and absolute paths on every route", async () => {
    const { get, s, f } = await start();
    const paths = [
      "/__shipvo/desktop/../secret.txt", "/__shipvo/desktop/%2e%2e/secret.txt", "/__shipvo/desktop/..%2fsecret.txt", "/__shipvo/desktop/host/..%2f..%2fsecret.txt",
      "/__shipvo/desktop/..%5csecret.txt", "/__shipvo/desktop//etc/passwd", "/__shipvo/desktop/%00", "/__shipvo/desktop/C:/Windows/win.ini",
      "/app/../secret.txt", "/app/%2e%2e/secret.txt", "/app/..%2fsecret.txt", "/app/%2e%2e%2f%2e%2e%2fsecret.txt", "/%2e%2e/secret.txt",
    ];
    for (const p of paths) {
      const r = await get(p);
      const t = await r.text();
      expect(t, p).not.toContain("top secret");
      expect([400, 403, 404], p).toContain(r.status);
    }
    // A raw request that keeps `..` in the path (fetch would normalise it away).
    for (const p of ["/__shipvo/desktop/../secret.txt", "/app/../secret.txt", "/../secret.txt"]) {
      const body = await new Promise<{ status: number; text: string }>((ok) => {
        const req = request({ host: "127.0.0.1", port: s.port, path: p, headers: { host: `127.0.0.1:${s.port}` } }, (res) => { let t = ""; res.on("data", (d) => (t += d)); res.on("end", () => ok({ status: res.statusCode ?? 0, text: t })); });
        req.end();
      });
      expect(body.text, p).not.toContain("top secret");
      expect(f.base).toBeTruthy();
    }
  });
  it("safeJoin and modulePathOf follow the rules", () => {
    const root = tmp();
    expect(safeJoin(root, "host/index.ts")).toBe(join(root, "host", "index.ts"));
    for (const bad of ["../x", "a/../../x", "a/..", "/abs", "C:/x", "a\\b", "a\0b", ""]) expect(safeJoin(root, bad), bad).toBeUndefined();
    expect(modulePathOf("/__shipvo/desktop/host/index.ts")).toBe("host/index.ts");
    expect(modulePathOf("/__shipvo/desktop/%2e%2e/x")).toBe("../x");
    expect(modulePathOf("/__shipvo/desktop/%zz")).toBeUndefined();
    expect(modulePathOf("/elsewhere")).toBeUndefined();
  });
  it("refuses a Host header that is not this server on loopback", async () => {
    const { s } = await start();
    const status = await new Promise<number>((ok) => { const req = request({ host: "127.0.0.1", port: s.port, path: "/", headers: { host: "evil.example" } }, (r) => { r.resume(); ok(r.statusCode ?? 0); }); req.end(); });
    expect(status).toBe(403);
  });
  it("serves the bridge script, which embeds the key parser and the tree builder", async () => {
    const { get } = await start();
    const t = await (await get("/__shipvo/bridge.js")).text();
    expect(t).toContain("parseKeyCombo");
    expect(t).toContain("/__shipvo/agent?role=screen");
    expect(() => new Function(t)).not.toThrow();
  });
  it("writes run.json with the desktop OS and removes it on close", async () => {
    const { f, s } = await start({ os: "linux" });
    const info = JSON.parse(readFileSync(join(f.base, ".shipvo", "run.json"), "utf8"));
    expect(Object.keys(info).sort()).toEqual(["app", "pid", "platform", "port", "token"]);
    expect(info).toMatchObject({ port: s.port, platform: "linux", app: "tide", token: s.token, pid: process.pid });
    expect(info.token).not.toBe(s.mainToken);
    await s.close(); open = open.filter((x) => x !== s);
    expect(existsSync(join(f.base, ".shipvo", "run.json"))).toBe(false);
  });
  it("tells the page about reloads and build errors over the event stream", async () => {
    const { s } = await start();
    const res = await fetch(`http://127.0.0.1:${s.port}/__shipvo/reload`);
    const reader = res.body!.getReader();
    await reader.read(); // ": ok"
    s.notify({ type: "error", message: "boom" });
    const { value } = await reader.read();
    expect(new TextDecoder().decode(value)).toContain('"type":"error"');
    await reader.cancel();
  });
});

describe("locateDesktopPackages", () => {
  it("finds @shipvo/desktop and the frame from a base, or says what to install", () => {
    const base = tmp();
    expect(() => locateDesktopPackages([join(base, "package.json")])).toThrow(/@shipvo\/sim has no desktop frame|not installed/);
  });
});

describe("agent channel rules (/__shipvo/agent)", () => {
  it("refuses a wrong or missing token, a bad role, a foreign Host or Origin", async () => {
    const { s } = await start();
    const p = "/__shipvo/agent";
    expect((await upgrade(s.port, `${p}?role=driver&token=nope`)).status).toBe(401);
    expect((await upgrade(s.port, `${p}?role=driver`)).status).toBe(401);
    expect((await upgrade(s.port, `${p}?role=boss&token=${s.token}`)).status).toBe(400);
    expect((await upgrade(s.port, `${p}?role=driver&token=${s.token}`, { Host: "evil.example" })).status).toBe(403);
    expect((await upgrade(s.port, `${p}?role=driver&token=${s.token}`, { Origin: "http://evil.example" })).status).toBe(403);
    expect((await upgrade(s.port, "/__shipvo/other?role=driver&token=x")).status).toBe(404);
    const ok = await upgrade(s.port, `${p}?role=driver&token=${s.token}`, { Origin: `http://127.0.0.1:${s.port}` });
    expect(ok.status).toBe(101); ok.socket?.destroy();
  });
  it("relays between the screen and the driver in both directions", async () => {
    const { s } = await start();
    const screen = await openWs(wsUrl(s.port, "/__shipvo/agent", "screen", s.token));
    const driver = await openWs(wsUrl(s.port, "/__shipvo/agent", "driver", s.token));
    const got = nextMsg(screen);
    driver.send(JSON.stringify({ id: 1, type: "click", ref: "e3" }));
    expect(JSON.parse(await got)).toEqual({ id: 1, type: "click", ref: "e3" });
    const back = nextMsg(driver);
    screen.send(JSON.stringify({ id: 1, type: "click", ok: true }));
    expect(JSON.parse(await back)).toEqual({ id: 1, type: "click", ok: true });
    screen.close(); driver.close();
  });
});

describe("main-process relay (/__shipvo/main)", () => {
  const P = "/__shipvo/main";
  it("refuses a wrong or missing token, a role from the agent channel, a foreign Host or Origin", async () => {
    const { s } = await start();
    expect((await upgrade(s.port, `${P}?role=main&token=nope`)).status).toBe(401);
    expect((await upgrade(s.port, `${P}?role=page`)).status).toBe(401);
    expect((await upgrade(s.port, `${P}?role=driver&token=${s.token}`)).status).toBe(400);
    expect((await upgrade(s.port, `${P}?role=main&token=${s.mainToken}`, { Host: "evil.example" })).status).toBe(403);
    expect((await upgrade(s.port, `${P}?role=main&token=${s.mainToken}`, { Origin: "http://evil.example" })).status).toBe(403);
    expect((await upgrade(s.port, `${P}?role=main&token=${s.mainToken}`, { Origin: `http://localhost:${s.port}`, Host: `localhost:${s.port}` })).status).toBe(101);
  });
  it("keeps each credential to its own role", async () => {
    const { s } = await start();
    // the main host's token opens `main` only; the session token opens either.
    const wrong = await upgrade(s.port, `${P}?role=page&token=${s.mainToken}`);
    expect(wrong.status).toBe(401);
    const a = await upgrade(s.port, `${P}?role=main&token=${s.token}`); expect(a.status).toBe(101); a.socket?.destroy();
    const b = await upgrade(s.port, `${P}?role=main&token=${s.mainToken}`); expect(b.status).toBe(101); b.socket?.destroy();
  });
  it("the page's token never opens the agent driver, and the agent token is not the main token", async () => {
    const { s, get } = await start();
    const html = await (await get("/")).text();
    const pageToken = /data-token="([0-9a-f]+)"/.exec(html)![1];
    expect((await upgrade(s.port, `/__shipvo/agent?role=driver&token=${pageToken}`)).status).toBe(401);
    expect((await upgrade(s.port, `/__shipvo/agent?role=screen&token=${pageToken}`)).status).toBe(101);
    expect((await upgrade(s.port, `/__shipvo/main?role=main&token=${pageToken}`)).status).toBe(401);
    expect(new Set([s.token, s.mainToken, pageToken]).size).toBe(3);
  });
  it("relays JSON as is between main and page, and queues what arrives before the other side", async () => {
    const { s } = await start();
    const main = await openWs(wsUrl(s.port, P, "main", s.mainToken));
    main.send(JSON.stringify({ kind: "window:create", opts: { id: "w2", title: "Two" }, big: "x".repeat(50000) }));
    main.send("not json, dropped");
    main.send(JSON.stringify({ kind: "second" }));
    await new Promise((r) => setTimeout(r, 50)); // the page is not connected yet
    const page = new WebSocket(wsUrl(s.port, P, "page", s.token));
    const got: string[] = [];
    await new Promise<void>((ok) => { page.onmessage = (e) => { got.push(String(e.data)); if (got.length === 2) ok(); }; });
    expect(JSON.parse(got[0])).toMatchObject({ kind: "window:create", opts: { id: "w2", title: "Two" } });
    expect(JSON.parse(got[0]).big.length).toBe(50000);
    expect(JSON.parse(got[1])).toEqual({ kind: "second" });
    const back = nextMsg(main);
    page.send(JSON.stringify({ kind: "ipc", channel: "save", args: [1] }));
    expect(JSON.parse(await back)).toEqual({ kind: "ipc", channel: "save", args: [1] });
    expect(s.connected().main.sort()).toEqual(["main", "page"]);
    main.close(); page.close();
  });
  it("a reloaded tab replaces the old page connection", async () => {
    const { s } = await start();
    const first = await openWs(wsUrl(s.port, P, "page", s.token));
    const closed = new Promise<void>((ok) => { first.onclose = () => ok(); });
    const second = await openWs(wsUrl(s.port, P, "page", s.token));
    await closed;
    expect(second.readyState).toBe(WebSocket.OPEN);
    second.close();
  });
});

describe("with the real @shipvo/desktop and @shipvo/sim in this repository", () => {
  const src = join(__dirname, "../../desktop/src"), frame = join(__dirname, "../../sim/desktop-frame.mjs");
  it.skipIf(!existsSync(join(src, "host", "index.ts")) || !existsSync(frame))("serves the host and every module it imports, as JavaScript with no types left", async () => {
    const strip = await loadStripTypes();
    const { get } = await start({ desktopSrc: src, frameFile: frame }, strip!);
    const seen = new Set<string>(); const queue = ["host/index.ts"];
    while (queue.length) {
      const rel = queue.pop()!; if (seen.has(rel)) continue; seen.add(rel);
      const r = await get(`/__shipvo/desktop/${rel}`);
      expect(r.status, rel).toBe(200);
      const code = await r.text();
      for (const m of code.matchAll(/(?:from|import)\s*\(?\s*["'](\.{1,2}\/[^"']+)["']/g)) {
        expect(m[1], `${rel} imports ${m[1]}`).toMatch(/\.(ts|js|mjs)$/);
        queue.push(join(rel, "..", m[1]).split(String.fromCharCode(92)).join("/"));
      }
    }
    expect(seen.size).toBeGreaterThan(3);
    const f = await (await get("/__shipvo/desktop-frame.mjs")).text();
    expect(f).toContain("export function renderDesktop");
  });
});
