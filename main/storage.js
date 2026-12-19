// Reads and writes zones.json in the app's data folder.
// Pure Node: no Electron imports, so it can be tested directly.
const fs = require("fs");
const path = require("path");
const core = require("../shared/timeCore.js");

const FILE_NAME = "zones.json";

function createStorage(dir, log) {
  const logger = log || (() => {});
  const filePath = path.join(dir, FILE_NAME);

  function defaultZones() {
    const id = core.localZoneId();
    return [{ id: core.isValidZone(id) ? id : "UTC", label: core.labelFor(id) }];
  }

  // Keeps only valid, unique entries, capped at MAX_ZONES. Logs what it drops.
  function sanitize(list) {
    const seen = new Set();
    const out = [];
    for (const entry of Array.isArray(list) ? list : []) {
      const id = entry && entry.id;
      if (!core.isValidZone(id)) {
        logger(`Dropped invalid zone id: ${JSON.stringify(id)}`);
        continue;
      }
      if (seen.has(id)) continue;
      if (out.length >= core.MAX_ZONES) {
        logger(`Dropped zone beyond the ${core.MAX_ZONES}-zone cap: ${id}`);
        continue;
      }
      seen.add(id);
      out.push({ id, label: core.labelFor(id) });
    }
    return out;
  }

  function loadZones() {
    let raw;
    try {
      raw = fs.readFileSync(filePath, "utf8");
    } catch (err) {
      if (err.code !== "ENOENT") logger(`Could not read ${FILE_NAME}: ${err.message}`);
      return { version: core.DATA_VERSION, zones: defaultZones() };
    }

    let parsed;
    try {
      parsed = JSON.parse(raw);
    } catch (_err) {
      // Keep the broken file for inspection, then start fresh.
      const stamp = new Date().toISOString().replace(/[:.]/g, "-");
      const backup = path.join(dir, `zones.corrupt-${stamp}.json`);
      try {
        fs.renameSync(filePath, backup);
        logger(`zones.json was corrupt; moved to ${backup}`);
      } catch (renameErr) {
        logger(`zones.json was corrupt and could not be moved: ${renameErr.message}`);
      }
      return { version: core.DATA_VERSION, zones: defaultZones() };
    }

    const zones = sanitize(parsed && parsed.zones);
    return {
      version: core.DATA_VERSION,
      zones: zones.length > 0 ? zones : defaultZones(),
    };
  }

  // payload: { version, zones }. Returns { ok: true } or { ok: false, error }.
  function saveZones(payload) {
    if (!payload || typeof payload !== "object" || !Array.isArray(payload.zones)) {
      return { ok: false, error: "Invalid data." };
    }
    const data = JSON.stringify(
      { version: core.DATA_VERSION, zones: sanitize(payload.zones) },
      null,
      2
    );
    const tmp = `${filePath}.tmp`;
    try {
      fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(tmp, data, "utf8");
      fs.renameSync(tmp, filePath); // atomic replace on the same volume
      return { ok: true };
    } catch (err) {
      logger(`Save failed: ${err.message}`);
      return { ok: false, error: "Could not save your clocks." };
    }
  }

  // Window position is kept in its own file so it never touches the zone data.
  const WINDOW_FILE = "window.json";

  // Returns { x, y, width, height } or null when nothing valid is saved.
  function loadWindow() {
    try {
      const b = JSON.parse(fs.readFileSync(path.join(dir, WINDOW_FILE), "utf8"));
      const ok = ["x", "y", "width", "height"].every((k) => Number.isFinite(b[k]));
      return ok ? { x: b.x, y: b.y, width: b.width, height: b.height } : null;
    } catch (_err) {
      return null;
    }
  }

  function saveWindow(bounds) {
    const ok = ["x", "y", "width", "height"].every((k) => Number.isFinite(bounds && bounds[k]));
    if (!ok) return { ok: false, error: "Invalid window bounds." };
    try {
      fs.mkdirSync(dir, { recursive: true });
      const tmp = path.join(dir, `${WINDOW_FILE}.tmp`);
      fs.writeFileSync(tmp, JSON.stringify(bounds), "utf8");
      fs.renameSync(tmp, path.join(dir, WINDOW_FILE));
      return { ok: true };
    } catch (err) {
      logger(`Window save failed: ${err.message}`);
      return { ok: false, error: "Could not save window position." };
    }
  }

  // Settings: { hotkey, visible }. Missing or invalid values fall back to defaults.
  const SETTINGS_FILE = "settings.json";

  function defaultSettings() {
    return {
      hotkey: core.DEFAULT_HOTKEY,
      visible: true,
      opacity: core.DEFAULT_OPACITY,
      showDetails: true,
    };
  }

  function loadSettings() {
    try {
      const s = JSON.parse(fs.readFileSync(path.join(dir, SETTINGS_FILE), "utf8"));
      return {
        hotkey: core.isValidHotkey(s.hotkey) ? s.hotkey : core.DEFAULT_HOTKEY,
        visible: typeof s.visible === "boolean" ? s.visible : true,
        opacity: core.clampOpacity(s.opacity === undefined ? core.DEFAULT_OPACITY : s.opacity),
        showDetails: typeof s.showDetails === "boolean" ? s.showDetails : true,
      };
    } catch (_err) {
      return defaultSettings();
    }
  }

  function saveSettings(settings) {
    const clean = {
      hotkey: core.isValidHotkey(settings && settings.hotkey) ? settings.hotkey : core.DEFAULT_HOTKEY,
      visible: !!(settings && settings.visible),
      opacity: core.clampOpacity(settings && settings.opacity),
      showDetails: !(settings && settings.showDetails === false),
    };
    try {
      fs.mkdirSync(dir, { recursive: true });
      const tmp = path.join(dir, `${SETTINGS_FILE}.tmp`);
      fs.writeFileSync(tmp, JSON.stringify(clean, null, 2), "utf8");
      fs.renameSync(tmp, path.join(dir, SETTINGS_FILE));
      return { ok: true };
    } catch (err) {
      logger(`Settings save failed: ${err.message}`);
      return { ok: false, error: "Could not save settings." };
    }
  }

  return {
    loadZones,
    saveZones,
    loadWindow,
    saveWindow,
    loadSettings,
    saveSettings,
    filePath,
  };
}

module.exports = { createStorage, FILE_NAME };
