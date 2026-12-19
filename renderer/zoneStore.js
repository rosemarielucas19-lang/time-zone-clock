// In-memory list of clock zones. Pure logic: no DOM, no Electron.
// Works as CommonJS (tests) and as window.ZoneStore (renderer).
(function (root, factory) {
  const api = factory(
    typeof module === "object" && module.exports
      ? require("../shared/timeCore.js")
      : root.TimeCore
  );
  if (typeof module === "object" && module.exports) {
    module.exports = api;
  } else {
    root.ZoneStore = api;
  }
})(typeof globalThis !== "undefined" ? globalThis : this, function (core) {
  // options: { initial: [{id, label}], max?: number }
  function createZoneStore(options) {
    const opts = options || {};
    const max = opts.max || core.MAX_ZONES;
    const listeners = [];
    let zones = [];

    function notify() {
      const snapshot = getZones();
      listeners.forEach((fn) => fn(snapshot));
    }

    function getZones() {
      return zones.map((z) => ({ id: z.id, label: z.label }));
    }

    // Replaces the list without notifying (used once, at startup).
    function setInitial(list) {
      zones = (list || [])
        .filter((z) => z && core.isValidZone(z.id))
        .slice(0, max)
        .map((z) => ({ id: z.id, label: z.label || core.labelFor(z.id) }));
    }

    // Returns { ok: true } or { ok: false, error: "<reason>" }.
    function add(id) {
      if (!core.isValidZone(id)) {
        return { ok: false, error: "Unknown time zone." };
      }
      if (zones.some((z) => z.id === id)) {
        return { ok: false, error: "That zone is already on the list." };
      }
      if (zones.length >= max) {
        return { ok: false, error: `You can show at most ${max} clocks.` };
      }
      zones.push({ id, label: core.labelFor(id) });
      notify();
      return { ok: true };
    }

    // Returns true if a zone was removed.
    function remove(id) {
      const before = zones.length;
      zones = zones.filter((z) => z.id !== id);
      const removed = zones.length !== before;
      if (removed) notify();
      return removed;
    }

    // Reorders the list to match ids (a list of zone ids). Unknown ids are ignored;
    // zones missing from ids keep their relative order at the end.
    function setOrder(ids) {
      const byId = new Map(zones.map((z) => [z.id, z]));
      const next = [];
      for (const id of ids || []) {
        if (byId.has(id) && !next.includes(byId.get(id))) next.push(byId.get(id));
      }
      zones.forEach((z) => {
        if (!next.includes(z)) next.push(z);
      });
      const changed = next.some((z, i) => z !== zones[i]);
      if (changed) {
        zones = next;
        notify();
      }
      return changed;
    }

    function subscribe(fn) {
      listeners.push(fn);
      return function unsubscribe() {
        const i = listeners.indexOf(fn);
        if (i >= 0) listeners.splice(i, 1);
      };
    }

    function isFull() {
      return zones.length >= max;
    }

    setInitial(opts.initial);

    return { getZones, setInitial, add, remove, setOrder, subscribe, isFull, max };
  }

  return { createZoneStore };
});
