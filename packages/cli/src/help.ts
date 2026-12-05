export const COMMANDS = [
  "init", "sim", "session", "smoke", "run", "explore", "lumi", "preview", "publish", "promote", "auto-halt", "rollback", "app", "eas", "login", "doctor", "store", "ci", "status", "agents", "skills", "audit", "migrate", "approvals", "test", "eval", "keys", "mcp",
  "keygen", "pubkey", "hash", "sign-file", "sign-json", "verify-json", "verify",
] as const;

export const help = `shipvo <command>
       shipvo --version | -v [--json]   Print the installed @shipvo/cli version

Start
  init <dir> [--json]         Create a new app wired to Shipvo
  sim [--port 4545] [--no-open]  Build the app and run it in the simulator; opens /watch, where you see the agent's steps and can take over
  sim --hosted [--skip-build]  Build and upload to the hosted service for your key, print the build id
  sim --watch [--verbose]     Rebuild on file changes and keep serving; --verbose shows full build errors
                              First run installs playwright and, if no Chrome or Edge is found, downloads Chromium once.
                              Set SHIPVO_NO_AUTO_INSTALL=1 to turn the automatic installs off.
  session start [android|ios] [--device "<model>"] [--max-duration-minutes 30] [--json]  Open any Expo app on a headless Shipvo Phone that stops on its own; then session screen | tap <ref> | type <ref> <text> | scroll <dir> | back | screenshot | record start|stop | errors | devices | get | list | stop | clean
  session start --a2ui <file> [--device "<model>"]  Open A2UI messages on a phone with no app folder; then session a2ui send <file> | a2ui actions
  smoke [android|ios] [--timeout 30] [--json]  Check the app loads in the simulator as the Android (default) or iPhone-style phone: no thrown errors, a first screen with elements (exit 0 ok, 1 failed, 2 setup error)
  run android|ios [--no-open] [--port n] [--lan]  Open the app in a phone frame in your browser (no Playwright)
                              --lan also serves it to a phone on your Wi-Fi: URL + QR code, token required
  run android|ios --native    Run on an emulator or simulator with npx expo run:android / run:ios
  run windows|mac|linux [--no-open] [--port n] [--dir folder] [--build "cmd"] [--main file] [--no-main]  Open the app's web build on a simulated Windows, macOS or Linux desktop in your browser: window chrome, menus, file dialogs, tray and notifications; an agent drives it over the same channel
  explore [--max-depth 3] [--max-steps 100] [--seed 1] [--flows [signup,login,search,add-to-cart,checkout]] [--fail-on-findings] [--changed-from <sha>] [--issues-dir <dir>] [--save-tests <dir>] [--json]  Walk the app in the simulator, write explore-report.md and .json
  lumi [android|ios] [--ui-port 4547] [--no-open]  Open the app on Shipvo Phone with the Lumi sidebar: live feed, findings, coverage, and a command box (test my app, test <flow>, stop, replay bug <n>)
  preview [--json]            Publish a public 24-hour preview link (here.now, no account)

Ship
  publish [--bands b0,b1,b2] [--release N]  Build, sign and publish an over-the-air release
  publish --dry-run [--out d] Check a release offline: build and sign, write nothing remote
  promote [--to b1,b2]        Widen a staged release to more bands (same release, new signature)
  promote --dry-run           Preview a promote, write nothing
  promote --report <file>     Refuse to widen when the test report has a failing flow for this release
  auto-halt [--threshold 0.2 --min-reports 20 | --off]  Show, turn on or turn off auto-halt
  rollback --to <release>     Republish an earlier release as a new release
  rollback --to <n> --dry-run Preview a rollback, write nothing
  app create | list | delete  Register, list or remove apps on the hosted control plane
  eas setup [--dry-run] [--run]  Make a Capacitor repo ready for eas build and submit (your own Expo account)
  eas build [args]            Link the iOS scheme, then run eas build
  login [--json]              Sign in with GitHub and get a key for the hosted simulator
  store details --dry-run     Draft Play Data safety answers and a privacy policy from shipvo.json
  store policy [--out dir] [--strict]
                              Write privacy-policy.md and .html from what the app declares (never uploads)
  store setup [--company yes|no] [--android-now] [--play-account-before-2023-11-13]
                              Pick the store accounts to open and write store-plan.json
  store screenshots [--out dir] [--sim url]
                              Render each route at store sizes (fast mode: simulator, not the native UI)
  store testers [--package id] [--track alpha] [--play-key file] [--json]
                              Steps to get your 12 testers; add the Shipvo Testers group to the closed track
  store status [--mark <step> [--as waiting|done]]
                              Show each store's steps and what to do next
  ci init --check             Write .github/workflows/shipvo-check.yml (test and explore on every pull request)
  ci init --framework capacitor [--dry-run] [--force]
                              Write .github/workflows/shipvo-build.yml (signed Android and iOS builds)
  status [--app id] [--json]  Show how releases do; --json lists what to do next (exit 0 ok, 1 action needed, 2 error)
  agents setup [--for <names>] [--all] [--global] [--dry-run] [--json]  Write AGENTS.md and the MCP config of each coding agent found, and copy the skills of your @shipvo/* dependencies
  skills sync [--dry-run] [--json]   Only copy the skills of your @shipvo/* dependencies into .agents/skills and .claude/skills
  approvals list|approve <id> [--app id] [--json]  List promotes held for a second owner, or approve one
  audit <app> [--format json|csv] [--limit n] [--json]  Export the audit log to stdout
  test [files] [--repair [--write]] [--report <file> [--release <id>] [--platform android|ios] [--upload]] [--json]  Run tests/*.steps; --repair shows a diff for broken steps, --write saves it; --report writes JSON results keyed by commit and release
  eval run <task> --agent <name> [--model <name>] [--mcp <url>]  Score an agent on tasks/<task>.task.json: records every step, checks the result; eval report [--json] compares runs
  doctor [--port <n>] [--json]  Check setup before first publish
  migrate --plan [--json]     Read-only plan to switch from Expo EAS Update (expo-updates) to Shipvo
  migrate --apply [--force] [--json]  Make the safe edits (EAS Update or CodePush) (backups in .shipvo/migrate-backup/)
  keys [--json]               Show the stored key's status and quota
  keys export [--out f]       Print or save this app's signing seed, to back it up
  keys import [seed|--file f] Restore the signing seed on a new machine
  keys root --out <file>      Create the offline root key (writes the seed, prints the public key)
  keys rotate sign|upload     Sign a key rotation with the root key (offline), upload it
  mcp                         Print the MCP config that agents need

Advanced
  keygen [--out seed.txt]     Create an Ed25519 signing key and print the public key
  pubkey                      Print the public key for SHIPVO_SIGNING_SEED
  hash <file>                 Print the SHA-256 and size of a file
  sign-file <file>            Print the Ed25519 signature (base64) of a file
  sign-json <file.json>       Sign a JSON document and write the signature into it
  verify <pointer> [public-key-b64]
                              Check a release pointer (such as one from publish --dry-run)
  verify-json <file.json> <public-key-b64>
                              Check the signature of a JSON document
`;

export function distance(a: string, b: string): number {
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    prev = cur;
  }
  return prev[b.length];
}

/** Closest command within edit distance 2, or undefined. */
export function suggest(input: string): string | undefined {
  let best: string | undefined;
  let bestD = 3;
  for (const c of COMMANDS) {
    const d = distance(input.toLowerCase(), c);
    if (d < bestD) { best = c; bestD = d; }
  }
  return best;
}

export function unknownCommand(input: string): string {
  const s = suggest(input);
  return `shipvo: '${input}' is not a command.${s ? ` Did you mean '${s}'?` : ""}\nRun 'shipvo --help' to see all commands.\n`;
}

/** What to print when a command throws: the message, not a stack trace. Set SHIPVO_DEBUG=1 for the stack. */
export function failure(e: unknown, debug = !!process.env.SHIPVO_DEBUG): string {
  if (debug && e instanceof Error && e.stack) return e.stack;
  const m = e instanceof Error ? e.message : String(e);
  return `shipvo: ${m}\nRun 'shipvo doctor' to check your setup, or set SHIPVO_DEBUG=1 to see the full error.\n`;
}
