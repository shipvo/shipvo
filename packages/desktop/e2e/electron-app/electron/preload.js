const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("notes", {
  platform: process.platform,
  save: (text) => ipcRenderer.invoke("notes:save", text),
  saveDirect: (text) => ipcRenderer.invoke("notes:save-direct", text),
  list: () => ipcRenderer.invoke("notes:list"),
  info: () => ipcRenderer.invoke("notes:info"),
  echo: (payload) => ipcRenderer.invoke("notes:echo", payload),
  notify: () => ipcRenderer.invoke("notes:notify"),
  dirty: (isDirty) => ipcRenderer.send("notes:dirty", isDirty),
  onMenu: (cb) => { ipcRenderer.on("menu", (_event, action) => cb(action)); },
  onStatus: (cb) => { ipcRenderer.on("status", (_event, text) => cb(text)); },
});
