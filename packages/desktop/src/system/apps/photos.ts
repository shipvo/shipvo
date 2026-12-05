// Photos: a viewer over the Pictures folder (or one image Files handed over). Zoom, next and previous, delete to the trash.
import type { SystemApp, SystemAppContext } from "../types.ts";
import { appIcon, boot, btn, clear, clamp, ensureStyles, h, ico, onFsChange } from "./kit.ts";
import { type Entry, ensureDir, fsMessage, imageDataUrl, imagesIn, moveToTrash, picturesPath, trashLabel } from "./files-model.ts";

function mount(el: HTMLElement, ctx: SystemAppContext, args?: Record<string, unknown>): () => void {
  ensureStyles(el.ownerDocument);
  const b = boot(el, ctx, "photos");
  const host = ctx.host;
  const fh = { fs: host.fs, paths: host.paths, get os() { return ctx.os(); } };
  let dir = picturesPath(fh);
  let list: Entry[] = [];
  let index = 0;
  let zoom = 1; let fit = true; let panX = 0; let panY = 0;
  let status = "";
  const cache = new Map<string, string>();

  const strip = h("div", { class: "sa-ph-strip", "data-part": "thumbnails", role: "listbox", "aria-label": "Photos", "aria-orientation": "vertical" });
  const stage = h("div", { class: "sa-ph-stage", "data-part": "viewer", tabindex: "0", "aria-label": "Photo viewer" });
  const bar = h("div", { class: "sa-bar sa-ph-bar", "data-part": "toolbar", role: "toolbar", "aria-label": "Photos toolbar" });
  const statusBar = h("div", { class: "sa-status", "data-part": "status-line", role: "status", "aria-live": "polite" });
  b.root.append(bar, h("div", { class: "sa-ph-body" }, strip, stage), statusBar);

  const urlOf = (e: Entry) => { let u = cache.get(e.path); if (u === undefined) { u = imageDataUrl(fh, e.path) ?? ""; if (cache.size > 40) cache.clear(); cache.set(e.path, u); } return u; };
  const cur = () => list[index] ?? null;

  function load(keepName?: string) {
    ensureDir(fh, dir);
    list = imagesIn(fh, dir);
    const i = keepName ? list.findIndex((e) => e.name === keepName) : -1;
    index = i >= 0 ? i : clamp(index, 0, Math.max(0, list.length - 1));
    zoom = 1; fit = true; panX = panY = 0;
    paint();
  }
  function show(i: number) { if (!list.length) return; index = (i + list.length) % list.length; zoom = 1; fit = true; panX = panY = 0; paint(); ctx.record("system.photos.view", { path: cur()?.path }); }
  function setZoom(z: number) { zoom = clamp(z, 0.25, 8); fit = false; paintStage(); paintBar(); }
  async function del() {
    const e = cur(); if (!e) return;
    try { moveToTrash(fh, e.path); status = `Moved "${e.name}" to ${trashLabel(ctx.os())}.`; ctx.record("system.photos.delete", { path: e.path }); cache.delete(e.path); }
    catch (err) { status = fsMessage(err); }
    const n = e.name; list = imagesIn(fh, dir); index = clamp(index, 0, Math.max(0, list.length - 1)); void n; paint();
  }

  function paintBar() {
    clear(bar);
    const e = cur(); const none = !e;
    const nav = h("div", { class: "sa-group" },
      btn({ icon: "back", label: "Previous photo", part: "prev", onclick: () => show(index - 1), disabled: list.length < 2 }),
      btn({ icon: "forward", label: "Next photo", part: "next", onclick: () => show(index + 1), disabled: list.length < 2 }));
    const zoomG = h("div", { class: "sa-group" },
      btn({ icon: "zoomout", label: "Zoom out", part: "zoom-out", onclick: () => setZoom(zoom / 1.25), disabled: none }),
      h("button", { type: "button", class: "sa-btn sa-btn-text sa-zoomlabel", "data-part": "zoom-reset", "aria-label": "Fit to window", title: "Fit to window", disabled: none, onclick: () => { zoom = 1; fit = true; panX = panY = 0; paintStage(); paintBar(); } }, h("span", { class: "sa-btn-label", text: fit ? "Fit" : `${Math.round(zoom * 100)}%` })),
      btn({ icon: "zoomin", label: "Zoom in", part: "zoom-in", onclick: () => setZoom(zoom * 1.25), disabled: none }));
    const title = h("div", { class: "sa-bar-title", "data-part": "photo-name", text: e ? `${e.name}  (${index + 1} of ${list.length})` : "No photos" });
    const del_ = btn({ icon: "trash", label: `Move to ${trashLabel(ctx.os())}`, part: "delete", onclick: () => void del(), disabled: none });
    const folder = btn({ icon: "folder", label: "Show in Files", part: "show-in-files", onclick: () => ctx.openApp("files", { path: e?.path ?? dir }) });
    if (ctx.os() === "mac") bar.append(nav, title, zoomG, h("div", { class: "sa-group" }, folder, del_));
    else bar.append(nav, title, zoomG, h("div", { class: "sa-group" }, folder, del_));
  }
  function paintStrip() {
    clear(strip);
    strip.hidden = list.length < 2;
    list.forEach((e, i) => {
      const u = urlOf(e);
      strip.appendChild(h("button", { type: "button", role: "option", class: "sa-ph-thumb", "data-part": "thumbnail", "data-name": e.name, "aria-label": e.name, "aria-selected": String(i === index), onclick: () => show(i) },
        u ? h("img", { src: u, alt: "", draggable: "false" }) : ico("image", 20)));
    });
    strip.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: "nearest" });
  }
  function paintStage() {
    clear(stage);
    const e = cur();
    if (!e) {
      stage.appendChild(h("div", { class: "sa-empty", "data-part": "empty-state" }, h("span", { class: "sa-empty-icon", html: "" }, ico("image", 40)), h("strong", { text: "No photos yet" }),
        h("span", { class: "sa-dim", text: "Pictures taken with Camera, and images in the Pictures folder, appear here." }),
        btn({ icon: "camera", text: "Open Camera", label: "Open Camera", part: "open-camera", onclick: () => ctx.openApp("camera") })));
      return;
    }
    const u = urlOf(e);
    if (!u) { stage.appendChild(h("div", { class: "sa-empty", "data-part": "empty-state" }, h("strong", { text: "This image cannot be shown" }), h("span", { class: "sa-dim", text: e.name }))); return; }
    const img = h("img", { class: "sa-ph-img", "data-part": "photo", src: u, alt: e.name, draggable: "false", "data-fit": String(fit) }) as HTMLImageElement;
    if (!fit) { img.style.transform = `translate(${panX}px, ${panY}px) scale(${zoom})`; }
    stage.appendChild(img);
    let drag: { x: number; y: number; px: number; py: number } | null = null;
    img.addEventListener("pointerdown", (ev) => { if (fit) return; drag = { x: ev.clientX, y: ev.clientY, px: panX, py: panY }; img.setPointerCapture(ev.pointerId); });
    img.addEventListener("pointermove", (ev) => { if (!drag) return; panX = drag.px + ev.clientX - drag.x; panY = drag.py + ev.clientY - drag.y; img.style.transform = `translate(${panX}px, ${panY}px) scale(${zoom})`; });
    img.addEventListener("pointerup", () => { drag = null; });
    img.addEventListener("dblclick", () => { if (fit) setZoom(1); else { zoom = 1; fit = true; panX = panY = 0; paintStage(); paintBar(); } });
  }
  function paint() {
    paintBar(); paintStrip(); paintStage();
    statusBar.textContent = status || (cur() ? `${cur()!.name} - ${Math.max(1, Math.round(cur()!.size / 1024))} KB - ${dir}` : dir);
    ctx.setTitle(cur() ? `${cur()!.name} - Photos` : "Photos");
    status = "";
  }

  stage.addEventListener("wheel", (ev) => { ev.preventDefault(); setZoom(zoom * (ev.deltaY < 0 ? 1.1 : 1 / 1.1)); }, { passive: false });
  b.root.addEventListener("keydown", (ev) => {
    const k = ev.key; const t = ev.target as HTMLElement;
    if (t.tagName === "INPUT") return;
    if (k === "ArrowRight" || k === "ArrowDown" || k === "PageDown") { ev.preventDefault(); show(index + 1); }
    else if (k === "ArrowLeft" || k === "ArrowUp" || k === "PageUp") { ev.preventDefault(); show(index - 1); }
    else if (k === "Home") { ev.preventDefault(); show(0); }
    else if (k === "End") { ev.preventDefault(); show(list.length - 1); }
    else if (k === "+" || k === "=") { ev.preventDefault(); setZoom(zoom * 1.25); }
    else if (k === "-") { ev.preventDefault(); setZoom(zoom / 1.25); }
    else if (k === "0") { ev.preventDefault(); zoom = 1; fit = true; panX = panY = 0; paintStage(); paintBar(); }
    else if (k === "Delete") { ev.preventDefault(); void del(); }
  });
  b.own(onFsChange(ctx, () => { const n = cur()?.name; list = imagesIn(fh, dir); const i = n ? list.findIndex((e) => e.name === n) : -1; index = i >= 0 ? i : clamp(index, 0, Math.max(0, list.length - 1)); paint(); }));

  const want = typeof args?.path === "string" ? args.path : "";
  if (want && host.fs.exists(want)) { dir = host.paths.dirname(want); load(host.paths.basename(want)); } else load();
  requestAnimationFrame(() => stage.focus({ preventScroll: true }));
  return () => b.dispose();
}

export const photosApp: SystemApp = {
  id: "photos", name: "Photos", icon: appIcon("image", "#2e9d8f"), width: 860, height: 560, minWidth: 420, minHeight: 320, pinned: false, mount,
};
