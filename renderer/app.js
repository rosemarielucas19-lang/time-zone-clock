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

  // Drag the widget by any part that is not a button, the dialogs, or the
  // scrolling list itself (so its scrollbar keeps working).
  function setupDrag() {
    const widget = document.querySelector(".widget");
    let dragging = false;
    widget.addEventListener("pointerdown", (e) => {
      if (e.button !== 0) return;
      if (e.target.closest("button, input, dialog") || e.target === grid) return;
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

    setupDrag();
    startTicker(view);
  }

  init().catch((err) => {
    console.error(err);
    showToast("Something went wrong while starting the app.");
  });
})();
