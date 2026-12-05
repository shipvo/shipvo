// Camera: a mocked live feed drawn on a canvas. Photo and video modes, a shutter with flash and countdown, saves into Pictures (and Videos).
import type { SystemApp, SystemAppContext } from "../types.ts";
import { appIcon, boot, btn, clear, ensureStyles, h, ico, onFsChange, pad2, stamp } from "./kit.ts";
import { dataUrlBytes, ensureDir, fsMessage, imageDataUrl, imagesIn, picturesPath, uniqueName, videosPath } from "./files-model.ts";
import { SCENES, type Scene, drawScene } from "../device/scenes.ts";

const W = 960; const H = 540;

function mount(el: HTMLElement, ctx: SystemAppContext): () => void {
  ensureStyles(el.ownerDocument);
  const b = boot(el, ctx, "camera");
  const host = ctx.host;
  const fh = { fs: host.fs, paths: host.paths, get os() { return ctx.os(); } };
  const doc = el.ownerDocument;
  let mode: "photo" | "video" = "photo";
  let countdown = 0; let counting = 0; let countTimer: ReturnType<typeof setInterval> | undefined;
  let recorder: MediaRecorder | null = null; let recStart = 0; let chunks: Blob[] = [];
  let status = ""; let statusErr = false;
  let raf = 0; const t0 = performance.now();

  const canvas = h("canvas", { class: "sa-cam-canvas", width: String(W), height: String(H), "data-part": "viewfinder", role: "img", "aria-label": "Live camera preview (simulated)" }) as HTMLCanvasElement;
  const flash = h("div", { class: "sa-cam-flash", "aria-hidden": "true" });
  const count = h("div", { class: "sa-cam-count", "data-part": "countdown", "aria-live": "assertive" });
  const rec = h("div", { class: "sa-cam-rec", "data-part": "recording-indicator", hidden: true });
  const frame = h("div", { class: "sa-cam-frame" }, canvas, flash, count, rec, h("div", { class: "sa-cam-sim", "data-part": "simulated-note", text: "Simulated camera" }));
  const stage = h("div", { class: "sa-cam-stage" }, frame);
  const controls = h("div", { class: "sa-cam-controls", "data-part": "controls" });
  const strip = h("div", { class: "sa-cam-strip", "data-part": "recent", role: "list", "aria-label": "Recent captures" });
  const statusBar = h("div", { class: "sa-status", "data-part": "status-line", role: "status", "aria-live": "polite" });
  b.root.append(stage, controls, strip, statusBar);

  const allowed = () => ctx.settings.get("camera").allowed;
  const scene = (): Scene => ctx.settings.get("camera").scene;
  const g = canvas.getContext("2d");

  function frameLoop(now: number) {
    if (g && allowed()) drawScene(g, scene(), now - t0, W, H);
    raf = requestAnimationFrame(frameLoop);
  }

  function say(msg: string, err = false) { status = msg; statusErr = err; statusBar.textContent = msg || `${SCENES.find((s) => s.id === scene())?.hint ?? ""}`; statusBar.classList.toggle("sa-err", err); }

  function blocked() {
    frame.classList.toggle("sa-cam-off", !allowed());
    let panel = frame.querySelector(".sa-cam-blocked") as HTMLElement | null;
    if (!allowed()) {
      if (!panel) {
        panel = h("div", { class: "sa-cam-blocked", "data-part": "camera-blocked" }, ico("camera", 40), h("strong", { text: "Camera access is off" }), h("span", { class: "sa-dim", text: "Camera access is turned off for this simulated device. Turn it on in Settings to use the camera." }),
          btn({ icon: "sliders", text: "Open Settings", label: "Open camera settings", part: "open-settings", cls: "sa-btn-primary", onclick: () => ctx.openApp("settings", { page: "camera" }) }));
        frame.appendChild(panel);
      }
    } else panel?.remove();
  }

  async function saveBlob(dir: string, name: string, bytes: Uint8Array, kind: string) {
    ensureDir(fh, dir);
    const file = uniqueName(fh, dir, name); const path = host.paths.join(dir, file);
    host.fs.writeFile(path, bytes);
    ctx.record(`system.camera.${kind}`, { path, bytes: bytes.length, scene: scene() });
    say(`Saved ${file} to ${host.paths.basename(dir)}.`);
    return path;
  }
  function takePhoto() {
    if (!allowed()) return;
    if (g) drawScene(g, scene(), performance.now() - t0, W, H);
    frame.setAttribute("data-flash", "1"); flash.classList.remove("sa-cam-flash-go"); void flash.offsetWidth; flash.classList.add("sa-cam-flash-go");
    try { void saveBlob(picturesPath(fh), `Photo_${stamp()}.png`, dataUrlBytes(canvas.toDataURL("image/png")), "photo"); }
    catch (e) { say(fsMessage(e), true); }
    paintStrip();
  }
  function startCountdown(then: () => void) {
    if (counting) { clearInterval(countTimer); counting = 0; count.textContent = ""; paintControls(); return; }
    if (!countdown) { then(); return; }
    counting = countdown; count.textContent = String(counting); paintControls();
    countTimer = setInterval(() => { counting--; count.textContent = counting > 0 ? String(counting) : ""; if (counting <= 0) { clearInterval(countTimer); counting = 0; paintControls(); then(); } }, 1000);
  }
  function startRecording() {
    const MR = (doc.defaultView as unknown as { MediaRecorder?: typeof MediaRecorder } | null)?.MediaRecorder;
    if (!MR || typeof canvas.captureStream !== "function") { say("This browser cannot record video from the simulated camera.", true); return; }
    try {
      const stream = canvas.captureStream(30);
      recorder = new MR(stream, { mimeType: MR.isTypeSupported?.("video/webm") ? "video/webm" : undefined });
      chunks = []; recorder.ondataavailable = (ev) => { if (ev.data.size) chunks.push(ev.data); };
      recorder.onstop = async () => {
        const blob = new Blob(chunks, { type: "video/webm" });
        try { const bytes = new Uint8Array(await blob.arrayBuffer()); await saveBlob(videosPath(fh), `Video_${stamp()}.webm`, bytes, "video"); } catch (e) { say(fsMessage(e), true); }
        recorder = null; rec.hidden = true; paintControls(); paintStrip();
      };
      recorder.start(250); recStart = performance.now(); rec.hidden = false; say("Recording..."); paintControls();
    } catch (e) { say(`Could not start recording: ${(e as Error).message}`, true); recorder = null; }
  }
  function stopRecording() { try { recorder?.stop(); } catch { /* already stopped */ } }
  const shutter = () => {
    if (!allowed()) return;
    if (mode === "photo") startCountdown(takePhoto);
    else if (recorder) stopRecording(); else startCountdown(startRecording);
  };

  function paintControls() {
    clear(controls);
    const modes = h("div", { class: "sa-seg", role: "radiogroup", "aria-label": "Mode", "data-part": "mode" },
      ...(["photo", "video"] as const).map((m) => h("button", { type: "button", role: "radio", class: "sa-seg-item", "data-part": `mode-${m}`, "aria-checked": String(mode === m), "aria-label": m === "photo" ? "Photo" : "Video", disabled: !!recorder || !!counting, onclick: () => { mode = m; paintControls(); } }, ico(m === "photo" ? "camera" : "video", 14), h("span", { text: m === "photo" ? "Photo" : "Video" }))));
    const sceneSel = h("select", { class: "sa-select", "data-part": "scene", "aria-label": "Simulated scene", onchange: (e: Event) => { ctx.settings.set("camera", { ...ctx.settings.get("camera"), scene: (e.target as HTMLSelectElement).value as Scene }); } },
      ...SCENES.map((s) => h("option", { value: s.id, text: s.label, selected: s.id === scene() }))) as HTMLSelectElement;
    sceneSel.value = scene();
    const timer = h("select", { class: "sa-select", "data-part": "countdown-select", "aria-label": "Countdown", disabled: !!recorder || !!counting, onchange: (e: Event) => { countdown = Number((e.target as HTMLSelectElement).value); } },
      ...[[0, "No timer"], [3, "3 s timer"], [10, "10 s timer"]].map(([v, l]) => h("option", { value: String(v), text: String(l), selected: v === countdown }))) as HTMLSelectElement;
    timer.value = String(countdown);
    const label = recorder ? "Stop recording" : counting ? "Cancel countdown" : mode === "photo" ? "Take photo" : "Start recording";
    const shut = h("button", { type: "button", class: `sa-shutter${recorder ? " sa-shutter-rec" : ""}${mode === "video" ? " sa-shutter-video" : ""}`, "data-part": "shutter", "aria-label": label, title: label, disabled: !allowed(), onclick: shutter }, h("span", { class: "sa-shutter-core" }));
    controls.append(h("div", { class: "sa-cam-side" }, modes), shut, h("div", { class: "sa-cam-side sa-cam-right" }, timer, sceneSel));
  }
  function paintStrip() {
    clear(strip);
    const pics = imagesIn(fh, picturesPath(fh)).filter((e) => e.name.startsWith("Photo_")).slice(-8).reverse();
    let vids: string[] = [];
    try { vids = host.fs.readdir(videosPath(fh)).filter((d) => !d.isDirectory && d.name.startsWith("Video_")).map((d) => d.name).slice(-4).reverse(); } catch { vids = []; }
    if (!pics.length && !vids.length) { strip.appendChild(h("span", { class: "sa-dim sa-cam-nostrip", "data-part": "empty-state", text: "Photos you take appear here." })); return; }
    for (const p of pics) {
      const u = p.size < 900_000 ? imageDataUrl(fh, p.path) : null;
      strip.appendChild(h("button", { type: "button", role: "listitem", class: "sa-cam-thumb", "data-part": "thumbnail", "data-name": p.name, "aria-label": `Open ${p.name} in Photos`, title: p.name, onclick: () => ctx.openApp("photos", { path: p.path }) }, u ? h("img", { src: u, alt: "", draggable: "false" }) : ico("image", 20)));
    }
    for (const v of vids) strip.appendChild(h("button", { type: "button", role: "listitem", class: "sa-cam-thumb sa-cam-thumb-video", "data-part": "thumbnail", "data-name": v, "aria-label": `Show ${v} in Files`, title: v, onclick: () => ctx.openApp("files", { path: host.paths.join(videosPath(fh), v) }) }, ico("video", 22)));
  }

  b.root.addEventListener("keydown", (ev) => { if ((ev.key === " " || ev.key === "Enter") && !(ev.target as HTMLElement).closest("button,select")) { ev.preventDefault(); shutter(); } });
  b.root.setAttribute("tabindex", "0");
  b.own(ctx.settings.on((k) => { if (k === "camera") { blocked(); paintControls(); say(status, statusErr); } }));
  b.own(onFsChange(ctx, paintStrip));
  b.every(() => { if (recorder) { const s = Math.floor((performance.now() - recStart) / 1000); rec.textContent = `REC ${pad2(Math.floor(s / 60))}:${pad2(s % 60)}`; } }, 250);

  blocked(); paintControls(); paintStrip(); say("");
  raf = requestAnimationFrame(frameLoop);
  ctx.setTitle("Camera");
  ctx.record("system.camera.open", { allowed: allowed(), scene: scene() });
  return () => { cancelAnimationFrame(raf); clearInterval(countTimer); if (recorder) { try { recorder.ondataavailable = null; recorder.onstop = null; recorder.stop(); } catch { /* ignore */ } } b.dispose(); };
}

export const cameraApp: SystemApp = {
  id: "camera", name: "Camera", icon: appIcon("camera", "#5b5f6b"), width: 720, height: 620, minWidth: 400, minHeight: 440, pinned: false, mount,
};
