// The mock camera scenes, drawn with plain canvas calls. Shared by the Camera app, the Settings previews and the getUserMedia stand-in.
// Our own artwork: simple generic shapes only.
export type Scene = "room" | "testcard" | "person";
export const SCENES: { id: Scene; label: string; hint: string }[] = [
  { id: "room", label: "Room", hint: "A quiet room with light moving across the wall" },
  { id: "testcard", label: "Test card", hint: "Colour bars with a ticking timestamp" },
  { id: "person", label: "Person", hint: "An abstract silhouette that sways" },
];

type G = CanvasRenderingContext2D;

function rr(g: G, x: number, y: number, w: number, h: number, r: number) {
  g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath();
}

function room(g: G, t: number, W: number, H: number) {
  const wall = g.createLinearGradient(0, 0, 0, H); wall.addColorStop(0, "#d6c8b6"); wall.addColorStop(1, "#b4a28b");
  g.fillStyle = wall; g.fillRect(0, 0, W, H);
  const fy = H * 0.74;
  const floor = g.createLinearGradient(0, fy, 0, H); floor.addColorStop(0, "#7d5f45"); floor.addColorStop(1, "#56402e");
  g.fillStyle = floor; g.fillRect(0, fy, W, H - fy);
  g.strokeStyle = "rgba(0,0,0,0.18)"; g.lineWidth = 1;
  for (let i = 1; i < 7; i++) { const y = fy + ((H - fy) * i) / 7; g.beginPath(); g.moveTo(0, y); g.lineTo(W, y); g.stroke(); }
  g.fillStyle = "rgba(0,0,0,0.12)"; g.fillRect(0, fy - 4, W, 4);
  // window
  const wx = W * 0.1, wy = H * 0.12, ww = W * 0.3, wh = H * 0.42;
  const sky = g.createLinearGradient(0, wy, 0, wy + wh); sky.addColorStop(0, "#8ec5ee"); sky.addColorStop(1, "#d9efff");
  g.fillStyle = sky; g.fillRect(wx, wy, ww, wh);
  g.save(); g.beginPath(); g.rect(wx, wy, ww, wh); g.clip();
  g.fillStyle = "rgba(255,255,255,0.8)";
  const cx = (t / 90) % (ww + 80);
  g.beginPath(); g.ellipse(wx + cx - 40, wy + wh * 0.3, 34, 12, 0, 0, Math.PI * 2); g.ellipse(wx + cx - 14, wy + wh * 0.26, 24, 10, 0, 0, Math.PI * 2); g.fill();
  g.restore();
  g.strokeStyle = "#f3eee6"; g.lineWidth = 8; g.strokeRect(wx, wy, ww, wh);
  g.lineWidth = 5; g.beginPath(); g.moveTo(wx + ww / 2, wy); g.lineTo(wx + ww / 2, wy + wh); g.moveTo(wx, wy + wh / 2); g.lineTo(wx + ww, wy + wh / 2); g.stroke();
  // moving light from the window across the wall and floor
  const shift = Math.sin(t / 3800) * W * 0.07;
  const pulse = 0.2 + 0.05 * Math.sin(t / 1700);
  g.fillStyle = `rgba(255,244,214,${pulse})`;
  g.beginPath(); g.moveTo(wx + ww + shift, wy + 10); g.lineTo(W * 0.92 + shift, H * 0.2); g.lineTo(W * 0.98 + shift, fy + 20); g.lineTo(wx + ww + 10 + shift, wy + wh); g.closePath(); g.fill();
  g.fillStyle = `rgba(255,244,214,${pulse * 0.9})`;
  g.beginPath(); g.moveTo(W * 0.18 + shift * 2, fy + 10); g.lineTo(W * 0.46 + shift * 2, fy + 10); g.lineTo(W * 0.62 + shift * 2.4, H); g.lineTo(W * 0.3 + shift * 2.4, H); g.closePath(); g.fill();
  // shelf with books and a plant
  const sx = W * 0.58, sy = H * 0.36;
  g.fillStyle = "#6b4f3a"; g.fillRect(sx, sy + 56, W * 0.34, 8);
  const books = ["#c0504d", "#4f81bd", "#9bbb59", "#8064a2", "#f79646", "#4bacc6"];
  let bx = sx + 8; books.forEach((c, i) => { const bw = 14 + (i % 3) * 5, bh = 36 + ((i * 7) % 4) * 6; g.fillStyle = c; g.fillRect(bx, sy + 56 - bh, bw, bh); bx += bw + 3; });
  g.fillStyle = "#8a5a3c"; rr(g, sx + W * 0.24, sy + 30, 34, 26, 5); g.fill();
  g.fillStyle = "#4e8a4a";
  for (let i = 0; i < 5; i++) { const a = -Math.PI / 2 + (i - 2) * 0.5 + Math.sin(t / 1400 + i) * 0.04; g.beginPath(); g.ellipse(sx + W * 0.24 + 17 + Math.cos(a) * 14, sy + 24 + Math.sin(a) * 22, 8, 17, a + Math.PI / 2, 0, Math.PI * 2); g.fill(); }
  // lamp glow
  const lx = W * 0.5, ly = H * 0.62;
  g.fillStyle = "#3f3a36"; g.fillRect(lx - 3, ly, 6, fy - ly); g.beginPath(); g.moveTo(lx - 24, ly); g.lineTo(lx + 24, ly); g.lineTo(lx + 14, ly - 30); g.lineTo(lx - 14, ly - 30); g.closePath(); g.fillStyle = "#e9d7a0"; g.fill();
  const glow = g.createRadialGradient(lx, ly - 15, 4, lx, ly - 15, 120); glow.addColorStop(0, `rgba(255,236,170,${0.5 + 0.06 * Math.sin(t / 900)})`); glow.addColorStop(1, "rgba(255,236,170,0)");
  g.fillStyle = glow; g.fillRect(lx - 130, ly - 140, 260, 250);
  const vg = g.createRadialGradient(W / 2, H / 2, H * 0.4, W / 2, H / 2, H * 0.95); vg.addColorStop(0, "rgba(0,0,0,0)"); vg.addColorStop(1, "rgba(0,0,0,0.38)");
  g.fillStyle = vg; g.fillRect(0, 0, W, H);
}

function testcard(g: G, t: number, W: number, H: number, now: Date) {
  const bars = ["#c8c8c8", "#c8c800", "#00c8c8", "#00c800", "#c800c8", "#c80000", "#0000c8"];
  const bh = H * 0.62; const bw = W / bars.length;
  bars.forEach((c, i) => { g.fillStyle = c; g.fillRect(i * bw, 0, bw + 1, bh); });
  const mini = ["#0000c8", "#131313", "#c800c8", "#131313", "#00c8c8", "#131313", "#c8c8c8"];
  mini.forEach((c, i) => { g.fillStyle = c; g.fillRect(i * bw, bh, bw + 1, H * 0.08); });
  const gy = bh + H * 0.08; const gh = H - gy;
  const grey = g.createLinearGradient(0, 0, W, 0); grey.addColorStop(0, "#000"); grey.addColorStop(1, "#fff");
  g.fillStyle = grey; g.fillRect(0, gy, W, gh);
  g.strokeStyle = "rgba(0,0,0,0.35)"; g.lineWidth = 1;
  for (let x = 0; x <= W; x += W / 16) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, H); g.stroke(); }
  for (let y = 0; y <= H; y += H / 12) { g.beginPath(); g.moveTo(0, y); g.lineTo(W, y); g.stroke(); }
  g.strokeStyle = "#fff"; g.lineWidth = 3; g.beginPath(); g.arc(W / 2, H / 2, H * 0.3, 0, Math.PI * 2); g.stroke();
  g.beginPath(); g.moveTo(W / 2 - 24, H / 2); g.lineTo(W / 2 + 24, H / 2); g.moveTo(W / 2, H / 2 - 24); g.lineTo(W / 2, H / 2 + 24); g.stroke();
  // a sweeping marker so motion is obvious
  const mx = ((t / 14) % (W + 40)) - 20; g.fillStyle = "rgba(255,255,255,0.9)"; g.fillRect(mx, H * 0.62 - 6, 6, 12);
  g.textAlign = "center"; g.textBaseline = "middle";
  g.font = `700 ${Math.round(H * 0.07)}px ui-monospace, Menlo, Consolas, monospace`;
  const label = "SIMULATED CAMERA"; const lw = g.measureText(label).width + 28;
  g.fillStyle = "rgba(0,0,0,0.65)"; rr(g, W / 2 - lw / 2, H * 0.12, lw, H * 0.1, 6); g.fill(); g.fillStyle = "#fff"; g.fillText(label, W / 2, H * 0.17);
  const pad = (n: number, l = 2) => String(n).padStart(l, "0");
  const ts = `${pad(now.getHours())}:${pad(now.getMinutes())}:${pad(now.getSeconds())}.${pad(now.getMilliseconds(), 3)}`;
  g.font = `700 ${Math.round(H * 0.11)}px ui-monospace, Menlo, Consolas, monospace`;
  const tw = g.measureText(ts).width + 36;
  g.fillStyle = "rgba(0,0,0,0.7)"; rr(g, W / 2 - tw / 2, H * 0.44, tw, H * 0.14, 8); g.fill(); g.fillStyle = "#7dff9a"; g.fillText(ts, W / 2, H * 0.51);
  g.font = `600 ${Math.round(H * 0.04)}px ui-monospace, Menlo, Consolas, monospace`; g.fillStyle = "#fff"; g.textAlign = "left";
  g.fillText(`frame ${Math.floor(t / 33)}`, 12, H - 14); g.textAlign = "right"; g.fillText(now.toISOString().slice(0, 10), W - 12, H - 14);
}

function person(g: G, t: number, W: number, H: number) {
  const bg = g.createLinearGradient(0, 0, W, H); bg.addColorStop(0, "#27425e"); bg.addColorStop(0.55, "#4d3b78"); bg.addColorStop(1, "#7b4a73");
  g.fillStyle = bg; g.fillRect(0, 0, W, H);
  for (let i = 0; i < 9; i++) {
    const x = ((i * 0.137 + 0.08 + Math.sin(t / 5000 + i) * 0.015) % 1) * W; const y = (0.15 + ((i * 0.31) % 0.6)) * H; const r = 18 + (i % 4) * 14;
    const rg = g.createRadialGradient(x, y, 0, x, y, r); rg.addColorStop(0, "rgba(255,255,255,0.22)"); rg.addColorStop(1, "rgba(255,255,255,0)");
    g.fillStyle = rg; g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill();
  }
  const sway = Math.sin(t / 1200) * W * 0.018; const tilt = Math.sin(t / 1700) * 0.035;
  const cx = W / 2 + sway;
  g.save(); g.translate(cx, H * 1.02); g.rotate(tilt * 0.4);
  const body = g.createLinearGradient(0, -H * 0.55, 0, 0); body.addColorStop(0, "#161b27"); body.addColorStop(1, "#0d1019");
  g.fillStyle = body; g.beginPath(); g.moveTo(-W * 0.3, 0); g.bezierCurveTo(-W * 0.3, -H * 0.26, -W * 0.19, -H * 0.34, -W * 0.07, -H * 0.38); g.lineTo(W * 0.07, -H * 0.38); g.bezierCurveTo(W * 0.19, -H * 0.34, W * 0.3, -H * 0.26, W * 0.3, 0); g.closePath(); g.fill();
  g.restore();
  g.save(); g.translate(cx, H * 0.64); g.rotate(tilt);
  g.fillStyle = "#161b27"; g.fillRect(-W * 0.035, -H * 0.02, W * 0.07, H * 0.12);
  const head = g.createRadialGradient(-W * 0.03, -H * 0.2, 6, 0, -H * 0.15, H * 0.2); head.addColorStop(0, "#2a3248"); head.addColorStop(1, "#141925");
  g.fillStyle = head; g.beginPath(); g.ellipse(0, -H * 0.12, W * 0.085, H * 0.15, 0, 0, Math.PI * 2); g.fill();
  g.strokeStyle = "rgba(160,190,255,0.35)"; g.lineWidth = 2.5; g.beginPath(); g.ellipse(0, -H * 0.12, W * 0.085, H * 0.15, 0, -Math.PI * 0.75, -Math.PI * 0.15); g.stroke();
  g.restore();
  const vg = g.createRadialGradient(W / 2, H / 2, H * 0.45, W / 2, H / 2, H); vg.addColorStop(0, "rgba(0,0,0,0)"); vg.addColorStop(1, "rgba(0,0,0,0.35)");
  g.fillStyle = vg; g.fillRect(0, 0, W, H);
}

/** Draws one frame of a scene. `t` is milliseconds since the start; `now` is the wall clock (the test card prints it). */
export function drawScene(g: G, scene: Scene, t: number, W: number, H: number, now: Date = new Date()): void {
  g.save();
  try {
    if (scene === "testcard") testcard(g, t, W, H, now);
    else if (scene === "person") person(g, t, W, H);
    else room(g, t, W, H);
  } finally { g.restore(); }
}
