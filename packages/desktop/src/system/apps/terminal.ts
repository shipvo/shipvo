// Terminal: the shell in term-engine.ts with a scrollback, history on the arrow keys and Tab completion.
import type { SystemApp, SystemAppContext } from "../types.ts";
import { appIcon, boot, h } from "./kit.ts";
import { createShell } from "./term-engine.ts";
import { isImageName, isTextName } from "./files-model.ts";

function mount(el: HTMLElement, ctx: SystemAppContext): () => void {
  const b = boot(el, ctx, "terminal");
  const host = ctx.host;
  const shell = createShell({
    fs: host.fs, paths: host.paths, os: () => ctx.os(), user: "me", hostname: () => ctx.settings.get("deviceName"),
    open(path) {
      const st = host.fs.stat(path); if (!st) return false;
      if (st.isDirectory) return !!ctx.openApp("files", { path });
      if (isImageName(path)) return !!ctx.openApp("photos", { path });
      if (isTextName(path)) return !!ctx.openApp("notes", { path });
      return false;
    },
  });
  const scroll = h("div", { class: "sa-term-scroll", "data-part": "terminal-output", role: "log", "aria-live": "polite", "aria-label": "Terminal output" });
  const promptEl = h("span", { class: "sa-term-prompt", "data-part": "terminal-prompt" });
  const input = h("input", { class: "sa-term-input", "data-part": "terminal-input", "aria-label": "Command line", spellcheck: "false", autocomplete: "off", autocapitalize: "off" }) as HTMLInputElement;
  const line = h("div", { class: "sa-term-line" }, promptEl, input);
  scroll.appendChild(line);
  b.root.appendChild(scroll);

  let hpos = -1; let draft = "";

  const println = (text: string, cls = "") => { const d = h("div", { class: `sa-term-row ${cls}`.trim(), text: text === "" ? "​" : text }); scroll.insertBefore(d, line); scroll.scrollTop = scroll.scrollHeight; };
  function paintPrompt() { promptEl.textContent = shell.prompt() + " "; }
  function intro() {
    println("Simulated terminal. Commands run on the simulated file system only; nothing here touches your computer.", "sa-dim");
    println('Type "help" for the commands that are available.', "sa-dim");
  }
  function runLine(text: string) {
    println(`${shell.prompt()} ${text}`, "sa-term-cmd");
    const r = shell.run(text);
    ctx.record("system.terminal.run", { command: text, error: r.err, cwd: shell.cwd() });
    if (r.clear) { for (const n of [...scroll.querySelectorAll(".sa-term-row")]) n.remove(); }
    else if (r.out) for (const l of r.out.split("\n")) println(l, r.err ? "sa-term-err" : "");
    if (r.exit) { ctx.close(); return; }
    paintPrompt();
  }

  input.addEventListener("keydown", (e) => {
    const k = e.key;
    if (k === "Enter") { e.preventDefault(); const t = input.value; input.value = ""; hpos = -1; runLine(t); scroll.scrollTop = scroll.scrollHeight; }
    else if (k === "ArrowUp" || k === "ArrowDown") {
      e.preventDefault();
      const hist = shell.history(); if (!hist.length) return;
      if (hpos === -1) { if (k === "ArrowDown") return; draft = input.value; hpos = hist.length; }
      hpos = Math.min(hist.length, Math.max(0, hpos + (k === "ArrowUp" ? -1 : 1)));
      input.value = hpos >= hist.length ? draft : hist[hpos]; if (hpos >= hist.length) hpos = -1;
      requestAnimationFrame(() => input.setSelectionRange(input.value.length, input.value.length));
    } else if (k === "Tab") {
      e.preventDefault();
      const r = shell.complete(input.value);
      if (r.options.length > 1) { println(`${shell.prompt()} ${input.value}`, "sa-term-cmd"); println(r.options.join("  ")); }
      input.value = r.line;
    } else if ((e.ctrlKey || (e.metaKey && ctx.os() === "mac")) && k.toLowerCase() === "l") { e.preventDefault(); for (const n of [...scroll.querySelectorAll(".sa-term-row")]) n.remove(); }
    else if (e.ctrlKey && k.toLowerCase() === "c" && !(input.selectionStart !== input.selectionEnd)) { e.preventDefault(); println(`${shell.prompt()} ${input.value}^C`, "sa-term-cmd"); input.value = ""; hpos = -1; }
    else if (e.ctrlKey && k.toLowerCase() === "u") { e.preventDefault(); input.value = ""; }
  });
  scroll.addEventListener("mouseup", () => { if (!(globalThis.getSelection?.()?.toString())) input.focus({ preventScroll: true }); });
  b.own(host.on("change", paintPrompt));

  ctx.setTitle("Terminal");
  intro(); paintPrompt();
  requestAnimationFrame(() => input.focus({ preventScroll: true }));
  return () => b.dispose();
}

export const terminalApp: SystemApp = {
  id: "terminal", name: "Terminal", icon: appIcon("terminal", "#2b2f36"), width: 760, height: 480, minWidth: 320, minHeight: 200, pinned: false, mount,
};
