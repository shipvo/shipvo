// File dialogs (open, save) that browse the simulated fs, and message boxes. Drawn as real dialogs in the overlay.
import type { DesktopFs, DesktopOS, FileFilter, MessageBoxOptions, MessageBoxResult, OpenDialogOptions, SaveDialogOptions } from "../types.ts";
import { clear, css, h } from "./dom.ts";
import type { PathApi } from "./pathlib.ts";

export type DialogRecord = { id: number; kind: "open" | "save" | "message"; el: HTMLElement; windowId?: string; summary(): string; cancel(): void };

export type DialogCtx = {
  doc: Document;
  overlay(): HTMLElement;
  os(): DesktopOS;
  fs: DesktopFs;
  pathApi(): PathApi;
  resolve(p: string): string;
  places(): { name: string; path: string }[];
  register(rec: DialogRecord): void;
  unregister(rec: DialogRecord): void;
  nextId(): number;
};

function shell(ctx: DialogCtx, kind: string, label: string, windowId?: string): { scrim: HTMLElement; dlg: HTMLElement; title: HTMLElement } {
  const doc = ctx.doc;
  const scrim = h(doc, "div", { "data-part": "dialog-scrim" });
  // The scrim only blocks pointer events behind the dialog; the frame dims the desktop with the dialog's own shadow.
  css(scrim, { position: "absolute", left: "0", top: "0", right: "0", bottom: "0", zIndex: "30", pointerEvents: "auto" });
  const dlg = h(doc, "div", { "data-part": "dialog", role: "dialog", "aria-modal": "true", "aria-label": label, class: "sd-dialog", "data-kind": kind, "data-window-id": windowId, tabindex: "-1" });
  const title = h(doc, "h2", { class: "sd-dialog-title", text: label });
  dlg.appendChild(title); scrim.appendChild(dlg);
  return { scrim, dlg, title };
}

const button = (ctx: DialogCtx, text: string, primary: boolean, onClick: () => void, extra: Record<string, string> = {}) => {
  const b = h(ctx.doc, "button", { type: "button", class: primary ? "sd-button sd-button-primary" : "sd-button", text, ...extra });
  b.addEventListener("click", onClick);
  return b;
};

// ---- message box ----

export function messageBox(ctx: DialogCtx, o: MessageBoxOptions, done: (r: MessageBoxResult, how: string) => void): DialogRecord {
  const doc = ctx.doc;
  const buttons = o.buttons && o.buttons.length ? o.buttons : ["OK"];
  const label = o.title || o.message;
  const { scrim, dlg } = shell(ctx, "message", label, o.windowId);
  dlg.setAttribute("data-type", o.type ?? "none");
  // Electron: cancelId defaults to the first button labelled "cancel" or "no", else 0.
  const cancelGuess = buttons.findIndex((b) => /^(cancel|no)$/i.test(b.trim()));
  const cancelId = o.cancelId ?? (cancelGuess >= 0 ? cancelGuess : 0);
  const defaultId = o.defaultId ?? 0;
  let checked = false; let finished = false;
  dlg.appendChild(h(doc, "span", { class: "sd-dialog-icon", "aria-hidden": "true", "data-type": o.type ?? "none" }));
  const text = h(doc, "p", { class: "sd-dialog-text", "data-role": "message" }, [h(doc, "span", { "data-role": "message-text", text: o.message })]);
  if (o.detail) text.appendChild(h(doc, "span", { class: "sd-dialog-detail", "data-role": "detail", text: o.detail }));
  dlg.appendChild(text);
  if (o.checkboxLabel) {
    const box = h(doc, "input", { type: "checkbox", "aria-label": o.checkboxLabel });
    box.addEventListener("change", () => { checked = !!(box as HTMLInputElement).checked; });
    box.addEventListener("click", () => { checked = !!(box as HTMLInputElement).checked; });
    const lab = h(doc, "label", {}, [box, h(doc, "span", { text: o.checkboxLabel })]);
    dlg.appendChild(lab);
  }
  const row = h(doc, "div", { class: "sd-dialog-buttons", "data-role": "buttons" });
  const rec: DialogRecord = {
    id: ctx.nextId(), kind: "message", el: dlg, windowId: o.windowId,
    summary: () => `message box "${label}": ${o.message}${o.detail ? " (" + o.detail + ")" : ""}; buttons: ${buttons.join(" | ")}`,
    cancel: () => finish(cancelId, "cancel"),
  };
  function finish(response: number, how: string) {
    if (finished) return; finished = true;
    scrim.remove(); ctx.unregister(rec);
    done({ response, checked }, how);
  }
  // Button order follows the platform: windows puts the "do it" button first and the cancel button last;
  // mac and linux put the cancel button first and the default button last.
  const indexes = buttons.map((_b, i) => i);
  const primary = indexes.includes(defaultId) ? defaultId : 0;
  const cancelIdx = indexes.includes(cancelId) && cancelId !== primary ? cancelId : -1;
  const others = indexes.filter((i) => i !== primary && i !== cancelIdx);
  const ordered = ctx.os() === "windows"
    ? [primary, ...others, ...(cancelIdx >= 0 ? [cancelIdx] : [])]
    : [...(cancelIdx >= 0 ? [cancelIdx] : []), ...others, primary];
  for (const i of ordered) row.appendChild(button(ctx, buttons[i], i === defaultId, () => finish(i, "button"), { "data-index": String(i) }));
  dlg.appendChild(row);
  dlg.addEventListener("keydown", (e: Event) => { if ((e as KeyboardEvent).key === "Escape") { e.preventDefault?.(); finish(cancelId, "escape"); } });
  ctx.overlay().appendChild(scrim); ctx.register(rec);
  (Array.from(row.children).find((c) => c.getAttribute("data-index") === String(defaultId)) as HTMLElement | undefined)?.focus?.();
  return rec;
}

// ---- file dialogs ----

function extOf(name: string): string { const i = name.lastIndexOf("."); return i <= 0 ? "" : name.slice(i + 1).toLowerCase(); }
function passes(f: FileFilter | undefined, name: string): boolean {
  if (!f || !f.extensions.length || f.extensions.includes("*")) return true;
  return f.extensions.some((x) => x.replace(/^\./, "").toLowerCase() === extOf(name));
}

type FileOpts = (OpenDialogOptions | SaveDialogOptions) & { properties?: OpenDialogOptions["properties"] };

export function fileDialog(ctx: DialogCtx, mode: "open" | "save", o: FileOpts, done: (paths: string[] | null, how: string) => void): DialogRecord {
  const doc = ctx.doc; const api = ctx.pathApi();
  let props = mode === "open" ? (o.properties && o.properties.length ? o.properties : ["openFile" as const]) : [];
  // On windows and linux an open dialog is either a file picker or a folder picker: with both, the folder picker wins.
  if (ctx.os() !== "mac" && props.includes("openFile") && props.includes("openDirectory")) props = props.filter((p) => p !== "openFile");
  const wantFiles = mode === "save" || props.includes("openFile");
  const wantDirs = mode === "open" && props.includes("openDirectory");
  const showHidden = !!(o as { showHiddenFiles?: boolean }).showHiddenFiles;
  const multi = mode === "open" && props.includes("multiSelections");
  const label = o.title || (mode === "open" ? (wantDirs && !wantFiles ? "Select Folder" : "Open") : "Save");
  const filters = o.filters ?? [];
  const { scrim, dlg } = shell(ctx, mode, label, o.windowId);

  // Where to start: a folder, or a file whose folder we open and whose name we fill in.
  let dirPath = ctx.places().find((p) => p.name === "Downloads")?.path ?? api.resolve("/", "/");
  let nameValue = "";
  if (o.defaultPath) {
    const abs = ctx.resolve(o.defaultPath); const st = ctx.fs.stat(abs);
    if (st?.isDirectory) dirPath = abs;
    else { const parent = api.dirname(abs); if (ctx.fs.stat(parent)?.isDirectory) dirPath = parent; if (mode === "save") nameValue = api.basename(abs); }
  }
  let filterIdx = 0; let selected: string[] = []; let finished = false; let confirmReplace = "";

  const where = h(doc, "input", { type: "text", "aria-label": "Location", "data-role": "location", value: dirPath });
  css(where, { flex: "1" });
  const up = button(ctx, "Up", false, () => go(api.dirname(dirPath)), { "aria-label": "Up one folder", "data-role": "up" });
  const nav = h(doc, "nav", { class: "sd-dialog-places", "aria-label": "Places", "data-role": "places" });
  const placeButtons: { path: string; el: HTMLElement }[] = [];
  for (const p of ctx.places()) {
    const b = h(doc, "button", { type: "button", class: "sd-dialog-place", "data-role": "place", text: p.name });
    b.addEventListener("click", () => go(p.path));
    nav.appendChild(b); placeButtons.push({ path: p.path, el: b });
  }
  const list = h(doc, "div", { role: "listbox", "aria-label": "Files", class: "sd-file-list", "data-role": "files", "aria-multiselectable": multi ? "true" : "false" });
  const status = h(doc, "p", { role: "status", "data-role": "status", text: "" });
  const nameInput = h(doc, "input", { type: "text", "aria-label": "File name", "data-role": "name", value: nameValue });
  const select = h(doc, "select", { "aria-label": "File type", "data-role": "filter" });
  filters.forEach((f, i) => select.appendChild(h(doc, "option", { value: String(i), text: `${f.name} (${f.extensions.map((x) => "*." + x.replace(/^\./, "")).join(", ")})` })));
  select.appendChild(h(doc, "option", { value: String(filters.length), text: "All files (*.*)" }));
  const primaryLabel = (o as { buttonLabel?: string }).buttonLabel || (mode === "save" ? "Save" : wantDirs && !wantFiles ? "Select Folder" : "Open");
  const primary = button(ctx, primaryLabel, true, () => confirm(), { "data-role": "confirm" });
  const cancelBtn = button(ctx, "Cancel", false, () => finish(null, "cancel"), { "data-role": "cancel" });

  function activeFilter(): FileFilter | undefined { return filterIdx < filters.length ? filters[filterIdx] : undefined; }
  const fullPath = (name: string) => api.join(dirPath, name);

  function go(path: string) {
    const abs = ctx.resolve(path);
    const st = ctx.fs.stat(abs);
    if (!st?.isDirectory) { setStatus(st ? "Not a folder: " + abs : "Folder not found: " + abs); return; }
    dirPath = abs; selected = []; confirmReplace = ""; setStatus("");
    (where as HTMLInputElement).value = dirPath;
    render();
  }
  function setStatus(t: string) { status.textContent = t; }

  function canConfirm(): boolean {
    if (mode === "save") return (nameInput as HTMLInputElement).value.trim() !== "";
    return selected.length > 0 || (wantDirs && !wantFiles);
  }
  function render() {
    clear(list);
    for (const p of placeButtons) { if (p.path === dirPath) p.el.setAttribute("aria-current", "true"); else p.el.removeAttribute("aria-current"); }
    let entries: { name: string; isDirectory: boolean }[] = [];
    try { entries = ctx.fs.readdir(dirPath); } catch { setStatus("Cannot read " + dirPath); }
    entries = entries.filter((e) => (showHidden || !e.name.startsWith(".")) && (e.isDirectory || passes(activeFilter(), e.name)));
    entries.sort((a, b) => (a.isDirectory === b.isDirectory ? 0 : a.isDirectory ? -1 : 1));
    for (const e of entries) {
      const selectable = e.isDirectory ? wantDirs : wantFiles && mode === "open";
      const isSel = selected.includes(e.name);
      const row = h(doc, "button", {
        type: "button", role: "option", class: "sd-file-row", "data-name": e.name, "data-kind": e.isDirectory ? "folder" : "file", "data-directory": e.isDirectory ? "true" : undefined,
        "aria-label": e.isDirectory ? e.name + ", folder" : e.name, "aria-selected": String(isSel),
        "aria-disabled": mode === "open" && !e.isDirectory && !wantFiles ? "true" : undefined, text: e.name,
      });
          row.addEventListener("click", () => {
        if (e.isDirectory) {
          if (selectable) pick(e.name); else go(fullPath(e.name));
        } else if (mode === "save") { (nameInput as HTMLInputElement).value = e.name; confirmReplace = ""; refreshButtons(); }
        else if (wantFiles) pick(e.name);
      });
      row.addEventListener("dblclick", () => { if (e.isDirectory) go(fullPath(e.name)); else if (mode === "open" && wantFiles) { selected = [e.name]; confirm(); } });
      row.addEventListener("keydown", (ev: Event) => { if ((ev as KeyboardEvent).key === "Enter" && e.isDirectory) { ev.preventDefault?.(); go(fullPath(e.name)); } });
      list.appendChild(row);
    }
    if (!entries.length) list.appendChild(h(doc, "p", { "data-role": "empty", text: "This folder is empty" }));
    refreshButtons();
  }
  function pick(name: string) {
    if (multi) selected = selected.includes(name) ? selected.filter((n) => n !== name) : [...selected, name];
    else selected = [name];
    render();
  }
  function refreshButtons() {
    if (canConfirm()) primary.removeAttribute("disabled"); else primary.setAttribute("disabled", "");
    primary.textContent = confirmReplace ? "Replace" : primaryLabel;
  }
  function confirm() {
    if (!canConfirm()) return;
    if (mode === "open") {
      const paths = selected.length ? selected.map(fullPath) : [dirPath];
      finish(paths, "button"); return;
    }
    let name = (nameInput as HTMLInputElement).value.trim();
    const f = activeFilter();
    const ext = f?.extensions.find((x) => x !== "*");
    if (ext && !api.extname(name)) name += "." + ext.replace(/^\./, "");
    const target = api.resolve(dirPath, name);
    const st = ctx.fs.stat(target);
    if (st?.isDirectory) { go(target); return; }
    if (st && confirmReplace !== target) { confirmReplace = target; setStatus(`${api.basename(target)} already exists. Choose Replace to overwrite it.`); refreshButtons(); return; }
    finish([target], "button");
  }
  function finish(paths: string[] | null, how: string) {
    if (finished) return; finished = true;
    scrim.remove(); ctx.unregister(rec);
    done(paths, how);
  }

  where.addEventListener("keydown", (e: Event) => {
    if ((e as KeyboardEvent).key !== "Enter") return;
    e.preventDefault?.();
    const typed = ctx.resolve((where as HTMLInputElement).value);
    const st = ctx.fs.stat(typed);
    if (st?.isDirectory) go(typed);
    else if (st && mode === "open" && wantFiles) { go(api.dirname(typed)); selected = [api.basename(typed)]; render(); }
    else setStatus("Folder not found: " + typed);
  });
  select.addEventListener("change", () => { filterIdx = Number((select as HTMLSelectElement).value) || 0; selected = []; render(); });
  nameInput.addEventListener("input", () => { confirmReplace = ""; refreshButtons(); });
  nameInput.addEventListener("keydown", (e: Event) => { if ((e as KeyboardEvent).key === "Enter") { e.preventDefault?.(); confirm(); } });
  dlg.addEventListener("keydown", (e: Event) => { if ((e as KeyboardEvent).key === "Escape") { e.preventDefault?.(); finish(null, "escape"); } });

  const bar = h(doc, "div", { class: "sd-dialog-path", "data-role": "location-bar" }, [up, where]);
  css(bar, { display: "flex", gap: "4px" });
  dlg.appendChild(nav); dlg.appendChild(bar); dlg.appendChild(list);
  if (mode === "save") dlg.appendChild(h(doc, "label", { class: "sd-dialog-filename" }, [h(doc, "span", { text: "File name" }), nameInput]));
  if (mode === "save" || filters.length) dlg.appendChild(h(doc, "label", { class: "sd-dialog-filter" }, [h(doc, "span", { text: "File type" }), select]));
  dlg.appendChild(status);
  dlg.appendChild(h(doc, "div", { class: "sd-dialog-buttons", "data-role": "buttons" }, [cancelBtn, primary]));

  const rec: DialogRecord = {
    id: ctx.nextId(), kind: mode, el: dlg, windowId: o.windowId,
    summary: () => {
      let names = ""; try { names = ctx.fs.readdir(dirPath).filter((e) => e.isDirectory || passes(activeFilter(), e.name)).map((e) => e.name + (e.isDirectory ? "/" : "")).join(", "); } catch { /* unreadable */ }
      return `${mode} dialog "${label}" in ${dirPath}: ${names || "empty"}; ${mode === "save" ? "name: " + ((nameInput as HTMLInputElement).value || "(none)") : "selected: " + (selected.join(", ") || "(none)")}`;
    },
    cancel: () => finish(null, "cancel"),
  };
  ctx.overlay().appendChild(scrim); ctx.register(rec);
  render();
  (mode === "save" ? nameInput : list.children[0] as HTMLElement | undefined ?? primary)?.focus?.();
  return rec;
}
