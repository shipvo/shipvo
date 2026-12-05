import { test } from "node:test";
import assert from "node:assert/strict";
import { createFs } from "../src/host/fs.ts";
import { memoryStorage } from "./core-helpers/fake-dom.mjs";
import { makeHost } from "./core-helpers/make-host.mjs";

const mk = (os = "linux", storage = null) => { let cur = os; const c = createFs({ getOs: () => cur, app: "Notes", storage }); return { ...c, setOs: (o) => { cur = o; } }; };
const code = (fn) => { try { fn(); } catch (e) { return e.code; } return null; };

test("each OS is seeded with its home folders", () => {
  const w = mk("windows").fs, m = mk("mac").fs, l = mk("linux").fs;
  for (const d of ["C:\\Users\\me\\Documents", "C:\\Users\\me\\Downloads", "C:\\Users\\me\\Desktop", "C:\\Users\\me\\AppData\\Roaming\\Notes"]) assert.equal(w.stat(d).isDirectory, true, d);
  for (const d of ["/Users/me/Documents", "/Users/me/Downloads", "/Users/me/Library/Application Support/Notes"]) assert.equal(m.stat(d).isDirectory, true, d);
  for (const d of ["/home/me/Documents", "/home/me/.config/Notes", "/tmp"]) assert.equal(l.stat(d).isDirectory, true, d);
});

test("writeFile and readFile round-trip text and bytes; readFile with no encoding gives bytes", () => {
  const { fs } = mk();
  fs.writeFile("/home/me/Documents/a.txt", "héllo");
  assert.equal(fs.readFile("/home/me/Documents/a.txt", "utf8"), "héllo");
  assert.ok(fs.readFile("/home/me/Documents/a.txt") instanceof Uint8Array);
  assert.equal(fs.readFile("/home/me/Documents/a.txt").length, 6);
  fs.writeFile("/home/me/Documents/b.bin", new Uint8Array([0, 1, 255, 128]));
  assert.deepEqual([...fs.readFile("/home/me/Documents/b.bin")], [0, 1, 255, 128]);
  assert.equal(fs.readFile("/home/me/Documents/b.bin", "hex"), "0001ff80");
  assert.equal(fs.readFile("/home/me/Documents/b.bin", "base64"), "AAH/gA==");
  assert.equal(fs.stat("/home/me/Documents/b.bin").size, 4);
});

test("stat reports kind, size and mtime, and null for a missing path", () => {
  const { fs } = mk();
  fs.writeFile("/tmp/x.txt", "abc");
  const s = fs.stat("/tmp/x.txt");
  assert.equal(s.isFile, true); assert.equal(s.isDirectory, false); assert.equal(s.size, 3); assert.ok(s.mtimeMs > 0);
  assert.equal(fs.stat("/tmp").isDirectory, true);
  assert.equal(fs.stat("/tmp/none"), null);
  assert.equal(fs.stat("/tmp/x.txt/deeper"), null);
});

test("readdir lists names with isDirectory, sorted", () => {
  const { fs } = mk();
  fs.mkdir("/tmp/d"); fs.writeFile("/tmp/b.txt", ""); fs.writeFile("/tmp/A.txt", "");
  assert.deepEqual(fs.readdir("/tmp"), [{ name: "A.txt", isDirectory: false }, { name: "b.txt", isDirectory: false }, { name: "d", isDirectory: true }]);
});

test("mkdir: plain, recursive, and the errors", () => {
  const { fs } = mk();
  fs.mkdir("/tmp/a");
  assert.equal(code(() => fs.mkdir("/tmp/a")), "EEXIST");
  assert.equal(code(() => fs.mkdir("/tmp/x/y")), "ENOENT");
  fs.mkdir("/tmp/x/y/z", { recursive: true });
  assert.equal(fs.stat("/tmp/x/y/z").isDirectory, true);
  fs.mkdir("/tmp/x/y/z", { recursive: true });
  fs.writeFile("/tmp/f", "1");
  assert.equal(code(() => fs.mkdir("/tmp/f", { recursive: true })), "EEXIST");
  assert.equal(code(() => fs.mkdir("/tmp/f/g", { recursive: true })), "ENOTDIR");
  assert.equal(code(() => fs.mkdir("/tmp/f/g")), "ENOTDIR");
});

test("rm: files, folders, recursive, and the errors", () => {
  const { fs } = mk();
  fs.mkdir("/tmp/d/e", { recursive: true }); fs.writeFile("/tmp/d/e/f.txt", "1");
  assert.equal(code(() => fs.rm("/tmp/nothing")), "ENOENT");
  assert.equal(code(() => fs.rm("/tmp/d")), "ENOTEMPTY");
  fs.rm("/tmp/d/e/f.txt");
  fs.rm("/tmp/d/e");
  fs.rm("/tmp/d");
  assert.equal(fs.exists("/tmp/d"), false);
  fs.mkdir("/tmp/r/s", { recursive: true }); fs.writeFile("/tmp/r/s/t", "x");
  fs.rm("/tmp/r", { recursive: true });
  assert.equal(fs.exists("/tmp/r"), false);
  assert.equal(code(() => fs.rm("/")), "EPERM");
});

test("rename: move, overwrite a file, and the errors", () => {
  const { fs } = mk();
  fs.writeFile("/tmp/a.txt", "A"); fs.writeFile("/tmp/b.txt", "B"); fs.mkdir("/tmp/dir"); fs.mkdir("/tmp/full"); fs.writeFile("/tmp/full/x", "");
  fs.rename("/tmp/a.txt", "/tmp/dir/a2.txt");
  assert.equal(fs.exists("/tmp/a.txt"), false);
  assert.equal(fs.readFile("/tmp/dir/a2.txt", "utf8"), "A");
  fs.rename("/tmp/dir/a2.txt", "/tmp/b.txt");
  assert.equal(fs.readFile("/tmp/b.txt", "utf8"), "A");
  assert.equal(code(() => fs.rename("/tmp/zzz", "/tmp/q")), "ENOENT");
  assert.equal(code(() => fs.rename("/tmp/b.txt", "/tmp/nodir/q")), "ENOENT");
  assert.equal(code(() => fs.rename("/tmp/b.txt", "/tmp/dir")), "EISDIR");
  assert.equal(code(() => fs.rename("/tmp/dir", "/tmp/b.txt")), "ENOTDIR");
  assert.equal(code(() => fs.rename("/tmp/dir", "/tmp/full")), "ENOTEMPTY");
  assert.equal(code(() => fs.rename("/tmp/full", "/tmp/full/inner")), "EINVAL");
  fs.rename("/tmp/full", "/tmp/renamed");
  assert.equal(fs.exists("/tmp/renamed/x"), true);
});

test("the other error codes: EISDIR, ENOTDIR, ENOENT", () => {
  const { fs } = mk();
  fs.writeFile("/tmp/f", "1");
  assert.equal(code(() => fs.readFile("/tmp")), "EISDIR");
  assert.equal(code(() => fs.writeFile("/tmp", "x")), "EISDIR");
  assert.equal(code(() => fs.readFile("/tmp/missing")), "ENOENT");
  assert.equal(code(() => fs.readFile("/tmp/f/x")), "ENOTDIR");
  assert.equal(code(() => fs.readdir("/tmp/f")), "ENOTDIR");
  assert.equal(code(() => fs.readdir("/tmp/missing")), "ENOENT");
  assert.equal(code(() => fs.writeFile("/tmp/missing/x", "")), "ENOENT");
  assert.equal(code(() => fs.writeFile("/tmp/f/x", "")), "ENOTDIR");
  const e = (() => { try { fs.readFile("/tmp/missing"); } catch (err) { return err; } })();
  assert.ok(e instanceof Error); assert.equal(e.path, "/tmp/missing"); assert.match(e.message, /ENOENT/);
});

test("windows is case-insensitive and takes either slash; linux is case-sensitive", () => {
  const w = mk("windows").fs;
  w.writeFile("C:\\Users\\me\\Documents\\Note.TXT", "hi");
  assert.equal(w.readFile("c:/users/ME/documents/note.txt", "utf8"), "hi");
  assert.equal(w.exists("C:\\Users\\me\\Documents\\note.txt"), true);
  const l = mk("linux").fs;
  l.writeFile("/tmp/Note.txt", "hi");
  assert.equal(l.exists("/tmp/note.txt"), false);
});

test("relative paths and ~ start in the home folder", () => {
  const { fs } = mk("linux");
  fs.writeFile("~/Documents/n.txt", "1");
  assert.equal(fs.exists("/home/me/Documents/n.txt"), true);
  fs.writeFile("Desktop/rel.txt", "2");
  assert.equal(fs.exists("/home/me/Desktop/rel.txt"), true);
  const w = mk("windows");
  assert.equal(w.resolve("\\Windows"), "C:\\Windows");
});

test("each OS has its own tree and the fs follows set({ os })", () => {
  const c = mk("linux");
  c.fs.writeFile("/tmp/only-linux.txt", "x");
  c.setOs("mac");
  assert.equal(c.fs.exists("/tmp/only-linux.txt"), false);
  c.setOs("linux");
  assert.equal(c.fs.exists("/tmp/only-linux.txt"), true);
});

test("the tree is kept in storage under shipvo.desktop.fs and survives a new instance", () => {
  const storage = memoryStorage();
  const a = createFs({ getOs: () => "mac", app: "Notes", storage });
  a.fs.writeFile("/Users/me/Documents/keep.txt", "kept");
  a.fs.writeFile("/Users/me/Documents/bin", new Uint8Array([9, 8]));
  assert.ok(storage.getItem("shipvo.desktop.fs"));
  const b = createFs({ getOs: () => "mac", app: "Notes", storage });
  assert.equal(b.fs.readFile("/Users/me/Documents/keep.txt", "utf8"), "kept");
  assert.deepEqual([...b.fs.readFile("/Users/me/Documents/bin")], [9, 8]);
  b.reset();
  assert.equal(storage.getItem("shipvo.desktop.fs"), null);
  assert.equal(b.fs.exists("/Users/me/Documents/keep.txt"), false);
});

test("seed writes many files and makes their folders", () => {
  const c = mk("windows");
  c.seed({ "C:\\proj\\src\\a.js": "1", "~\\Documents\\b.txt": "2" });
  assert.equal(c.fs.readFile("C:\\proj\\src\\a.js", "utf8"), "1");
  assert.equal(c.fs.readFile("C:\\Users\\me\\Documents\\b.txt", "utf8"), "2");
});

test("host.fs logs reads, writes and failures as simulated entries", () => {
  const t = makeHost({ os: "linux" });
  t.host.fs.writeFile("/tmp/l.txt", "x");
  t.host.fs.readFile("/tmp/l.txt", "utf8");
  assert.throws(() => t.host.fs.readFile("/tmp/none"), /ENOENT/);
  const kinds = t.host.log().map((e) => e.kind);
  assert.deepEqual(kinds, ["fs.write", "fs.read", "fs.read"]);
  assert.equal(t.host.log()[2].detail.error, "ENOENT");
  assert.ok(t.host.log().every((e) => e.simulated === true));
  assert.ok(t.storage.getItem("shipvo.desktop.fs"));
});
