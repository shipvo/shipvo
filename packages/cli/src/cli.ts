#!/usr/bin/env node
import { readFileSync, writeFileSync } from "node:fs";
import { randomBytes } from "node:crypto";
import { b64, keyFromSeed, sha256Hex, signBytes, signDoc, verifyDoc } from "./index.js";
import { seed } from "./config.js";
import { newerCliHasCommand, shouldCheckUpdates } from "./update-check.js";
import { init } from "./init.js";
import { publish, rollback } from "./publish.js";
import { promote } from "./promote.js";
import { autoHalt } from "./autohalt.js";
import { explore } from "./explore.js";
import { lumi } from "./lumi.js";
import { smoke } from "./smoke.js";
import { sim } from "./sim.js";
import { preview } from "./preview.js";
import { run } from "./run.js";
import { isDesktopRun, runDesktop } from "./run-desktop.js";
import { keys, login, mcp } from "./login.js";
import { verifyPointer } from "./verify.js";
import { signingKey } from "./signing.js";
import { keysJson } from "./keys-json.js";
import { appCmd } from "./app.js";
import { status } from "./status.js";
import { session } from "./session.js";
import { agentsCmd } from "./agents.js";
import { doctor } from "./doctor.js";
import { audit } from "./audit.js";
import { migrate } from "./migrate.js";
import { approvals } from "./approvals.js";
import { store } from "./store.js";
import { ci } from "./ci.js";
import { easCmd } from "./eas.js";
import { testCmd } from "./test.js";
import { evalCmd } from "./eval.js";
import { emit, envelope, EXIT } from "./json-out.js";
import { failure, help, unknownCommand } from "./help.js";

const [cmd, ...rest] = process.argv.slice(2);
const isVersion = (a?: string) => a === "--version" || a === "-v";
try {
switch (cmd) {
  case "init": await init(rest); break;
  case "sim": await sim(rest); break;
  case "session": process.exitCode = await session(rest); break;
  case "explore": process.exitCode = await explore(rest); break;
  case "lumi": process.exitCode = await lumi(rest); break;
  case "smoke": process.exitCode = await smoke(rest); break;
  case "run": process.exitCode = isDesktopRun(rest) ? await runDesktop(rest) : await run(rest); break;
  case "preview": await preview(rest); break;
  case "publish": await publish(rest); break;
  case "promote": await promote(rest); break;
  case "auto-halt": await autoHalt(rest); break;
  case "rollback": await rollback(rest); break;
  case "login": await login(rest); break;
  case "doctor": await doctor(rest); break;
  case "status": process.exitCode = await status(rest); break;
  case "agents": process.exitCode = await agentsCmd(rest); break;
  case "skills": process.exitCode = rest[0] === "sync" ? await agentsCmd(["skills-sync", ...rest.slice(1)]) : (console.error("Usage: shipvo skills sync [--dry-run] [--json]"), 2); break;
  case "audit": await audit(rest); break;
  case "migrate": process.exitCode = await migrate(rest); break;
  case "approvals": process.exitCode = await approvals(rest); break;
  case "test": process.exitCode = await testCmd(rest); break;
  case "eval": process.exitCode = await evalCmd(rest); break;
  case "store": await store(rest); break;
  case "ci": process.exitCode = await ci(rest); break;
  case "eas": process.exitCode = await easCmd(rest); break;
  case "app": await appCmd(rest); break;
  case "keys": if (rest.includes("--json")) await keysJson(rest); else if (rest[0] === "export" || rest[0] === "import" || rest[0] === "rotate" || rest[0] === "root") await signingKey(rest); else await keys(); break;
  case "mcp": mcp(); break;
  case "keygen": {
    const s = b64(randomBytes(32)); const out = rest[rest.indexOf("--out") + 1];
    if (rest.includes("--out") && out) { writeFileSync(out, s, { mode: 0o600 }); console.error(`Seed written to ${out}. Back it up offline; never commit it.`); }
    else console.log(`seed (secret): ${s}`);
    console.log(`public key: ${b64(keyFromSeed(s).publicKey)}`); break;
  }
  case "pubkey": console.log(b64(keyFromSeed(seed()).publicKey)); break;
  case "hash": { const b = readFileSync(rest[0]); console.log(JSON.stringify({ sha256: sha256Hex(b), size: b.length })); break; }
  case "sign-file": console.log(signBytes(new Uint8Array(readFileSync(rest[0])), seed())); break;
  case "sign-json": { const d = JSON.parse(readFileSync(rest[0], "utf8")); writeFileSync(rest[0], JSON.stringify(signDoc(d, seed()), null, 2)); console.log("signed"); break; }
  case "verify-json": { const ok = verifyDoc(JSON.parse(readFileSync(rest[0], "utf8")), rest[1]); console.log(ok ? "valid" : "INVALID"); process.exit(ok ? 0 : 1); }
  case "verify": {
    if (!rest[0]) { console.error("Usage: shipvo verify <pointer file> [public-key-b64]"); process.exit(2); }
    const key = rest[1] ?? b64(keyFromSeed(seed()).publicKey);
    let text: string;
    try { text = readFileSync(rest[0], "utf8"); } catch { console.error(`Cannot read ${rest[0]}`); process.exit(2); }
    const ok = verifyPointer(text, key); console.log(ok ? "valid" : "INVALID"); process.exit(ok ? 0 : 1);
  }
  case "--version": case "-v": case "--json": {
    const flags = [cmd, ...rest];
    if (!flags.every((a) => isVersion(a) || a === "--json") || !flags.some(isVersion)) { console.error(unknownCommand(cmd)); process.exit(1); }
    const { version } = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8")) as { version: string };
    if (flags.includes("--json")) emit(envelope("version", `shipvo ${version}`, { version }, [{ command: "shipvo help", why: "See the commands and flags." }], EXIT.ok));
    else console.log(version);
    break;
  }
  case undefined: case "--help": case "-h": case "help": console.log(help); break;
  default: {
    console.error(unknownCommand(cmd));
    const newer = shouldCheckUpdates() ? await newerCliHasCommand(cmd) : null;
    if (newer) console.error(newer);
    process.exit(1);
  }
}
} catch (e) {
  console.error(failure(e));
  process.exit(1);
}
