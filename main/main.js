// Electron main process: the desktop widget window and all file access.
const { app, BrowserWindow, ipcMain, screen } = require("electron");
const path = require("path");
const { setupAutoUpdate } = require("./updater.js");
const { createStorage } = require("./storage.js");

const DEFAULT_BOUNDS = { width: 260, height: 380 };

let storage = null;
let win = null;
let boundsTimer = null;
let dragState = null; // window position and cursor position when a drag began

// Use the saved position only if it is still on a connected screen.
function usableBounds() {
  const saved = storage.loadWindow();
  if (!saved) return { ...DEFAULT_BOUNDS };
  const width = Math.max(220, Math.min(saved.width, 600));
  const height = Math.max(140, Math.min(saved.height, 2000));
  const onScreen = screen.getAllDisplays().some(({ workArea: a }) =>
    saved.x >= a.x && saved.y >= a.y &&
    saved.x + 40 <= a.x + a.width && saved.y + 40 <= a.y + a.height
  );
  return onScreen
    ? { x: saved.x, y: saved.y, width, height }
    : { width, height };
}

function saveBoundsSoon() {
  clearTimeout(boundsTimer);
  boundsTimer = setTimeout(() => {
    if (win && !win.isDestroyed()) storage.saveWindow(win.getBounds());
  }, 500);
}

function createWindow() {
  const bounds = usableBounds();
  win = new BrowserWindow({
    ...bounds,
    minWidth: 220,
    minHeight: 140,
    title: "Time Zone Clock",
    frame: false,          // no title bar: the header is the drag handle
    transparent: true,     // rounded, translucent gadget look
    alwaysOnTop: true,     // stays above other windows, like a desktop gadget
    skipTaskbar: true,     // no taskbar button
    resizable: true,
    show: false,
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });
  // Keep the widget out of screenshots and screen-capture tools (Windows 10 2004+).
  win.setContentProtection(true);
  win.once("ready-to-show", () => win.show());
  win.on("move", saveBoundsSoon);
  win.on("resize", saveBoundsSoon);
  win.on("closed", () => {
    win = null;
  });
  win.loadFile(path.join(__dirname, "..", "renderer", "index.html"));
}

// Only one copy of the widget runs; a second launch brings the first to the front.
const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on("second-instance", () => {
    if (win && !win.isDestroyed()) {
      if (win.isMinimized()) win.restore();
      win.show();
      win.focus();
    }
  });

  app.whenReady().then(() => {
    storage = createStorage(app.getPath("userData"), (msg) =>
      console.error(`[storage] ${msg}`)
    );

    ipcMain.handle("zones:load", () => storage.loadZones());
    ipcMain.handle("zones:save", (_event, payload) => storage.saveZones(payload));
    ipcMain.handle("app:quit", () => app.quit());
    ipcMain.handle("app:version", () => app.getVersion());

    // Dragging: the page reports pointer activity; the window follows the cursor.
    ipcMain.on("drag:start", () => {
      if (!win || win.isDestroyed()) return;
      const [x, y] = win.getPosition();
      const cursor = screen.getCursorScreenPoint();
      dragState = { x, y, cx: cursor.x, cy: cursor.y };
    });
    ipcMain.on("drag:move", () => {
      if (!dragState || !win || win.isDestroyed()) return;
      const cursor = screen.getCursorScreenPoint();
      win.setPosition(
        Math.round(dragState.x + cursor.x - dragState.cx),
        Math.round(dragState.y + cursor.y - dragState.cy)
      );
    });
    ipcMain.on("drag:end", () => {
      dragState = null;
      saveBoundsSoon();
    });

    createWindow();
    setupAutoUpdate((msg) => console.log(`[update] ${msg}`));
    app.on("activate", () => {
      if (BrowserWindow.getAllWindows().length === 0) createWindow();
    });
  });
}

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});
