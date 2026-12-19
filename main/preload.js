// Runs in the sandboxed preload context. Exposes only a few functions to the page.
const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("api", {
  loadZones: () => ipcRenderer.invoke("zones:load"),
  saveZones: (zones) => ipcRenderer.invoke("zones:save", { version: 1, zones }),
  quit: () => ipcRenderer.invoke("app:quit"),
  version: () => ipcRenderer.invoke("app:version"),
  dragStart: () => ipcRenderer.send("drag:start"),
  dragMove: () => ipcRenderer.send("drag:move"),
  dragEnd: () => ipcRenderer.send("drag:end"),
});
