// Notes: a plain text editor over the simulated file system. Open and save through the host dialogs, word count, unsaved dot.
import type { SystemApp, SystemAppContext } from "../types.ts";
import { appIcon, boot, btn, clear, ensureStyles, h } from "./kit.ts";
import { fsMessage, uniqueName } from "./files-model.ts";

export function countWords(text: string): { words: number; chars: number; lines: number } {
  const t = text.trim();
  return { words: t ? t.split(/\s+/).length : 0, chars: text.length, lines: text === "" ? 1 : text.split("\n").length };
}

function mount(el: HTMLElement, ctx: SystemAppContext, args?: Record<string, unknown>): () => void {
  ensureStyles(el.ownerDocument);
  const b = boot(el, ctx, "notes");
  const host = ctx.host;
  let path: string | null = null;
  let saved = "";
  let msg = ""; let msgErr = false;

  const area = h("textarea", { class: "sa-notes-area", "data-part": "editor", "aria-label": "Note text", spellcheck: "false", placeholder: "Start typing..." }) as HTMLTextAreaElement;
  const bar = h("div", { class: "sa-bar sa-notes-bar", "data-part": "toolbar", role: "toolbar", "aria-label": "Notes toolbar" });
  const nameEl = h("div", { class: "sa-bar-title sa-notes-name", "data-part": "document-name" });
  const dot = h("span", { class: "sa-dot", "data-part": "unsaved-dot", title: "Unsaved changes", hidden: true });
  const counts = h("span", { "data-part": "word-count" });
  const where = h("span", { class: "sa-grow sa-dim", "data-part": "document-path" });
  const statusBar = h("div", { class: "sa-status", "data-part": "status-line", role: "status", "aria-live": "polite" }, where, counts);
  b.root.append(bar, area, statusBar);

  const dirty = () => area.value !== saved;
  const docName = () => (path ? host.paths.basename(path) : "Untitled");
  function paint() {
    const d = dirty();
    clear(nameEl); nameEl.append(dot, h("span", { text: docName() }));
    dot.hidden = !d;
    const c = countWords(area.value);
    counts.textContent = `${c.words} ${c.words === 1 ? "word" : "words"}, ${c.chars} ${c.chars === 1 ? "character" : "characters"}`;
    where.textContent = msg || (path ?? "Not saved yet");
    where.classList.toggle("sa-err", !!msg && msgErr);
    ctx.setTitle(`${d ? "• " : ""}${docName()} - Notes`);
  }
  function toolbar() {
    clear(bar);
    const group = h("div", { class: "sa-group" },
      btn({ icon: "newdoc", label: "New note", part: "new", onclick: () => void newNote() }),
      btn({ icon: "open", label: "Open", part: "open", onclick: () => void openDialog() }),
      btn({ icon: "save", label: "Save", part: "save", onclick: () => void save(false) }),
      btn({ icon: "copy", label: "Save as", part: "save-as", onclick: () => void save(true) }));
    bar.append(group, nameEl);
  }

  async function confirmDiscard(what: string): Promise<boolean> {
    if (!dirty()) return true;
    const r = await host.dialog.message({ type: "warning", title: "Unsaved changes", message: `Save changes to "${docName()}" before ${what}?`, detail: "Your changes will be lost if you do not save them.", buttons: ["Save", "Do not save", "Cancel"], defaultId: 0, cancelId: 2, windowId: ctx.windowId });
    if (r.response === 2) return false;
    if (r.response === 0) return save(false);
    return true;
  }
  async function newNote() { if (!(await confirmDiscard("starting a new note"))) return; path = null; saved = ""; area.value = ""; msg = ""; paint(); area.focus(); ctx.record("system.notes.new"); }
  function loadFile(p: string): boolean {
    try {
      const st = host.fs.stat(p);
      if (!st || st.isDirectory) { msg = st ? "That is a folder." : "That file does not exist."; msgErr = true; paint(); return false; }
      const text = host.fs.readFile(p, "utf8") as string;
      path = p; saved = text; area.value = text; msg = ""; paint(); ctx.record("system.notes.open", { path: p }); return true;
    } catch (e) { msg = fsMessage(e); msgErr = true; paint(); return false; }
  }
  async function openDialog() {
    if (!(await confirmDiscard("opening another file"))) return;
    const r = await host.dialog.open({ title: "Open", defaultPath: path ? host.paths.dirname(path) : host.paths.get("documents"), properties: ["openFile"], windowId: ctx.windowId });
    if (r && r[0]) loadFile(r[0]);
  }
  async function save(as: boolean): Promise<boolean> {
    let target = path;
    if (!target || as) {
      const dir = path ? host.paths.dirname(path) : host.paths.get("documents");
      try { if (!host.fs.exists(dir)) host.fs.mkdir(dir, { recursive: true }); } catch { /* the dialog still opens */ }
      const first = area.value.trim().split("\n")[0]?.replace(/[\\/:*?"<>|]/g, "").trim().slice(0, 32);
      const suggest = path ? host.paths.basename(path) : uniqueName({ fs: host.fs, paths: host.paths, os: ctx.os() }, dir, `${first || "Untitled"}.txt`);
      target = await host.dialog.save({ title: as ? "Save as" : "Save", defaultPath: host.paths.join(dir, suggest), windowId: ctx.windowId });
      if (!target) return false;
    }
    try { host.fs.writeFile(target, area.value); } catch (e) { msg = fsMessage(e); msgErr = true; paint(); return false; }
    path = target; saved = area.value; msg = `Saved ${host.paths.basename(target)}`; msgErr = false; paint(); ctx.record("system.notes.save", { path: target, chars: area.value.length });
    return true;
  }

  area.addEventListener("input", () => { if (msg) msg = ""; paint(); });
  b.root.addEventListener("keydown", (e) => {
    const mod = e.ctrlKey || e.metaKey; if (!mod) return;
    const k = e.key.toLowerCase();
    if (k === "s") { e.preventDefault(); void save(e.shiftKey); }
    else if (k === "o") { e.preventDefault(); void openDialog(); }
    else if (k === "n") { e.preventDefault(); void newNote(); }
  });
  let off: (() => void) | null = null;
  try { off = host.windows.onCloseRequested(ctx.windowId, async () => (await confirmDiscard("closing")) ? undefined : false); } catch { off = null; }
  b.own(off);
  toolbar();
  const want = typeof args?.path === "string" ? args.path : "";
  if (want) loadFile(want);
  paint();
  requestAnimationFrame(() => area.focus({ preventScroll: true }));
  return () => b.dispose();
}

export const notesApp: SystemApp = {
  id: "notes", name: "Notes", icon: appIcon("notes", "#e0b73a"), width: 640, height: 480, minWidth: 320, minHeight: 240, pinned: false, mount,
};
