// Electron main process: the desktop widget window, shortcut, tray and all file access.
const { app, BrowserWindow, ipcMain, screen, globalShortcut, Tray, Menu } = require("electron");
const path = require("path");
const { setupAutoUpdate } = require("./updater.js");
const { createStorage } = require("./storage.js");
const core = require("../shared/timeCore.js");

const DEFAULT_BOUNDS = { width: 260, height: 380 };

let storage = null;
let win = null;
let tray = null;
let settings = { hotkey: core.DEFAULT_HOTKEY, visible: true };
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

// ----- Show / hide -----

function showWidget() {
  if (!win || win.isDestroyed()) return;
  if (win.isMinimized()) win.restore();
  win.show();
  win.focus();
  settings.visible = true;
  storage.saveSettings(settings);
}

function hideWidget() {
  if (!win || win.isDestroyed()) return;
  win.hide();
  settings.visible = false;
  storage.saveSettings(settings);
}

function toggleWidget() {
  if (win && !win.isDestroyed() && win.isVisible()) hideWidget();
  else showWidget();
}

// ----- Shortcut -----

// Registers the saved shortcut. Returns false if another program owns it.
function registerCurrentHotkey() {
  globalShortcut.unregisterAll();
  return globalShortcut.register(settings.hotkey, toggleWidget);
}

// Tries a new shortcut; keeps the old one if the new one cannot be used.
function changeHotkey(acc) {
  if (!core.isValidHotkey(acc)) {
    return { ok: false, error: "Use Ctrl, Shift or Alt with a letter, digit, F-key or arrow." };
  }
  globalShortcut.unregisterAll();
  if (!globalShortcut.register(acc, toggleWidget)) {
    registerCurrentHotkey();
    return { ok: false, error: "That shortcut is already used by another program." };
  }
  settings.hotkey = acc;
  storage.saveSettings(settings);
  return { ok: true };
}

// ----- Tray icon (so the widget can always be shown again) -----

async function setupTray() {
  try {
    const icon = await app.getFileIcon(process.execPath, { size: "small" });
    tray = new Tray(icon);
    tray.setToolTip("Time Zone Clock");
    tray.setContextMenu(
      Menu.buildFromTemplate([
        { label: "Show widget", click: showWidget },
        { label: "Hide widget", click: hideWidget },
        { type: "separator" },
        { label: "Quit", click: () => app.quit() },
      ])
    );
    tray.on("click", toggleWidget);
  } catch (err) {
    console.error(`[tray] ${err.message}`);
  }
}

// ----- Window -----

function applyContentProtection() {
  if (win && !win.isDestroyed()) win.setContentProtection(true);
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
  // Re-applied on every show, because the flag is tied to the native window.
  applyContentProtection();
  win.on("show", applyContentProtection);
  win.once("ready-to-show", () => {
    applyContentProtection();
    if (settings.visible) win.show();
  });
  win.on("move", saveBoundsSoon);
  win.on("resize", saveBoundsSoon);
  win.on("closed", () => {
    win = null;
  });
  win.loadFile(path.join(__dirname, "..", "renderer", "index.html"));
}

// Only one copy of the widget runs; a second launch shows the first one.
const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on("second-instance", showWidget);

  app.whenReady().then(async () => {
    storage = createStorage(app.getPath("userData"), (msg) =>
      console.error(`[storage] ${msg}`)
    );
    settings = storage.loadSettings();

    ipcMain.handle("zones:load", () => storage.loadZones());
    ipcMain.handle("zones:save", (_event, payload) => storage.saveZones(payload));
    ipcMain.handle("app:quit", () => app.quit());
    ipcMain.handle("app:version", () => app.getVersion());
    ipcMain.handle("app:protection", () =>
      !!(win && !win.isDestroyed() && win.isContentProtected())
    );

    ipcMain.handle("settings:get", () => ({
      hotkey: settings.hotkey,
      visible: settings.visible,
      opacity: settings.opacity,
      showDetails: settings.showDetails,
      defaultHotkey: core.DEFAULT_HOTKEY,
    }));
    // Appearance: { opacity?, showDetails? }. Values are checked before saving.
    ipcMain.handle("settings:update", (_event, patch) => {
      if (patch && "opacity" in patch) settings.opacity = core.clampOpacity(patch.opacity);
      if (patch && typeof patch.showDetails === "boolean") settings.showDetails = patch.showDetails;
      storage.saveSettings(settings);
      return { ok: true, opacity: settings.opacity, showDetails: settings.showDetails };
    });
    ipcMain.handle("settings:setVisible", (_event, visible) => {
      if (visible) showWidget();
      else hideWidget();
      return { ok: true };
    });
    ipcMain.handle("settings:setHotkey", (_event, acc) => changeHotkey(acc));
    // While the user records a new shortcut, the old one must not fire.
    ipcMain.handle("hotkey:suspend", () => globalShortcut.unregisterAll());
    ipcMain.handle("hotkey:resume", () => registerCurrentHotkey());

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
    registerCurrentHotkey();
    await setupTray();
    setupAutoUpdate((msg) => console.log(`[update] ${msg}`));
    app.on("activate", () => {
      if (BrowserWindow.getAllWindows().length === 0) createWindow();
    });
  });
}

app.on("will-quit", () => globalShortcut.unregisterAll());

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});
