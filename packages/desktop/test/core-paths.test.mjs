import { test } from "node:test";
import assert from "node:assert/strict";
import { createPathApi, createPaths, layoutFor } from "../src/host/pathlib.ts";
import { NODE_PLATFORM } from "../src/types.ts";
import { makeHost } from "./core-helpers/make-host.mjs";

test("NODE_PLATFORM names what process.platform reports for each skin", () => {
  assert.deepEqual({ ...NODE_PLATFORM }, { windows: "win32", mac: "darwin", linux: "linux" });
});

test("windows paths use backslashes, drive letters and accept forward slashes", () => {
  const p = createPathApi("windows");
  assert.equal(p.sep, "\\");
  assert.equal(p.join("C:\\Users\\me", "Documents", "a.txt"), "C:\\Users\\me\\Documents\\a.txt");
  assert.equal(p.join("c:/Users/me", "../you/x.txt"), "C:\\Users\\you\\x.txt");
  assert.equal(p.dirname("C:\\Users\\me\\a.txt"), "C:\\Users\\me");
  assert.equal(p.dirname("C:\\"), "C:\\");
  assert.equal(p.basename("C:\\Users\\me\\a.txt"), "a.txt");
  assert.equal(p.basename("C:\\Users\\me\\a.txt", ".txt"), "a");
  assert.equal(p.extname("C:\\x\\archive.tar.gz"), ".gz");
  assert.equal(p.isAbsolute("C:\\x"), true);
  assert.equal(p.isAbsolute("x\\y"), false);
});

test("mac and linux paths use forward slashes", () => {
  for (const os of ["mac", "linux"]) {
    const p = createPathApi(os);
    assert.equal(p.sep, "/");
    assert.equal(p.join("/a/b", "..", "c", "d.txt"), "/a/c/d.txt");
    assert.equal(p.dirname("/a/b/c.txt"), "/a/b");
    assert.equal(p.dirname("/a"), "/");
    assert.equal(p.dirname("a"), ".");
    assert.equal(p.basename("/a/b/"), "b");
    assert.equal(p.extname(".bashrc"), "");
    assert.equal(p.extname("a.b/c"), "");
    assert.equal(p.resolve("/home/me", "x/../y"), "/home/me/y");
    assert.equal(p.resolve("/home/me", "/etc"), "/etc");
  }
});

test("the standard folders follow each OS", () => {
  assert.equal(layoutFor("windows", "Notes").documents, "C:\\Users\\me\\Documents");
  assert.equal(layoutFor("windows", "Notes").userData, "C:\\Users\\me\\AppData\\Roaming\\Notes");
  assert.equal(layoutFor("windows", "Notes").exe, "C:\\Program Files\\Notes\\Notes.exe");
  assert.equal(layoutFor("mac", "Notes").home, "/Users/me");
  assert.equal(layoutFor("mac", "Notes").userData, "/Users/me/Library/Application Support/Notes");
  assert.equal(layoutFor("mac", "Notes").exe, "/Applications/Notes.app/Contents/MacOS/Notes");
  assert.equal(layoutFor("linux", "My App").home, "/home/me");
  assert.equal(layoutFor("linux", "My App").userData, "/home/me/.config/My App");
  assert.equal(layoutFor("linux", "My App").temp, "/tmp");
});

test("an app name is made safe for folder names", () => {
  assert.equal(layoutFor("windows", 'A:b/c*"').userData, "C:\\Users\\me\\AppData\\Roaming\\Abc");
  assert.equal(layoutFor("linux", "").userData, "/home/me/.config/App");
});

test("host.paths gets every name and follows set({ os })", () => {
  const t = makeHost({ os: "windows" });
  for (const n of ["home", "desktop", "documents", "downloads", "appData", "userData", "temp", "exe"]) assert.equal(typeof t.host.paths.get(n), "string");
  assert.equal(t.host.paths.get("documents"), "C:\\Users\\me\\Documents");
  assert.equal(t.host.paths.sep, "\\");
  assert.equal(t.host.paths.join(t.host.paths.get("home"), "x"), "C:\\Users\\me\\x");
  t.host.set({ os: "mac" });
  assert.equal(t.host.paths.get("documents"), "/Users/me/Documents");
  assert.equal(t.host.paths.sep, "/");
  assert.equal(t.host.paths.basename("/a/b.txt"), "b.txt");
  assert.equal(t.host.paths.dirname("/a/b.txt"), "/a");
  assert.equal(t.host.paths.extname("/a/b.txt"), ".txt");
  assert.throws(() => t.host.paths.get("nope"), /Unknown path name/);
  assert.equal(createPaths(() => "linux", "X").get("home"), "/home/me");
});
