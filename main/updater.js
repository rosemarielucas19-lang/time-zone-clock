// Automatic updates. On start, the packaged app checks the update server (set in
// package.json > build.publish). If a newer version exists, it downloads it in the
// background and installs it the next time the app quits. Failures are logged and
// never block the clock.
const { app, dialog } = require("electron");

function setupAutoUpdate(log) {
  if (!app.isPackaged) {
    log("Auto-update skipped: running from source.");
    return;
  }

  const { autoUpdater } = require("electron-updater");
  autoUpdater.autoDownload = true;
  autoUpdater.autoInstallOnAppQuit = true;
  autoUpdater.logger = { info: log, warn: log, error: log, debug: () => {} };

  autoUpdater.on("update-available", (info) => log(`Update ${info.version} found; downloading.`));
  autoUpdater.on("update-not-available", () => log("Already on the latest version."));
  autoUpdater.on("error", (err) => log(`Update check failed: ${err && err.message}`));
  autoUpdater.on("update-downloaded", (info) => {
    dialog
      .showMessageBox({
        type: "info",
        title: "Update ready",
        message: `Time Zone Clock ${info.version} is ready.`,
        detail: "It will be installed when you close the app. Restart now?",
        buttons: ["Restart now", "Later"],
        defaultId: 0,
      })
      .then(({ response }) => {
        if (response === 0) autoUpdater.quitAndInstall();
      });
  });

  // Wait a few seconds so startup is not slowed down by the network.
  setTimeout(() => {
    autoUpdater.checkForUpdates().catch((err) => log(`Update check failed: ${err.message}`));
  }, 5000);
}

module.exports = { setupAutoUpdate };
