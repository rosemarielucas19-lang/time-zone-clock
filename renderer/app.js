// App wiring: loads zones, connects store, view, dialog and the ticker, and saves changes.
(function () {
  const grid = document.getElementById("clock-grid");
  const emptyMsg = document.getElementById("empty-msg");
  const addBtn = document.getElementById("add-btn");
  const closeBtn = document.getElementById("close-btn");
  const toast = document.getElementById("toast");
  const dialogEl = document.getElementById("add-dialog");
  const input = document.getElementById("zone-search");
  const list = document.getElementById("zone-list");
  const dialogError = document.getElementById("dialog-error");
  const cancelBtn = document.getElementById("dialog-cancel");
  const helpBtn = document.getElementById("help-btn");
  const helpDialog = document.getElementById("help-dialog");
  const helpClose = document.getElementById("help-close");
  const versionEl = document.getElementById("app-version");

  // Drag a clock card up or down to reorder the list. The card follows the pointer
  // and drops into the new place when the mouse is released.
  function setupCardReorder(store) {
    let card = null;
    let startY = 0;
    let active = false;
    let pointerId = null;

    grid.addEventListener("pointerdown", (e) => {
      if (e.button !== 0) return;
      const c = e.target.closest(".card");
      if (!c || e.target.closest("button")) return;
      e.stopPropagation(); // a card drag must not move the whole window
      card = c;
      startY = e.clientY;
      active = false;
      pointerId = e.pointerId;
    });

    grid.addEventListener("pointermove", (e) => {
      if (!card || e.pointerId !== pointerId) return;
      if (!active) {
        if (Math.abs(e.clientY - startY) < 4) return; // small movement is a click
        active = true;
        grid.setPointerCapture(pointerId);
        card.classList.add("dragging");
      }
      const others = [...grid.querySelectorAll(".card")].filter((x) => x !== card);
      const before = others.find((s) => {
        const r = s.getBoundingClientRect();
        return e.clientY < r.top + r.height / 2;
      });
      if (before) {
        if (card.nextElementSibling !== before) grid.insertBefore(card, before);
      } else if (grid.lastElementChild !== card) {
        grid.appendChild(card);
      }
    });

    const finish = () => {
      if (!card) return;
      const wasActive = active;
      card.classList.remove("dragging");
      const order = [...grid.querySelectorAll(".card")].map((el) => el.dataset.id);
      card = null;
      active = false;
      if (wasActive) store.setOrder(order);
    };
    grid.addEventListener("pointerup", finish);
    grid.addEventListener("pointercancel", finish);
  }

  // Drag the widget by its header and empty areas. Buttons, dialogs, clock cards
  // and the scrolling list itself are excluded.
  function setupDrag() {
    const widget = document.querySelector(".widget");
    let dragging = false;
    widget.addEventListener("pointerdown", (e) => {
      if (e.button !== 0) return;
      if (e.target.closest("button, input, dialog, .card") || e.target === grid) return;
      dragging = true;
      widget.setPointerCapture(e.pointerId);
      window.api.dragStart();
    });
    widget.addEventListener("pointermove", () => {
      if (dragging) window.api.dragMove();
    });
    const end = () => {
      if (!dragging) return;
      dragging = false;
      window.api.dragEnd();
    };
    widget.addEventListener("pointerup", end);
    widget.addEventListener("pointercancel", end);
  }

  let toastTimer = null;
  function showToast(msg) {
    toast.textContent = msg;
    toast.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => (toast.hidden = true), 4000);
  }

  // Save after a short pause so rapid changes produce one write.
  let saveTimer = null;
  function scheduleSave(zones) {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(async () => {
      const res = await window.api.saveZones(zones);
      if (!res || !res.ok) {
        showToast((res && res.error) || "Could not save your clocks.");
      }
    }, 300);
  }

  // Aligns each tick to the start of the next second.
  function startTicker(view) {
    function loop() {
      view.tick(new Date());
      setTimeout(loop, 1000 - (Date.now() % 1000));
    }
    loop();
  }

  async function init() {
    const loaded = await window.api.loadZones();
    const store = ZoneStore.createZoneStore({ initial: loaded.zones });

    const view = ClockView.createClockView(grid, {
      onRemove: (id) => store.remove(id),
    });

    const dialog = AddZoneDialog.createAddZoneDialog({
      dialog: dialogEl,
      input,
      list,
      errorEl: dialogError,
      getAddedIds: () => store.getZones().map((z) => z.id),
      onAdd: (id) => store.add(id),
    });

    function refresh(zones) {
      view.render(zones);
      emptyMsg.hidden = zones.length > 0;
      addBtn.disabled = store.isFull();
      addBtn.title = store.isFull() ? `Limit of ${store.max} clocks reached` : "";
      scheduleSave(zones);
    }

    store.subscribe(refresh);
    refresh(store.getZones());

    addBtn.addEventListener("click", () => dialog.open());
    cancelBtn.addEventListener("click", () => dialog.close());
    closeBtn.addEventListener("click", () => window.api.quit());

    helpBtn.addEventListener("click", async () => {
      versionEl.textContent = await window.api.version();
      if (!helpDialog.open) helpDialog.showModal();
    });
    helpClose.addEventListener("click", () => helpDialog.close());

    // Belt and braces: block text selection everywhere except the search box.
    document.addEventListener("selectstart", (e) => {
      if (!(e.target instanceof Element && e.target.closest("input, textarea"))) {
        e.preventDefault();
      }
    });

    setupDrag();
    setupCardReorder(store);
    startTicker(view);
  }

  init().catch((err) => {
    console.error(err);
    showToast("Something went wrong while starting the app.");
  });
})();
