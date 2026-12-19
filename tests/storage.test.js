import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { createRequire } from "node:module";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const require = createRequire(import.meta.url);
const { createStorage, FILE_NAME } = require("../main/storage.js");

let dir;
let logs;
let storage;

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "tzclock-test-"));
  logs = [];
  storage = createStorage(dir, (m) => logs.push(m));
});

afterEach(() => {
  fs.rmSync(dir, { recursive: true, force: true });
});

describe("storage", () => {
  it("returns the local zone when no file exists", () => {
    const { version, zones } = storage.loadZones();
    expect(version).toBe(1);
    expect(zones).toHaveLength(1);
  });

  it("saves and reloads zones", () => {
    const res = storage.saveZones({
      version: 1,
      zones: [{ id: "Asia/Tokyo" }, { id: "Europe/Paris" }],
    });
    expect(res).toEqual({ ok: true });
    expect(storage.loadZones().zones.map((z) => z.id)).toEqual([
      "Asia/Tokyo",
      "Europe/Paris",
    ]);
    expect(fs.existsSync(path.join(dir, FILE_NAME + ".tmp"))).toBe(false);
  });

  it("drops invalid and duplicate ids on load and logs them", () => {
    fs.writeFileSync(
      path.join(dir, FILE_NAME),
      JSON.stringify({ version: 1, zones: [{ id: "Asia/Tokyo" }, { id: "Bad/Zone" }, { id: "Asia/Tokyo" }] })
    );
    const { zones } = storage.loadZones();
    expect(zones.map((z) => z.id)).toEqual(["Asia/Tokyo"]);
    expect(logs.some((l) => l.includes("Bad/Zone"))).toBe(true);
  });

  it("moves a corrupt file aside and starts fresh", () => {
    fs.writeFileSync(path.join(dir, FILE_NAME), "{ not json");
    const { zones } = storage.loadZones();
    expect(zones).toHaveLength(1);
    expect(fs.readdirSync(dir).some((f) => f.startsWith("zones.corrupt-"))).toBe(true);
    expect(fs.existsSync(path.join(dir, FILE_NAME))).toBe(false);
  });

  it("rejects a malformed save payload", () => {
    expect(storage.saveZones(null).ok).toBe(false);
    expect(storage.saveZones({ zones: "nope" }).ok).toBe(false);
  });

  it("caps saved zones at 20", () => {
    const ids = Array.from({ length: 25 }, (_, i) => ({ id: `Etc/GMT+${i % 13}` }));
    // Duplicates collapse to 13 valid ids, so build 25 distinct valid ids instead.
    const many = ["UTC", "Asia/Tokyo", "Europe/Paris", "Europe/Berlin", "Europe/Rome",
      "Europe/Madrid", "Europe/Athens", "Europe/Moscow", "Asia/Dubai", "Asia/Kolkata",
      "Asia/Seoul", "Asia/Shanghai", "Asia/Singapore", "Australia/Sydney", "Pacific/Auckland",
      "America/Chicago", "America/Denver", "America/Los_Angeles", "America/New_York",
      "America/Sao_Paulo", "Africa/Cairo", "Africa/Lagos", "Asia/Hong_Kong", "Pacific/Honolulu",
      "Europe/London"].map((id) => ({ id }));
    expect(ids.length).toBe(25);
    storage.saveZones({ version: 1, zones: many });
    expect(storage.loadZones().zones).toHaveLength(20);
  });
});

describe("window position storage", () => {
  it("returns null when nothing is saved", () => {
    expect(storage.loadWindow()).toBeNull();
  });

  it("saves and reloads bounds", () => {
    const b = { x: 100, y: 200, width: 260, height: 380 };
    expect(storage.saveWindow(b)).toEqual({ ok: true });
    expect(storage.loadWindow()).toEqual(b);
  });

  it("rejects non-numeric bounds", () => {
    expect(storage.saveWindow({ x: "a", y: 1, width: 2, height: 3 }).ok).toBe(false);
    expect(storage.loadWindow()).toBeNull();
  });

  it("does not disturb zones.json when saving the window", () => {
    storage.saveZones({ version: 1, zones: [{ id: "Asia/Tokyo" }] });
    storage.saveWindow({ x: 1, y: 2, width: 260, height: 380 });
    expect(storage.loadZones().zones.map((z) => z.id)).toEqual(["Asia/Tokyo"]);
  });
});

describe("settings storage", () => {
  it("returns defaults when nothing is saved", () => {
    expect(storage.loadSettings()).toEqual({ hotkey: "Control+Shift+W", visible: true, opacity: 0.94, showDetails: true });
  });
  it("saves and reloads hotkey and visibility", () => {
    expect(storage.saveSettings({ hotkey: "Control+Alt+T", visible: false })).toEqual({ ok: true });
    expect(storage.loadSettings()).toEqual({ hotkey: "Control+Alt+T", visible: false, opacity: 0.94, showDetails: true });
  });
  it("falls back to defaults for invalid saved values", () => {
    fs.writeFileSync(path.join(dir, "settings.json"), JSON.stringify({ hotkey: "bad", visible: "yes" }));
    expect(storage.loadSettings()).toEqual({ hotkey: "Control+Shift+W", visible: true, opacity: 0.94, showDetails: true });
  });
  it("refuses to save an invalid hotkey and stores the default instead", () => {
    storage.saveSettings({ hotkey: "nope", visible: true });
    expect(storage.loadSettings().hotkey).toBe("Control+Shift+W");
  });
});

describe("appearance settings storage", () => {
  it("defaults to 94% opacity and details shown", () => {
    const s = storage.loadSettings();
    expect(s.opacity).toBe(0.94);
    expect(s.showDetails).toBe(true);
  });
  it("saves and reloads opacity and details", () => {
    storage.saveSettings({ hotkey: "Control+Shift+W", visible: true, opacity: 0.6, showDetails: false });
    const s = storage.loadSettings();
    expect(s.opacity).toBe(0.6);
    expect(s.showDetails).toBe(false);
  });
  it("clamps a saved opacity that is out of range", () => {
    storage.saveSettings({ hotkey: "Control+Shift+W", visible: true, opacity: 0.05, showDetails: true });
    expect(storage.loadSettings().opacity).toBe(0.4);
  });
});
