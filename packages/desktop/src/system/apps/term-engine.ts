// The terminal's shell: a small, honest command set over the simulated file system. No DOM, so node can test it.
// Commands outside the set answer "not available in the simulator"; nothing here runs a real process.
import type { DesktopFs, DesktopOS, DesktopPaths } from "../../types.ts";
import { createPathApi } from "../../host/pathlib.ts";

export type TermEnv = {
  fs: DesktopFs; paths: DesktopPaths; os: () => DesktopOS; user: string; hostname: () => string; now?: () => Date;
  /** Lets `open` hand a path to an app (Notes, Photos, Files). Returns false when nothing could open it. */
  open?: (path: string) => boolean;
};
export type RunResult = { out: string; err: boolean; clear?: boolean; exit?: boolean };
export type Shell = {
  cwd(): string;
  prompt(): string;
  run(line: string): RunResult;
  history(): string[];
  /** Tab completion: the completed line and the candidates when there are several. */
  complete(line: string): { line: string; options: string[] };
  commands(): string[];
};

const HELP: [string, string][] = [
  ["ls [-l] [-a] [path]", "list a folder (alias: dir on Windows)"], ["cd [path]", "change folder"], ["pwd", "print the current folder"],
  ["cat <file>", "print a file (alias: type)"], ["echo <text> [> file]", "print text, or write it to a file (>> appends)"], ["mkdir [-p] <name>", "make a folder"],
  ["touch <file>", "make an empty file"], ["rm [-r] [-f] <path>", "remove files and folders"], ["mv <from> <to>", "move or rename"], ["cp [-r] <from> <to>", "copy"],
  ["open <path>", "open a file in its app"], ["clear", "clear the screen (alias: cls)"], ["date", "the real current time"], ["whoami", "the simulated user"],
  ["hostname", "the device name"], ["history", "commands you have run"], ["help", "this list"], ["exit", "close the terminal"],
];
const NAMES = ["ls", "dir", "cd", "pwd", "cat", "type", "echo", "mkdir", "touch", "rm", "mv", "cp", "open", "clear", "cls", "date", "whoami", "hostname", "history", "help", "exit"];

/** Splits a command line into words. Quotes group; on unix a backslash escapes the next character. Unquoted > and >> are their own words. */
export function tokenize(line: string, windows = false): { words: string[]; quoted: boolean[] } {
  const words: string[] = []; const quoted: boolean[] = [];
  let cur = ""; let has = false; let q = false; let quote: string | null = null;
  const push = () => { if (has) { words.push(cur); quoted.push(q); } cur = ""; has = false; q = false; };
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (quote) { if (c === quote) quote = null; else cur += c; continue; }
    if (c === '"' || c === "'") { quote = c; has = true; q = true; continue; }
    if (!windows && c === "\\" && i + 1 < line.length) { cur += line[++i]; has = true; continue; }
    if (/\s/.test(c)) { push(); continue; }
    if (c === ">") { push(); if (line[i + 1] === ">") { words.push(">>"); i++; } else words.push(">"); quoted.push(false); continue; }
    cur += c; has = true;
  }
  push();
  return { words, quoted };
}

export function createShell(env: TermEnv): Shell {
  const now = env.now ?? (() => new Date());
  const api = () => createPathApi(env.os());
  const home = () => env.paths.get("home");
  let cwd = home();
  const hist: string[] = [];

  const resolve = (p: string): string => {
    let s = p;
    if (s === "~" || s.startsWith("~/") || s.startsWith("~\\")) s = home() + s.slice(1);
    return api().resolve(cwd, s);
  };
  const shown = (p: string): string => {
    const hm = home();
    if (env.os() === "windows") return p;
    return p === hm ? "~" : p.startsWith(hm + "/") ? "~" + p.slice(hm.length) : p;
  };
  const err = (m: string): RunResult => ({ out: m, err: true });
  const ok = (m = ""): RunResult => ({ out: m, err: false });
  const fsErr = (cmd: string, p: string, e: unknown): RunResult => {
    const code = (e as { code?: string })?.code;
    const msg = code === "ENOENT" ? "No such file or directory" : code === "ENOTDIR" ? "Not a directory" : code === "EISDIR" ? "Is a directory" : code === "EEXIST" ? "File exists" : code === "ENOTEMPTY" ? "Directory not empty" : code === "EPERM" ? "Operation not permitted" : code === "EINVAL" ? "Invalid argument" : String((e as Error)?.message ?? e);
    return err(`${cmd}: ${p}: ${msg}`);
  };
  const flagsOf = (args: string[]) => {
    const flags = new Set<string>(); const rest: string[] = [];
    for (const a of args) { if (/^-[a-zA-Z]+$/.test(a)) for (const ch of a.slice(1)) flags.add(ch); else rest.push(a); }
    return { flags, rest };
  };
  const dirMark = (name: string) => name + (env.os() === "windows" ? "\\" : "/");

  function ls(args: string[], asDir: boolean): RunResult {
    const { flags, rest } = flagsOf(args);
    const long = flags.has("l") || asDir; const all = flags.has("a");
    const targets = rest.length ? rest : ["."];
    const out: string[] = [];
    for (const t of targets) {
      const p = resolve(t);
      const st = env.fs.stat(p);
      if (!st) return fsErr(asDir ? "dir" : "ls", t, { code: "ENOENT" });
      if (targets.length > 1) out.push(`${t}:`);
      let names: { name: string; dir: boolean; size: number; m: number }[];
      if (st.isDirectory) {
        let list; try { list = env.fs.readdir(p); } catch (e) { return fsErr("ls", t, e); }
        names = list.filter((e) => all || !e.name.startsWith(".")).map((e) => { const s = env.fs.stat(api().join(p, e.name)); return { name: e.name, dir: e.isDirectory, size: s?.size ?? 0, m: s?.mtimeMs ?? 0 }; });
      } else names = [{ name: t, dir: false, size: st.size, m: st.mtimeMs }];
      if (asDir) out.push(` Directory of ${p}`, "");
      if (long) {
        for (const n of names) {
          const d = new Date(n.m);
          if (asDir) out.push(`${d.toLocaleDateString()}  ${d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}    ${n.dir ? "<DIR>".padEnd(14) : String(n.size).padStart(14)} ${n.name}`);
          else out.push(`${n.dir ? "d" : "-"}rw-r--r--  ${String(n.size).padStart(8)}  ${d.toLocaleString([], { month: "short", day: "2-digit", hour: "2-digit", minute: "2-digit", hour12: false })}  ${n.dir ? dirMark(n.name) : n.name}`);
        }
        if (asDir) out.push(`${String(names.filter((n) => !n.dir).length).padStart(16)} File(s)`, `${String(names.filter((n) => n.dir).length).padStart(16)} Dir(s)`);
      } else if (names.length) out.push(names.map((n) => (n.dir ? dirMark(n.name) : n.name)).join("  "));
      if (targets.length > 1) out.push("");
    }
    return ok(out.join("\n").replace(/\n+$/, ""));
  }

  function rmRec(p: string, recursive: boolean) { env.fs.rm(p, { recursive }); }
  function copyRec(from: string, to: string, recursive: boolean): void {
    const st = env.fs.stat(from);
    if (!st) throw Object.assign(new Error("missing"), { code: "ENOENT" });
    if (st.isDirectory) {
      if (!recursive) throw Object.assign(new Error("dir"), { code: "EISDIR" });
      if (!env.fs.exists(to)) env.fs.mkdir(to);
      for (const e of env.fs.readdir(from)) copyRec(api().join(from, e.name), api().join(to, e.name), true);
    } else env.fs.writeFile(to, env.fs.readFile(from) as Uint8Array);
  }

  function exec(cmd: string, args: string[]): RunResult {
    const os = env.os();
    switch (cmd) {
      case "ls": return ls(args, false);
      case "dir": return os === "windows" ? ls(args, true) : ls(args, false);
      case "pwd": return ok(cwd);
      case "cd": {
        if (!args.length) return os === "windows" ? ok(cwd) : ((cwd = home()), ok());
        const p = resolve(args.join(" "));
        const st = env.fs.stat(p);
        if (!st) return fsErr("cd", args.join(" "), { code: "ENOENT" });
        if (!st.isDirectory) return fsErr("cd", args.join(" "), { code: "ENOTDIR" });
        cwd = p; return ok();
      }
      case "cat": case "type": {
        if (!args.length) return err(`${cmd}: missing file name`);
        const out: string[] = [];
        for (const a of args) {
          try { out.push(env.fs.readFile(resolve(a), "utf8") as string); } catch (e) { return fsErr(cmd, a, e); }
        }
        return ok(out.join("\n").replace(/\n$/, ""));
      }
      case "echo": return ok(args.join(" "));
      case "mkdir": {
        const { flags, rest } = flagsOf(args);
        if (!rest.length) return err("mkdir: missing folder name");
        for (const a of rest) { try { env.fs.mkdir(resolve(a), { recursive: flags.has("p") }); } catch (e) { return fsErr("mkdir", a, e); } }
        return ok();
      }
      case "touch": {
        if (!args.length) return err("touch: missing file name");
        for (const a of args) {
          const p = resolve(a);
          try { if (env.fs.exists(p)) { const st = env.fs.stat(p); if (st?.isFile) env.fs.writeFile(p, env.fs.readFile(p) as Uint8Array); } else env.fs.writeFile(p, ""); } catch (e) { return fsErr("touch", a, e); }
        }
        return ok();
      }
      case "rm": {
        const { flags, rest } = flagsOf(args);
        if (!rest.length) return err("rm: missing path");
        for (const a of rest) {
          const p = resolve(a); const st = env.fs.stat(p);
          if (!st) { if (flags.has("f")) continue; return fsErr("rm", a, { code: "ENOENT" }); }
          if (st.isDirectory && !(flags.has("r") || flags.has("R"))) return err(`rm: ${a}: is a directory (use -r)`);
          try { rmRec(p, flags.has("r") || flags.has("R")); } catch (e) { return fsErr("rm", a, e); }
        }
        return ok();
      }
      case "mv": {
        if (args.length !== 2) return err("usage: mv <from> <to>");
        const from = resolve(args[0]); let to = resolve(args[1]);
        const dst = env.fs.stat(to);
        if (dst?.isDirectory) to = api().join(to, api().basename(from));
        try { env.fs.rename(from, to); } catch (e) { return fsErr("mv", args[0], e); }
        return ok();
      }
      case "cp": {
        const { flags, rest } = flagsOf(args);
        if (rest.length !== 2) return err("usage: cp [-r] <from> <to>");
        const from = resolve(rest[0]); let to = resolve(rest[1]);
        if (env.fs.stat(to)?.isDirectory) to = api().join(to, api().basename(from));
        try { copyRec(from, to, flags.has("r") || flags.has("R")); } catch (e) { return (e as { code?: string }).code === "EISDIR" ? err(`cp: ${rest[0]} is a folder (use -r)`) : fsErr("cp", rest[0], e); }
        return ok();
      }
      case "open": {
        if (!args.length) return err("open: missing path");
        const p = resolve(args.join(" "));
        if (!env.fs.exists(p)) return fsErr("open", args.join(" "), { code: "ENOENT" });
        return env.open?.(p) ? ok() : err(`open: nothing can open ${args.join(" ")} in the simulator`);
      }
      case "clear": case "cls": return { out: "", err: false, clear: true };
      case "date": return ok(now().toString());
      case "whoami": return ok(os === "windows" ? `sim\\${env.user}` : env.user);
      case "hostname": return ok(env.hostname());
      case "history": return ok(hist.map((h, i) => `${String(i + 1).padStart(4)}  ${h}`).join("\n"));
      case "exit": return { out: "", err: false, exit: true };
      case "help": case "?": return ok(["This is a small simulated shell over the simulated file system. Commands:", "", ...HELP.map(([a, b]) => `  ${a.padEnd(24)}${b}`), "", "Anything else is not available in the simulator."].join("\n"));
      default: return err(`${cmd}: not available in the simulator. Type "help" for the commands that are.`);
    }
  }

  return {
    cwd: () => cwd,
    prompt() {
      const os = env.os();
      if (os === "windows") return `${cwd}>`;
      if (os === "mac") return `${env.user}@${env.hostname().toLowerCase().replace(/\s+/g, "-")} ${shown(cwd) === "~" ? "~" : api().basename(cwd) || "/"} %`;
      return `${env.user}@${env.hostname().toLowerCase().replace(/\s+/g, "-")}:${shown(cwd)}$`;
    },
    run(line) {
      const text = line.trim();
      if (!text) return ok();
      if (hist[hist.length - 1] !== text) hist.push(text);
      const { words, quoted } = tokenize(text, env.os() === "windows");
      if (!words.length) return ok();
      // output redirection: the last unquoted > or >> followed by one word
      let redirect: { file: string; append: boolean } | null = null;
      for (let i = 0; i < words.length; i++) {
        if ((words[i] === ">" || words[i] === ">>") && !quoted[i]) {
          if (i !== words.length - 2) return err("syntax error: expected one file name after >");
          redirect = { file: words[i + 1], append: words[i] === ">>" }; words.length = i; break;
        }
      }
      if (!words.length) return err("syntax error: nothing to run before >");
      const cmd = env.os() === "windows" ? words[0].toLowerCase() : words[0];
      const res = exec(cmd, words.slice(1));
      if (redirect && !res.err) {
        const p = resolve(redirect.file);
        try {
          const before = redirect.append && env.fs.exists(p) ? (env.fs.readFile(p, "utf8") as string) : "";
          env.fs.writeFile(p, before + res.out + (res.out ? "\n" : ""));
        } catch (e) { return fsErr("redirect", redirect.file, e); }
        return ok();
      }
      return res;
    },
    history: () => hist.slice(),
    commands: () => NAMES.slice(),
    complete(line) {
      const m = /^(.*?)(\S*)$/.exec(line) as RegExpExecArray; const head = m[1]; const word = m[2];
      const first = head.trim() === "";
      let options: string[] = [];
      if (first) options = NAMES.filter((n) => n.startsWith(word)).map((n) => n);
      else {
        const sep = env.os() === "windows" ? /[\\/]/ : /\//;
        const idx = Math.max(word.lastIndexOf("/"), env.os() === "windows" ? word.lastIndexOf("\\") : -1);
        const dirPart = idx >= 0 ? word.slice(0, idx + 1) : ""; const base = idx >= 0 ? word.slice(idx + 1) : word;
        void sep;
        try {
          const dir = resolve(dirPart || ".");
          options = env.fs.readdir(dir).filter((e) => e.name.toLowerCase().startsWith(base.toLowerCase()) && (base.startsWith(".") || !e.name.startsWith("."))).map((e) => dirPart + e.name + (e.isDirectory ? (env.os() === "windows" ? "\\" : "/") : ""));
        } catch { options = []; }
      }
      if (!options.length) return { line, options };
      if (options.length === 1) return { line: head + options[0] + (first || options[0].endsWith("/") || options[0].endsWith("\\") ? (first ? " " : "") : " "), options };
      let prefix = options[0];
      for (const o of options) { let i = 0; while (i < prefix.length && i < o.length && prefix[i].toLowerCase() === o[i].toLowerCase()) i++; prefix = prefix.slice(0, i); }
      return { line: head + (prefix.length > word.length ? prefix : word), options };
    },
  };
}
