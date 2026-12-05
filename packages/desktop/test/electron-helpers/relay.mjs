// A tiny stand-in for the run command's `/__shipvo/main` relay: roles `main` and `page`, token checked, JSON passed on as is.
import http from "node:http";
import { acceptWebSocket } from "../../../cli/src/run-ws.ts";

export async function startRelay(token) {
  const peers = { main: null, page: null };
  const waiting = { main: [], page: [] };
  const server = http.createServer((_req, res) => { res.writeHead(404); res.end(); });
  server.on("upgrade", (req, socket) => {
    const url = new URL(req.url, "http://127.0.0.1");
    const role = url.searchParams.get("role");
    if (url.pathname !== "/__shipvo/main" || url.searchParams.get("token") !== token || (role !== "main" && role !== "page")) { socket.end("HTTP/1.1 403 Forbidden\r\n\r\n"); return; }
    const other = role === "main" ? "page" : "main";
    const peer = acceptWebSocket(req, socket, (text) => peers[other]?.send(text), () => { if (peers[role] === peer) peers[role] = null; });
    if (!peer) return;
    peers[role] = peer;
    for (const cb of waiting[role].splice(0)) cb();
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  return {
    port: server.address().port,
    peers,
    whenConnected(role) { return peers[role] ? Promise.resolve() : new Promise((r) => waiting[role].push(r)); },
    close() { for (const p of Object.values(peers)) p?.close(); return new Promise((r) => { server.close(() => r()); server.closeAllConnections?.(); }); },
  };
}
