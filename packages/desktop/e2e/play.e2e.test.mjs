// Real-browser proof of the agent playing a game: `play` runs a typed policy of action
// probabilities at game speed against a WebGL canvas game in the simulated desktop, and `screen`
// with image:true returns the canvas as a picture.
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { chromium } from "playwright";
import { spawnSync } from "node:child_process";
import { existsSync, readdirSync, statSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import WebSocket from "ws";

const here = dirname(fileURLToPath(import.meta.url));
const repo = join(here, "..", "..", "..");
const cliDir = join(repo, "packages", "cli");
let browser, run, page;

beforeAll(async () => {
  const file = join(cliDir, "dist", "run-desktop.js");
  const newest = readdirSync(join(cliDir, "src")).filter((f) => f.startsWith("run-") && f.endsWith(".ts")).reduce((m, f) => Math.max(m, statSync(join(cliDir, "src", f)).mtimeMs), 0);
  if (!existsSync(file) || statSync(file).mtimeMs < newest) {
    const r = spawnSync(process.execPath, [join(repo, "node_modules", "typescript", "bin", "tsc"), "-p", "tsconfig.json"], { cwd: cliDir, encoding: "utf8" });
    if (r.status !== 0) throw new Error("could not build the CLI: " + r.stdout + r.stderr);
  }
  const { startDesktopRun } = await import(pathToFileURL(file).href);
  run = await startDesktopRun({ os: "windows", open: false, noMain: true, dir: "." }, join(here, "canvas-game"));
  browser = await chromium.launch();
  page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  await page.goto(run.url);
  const app = page.frameLocator('[data-part="window"][data-window-id="main"] iframe');
  await app.locator("#hud").waitFor({ timeout: 20000 });
}, 120000);

afterAll(async () => { await browser?.close(); await run?.close().catch(() => {}); });

function driver() {
  const ws = new WebSocket(`ws://127.0.0.1:${run.port}/__shipvo/agent?role=driver&token=${run.token}`);
  let id = 1; const waiting = new Map();
  ws.on("message", (t) => { const m = JSON.parse(String(t)); const w = waiting.get(m.id); if (w) { waiting.delete(m.id); w(m); } });
  const ready = new Promise((ok, fail) => { ws.on("open", ok); ws.on("error", fail); });
  const send = (type, body = {}) => new Promise((ok) => { const n = id++; waiting.set(n, ok); ws.send(JSON.stringify({ id: n, type, ...body })); });
  return { ready, send, close: () => ws.close() };
}
const x = () => page.frameLocator('[data-part="window"][data-window-id="main"] iframe').locator("#hud").textContent().then((t) => Number(String(t).replace(/\D+/g, "")));

describe("the agent plays a WebGL game", () => {
  test("screen with image:true returns the canvas as a JPEG picture", async () => {
    const d = driver(); await d.ready;
    const r = await d.send("screen", { image: true });
    d.close();
    expect(r.ok).toBe(true);
    expect(r.frames).toHaveLength(1);
    expect(r.frames[0]).toMatchObject({ width: 320, height: 200 });
    expect(r.frames[0].image).toMatch(/^data:image\/jpeg;base64,/);
  });

  test("play runs the policy at game speed: rules over observed values, keys held and released, pictures", async () => {
    const d = driver(); await d.ready;
    const start = await x();
    const r = await d.send("play", {
      actions: { right: ["d"], sprint: ["d", "Shift"], back: ["a"], wait: [] },
      observe: { x: "window.game.x" },
      rules: [{ when: "x > 200", probs: { back: 1 } }],
      probs: { right: 0.7, sprint: 0.3 },
      duration_ms: 2500, tick_ms: 50, frames: 2, seed: 3,
    });
    d.close();
    expect(r.ok).toBe(true);
    expect(r.warning).toBeUndefined();
    expect(r.painted_frames).toBeGreaterThan(30);
    expect(r.ticks).toBeGreaterThan(25);
    expect(r.counts.right + r.counts.sprint).toBeGreaterThan(10);
    expect(r.final.x).toBeGreaterThan(start + 100);   // it moved right under the policy
    expect(r.rule_hits.rules[0]).toBeGreaterThan(0);  // and the rule turned it back past 200
    expect(r.counts.back).toBeGreaterThan(0);
    expect(r.frames.filter((f) => f.image)).toHaveLength(3); // 2 spread over the run + the end
    // every key was released at the end: the block stays put
    const a = await x(); await new Promise((res) => setTimeout(res, 300)); expect(await x()).toBe(a);
  });

  test("a policy that does not match the schema is refused before any key is pressed", async () => {
    const d = driver(); await d.ready;
    const before = await x();
    const r = await d.send("play", { actions: { go: ["d", "Banana"] }, probs: { go: 1, fly: 2 }, duration_ms: 1 });
    d.close();
    expect(r).toMatchObject({ ok: false, code: "bad_policy" });
    expect(r.error).toMatch(/actions\.go: "Banana"/);
    expect(r.error).toMatch(/probs\.fly/);
    expect(r.error).toMatch(/duration_ms/);
    expect(await x()).toBe(before);
  });
});
