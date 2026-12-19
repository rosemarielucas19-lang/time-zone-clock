import { describe, it, expect } from "vitest";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const core = require("../shared/timeCore.js");

describe("isValidZone", () => {
  it("accepts IANA ids", () => {
    expect(core.isValidZone("Asia/Tokyo")).toBe(true);
    expect(core.isValidZone("America/New_York")).toBe(true);
  });
  it("rejects unknown or non-string ids", () => {
    expect(core.isValidZone("Mars/Olympus")).toBe(false);
    expect(core.isValidZone("")).toBe(false);
    expect(core.isValidZone(undefined)).toBe(false);
    expect(core.isValidZone(42)).toBe(false);
  });
});

describe("labelFor", () => {
  it("turns the last segment into a readable label", () => {
    expect(core.labelFor("America/New_York")).toBe("New York");
    expect(core.labelFor("America/Argentina/Buenos_Aires")).toBe("Buenos Aires");
    expect(core.labelFor("UTC")).toBe("UTC");
  });
});

describe("formatZoneTime", () => {
  // 2026-07-01 12:00:00 UTC
  const instant = new Date(Date.UTC(2026, 6, 1, 12, 0, 0));

  it("formats 24-hour time in the zone", () => {
    expect(core.formatZoneTime("Asia/Tokyo", instant).time).toBe("21:00:00");
    expect(core.formatZoneTime("UTC", instant).time).toBe("12:00:00");
  });

  it("shows midnight as 00, not 24", () => {
    const midnightUtc = new Date(Date.UTC(2026, 6, 1, 0, 0, 0));
    expect(core.formatZoneTime("UTC", midnightUtc).time).toBe("00:00:00");
  });

  it("reports the offset with a UTC prefix", () => {
    expect(core.formatZoneTime("Asia/Tokyo", instant).offset).toBe("UTC+09:00");
    expect(core.formatZoneTime("UTC", instant).offset).toBe("UTC+00:00");
  });

  it("handles DST: New York moves from UTC-04:00 to UTC-05:00 in winter", () => {
    const summer = core.formatZoneTime("America/New_York", new Date(Date.UTC(2026, 6, 1, 12)));
    const winter = core.formatZoneTime("America/New_York", new Date(Date.UTC(2026, 0, 15, 12)));
    expect(summer.offset).toBe("UTC-04:00");
    expect(winter.offset).toBe("UTC-05:00");
  });

  it("switches at the spring-forward boundary (2026-03-08, 07:00 UTC)", () => {
    const before = core.formatZoneTime("America/New_York", new Date(Date.UTC(2026, 2, 8, 6, 59, 59)));
    const after = core.formatZoneTime("America/New_York", new Date(Date.UTC(2026, 2, 8, 7, 0, 0)));
    expect(before.offset).toBe("UTC-05:00");
    expect(after.offset).toBe("UTC-04:00");
  });

  it("throws for an invalid zone", () => {
    expect(() => core.formatZoneTime("Mars/Olympus", instant)).toThrow();
  });
});

describe("country lookup", () => {
  it("returns the ISO code and English name", () => {
    expect(core.countryCodeOf("Asia/Tokyo")).toBe("JP");
    expect(core.countryNameOf("Asia/Tokyo")).toBe("Japan");
    expect(core.countryNameOf("America/New_York")).toBe("United States");
  });
  it("returns null for zones without a country", () => {
    expect(core.countryNameOf("UTC")).toBeNull();
    expect(core.countryNameOf("Mars/Olympus")).toBeNull();
  });
});

describe("searchZones", () => {
  const ids = ["Asia/Tokyo", "Asia/Seoul", "Asia/Kolkata", "America/New_York", "America/Chicago", "Europe/Paris", "UTC"];

  it("returns everything for an empty query", () => {
    expect(core.searchZones("", ids)).toEqual(ids);
    expect(core.searchZones("   ", ids)).toEqual(ids);
  });
  it("matches a city name", () => {
    expect(core.searchZones("tokyo", ids)).toEqual(["Asia/Tokyo"]);
  });
  it("matches a country name and lists its cities", () => {
    expect(core.searchZones("japan", ids)).toEqual(["Asia/Tokyo"]);
    expect(core.searchZones("united states", ids)).toEqual(["America/New_York", "America/Chicago"]);
  });
  it("matches a region path", () => {
    expect(core.searchZones("asia", ids)).toEqual(["Asia/Tokyo", "Asia/Seoul", "Asia/Kolkata"]);
  });
  it("is case-insensitive and ignores spacing in the path", () => {
    expect(core.searchZones("NEW YORK", ids)).toEqual(["America/New_York"]);
  });
});

describe("isValidHotkey", () => {
  it("accepts the default and common shortcuts", () => {
    expect(core.isValidHotkey("Control+Shift+W")).toBe(true);
    expect(core.isValidHotkey("Control+Alt+T")).toBe(true);
    expect(core.isValidHotkey("Alt+F4")).toBe(true);
    expect(core.isValidHotkey("Shift+Up")).toBe(true);
    expect(core.DEFAULT_HOTKEY).toBe("Control+Shift+W");
  });
  it("rejects shortcuts without a modifier, bad keys or repeated modifiers", () => {
    expect(core.isValidHotkey("W")).toBe(false);
    expect(core.isValidHotkey("Control+w")).toBe(false);
    expect(core.isValidHotkey("Control+Shift+Escape")).toBe(false);
    expect(core.isValidHotkey("Control+Control+W")).toBe(false);
    expect(core.isValidHotkey("Banana+W")).toBe(false);
    expect(core.isValidHotkey("")).toBe(false);
    expect(core.isValidHotkey(null)).toBe(false);
  });
});

describe("clampOpacity", () => {
  it("keeps values within 0.4 to 1 and defaults bad input", () => {
    expect(core.clampOpacity(0.7)).toBe(0.7);
    expect(core.clampOpacity(0.1)).toBe(0.4);
    expect(core.clampOpacity(3)).toBe(1);
    expect(core.clampOpacity("abc")).toBe(core.DEFAULT_OPACITY);
    expect(core.clampOpacity(undefined)).toBe(0.94);
  });
});
