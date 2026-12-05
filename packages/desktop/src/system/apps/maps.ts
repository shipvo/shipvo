// Maps: our own drawn schematic map, generated deterministically around the simulated location. Pan, zoom, places, "you are here".
import type { SystemApp, SystemAppContext } from "../types.ts";
import { appIcon, boot, btn, clamp, clear, ensureStyles, h, ico } from "./kit.ts";
import { AVENUE, BLOCK, MAJOR_EVERY, RIVER_HALF, STREET, type Place, blockAt, distanceLabel, placesFor, riverY, searchPlaces, seedOf, streetName, toLatLon } from "./map-model.ts";

const PALETTE = {
  light: { road: "#f3f0e8", building: ["#e2dccf", "#dad3c4", "#e9e4d8"], park: ["#cfe5c1", "#c3dcb4"], plaza: "#e9e1c9", water: "#a8d1ea", waterEdge: "#8fbddb", avenue: "#fffdf8", avenueEdge: "#d9d1bf", text: "#5b5648", halo: "rgba(255,255,255,.85)" },
  dark: { road: "#262a30", building: ["#383d46", "#32373f", "#3e434d"], park: ["#2c4634", "#27402e"], plaza: "#403f39", water: "#23455d", waterEdge: "#1c3a50", avenue: "#4a505b", avenueEdge: "#343943", text: "#bcc2cc", halo: "rgba(20,22,26,.8)" },
};
const KIND_COLOR: Record<string, string> = { Park: "#3f9a4a", Transport: "#3b6fd4", Culture: "#8a5cf0", Food: "#e5731f", Health: "#d64a4a", Shop: "#0e8f8f" };

function mount(el: HTMLElement, ctx: SystemAppContext): () => void {
  ensureStyles(el.ownerDocument);
  const b = boot(el, ctx, "maps");
  const loc = () => ctx.settings.get("location");
  let seed = seedOf(loc().lat, loc().lon);
  let places = placesFor(seed);
  let cx = 0; let cy = 0; let zoom = 1;
  let selected: Place | null = null;
  let query = "";
  let dirty = true;

  const canvas = h("canvas", { class: "sa-map-canvas", "data-part": "map", tabindex: "0", role: "application", "aria-label": "Map. Drag to pan, plus and minus to zoom." }) as HTMLCanvasElement;
  const coord = h("div", { class: "sa-map-coord", "data-part": "coordinates" });
  const note = h("div", { class: "sa-map-note", "data-part": "simulated-note" }, h("span", { text: "Simulated location" }), h("span", { class: "sa-dim", "data-part": "location-label" }));
  const zoomBar = h("div", { class: "sa-map-zoom sa-group", role: "group", "aria-label": "Map controls" },
    btn({ icon: "plus", label: "Zoom in", part: "zoom-in", onclick: () => setZoom(zoom * 1.4) }), btn({ icon: "minus", label: "Zoom out", part: "zoom-out", onclick: () => setZoom(zoom / 1.4) }),
    btn({ icon: "target", label: "Go to my location", part: "recenter", onclick: () => { cx = 0; cy = 0; selected = null; dirty = true; renderList(); } }));
  const banner = h("div", { class: "sa-map-banner", "data-part": "location-off", role: "status", hidden: true }, ico("pin", 16), h("span", { text: "Location access is off, so your position is not shown." }),
    btn({ text: "Settings", label: "Open location settings", part: "open-settings", onclick: () => ctx.openApp("settings", { page: "location" }) }));
  const stage = h("div", { class: "sa-map-stage" }, canvas, banner, zoomBar, coord, note);
  const search = h("input", { class: "sa-input", "data-part": "search", "aria-label": "Search places", placeholder: "Search places", type: "search", spellcheck: "false", autocomplete: "off" }) as HTMLInputElement;
  const list = h("ul", { class: "sa-map-list", "data-part": "places", role: "listbox", "aria-label": "Places" });
  const side = h("aside", { class: "sa-side sa-map-side", "data-part": "sidebar" }, h("div", { class: "sa-map-search" }, ico("search", 14), search), list);
  b.root.append(side, stage);

  function setZoom(z: number, ax?: number, ay?: number) {
    const nz = clamp(z, 0.35, 3.2); if (nz === zoom) return;
    if (ax !== undefined && ay !== undefined) { const wx = cx + (ax - canvas.clientWidth / 2) / zoom; const wy = cy + (ay - canvas.clientHeight / 2) / zoom; cx = wx - (ax - canvas.clientWidth / 2) / nz; cy = wy - (ay - canvas.clientHeight / 2) / nz; }
    zoom = nz; dirty = true;
  }
  function focusPlace(p: Place) { selected = p; cx = p.x; cy = p.y; if (zoom < 0.9) zoom = 1; dirty = true; renderList(); ctx.record("system.maps.place", { name: p.name, ...toLatLon(loc().lat, loc().lon, p.x, p.y) }); }
  function renderList() {
    clear(list);
    const found = searchPlaces(places, query);
    if (!found.length) list.appendChild(h("li", { class: "sa-empty sa-empty-sm", "data-part": "empty-state" }, h("span", { class: "sa-dim", text: `No places match "${query}".` })));
    for (const p of found) list.appendChild(h("li", { role: "none" }, h("button", { type: "button", role: "option", class: "sa-map-place", "data-part": "place", "data-name": p.name, "aria-selected": String(selected === p), "aria-label": `${p.name}, ${p.kind}, ${distanceLabel(p.x, p.y)} away`, onclick: () => focusPlace(p) },
      h("span", { class: "sa-map-pin", style: `--pin:${KIND_COLOR[p.kind] ?? "#3b6fd4"}` }, ico("pin", 14)), h("span", { class: "sa-grow" }, h("strong", { text: p.name }), h("span", { class: "sa-dim sa-map-sub", text: `${p.kind} - ${distanceLabel(p.x, p.y)}` })))));
  }

  // ---- drawing ----
  function draw() {
    const g = canvas.getContext("2d"); if (!g) return;
    const dpr = el.ownerDocument.defaultView?.devicePixelRatio || 1;
    const W = canvas.clientWidth; const Hh = canvas.clientHeight; if (!W || !Hh) return;
    if (canvas.width !== Math.round(W * dpr) || canvas.height !== Math.round(Hh * dpr)) { canvas.width = Math.round(W * dpr); canvas.height = Math.round(Hh * dpr); }
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    const pal = ctx.dark() ? PALETTE.dark : PALETTE.light;
    g.fillStyle = pal.road; g.fillRect(0, 0, W, Hh);
    const sx = (x: number) => W / 2 + (x - cx) * zoom; const sy = (y: number) => Hh / 2 + (y - cy) * zoom;
    const x0 = cx - W / 2 / zoom; const x1 = cx + W / 2 / zoom; const y0 = cy - Hh / 2 / zoom; const y1 = cy + Hh / 2 / zoom;
    const bx0 = Math.floor(x0 / BLOCK) - 1; const bx1 = Math.ceil(x1 / BLOCK) + 1; const by0 = Math.floor(y0 / BLOCK) - 1; const by1 = Math.ceil(y1 / BLOCK) + 1;
    // blocks
    for (let by = by0; by <= by1; by++) for (let bx = bx0; bx <= bx1; bx++) {
      const blk = blockAt(seed, bx, by); if (blk.kind === "water") continue;
      const inset = STREET / 2; const px = sx(bx * BLOCK + inset); const py = sy(by * BLOCK + inset); const s = (BLOCK - STREET) * zoom;
      if (blk.kind === "park") {
        g.fillStyle = pal.park[blk.shade > 0.5 ? 0 : 1]; g.fillRect(px, py, s, s);
        if (zoom > 0.8) { g.fillStyle = ctx.dark() ? "#214029" : "#a9cf97"; for (let i = 0; i < 9; i++) { const tx = px + s * (0.15 + 0.7 * ((i * 0.37 + blk.shade) % 1)); const ty = py + s * (0.15 + 0.7 * ((i * 0.61 + blk.shade * 2) % 1)); g.beginPath(); g.arc(tx, ty, 4.5 * zoom, 0, Math.PI * 2); g.fill(); } }
      } else if (blk.kind === "plaza") { g.fillStyle = pal.plaza; g.fillRect(px, py, s, s); g.strokeStyle = pal.avenueEdge; g.lineWidth = 1; g.strokeRect(px + 0.5, py + 0.5, s - 1, s - 1); }
      else {
        g.fillStyle = pal.building[Math.floor(blk.shade * 3) % 3]; g.fillRect(px, py, s, s);
        if (zoom > 0.6) for (const p of blk.parts) { g.fillStyle = pal.building[Math.floor(p.tone * 3) % 3]; g.strokeStyle = pal.avenueEdge; g.lineWidth = 1; const rx = sx(bx * BLOCK + p.x); const ry = sy(by * BLOCK + p.y); g.fillRect(rx, ry, p.w * zoom, p.h * zoom); g.strokeRect(rx + 0.5, ry + 0.5, p.w * zoom - 1, p.h * zoom - 1); }
      }
    }
    // river
    g.beginPath(); const step = Math.max(8, 24 / zoom);
    for (let x = x0 - step; x <= x1 + step; x += step) { const yy = sy(riverY(seed, x)); if (x === x0 - step) g.moveTo(sx(x), yy); else g.lineTo(sx(x), yy); }
    g.lineJoin = "round"; g.lineCap = "round"; g.strokeStyle = pal.waterEdge; g.lineWidth = (RIVER_HALF * 2 + 6) * zoom; g.stroke(); g.strokeStyle = pal.water; g.lineWidth = RIVER_HALF * 2 * zoom; g.stroke();
    // avenues (and the bridges where they cross the river)
    const avenueLines = (from: number, to: number) => { const out: number[] = []; for (let i = Math.floor(from / BLOCK) - 1; i <= Math.ceil(to / BLOCK) + 1; i++) if (((i % MAJOR_EVERY) + MAJOR_EVERY) % MAJOR_EVERY === 0) out.push(i); return out; };
    const vs = avenueLines(x0, x1); const hs = avenueLines(y0, y1);
    for (const w of [AVENUE + 4, AVENUE]) {
      g.strokeStyle = w === AVENUE ? pal.avenue : pal.avenueEdge; g.lineWidth = w * zoom; g.lineCap = "butt";
      g.beginPath(); for (const i of vs) { g.moveTo(sx(i * BLOCK), 0); g.lineTo(sx(i * BLOCK), Hh); } for (const i of hs) { g.moveTo(0, sy(i * BLOCK)); g.lineTo(W, sy(i * BLOCK)); } g.stroke();
    }
    // street names
    if (zoom >= 0.75) {
      g.font = `600 ${Math.round(10.5 * Math.min(1.3, zoom + 0.2))}px ui-sans-serif, system-ui, sans-serif`; g.textAlign = "center"; g.textBaseline = "middle"; g.lineWidth = 3; g.strokeStyle = pal.halo; g.fillStyle = pal.text;
      for (const i of hs) { const t = streetName(seed, i, false); for (let k = Math.floor(x0 / (BLOCK * 6)); k <= x1 / (BLOCK * 6); k++) { const x = sx(k * BLOCK * 6 + BLOCK * 2.5); if (x < 20 || x > W - 20) continue; g.strokeText(t, x, sy(i * BLOCK)); g.fillText(t, x, sy(i * BLOCK)); } }
      for (const i of vs) { const t = streetName(seed, i, true); for (let k = Math.floor(y0 / (BLOCK * 5)); k <= y1 / (BLOCK * 5); k++) { const y = sy(k * BLOCK * 5 + BLOCK * 1.5); if (y < 20 || y > Hh - 20) continue; g.save(); g.translate(sx(i * BLOCK), y); g.rotate(-Math.PI / 2); g.strokeText(t, 0, 0); g.fillText(t, 0, 0); g.restore(); } }
    }
    // places
    for (const p of places) {
      const x = sx(p.x); const y = sy(p.y); if (x < -30 || x > W + 30 || y < -30 || y > Hh + 30) continue;
      const sel = selected === p; const r = (sel ? 9 : 6.5);
      g.fillStyle = KIND_COLOR[p.kind] ?? "#3b6fd4"; g.strokeStyle = "#fff"; g.lineWidth = 2; g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill(); g.stroke();
      if (sel || zoom >= 1.1) { g.font = `600 11px ui-sans-serif, system-ui, sans-serif`; g.textAlign = "left"; g.textBaseline = "middle"; g.lineWidth = 3; g.strokeStyle = pal.halo; g.fillStyle = pal.text; g.strokeText(p.name, x + r + 5, y); g.fillText(p.name, x + r + 5, y); }
    }
    // you are here
    const allowed = loc().allowed;
    if (allowed) {
      const x = sx(0); const y = sy(0); const t = (performance.now() % 2000) / 2000;
      g.fillStyle = `rgba(59,111,212,${0.22 * (1 - t)})`; g.beginPath(); g.arc(x, y, 12 + 30 * t, 0, Math.PI * 2); g.fill();
      g.fillStyle = "rgba(59,111,212,.18)"; g.beginPath(); g.arc(x, y, 20, 0, Math.PI * 2); g.fill();
      g.fillStyle = "#fff"; g.beginPath(); g.arc(x, y, 9, 0, Math.PI * 2); g.fill(); g.fillStyle = "#3b6fd4"; g.beginPath(); g.arc(x, y, 6.5, 0, Math.PI * 2); g.fill();
    }
    const c = toLatLon(loc().lat, loc().lon, cx, cy);
    coord.textContent = `${c.lat.toFixed(4)}, ${c.lon.toFixed(4)}`;
    dirty = false;
  }

  // ---- input ----
  let drag: { x: number; y: number; cx: number; cy: number } | null = null;
  canvas.addEventListener("pointerdown", (e) => { drag = { x: e.clientX, y: e.clientY, cx, cy }; canvas.setPointerCapture(e.pointerId); canvas.focus({ preventScroll: true }); canvas.setAttribute("data-dragging", "true"); });
  canvas.addEventListener("pointermove", (e) => { if (!drag) return; cx = drag.cx - (e.clientX - drag.x) / zoom; cy = drag.cy - (e.clientY - drag.y) / zoom; dirty = true; });
  const end = () => { drag = null; canvas.removeAttribute("data-dragging"); };
  canvas.addEventListener("pointerup", end); canvas.addEventListener("pointercancel", end);
  canvas.addEventListener("wheel", (e) => { e.preventDefault(); const r = canvas.getBoundingClientRect(); setZoom(zoom * (e.deltaY < 0 ? 1.15 : 1 / 1.15), e.clientX - r.left, e.clientY - r.top); }, { passive: false });
  canvas.addEventListener("dblclick", (e) => { const r = canvas.getBoundingClientRect(); setZoom(zoom * 1.5, e.clientX - r.left, e.clientY - r.top); });
  canvas.addEventListener("keydown", (e) => {
    const d = 80 / zoom;
    if (e.key === "ArrowLeft") cx -= d; else if (e.key === "ArrowRight") cx += d; else if (e.key === "ArrowUp") cy -= d; else if (e.key === "ArrowDown") cy += d;
    else if (e.key === "+" || e.key === "=") setZoom(zoom * 1.3); else if (e.key === "-") setZoom(zoom / 1.3); else if (e.key === "0") { cx = 0; cy = 0; } else return;
    e.preventDefault(); dirty = true;
  });
  search.addEventListener("input", () => { query = search.value; renderList(); });
  search.addEventListener("keydown", (e) => { e.stopPropagation(); if (e.key === "Enter") { const f = searchPlaces(places, query)[0]; if (f) focusPlace(f); } else if (e.key === "Escape") { search.value = ""; query = ""; renderList(); } });

  function syncLocation() {
    const ns = seedOf(loc().lat, loc().lon);
    if (ns !== seed) { seed = ns; places = placesFor(seed); selected = null; cx = 0; cy = 0; renderList(); }
    (note.querySelector('[data-part="location-label"]') as HTMLElement).textContent = loc().label;
    banner.hidden = loc().allowed; dirty = true;
  }
  b.own(ctx.settings.on((k) => { if (k === "location") syncLocation(); }));
  b.own(host_change());
  function host_change() { try { return ctx.host.on("change", () => { dirty = true; }); } catch { return () => {}; } }
  const ro = typeof ResizeObserver === "function" ? new ResizeObserver(() => { dirty = true; }) : null; ro?.observe(canvas); b.own(() => ro?.disconnect());
  b.every(() => { if (dirty || loc().allowed) draw(); }, 66);

  renderList(); syncLocation(); ctx.setTitle("Maps");
  requestAnimationFrame(() => draw());
  return () => b.dispose();
}

export const mapsApp: SystemApp = {
  id: "maps", name: "Maps", icon: appIcon("map", "#2fa36b"), width: 900, height: 600, minWidth: 460, minHeight: 320, pinned: false, mount,
};
