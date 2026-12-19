// Renders one card per zone and refreshes the text once per tick.
// Uses textContent only, so zone labels can never inject markup.
var ClockView = (function () {
  function createClockView(gridEl, options) {
    const onRemove = options.onRemove;
    const cards = new Map(); // id -> { el, timeEl, dateEl, offsetEl }

    function buildCard(zone) {
      const el = document.createElement("article");
      el.className = "card";
      el.dataset.id = zone.id;

      const top = document.createElement("div");
      top.className = "card-top";

      const label = document.createElement("h2");
      label.className = "card-label";
      label.textContent = zone.label;

      const remove = document.createElement("button");
      remove.type = "button";
      remove.className = "card-remove";
      remove.textContent = "×";
      remove.title = `Remove ${zone.label}`;
      remove.setAttribute("aria-label", `Remove ${zone.label}`);
      remove.addEventListener("click", () => onRemove(zone.id));

      top.append(label, remove);

      const timeEl = document.createElement("time");
      timeEl.className = "card-time";

      const dateEl = document.createElement("div");
      dateEl.className = "card-date";

      const offsetEl = document.createElement("div");
      offsetEl.className = "card-offset";

      el.append(top, timeEl, dateEl, offsetEl);
      return { el, timeEl, dateEl, offsetEl };
    }

    // Makes the DOM match the zone list, reusing existing cards where possible.
    function render(zones) {
      const wanted = new Set(zones.map((z) => z.id));

      for (const [id, card] of cards) {
        if (!wanted.has(id)) {
          card.el.remove();
          cards.delete(id);
        }
      }

      zones.forEach((zone) => {
        if (!cards.has(zone.id)) {
          const card = buildCard(zone);
          cards.set(zone.id, card);
        }
        const card = cards.get(zone.id);
        // Re-append in list order so the grid follows the add order.
        gridEl.appendChild(card.el);
      });

      tick(new Date());
    }

    // Updates text only; no DOM rebuild.
    function tick(now) {
      for (const [id, card] of cards) {
        try {
          const f = TimeCore.formatZoneTime(id, now);
          card.timeEl.textContent = f.time;
          card.timeEl.dateTime = now.toISOString();
          card.dateEl.textContent = f.date;
          card.offsetEl.textContent = f.offset;
        } catch (_err) {
          card.timeEl.textContent = "--:--:--";
        }
      }
    }

    return { render, tick };
  }

  return { createClockView };
})();
