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

  return {
    MAX_ZONES,
    DATA_VERSION,
    isValidZone,
    listZones,
    labelFor,
    localZoneId,
    formatZoneTime,
  };
});
