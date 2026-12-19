// Pure time-zone logic shared by the main process, the renderer and the tests.
// Works as a CommonJS module (Node, Electron main) and as a plain browser global
// (window.TimeCore) for the renderer, which loads it with a classic <script> tag.
(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) {
    module.exports = api;
  } else {
    root.TimeCore = api;
  }
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  const MAX_ZONES = 20;

  // Zone id -> ISO country code. Loaded from zoneCountries.js (Node) or the page global.
  const ZONE_COUNTRIES =
    typeof module === "object" && module.exports
      ? require("./zoneCountries.js")
      : (typeof globalThis !== "undefined" ? globalThis : this).ZoneCountries || {};
  const regionNames = new Intl.DisplayNames(["en"], { type: "region" });

  // "JP" for "Asia/Tokyo"; null for zones with no country (UTC, Etc/*).
  function countryCodeOf(id) {
    return Object.prototype.hasOwnProperty.call(ZONE_COUNTRIES, id) ? ZONE_COUNTRIES[id] : null;
  }

  // "Japan" for "Asia/Tokyo"; null if the zone has no country.
  function countryNameOf(id) {
    const code = countryCodeOf(id);
    if (!code) return null;
    try {
      return regionNames.of(code);
    } catch (_err) {
      return code;
    }
  }

  // Filters zone ids by a text query. Matches the zone path ("asia tokyo")
  // or the country name ("japan"), case-insensitively. Empty query returns all.
  function searchZones(query, ids) {
    const q = String(query || "").trim().toLowerCase();
    if (q === "") return ids.slice();
    return ids.filter((id) => {
      const path = id.replace(/[_/]/g, " ").toLowerCase();
      const country = (countryNameOf(id) || "").toLowerCase();
      return path.includes(q) || country.includes(q);
    });
  }
  const DATA_VERSION = 1;

  // True if the runtime knows this IANA time zone id (e.g. "Asia/Tokyo").
  function isValidZone(id) {
    if (typeof id !== "string" || id.length === 0) return false;
    try {
      new Intl.DateTimeFormat("en-US", { timeZone: id });
      return true;
    } catch (_err) {
      return false;
    }
  }

  // Sorted list of all IANA zone ids known to the runtime.
  function listZones() {
    if (typeof Intl.supportedValuesOf === "function") {
      return Intl.supportedValuesOf("timeZone").slice();
    }
    return [];
  }

  // "America/New_York" -> "New York"; "UTC" -> "UTC".
  function labelFor(id) {
    const last = String(id).split("/").pop();
    return last.replace(/_/g, " ");
  }

  // The system's own zone id, e.g. "Europe/Paris".
  function localZoneId() {
    return Intl.DateTimeFormat().resolvedOptions().timeZone;
  }

  // Returns { time: "HH:mm:ss", date: "Fri 19 Dec 2026", offset: "UTC+09:00" }
  // for the given zone at the given instant. Throws if the zone is invalid.
  function formatZoneTime(id, now) {
    const instant = now instanceof Date ? now : new Date(now);
    const time = new Intl.DateTimeFormat("en-GB", {
      timeZone: id,
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hourCycle: "h23",
    }).format(instant);

    const date = new Intl.DateTimeFormat("en-GB", {
      timeZone: id,
      weekday: "short",
      day: "numeric",
      month: "short",
      year: "numeric",
    }).format(instant);

    const offsetPart = new Intl.DateTimeFormat("en-US", {
      timeZone: id,
      timeZoneName: "longOffset",
    })
      .formatToParts(instant)
      .find((p) => p.type === "timeZoneName");
    // Engines return "GMT+09:00", or plain "GMT" for UTC; show it as "UTC".
    const rawOffset = offsetPart ? offsetPart.value : "GMT";
    const offset = rawOffset === "GMT" ? "UTC" : rawOffset.replace(/^GMT/, "UTC");

    return { time, date, offset };
  }

  // Keyboard shortcut for showing and hiding the widget (Electron accelerator syntax).
  const DEFAULT_HOTKEY = "Control+Shift+W";
  const MODIFIERS = ["Control", "Shift", "Alt", "Super"];
  const KEY_RE = /^([A-Z0-9]|F([1-9]|1[0-9]|2[0-4])|Up|Down|Left|Right)$/;

  // True for "Control+Shift+W" style strings: at least one modifier, no repeats,
  // and a single key from letters, digits, F1-F24 or arrows.
  function isValidHotkey(acc) {
    if (typeof acc !== "string") return false;
    const parts = acc.split("+");
    const key = parts.pop();
    if (parts.length === 0 || !KEY_RE.test(key)) return false;
    const mods = new Set(parts);
    return mods.size === parts.length && parts.every((m) => MODIFIERS.includes(m));
  }

  // Background opacity of the widget: 1 = solid, 0.4 = quite see-through.
  const OPACITY_MIN = 0.4;
  const OPACITY_MAX = 1;
  const DEFAULT_OPACITY = 0.94;

  function clampOpacity(value) {
    const n = Number(value);
    if (!Number.isFinite(n)) return DEFAULT_OPACITY;
    return Math.min(OPACITY_MAX, Math.max(OPACITY_MIN, n));
  }

  return {
    OPACITY_MIN,
    OPACITY_MAX,
    DEFAULT_OPACITY,
    clampOpacity,
    DEFAULT_HOTKEY,
    isValidHotkey,
    MAX_ZONES,
    DATA_VERSION,
    isValidZone,
    listZones,
    labelFor,
    localZoneId,
    formatZoneTime,
    countryCodeOf,
    countryNameOf,
    searchZones,
  };
});
