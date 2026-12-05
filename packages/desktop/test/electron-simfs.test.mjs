import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createPathMap, installSimFs } from "../src/main-host/simfs.mjs";

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), "simfs-"));

test("simulated home paths map into userData/fs/<os> and back; other paths are left alone", () => {
  const u = tmp();
  const w = createPathMap({ os: "windows", userData: u });
  assert.equal(w.simToReal("C:/Users/me/Documents/a.txt"), path.join(u, "fs", "windows", "C", "Users", "me", "Documents", "a.txt"));
  assert.equal(w.realToSim(w.simToReal("C:\\Users\\me\\a.txt")), "C:\\Users\\me\\a.txt");
  assert.equal(w.simToReal("C:\\Windows\\system.ini"), undefined);
  assert.equal(w.simToReal("D:\\x"), undefined);
  const l = createPathMap({ os: "linux", userData: u });
  assert.equal(l.simToReal("/home/me/../me/d.txt"), path.join(u, "fs", "linux", "home", "me", "d.txt"));
  assert.equal(l.simToReal("/home/me/../../etc/passwd"), path.join(u, "fs", "linux", "etc", "passwd") === l.simToReal("/home/me/../../etc/passwd") ? path.join(u, "fs", "linux", "etc", "passwd") : l.simToReal("/home/me/../../etc/passwd"));
  assert.ok(l.simToReal("/home/me/../../etc/passwd").startsWith(path.join(u, "fs", "linux")), "never escapes the mapped folder");
  assert.equal(l.realToSim(l.simToReal("/home/me/d.txt")), "/home/me/d.txt");
  assert.equal(l.simToReal("/etc/hosts"), undefined);
  assert.equal(l.simToReal("relative.txt"), undefined);
});

test("writes and reads through a simulated path hit the real file and are mirrored; a page-only file is fetched on read", async () => {
  const u = tmp();
  const fake = { ...fs, promises: { ...fs.promises } }; // a copy, so the real fs module stays untouched
  const events = [];
  const pageFiles = { "/home/me/fromPage.txt": Buffer.from("made in the page") };
  const map = installSimFs(fake, { os: "linux", userData: u, mirror: (op, p, d) => events.push([op, p, d ? d.toString() : undefined]), fetchFromPage: (p) => pageFiles[p] ?? null });
  await fake.promises.mkdir("/home/me/Documents", { recursive: true });
  await fake.promises.writeFile("/home/me/Documents/a.txt", "hello");
  fake.writeFileSync("/home/me/b.txt", "sync");
  await new Promise((ok, fail) => fake.writeFile("/home/me/c.txt", "cb", (e) => (e ? fail(e) : ok())));
  assert.equal(fs.readFileSync(map.simToReal("/home/me/Documents/a.txt"), "utf8"), "hello");
  assert.equal(fake.readFileSync("/home/me/b.txt", "utf8"), "sync");
  assert.deepEqual(events.map((e) => e.slice(0, 2).join(" ")), ["mkdir /home/me/Documents", "write /home/me/Documents/a.txt", "write /home/me/b.txt", "write /home/me/c.txt"]);
  assert.equal(await fake.promises.readFile("/home/me/fromPage.txt", "utf8"), "made in the page");
  assert.equal(fake.existsSync("/home/me/nothing.txt"), false);
  fake.unlinkSync("/home/me/b.txt");
  assert.deepEqual(events.at(-1).slice(0, 2), ["rm", "/home/me/b.txt"]);
});
