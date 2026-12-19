import { describe, it, expect, vi } from "vitest";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { createZoneStore } = require("../renderer/zoneStore.js");

describe("zoneStore", () => {
  it("starts with the initial list, dropping invalid ids", () => {
    const store = createZoneStore({
      initial: [{ id: "Asia/Tokyo" }, { id: "Bad/Zone" }],
    });
    expect(store.getZones()).toEqual([{ id: "Asia/Tokyo", label: "Tokyo" }]);
  });

  it("adds a zone and notifies subscribers", () => {
    const store = createZoneStore({ initial: [] });
    const spy = vi.fn();
    store.subscribe(spy);
    expect(store.add("Europe/Paris")).toEqual({ ok: true });
    expect(store.getZones()).toEqual([{ id: "Europe/Paris", label: "Paris" }]);
    expect(spy).toHaveBeenCalledTimes(1);
  });

  it("rejects duplicates and invalid ids without notifying", () => {
    const store = createZoneStore({ initial: [{ id: "Europe/Paris" }] });
    const spy = vi.fn();
    store.subscribe(spy);
    expect(store.add("Europe/Paris").ok).toBe(false);
    expect(store.add("Mars/Olympus").ok).toBe(false);
    expect(spy).not.toHaveBeenCalled();
  });

  it("removes a zone and reports whether it existed", () => {
    const store = createZoneStore({ initial: [{ id: "Asia/Tokyo" }] });
    const spy = vi.fn();
    store.subscribe(spy);
    expect(store.remove("Asia/Tokyo")).toBe(true);
    expect(store.remove("Asia/Tokyo")).toBe(false);
    expect(store.getZones()).toEqual([]);
    expect(spy).toHaveBeenCalledTimes(1);
  });

  it("enforces the 20-zone cap", () => {
    const zones = [
      "Africa/Cairo", "Africa/Lagos", "America/Chicago", "America/Denver",
      "America/Los_Angeles", "America/New_York", "America/Sao_Paulo",
      "Asia/Dubai", "Asia/Hong_Kong", "Asia/Kolkata", "Asia/Seoul",
      "Asia/Shanghai", "Asia/Singapore", "Asia/Tokyo", "Australia/Sydney",
      "Europe/Berlin", "Europe/London", "Europe/Paris", "Pacific/Auckland",
      "Pacific/Honolulu", "Europe/Rome",
    ];
    const store = createZoneStore({ initial: [] });
    zones.slice(0, 20).forEach((id) => expect(store.add(id).ok).toBe(true));
    expect(store.isFull()).toBe(true);
    const res = store.add(zones[20]);
    expect(res.ok).toBe(false);
    expect(res.error).toContain("20");
    expect(store.getZones()).toHaveLength(20);
  });

  it("unsubscribe stops notifications", () => {
    const store = createZoneStore({ initial: [] });
    const spy = vi.fn();
    const off = store.subscribe(spy);
    off();
    store.add("Asia/Tokyo");
    expect(spy).not.toHaveBeenCalled();
  });
});

describe("zoneStore.setOrder", () => {
  const ids = (store) => store.getZones().map((z) => z.id);

  it("reorders the zones and notifies once", () => {
    const store = createZoneStore({ initial: [{ id: "Asia/Tokyo" }, { id: "Europe/Paris" }, { id: "UTC" }] });
    const spy = vi.fn();
    store.subscribe(spy);
    expect(store.setOrder(["UTC", "Asia/Tokyo", "Europe/Paris"])).toBe(true);
    expect(ids(store)).toEqual(["UTC", "Asia/Tokyo", "Europe/Paris"]);
    expect(spy).toHaveBeenCalledTimes(1);
  });

  it("does nothing when the order is unchanged", () => {
    const store = createZoneStore({ initial: [{ id: "Asia/Tokyo" }, { id: "Europe/Paris" }] });
    const spy = vi.fn();
    store.subscribe(spy);
    expect(store.setOrder(["Asia/Tokyo", "Europe/Paris"])).toBe(false);
    expect(spy).not.toHaveBeenCalled();
  });

  it("ignores unknown ids and keeps zones missing from the list", () => {
    const store = createZoneStore({ initial: [{ id: "Asia/Tokyo" }, { id: "Europe/Paris" }, { id: "UTC" }] });
    store.setOrder(["Mars/Olympus", "UTC"]);
    expect(ids(store)).toEqual(["UTC", "Asia/Tokyo", "Europe/Paris"]);
  });
});
