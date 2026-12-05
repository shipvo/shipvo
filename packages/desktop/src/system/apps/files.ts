// Files: browses the simulated file system. Sidebar, path bar, history, list and grid views, sort, new folder, rename, trash.
import type { SystemApp, SystemAppContext } from "../types.ts";
import type { MenuItem } from "../../types.ts";
import { appIcon, boot, btn, clear, fmtDate, fmtSize, h, ico, onFsChange, svg } from "./kit.ts";
import {
  type Entry, type SortKey, checkNewName, crumbs, ensureDir, fsMessage, imageDataUrl, isImageName, isTextName, listDir, moveToTrash, newFolderName,
  parentOf, places, sortEntries, trashLabel, trashPath,
} from "./files-model.ts";

function mount(el: HTMLElement, ctx: SystemAppContext, args?: Record<string, unknown>): () => void {
  const b = boot(el, ctx, "files");
  const host = ctx.host;
  const fh = { fs: host.fs, paths: host.paths, get os() { return ctx.os(); } };
  const trash = () => trashPath(fh);

  let cwd = host.paths.get("home");
  let back: string[] = []; let fwd: string[] = [];
  let view: "list" | "grid" = "list";
  let sortKey: SortKey = "name"; let sortDir: 1 | -1 = 1;
  let entries: Entry[] = [];
  let selected = new Set<string>(); let anchor: string | null = null; let cursor: string | null = null;
  let renaming: string | null = null;
  let status = ""; let statusErr = false;
  let editingPath = false;
  let typeahead = ""; let typeTimer: ReturnType<typeof setTimeout> | undefined;
  let thumbs = new Map<string, string>();

  const inTrash = () => cwd === trash();
  const placeList = () => places(fh);

  // ---- layout ----
  const sidebar = h("nav", { class: "sa-side sa-files-side", "data-part": "sidebar", "aria-label": "Places" });
  const bar = h("div", { class: "sa-bar sa-files-bar", "data-part": "toolbar", role: "toolbar", "aria-label": "Files toolbar" });
  const pathWrap = h("div", { class: "sa-pathwrap", "data-part": "path-bar" });
  const listBox = h("div", { class: "sa-files-list", "data-part": "file-list", tabindex: "0", role: "listbox", "aria-label": "Files and folders", "aria-multiselectable": "true" });
  const statusBar = h("div", { class: "sa-status", "data-part": "status-line", role: "status", "aria-live": "polite" });
  const main = h("div", { class: "sa-files-main" }, listBox);
  const topArea = h("div", { class: "sa-files-top" }, bar);
  const body = h("div", { class: "sa-files-body" }, sidebar, main);
  b.root.append(topArea, body, statusBar);

  // ---- navigation ----
  function go(path: string, push = true, select?: string) {
    let list: Entry[];
    try {
      const st = host.fs.stat(path);
      if (!st) throw Object.assign(new Error("missing"), { code: "ENOENT" });
      if (!st.isDirectory) throw Object.assign(new Error("not a dir"), { code: "ENOTDIR" });
      list = listDir(fh, path);
    } catch (e) { setStatus(`Cannot open "${path}". ${fsMessage(e)}`, true); render(); return; }
    if (push && path !== cwd) { back.push(cwd); fwd = []; }
    cwd = path; entries = sortEntries(list, sortKey, sortDir);
    selected = new Set(select ? [select] : []); anchor = cursor = select ?? null; renaming = null; editingPath = false;
    thumbs = new Map();
    setStatus("");
    const folder = inTrash() ? trashLabel(ctx.os()) : host.paths.basename(cwd) || cwd;
    ctx.setTitle(ctx.os() === "mac" ? folder : `${folder} - Files`);
    ctx.record("system.files.navigate", { path });
    render();
    if (select) requestAnimationFrame(() => listBox.querySelector(`[data-name="${CSS.escape(select)}"]`)?.scrollIntoView({ block: "nearest" }));
  }
  function reload(keep = true) {
    try { entries = sortEntries(listDir(fh, cwd), sortKey, sortDir); } catch { go(parentOf(fh, cwd) ?? host.paths.get("home"), false); return; }
    if (keep) { const names = new Set(entries.map((e) => e.name)); for (const s of [...selected]) if (!names.has(s)) selected.delete(s); }
    render();
  }
  const goBack = () => { const p = back.pop(); if (p !== undefined) { fwd.push(cwd); go(p, false); } };
  const goFwd = () => { const p = fwd.pop(); if (p !== undefined) { back.push(cwd); go(p, false); } };
  const goUp = () => { const p = parentOf(fh, cwd); if (p) go(p); };

  function setStatus(msg: string, err = false) { status = msg; statusErr = err; }

  // ---- actions ----
  function openEntry(e: Entry) {
    if (e.isDir) { go(e.path); return; }
    ctx.record("system.files.open", { path: e.path });
    if (isImageName(e.name) && e.ext !== ".svg") { ctx.openApp("photos", { path: e.path }); return; }
    if (e.ext === ".svg") { ctx.openApp("photos", { path: e.path }); return; }
    if (isTextName(e.name)) { ctx.openApp("notes", { path: e.path }); return; }
    void host.shell.openPath(e.path);
    setStatus(`No app for ${e.kind.toLowerCase()}s in the simulator. Asked the host to open "${e.name}".`); render();
  }
  function newFolder() {
    if (inTrash()) return;
    const name = newFolderName(fh, cwd);
    try { host.fs.mkdir(host.paths.join(cwd, name)); } catch (e) { setStatus(fsMessage(e), true); render(); return; }
    ctx.record("system.files.newFolder", { path: host.paths.join(cwd, name) });
    entries = sortEntries(listDir(fh, cwd), sortKey, sortDir);
    selected = new Set([name]); anchor = cursor = name; renaming = name; setStatus("");
    render();
  }
  function startRename() { const n = [...selected]; if (n.length === 1 && !inTrash()) { renaming = n[0]; render(); } }
  function commitRename(from: string, to: string) {
    renaming = null;
    if (to === from) { render(); return; }
    const bad = checkNewName(to);
    if (bad) { setStatus(bad, true); render(); return; }
    try { host.fs.rename(host.paths.join(cwd, from), host.paths.join(cwd, to.trim())); }
    catch (e) { setStatus(fsMessage(e), true); render(); return; }
    ctx.record("system.files.rename", { from, to });
    reload(false); selected = new Set([to.trim()]); anchor = cursor = to.trim(); setStatus(""); render();
  }
  async function deleteSelected() {
    const names = [...selected]; if (!names.length) return;
    try {
      if (inTrash()) {
        const r = await host.dialog.message({ type: "warning", title: "Delete permanently", message: names.length === 1 ? `Permanently delete "${names[0]}"?` : `Permanently delete ${names.length} items?`, detail: "This cannot be undone.", buttons: ["Delete", "Cancel"], defaultId: 1, cancelId: 1, windowId: ctx.windowId });
        if (r.response !== 0) return;
        for (const n of names) host.fs.rm(host.paths.join(cwd, n), { recursive: true });
        ctx.record("system.files.deleteForever", { names });
      } else {
        for (const n of names) moveToTrash(fh, host.paths.join(cwd, n));
        ctx.record("system.files.trash", { names });
      }
      setStatus(inTrash() ? "Deleted." : `Moved ${names.length === 1 ? `"${names[0]}"` : names.length + " items"} to ${trashLabel(ctx.os())}.`);
    } catch (e) { setStatus(fsMessage(e), true); }
    selected = new Set(); cursor = anchor = null; reload(false);
  }
  async function emptyTrash() {
    if (!entries.length) return;
    const r = await host.dialog.message({ type: "warning", title: `Empty ${trashLabel(ctx.os())}`, message: `Permanently delete all ${entries.length} items?`, detail: "This cannot be undone.", buttons: ["Empty", "Cancel"], defaultId: 1, cancelId: 1, windowId: ctx.windowId });
    if (r.response !== 0) return;
    try { for (const e of entries) host.fs.rm(e.path, { recursive: true }); setStatus(`${trashLabel(ctx.os())} is empty.`); ctx.record("system.files.emptyTrash"); } catch (e) { setStatus(fsMessage(e), true); }
    reload(false);
  }
  async function contextMenu(e: MouseEvent, entry: Entry | null) {
    e.preventDefault();
    if (entry && !selected.has(entry.name)) { selected = new Set([entry.name]); anchor = cursor = entry.name; render(); }
    const items: MenuItem[] = entry
      ? [{ id: "open", label: "Open" }, { type: "separator" }, ...(inTrash() ? [] : [{ id: "rename", label: "Rename" }]), { id: "delete", label: inTrash() ? "Delete permanently" : `Move to ${trashLabel(ctx.os())}` }]
      : [...(inTrash() ? [{ id: "empty", label: `Empty ${trashLabel(ctx.os())}` }] : [{ id: "new", label: "New folder" }]), { id: "refresh", label: "Refresh" }];
    let id: string | null = null;
    try { id = await host.menu.popup(items); } catch { id = null; }
    if (id === "open" && entry) openEntry(entry);
    else if (id === "rename") startRename();
    else if (id === "delete") void deleteSelected();
    else if (id === "new") newFolder();
    else if (id === "empty") void emptyTrash();
    else if (id === "refresh") reload();
  }

  // ---- selection ----
  function select(name: string, mode: "one" | "toggle" | "range") {
    if (mode === "toggle") { if (selected.has(name)) selected.delete(name); else selected.add(name); anchor = name; }
    else if (mode === "range" && anchor) {
      const names = entries.map((e) => e.name); const a = names.indexOf(anchor); const z = names.indexOf(name);
      selected = new Set(names.slice(Math.min(a, z), Math.max(a, z) + 1));
    } else { selected = new Set([name]); anchor = name; }
    cursor = name; render(true);
  }
  function move(delta: number, shift: boolean) {
    if (!entries.length) return;
    const names = entries.map((e) => e.name);
    const i = cursor ? names.indexOf(cursor) : -1;
    const n = names[Math.min(names.length - 1, Math.max(0, i < 0 ? (delta > 0 ? 0 : names.length - 1) : i + delta))];
    if (shift) { if (!anchor) anchor = cursor ?? n; select(n, "range"); } else select(n, "one");
  }
  const cols = () => { if (view !== "grid") return 1; const w = listBox.clientWidth || 600; return Math.max(1, Math.floor(w / 104)); };

  // ---- rendering ----
  function iconFor(e: Entry, size: number): HTMLElement {
    const g = e.isDir ? "folder" : isImageName(e.name) ? "image" : isTextName(e.name) ? "doc" : "file";
    return h("span", { class: `sa-fileicon sa-fileicon-${e.isDir ? "dir" : "file"}`, html: svg(g, size), "aria-hidden": "true" });
  }
  function thumb(e: Entry): HTMLElement | null {
    if (view !== "grid" || e.isDir || !isImageName(e.name) || e.size > 600_000) return null;
    let url = thumbs.get(e.path);
    if (url === undefined) { url = imageDataUrl(fh, e.path) ?? ""; thumbs.set(e.path, url); }
    return url ? h("img", { class: "sa-thumb", src: url, alt: "", draggable: "false" }) : null;
  }
  function row(e: Entry): HTMLElement {
    const sel = selected.has(e.name);
    const nameCell = renaming === e.name ? renameInput(e) : h("span", { class: "sa-fname", text: e.name, title: e.name });
    const attrs = { class: "sa-frow", role: "option", "aria-selected": String(sel), "data-part": "file-item", "data-name": e.name, "data-kind": e.isDir ? "folder" : "file", "data-selected": String(sel), "data-cursor": String(cursor === e.name), id: `sa-f-${btoa(unescape(encodeURIComponent(e.name))).replace(/=/g, "")}` };
    const el = view === "list"
      ? h("div", attrs, h("span", { class: "sa-fcell sa-fcell-name" }, iconFor(e, 18), nameCell), h("span", { class: "sa-fcell sa-fcell-mod", text: fmtDate(e.mtime) }), h("span", { class: "sa-fcell sa-fcell-kind", text: e.kind }), h("span", { class: "sa-fcell sa-fcell-size", text: e.isDir ? "" : fmtSize(e.size) }))
      : h("div", attrs, h("span", { class: "sa-ftile" }, thumb(e) ?? iconFor(e, 40)), nameCell);
    el.addEventListener("click", (ev) => { if (renaming) return; select(e.name, (ev as MouseEvent).shiftKey ? "range" : (ev as MouseEvent).ctrlKey || (ev as MouseEvent).metaKey ? "toggle" : "one"); });
    el.addEventListener("dblclick", () => { if (!renaming) openEntry(e); });
    el.addEventListener("contextmenu", (ev) => { void contextMenu(ev as MouseEvent, e); });
    return el;
  }
  function renameInput(e: Entry): HTMLElement {
    const inp = h("input", { class: "sa-rename", "data-part": "rename-input", "aria-label": `Rename ${e.name}`, value: e.name, spellcheck: "false" }) as HTMLInputElement;
    inp.value = e.name;
    let done = false;
    const finish = (commit: boolean) => { if (done) return; done = true; if (commit) commitRename(e.name, inp.value); else { renaming = null; render(); } };
    inp.addEventListener("keydown", (ev) => { ev.stopPropagation(); if (ev.key === "Enter") { ev.preventDefault(); finish(true); } else if (ev.key === "Escape") { ev.preventDefault(); finish(false); } });
    inp.addEventListener("blur", () => finish(true));
    inp.addEventListener("click", (ev) => ev.stopPropagation());
    inp.addEventListener("dblclick", (ev) => ev.stopPropagation());
    requestAnimationFrame(() => { inp.focus(); const dot = e.isDir ? -1 : e.name.lastIndexOf("."); inp.setSelectionRange(0, dot > 0 ? dot : e.name.length); });
    return inp;
  }

  function sidebarEl() {
    clear(sidebar);
    const mac = ctx.os() === "mac";
    sidebar.appendChild(h("div", { class: "sa-side-title", text: mac ? "Favourites" : "Places" }));
    for (const p of placeList()) {
      const cur = cwd === p.path;
      sidebar.appendChild(h("button", { type: "button", class: "sa-side-item", "data-part": "place", "data-place": p.id, "aria-label": p.label, "aria-current": cur ? "page" : null, onclick: () => go(p.path) }, ico(p.glyph, 16), h("span", { text: p.label })));
    }
    sidebar.appendChild(h("div", { class: "sa-side-gap" }));
    sidebar.appendChild(h("button", { type: "button", class: "sa-side-item", "data-part": "place", "data-place": "trash", "aria-label": trashLabel(ctx.os()), "aria-current": inTrash() ? "page" : null, onclick: () => { ensureDir(fh, trash()); go(trash()); } }, ico("trash", 16), h("span", { text: trashLabel(ctx.os()) })));
  }

  function toolbar() {
    clear(bar);
    const os = ctx.os();
    const nav = h("div", { class: "sa-group sa-nav" },
      btn({ icon: "back", label: "Back", part: "back", onclick: goBack, disabled: !back.length }),
      btn({ icon: "forward", label: "Forward", part: "forward", onclick: goFwd, disabled: !fwd.length }),
      btn({ icon: "up", label: "Up one level", part: "up", onclick: goUp, disabled: !parentOf(fh, cwd) }),
    );
    const sortSel = h("select", { class: "sa-select", "data-part": "sort", "aria-label": "Sort by", onchange: (e: Event) => { sortKey = (e.target as HTMLSelectElement).value as SortKey; reload(); } },
      ...(["name", "modified", "size", "kind"] as SortKey[]).map((k) => h("option", { value: k, selected: k === sortKey, text: `Sort: ${k[0].toUpperCase()}${k.slice(1)}` }))) as HTMLSelectElement;
    sortSel.value = sortKey;
    const sortDirBtn = btn({ icon: "sort", label: sortDir === 1 ? "Ascending" : "Descending", part: "sort-direction", onclick: () => { sortDir = (sortDir === 1 ? -1 : 1) as 1 | -1; reload(); }, pressed: sortDir === -1 });
    const views = h("div", { class: "sa-seg sa-seg-icons", role: "radiogroup", "aria-label": "View" },
      h("button", { type: "button", role: "radio", class: "sa-seg-item", "data-part": "view-list", "aria-label": "List view", title: "List view", "aria-checked": String(view === "list"), onclick: () => { view = "list"; render(); } }, ico("list", 16)),
      h("button", { type: "button", role: "radio", class: "sa-seg-item", "data-part": "view-grid", "aria-label": "Grid view", title: "Grid view", "aria-checked": String(view === "grid"), onclick: () => { view = "grid"; render(); } }, ico("grid", 16)));
    const newBtn = inTrash()
      ? btn({ icon: "trash", text: "Empty", label: `Empty ${trashLabel(os)}`, part: "empty-trash", onclick: () => void emptyTrash(), disabled: !entries.length })
      : btn({ icon: "plus", text: os === "mac" ? "" : "New folder", label: "New folder", part: "new-folder", onclick: newFolder });
    const one = selected.size === 1;
    const rename = btn({ icon: "edit", label: "Rename", part: "rename", onclick: startRename, disabled: !one || inTrash() });
    const del = btn({ icon: "trash", label: inTrash() ? "Delete permanently" : `Move to ${trashLabel(os)}`, part: "delete", onclick: () => void deleteSelected(), disabled: !selected.size });
    const tools = h("div", { class: "sa-group sa-tools" }, newBtn, rename, del);
    const view_ = h("div", { class: "sa-group sa-view" }, sortSel, sortDirBtn, views);
    pathBar();
    if (os === "mac") { bar.append(nav, h("div", { class: "sa-bar-title", text: host.paths.basename(cwd) || cwd }), tools, view_); }
    else if (os === "linux") { bar.append(nav, pathWrap, view_, tools); }
    else { bar.append(nav, pathWrap, tools, view_); }
  }

  function pathBar() {
    clear(pathWrap);
    if (editingPath) {
      const inp = h("input", { class: "sa-input sa-pathinput", "data-part": "path-input", "aria-label": "Path", value: cwd, spellcheck: "false" }) as HTMLInputElement;
      inp.value = cwd;
      let done = false;
      const finish = (ok: boolean) => { if (done) return; done = true; editingPath = false; if (ok && inp.value.trim() && inp.value.trim() !== cwd) go(host.paths.join(inp.value.trim().replace(/^~/, host.paths.get("home")))); else render(); };
      inp.addEventListener("keydown", (e) => { e.stopPropagation(); if (e.key === "Enter") finish(true); else if (e.key === "Escape") finish(false); });
      inp.addEventListener("blur", () => finish(false));
      pathWrap.appendChild(inp);
      requestAnimationFrame(() => { inp.focus(); inp.select(); });
      return;
    }
    const nav = h("div", { class: "sa-crumbs", role: "navigation", "aria-label": "Path" });
    const parts = crumbs(fh, cwd);
    parts.forEach((c, i) => {
      if (i > 0) nav.appendChild(h("span", { class: "sa-crumb-sep", html: svg("forward", 10), "aria-hidden": "true" }));
      nav.appendChild(h("button", { type: "button", class: "sa-crumb", "data-part": "path-crumb", "aria-label": c.label, "aria-current": i === parts.length - 1 ? "page" : null, onclick: () => go(c.path) }, c.label));
    });
    const hit = h("div", { class: "sa-crumbs-fill", "data-part": "path-edit", title: "Edit path (Ctrl+L)", onclick: () => { editingPath = true; pathBar(); } });
    pathWrap.append(nav, hit);
  }

  function listHeader(): HTMLElement {
    const cell = (key: SortKey, label: string, cls: string) => h("button", { type: "button", class: `sa-fcell sa-fhead ${cls}`, "data-part": "column-header", "data-key": key, "aria-label": `Sort by ${label}`, "aria-sort": sortKey === key ? (sortDir === 1 ? "ascending" : "descending") : "none", onclick: () => { if (sortKey === key) sortDir = (sortDir === 1 ? -1 : 1) as 1 | -1; else { sortKey = key; sortDir = 1; } reload(); } },
      label, sortKey === key ? h("span", { class: "sa-sortmark", html: svg(sortDir === 1 ? "up" : "down", 10) }) : null);
    return h("div", { class: "sa-frow sa-fheader", role: "presentation" }, cell("name", "Name", "sa-fcell-name"), cell("modified", "Date modified", "sa-fcell-mod"), cell("kind", "Type", "sa-fcell-kind"), cell("size", "Size", "sa-fcell-size"));
  }

  function render(keepFocus = false) {
    const hadFocus = keepFocus || b.root.contains(document.activeElement) && document.activeElement === listBox;
    sidebarEl(); toolbar();
    clear(listBox);
    listBox.setAttribute("data-view", view);
    if (view === "list") listBox.appendChild(listHeader());
    if (!entries.length) {
      listBox.appendChild(h("div", { class: "sa-empty", "data-part": "empty-state" }, h("span", { class: "sa-empty-icon", html: svg(inTrash() ? "trash" : "folder", 40) }), h("strong", { text: inTrash() ? `${trashLabel(ctx.os())} is empty` : "This folder is empty" }), h("span", { class: "sa-dim", text: inTrash() ? "Items you delete show up here." : "Right-click to create a new folder." })));
    } else {
      const wrap = view === "grid" ? h("div", { class: "sa-fgrid" }) : listBox;
      for (const e of entries) wrap.appendChild(row(e));
      if (view === "grid") listBox.appendChild(wrap);
    }
    if (cursor) listBox.setAttribute("aria-activedescendant", listBox.querySelector(`[data-name="${CSS.escape(cursor)}"]`)?.id ?? "");
    else listBox.removeAttribute("aria-activedescendant");
    const sel = [...selected]; const total = entries.length;
    const selSize = entries.filter((e) => selected.has(e.name) && !e.isDir).reduce((a, e) => a + e.size, 0);
    statusBar.textContent = status || (sel.length ? `${sel.length} selected${selSize ? ` (${fmtSize(selSize)})` : ""} of ${total} item${total === 1 ? "" : "s"}` : `${total} item${total === 1 ? "" : "s"}`);
    statusBar.toggleAttribute("data-error", statusErr);
    if (hadFocus && !renaming && !editingPath) listBox.focus({ preventScroll: true });
    const c = listBox.querySelector('[data-cursor="true"]'); if (c && hadFocus) (c as HTMLElement).scrollIntoView({ block: "nearest" });
  }

  // ---- keyboard ----
  b.root.addEventListener("keydown", (e) => {
    const ev = e as KeyboardEvent;
    const mod = ev.ctrlKey || ev.metaKey;
    const t = ev.target as HTMLElement;
    if (t.tagName === "INPUT" || t.tagName === "SELECT") return;
    const k = ev.key;
    if (ev.altKey && k === "ArrowLeft") { ev.preventDefault(); goBack(); }
    else if (ev.altKey && k === "ArrowRight") { ev.preventDefault(); goFwd(); }
    else if ((ev.altKey && k === "ArrowUp") || (mod && k === "ArrowUp") || (k === "Backspace" && ctx.os() !== "mac")) { ev.preventDefault(); goUp(); }
    else if (mod && k.toLowerCase() === "l") { ev.preventDefault(); editingPath = true; pathBar(); }
    else if (mod && ev.shiftKey && k.toLowerCase() === "n") { ev.preventDefault(); newFolder(); }
    else if (mod && k.toLowerCase() === "a") { ev.preventDefault(); selected = new Set(entries.map((x) => x.name)); render(true); }
    else if (k === "F5") { ev.preventDefault(); reload(); }
    else if (t === listBox || t.closest?.('[data-part="file-list"]')) {
      const c = cols();
      if (k === "ArrowDown") { ev.preventDefault(); move(c, ev.shiftKey); }
      else if (k === "ArrowUp" && !mod) { ev.preventDefault(); move(-c, ev.shiftKey); }
      else if (k === "ArrowRight" && view === "grid") { ev.preventDefault(); move(1, ev.shiftKey); }
      else if (k === "ArrowLeft" && view === "grid") { ev.preventDefault(); move(-1, ev.shiftKey); }
      else if (k === "Home") { ev.preventDefault(); if (entries.length) select(entries[0].name, ev.shiftKey ? "range" : "one"); }
      else if (k === "End") { ev.preventDefault(); if (entries.length) select(entries[entries.length - 1].name, ev.shiftKey ? "range" : "one"); }
      else if (k === "Enter" || (mod && k === "ArrowDown")) { ev.preventDefault(); const en = entries.find((x) => x.name === cursor); if (en) openEntry(en); }
      else if (k === "F2" || (k === "Enter" && ctx.os() === "mac")) { ev.preventDefault(); startRename(); }
      else if (k === "Delete" || (k === "Backspace" && mod)) { ev.preventDefault(); void deleteSelected(); }
      else if (k === "Escape") { selected = new Set(); render(true); }
      else if (k.length === 1 && !mod && !ev.altKey) {
        typeahead += k.toLowerCase(); clearTimeout(typeTimer); typeTimer = setTimeout(() => { typeahead = ""; }, 700);
        const hit = entries.find((x) => x.name.toLowerCase().startsWith(typeahead)); if (hit) select(hit.name, "one");
      }
    }
  });
  listBox.addEventListener("contextmenu", (e) => { if (e.target === listBox || (e.target as HTMLElement).classList.contains("sa-fgrid") || (e.target as HTMLElement).closest(".sa-empty")) void contextMenu(e as MouseEvent, null); });
  listBox.addEventListener("click", (e) => { if (e.target === listBox || (e.target as HTMLElement).classList.contains("sa-fgrid")) { selected = new Set(); render(true); } });

  b.own(onFsChange(ctx, () => { if (!renaming && !editingPath && !b.root.querySelector("input:focus")) reload(); }));
  b.own(host.on("change", () => render(true)));

  // ---- start ----
  ensureDir(fh, host.paths.get("home"));
  let start = host.paths.get("home"); let pick: string | undefined;
  const wantPath = typeof args?.path === "string" ? args.path : undefined;
  if (args?.place === "trash") { ensureDir(fh, trash()); start = trash(); }
  else if (wantPath) {
    const st = host.fs.stat(wantPath);
    if (st?.isDirectory) start = wantPath; else if (st) { start = host.paths.dirname(wantPath); pick = host.paths.basename(wantPath); }
  }
  go(start, false, pick);
  return () => { clearTimeout(typeTimer); b.dispose(); };
}

export const filesApp: SystemApp = {
  id: "files", name: "Files", icon: appIcon("folder", "#d9962b"), width: 900, height: 580, minWidth: 460, minHeight: 320, pinned: true, mount,
};
