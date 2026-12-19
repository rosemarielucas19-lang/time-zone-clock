// Runs in the sandboxed preload context. Exposes only a few functions to the page.
const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("api", {
  loadZones: () => ipcRenderer.invoke("zones:load"),
  saveZones: (zones) => ipcRenderer.invoke("zones:save", { version: 1, zones }),
  quit: () => ipcRenderer.invoke("app:quit"),
  version: () => ipcRenderer.invoke("app:version"),
  protection: () => ipcRenderer.invoke("app:protection"),
  dragStart: () => ipcRenderer.send("drag:start"),
  dragMove: () => ipcRenderer.send("drag:move"),
  dragEnd: () => ipcRenderer.send("drag:end"),
  getSettings: () => ipcRenderer.invoke("settings:get"),
  setVisible: (visible) => ipcRenderer.invoke("settings:setVisible", visible),
  updateSettings: (patch) => ipcRenderer.invoke("settings:update", patch),
  setHotkey: (acc) => ipcRenderer.invoke("settings:setHotkey", acc),
  suspendHotkey: () => ipcRenderer.invoke("hotkey:suspend"),
  resumeHotkey: () => ipcRenderer.invoke("hotkey:resume"),
});
