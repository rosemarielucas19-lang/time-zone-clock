// Runs in the sandboxed preload context. Exposes only a few functions to the page.
const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("api", {
  loadZones: () => ipcRenderer.invoke("zones:load"),
  saveZones: (zones) => ipcRenderer.invoke("zones:save", { version: 1, zones }),
  quit: () => ipcRenderer.invoke("app:quit"),
});
