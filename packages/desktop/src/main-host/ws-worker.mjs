// Owns the relay WebSocket for the main host's child process, so the main thread can block (Atomics.wait) on a
// synchronous call such as `dialog.showOpenDialogSync` while this thread keeps reading the socket.
// Messages: main -> worker { type: "send", text } and { type: "sync", id, text };
// worker -> main { type: "msg", text } | { type: "close" } | { type: "error" }.
// The answer to a sync request goes to `syncPort`, then the flag in `sab` is set and notified.
import { parentPort, workerData } from "node:worker_threads";

const { url, sab, syncPort } = workerData;
const flag = new Int32Array(sab);
const ws = new WebSocket(url);
const queue = [];
const syncIds = new Set();
ws.addEventListener("open", () => { for (const t of queue.splice(0)) ws.send(t); });
ws.addEventListener("message", (e) => {
  const text = typeof e.data === "string" ? e.data : String(e.data);
  let id = null;
  if (syncIds.size) { try { const m = JSON.parse(text); if (m && m.t === "res" && syncIds.has(m.id)) id = m.id; } catch { /* not json */ } }
  if (id !== null) {
    syncIds.delete(id);
    syncPort.postMessage(text);
    Atomics.store(flag, 0, 1);
    Atomics.notify(flag, 0);
  } else parentPort.postMessage({ type: "msg", text });
});
ws.addEventListener("close", () => { parentPort.postMessage({ type: "close" }); });
ws.addEventListener("error", () => { parentPort.postMessage({ type: "error" }); });
parentPort.on("message", (m) => {
  if (m.type === "sync") syncIds.add(m.id);
  if (m.type === "send" || m.type === "sync") { if (ws.readyState === 1) ws.send(m.text); else queue.push(m.text); }
});
