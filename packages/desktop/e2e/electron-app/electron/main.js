const { app, BrowserWindow, Menu, Tray, Notification, dialog, ipcMain } = require("electron");
const path = require("node:path");
const fs = require("node:fs");

let win = null;
let tray = null;
let dirty = false;
const notesDir = () => path.join(app.getPath("userData"), "notes");

function say(text) { if (win && !win.isDestroyed()) win.webContents.send("status", text); }

async function saveTo(event, text, direct) {
  const owner = BrowserWindow.fromWebContents(event.sender);
  const { canceled, filePath } = await dialog.showSaveDialog(owner, { title: "Save note", defaultPath: "note.txt", filters: [{ name: "Text", extensions: ["txt"] }] });
  if (canceled || !filePath) return { saved: false };
  // Typical code writes straight to the path the dialog returned; the other flow writes under userData.
  const target = direct ? filePath : path.join(notesDir(), path.basename(filePath));
  if (!direct) fs.mkdirSync(notesDir(), { recursive: true });
  await fs.promises.writeFile(target, text);
  dirty = false;
  return { saved: true, path: target };
}

function createWindow() {
  win = new BrowserWindow({ width: 720, height: 520, title: "Notes", webPreferences: { preload: path.join(__dirname, "preload.js") } });
  win.loadFile(path.join(__dirname, "..", "index.html"));
  win.on("close", (event) => {
    if (dirty) { event.preventDefault(); say("Unsaved text: save it before closing."); }
  });
  win.on("closed", () => { win = null; });
}

ipcMain.handle("notes:save", (event, text) => saveTo(event, text, false));
ipcMain.handle("notes:save-direct", (event, text) => saveTo(event, text, true));
ipcMain.handle("notes:list", () => { try { return fs.readdirSync(notesDir()).sort(); } catch { return []; } });
ipcMain.handle("notes:info", () => ({ platform: process.platform, name: app.getName() }));
ipcMain.handle("notes:echo", (_event, payload) => ({
  mainSawDate: payload.when instanceof Date,
  mainSawIso: payload.when.toISOString(),
  mainSawDeep: payload.nested.a[2].b,
  mainSawSet: payload.tags instanceof Set && payload.tags.has("y"),
  reply: { at: new Date(Date.UTC(2025, 5, 7, 8, 9, 10)), nested: { x: [1, { y: 2 }] } },
}));
ipcMain.handle("notes:notify", () => { new Notification({ title: "Notes", body: "Time to write" }).show(); });
ipcMain.on("notes:dirty", (_event, value) => { dirty = !!value; });

function buildMenu() {
  const template = [
    { label: "File", submenu: [
      { label: "Save", accelerator: "CmdOrCtrl+S", click: () => { if (win) win.webContents.send("menu", "save"); } },
      { label: "Close window", accelerator: "CmdOrCtrl+W", click: () => { if (win) win.close(); } },
      { type: "separator" },
      { label: "Quit", accelerator: "CmdOrCtrl+Q", click: () => app.quit() },
    ] },
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

function buildTray() {
  tray = new Tray("icon.png");
  tray.setToolTip("Notes");
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: "Say hello", click: () => { new Notification({ title: "Notes", body: "Hello from the tray" }).show(); } },
    { label: "Show window", click: () => { if (win) win.show(); else createWindow(); } },
  ]));
}

app.whenReady().then(() => {
  buildMenu();
  buildTray();
  createWindow();
  app.on("activate", () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });
});
app.on("window-all-closed", () => { if (process.platform !== "darwin") app.quit(); });
