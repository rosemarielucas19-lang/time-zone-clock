// Electron main process: opens the window and owns all file access.
const { app, BrowserWindow, ipcMain } = require("electron");
const { setupAutoUpdate } = require("./updater.js");
const path = require("path");
const { createStorage } = require("./storage.js");

let storage = null;

function createWindow() {
  const win = new BrowserWindow({
    width: 520,
    height: 680,
    minWidth: 320,
    minHeight: 320,
    title: "Time Zone Clock",
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });
  win.loadFile(path.join(__dirname, "..", "renderer", "index.html"));
}

app.whenReady().then(() => {
  storage = createStorage(app.getPath("userData"), (msg) =>
    console.error(`[storage] ${msg}`)
  );

  ipcMain.handle("zones:load", () => storage.loadZones());
  ipcMain.handle("zones:save", (_event, payload) => storage.saveZones(payload));

  createWindow();
  setupAutoUpdate((msg) => console.log(`[update] ${msg}`));
  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});
