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
  const settingsBtn = document.getElementById("settings-btn");
  const settingsDialog = document.getElementById("settings-dialog");
  const settingsClose = document.getElementById("settings-close");
  const hotkeyValue = document.getElementById("hotkey-value");
  const hotkeyChange = document.getElementById("hotkey-change");
  const hotkeyReset = document.getElementById("hotkey-reset");
  const hotkeyHint = document.getElementById("hotkey-hint");
  const settingsMsg = document.getElementById("settings-msg");

  // Appearance: transparency slider and the button that shows or hides the date and UTC offset.
  function setupAppearance() {
    const detailsBtn = document.getElementById("details-btn");
    const range = document.getElementById("opacity-range");
    const out = document.getElementById("opacity-value");
    let current = { opacity: 0.94, showDetails: true };

    // Applies settings to the page: CSS variable for transparency, a class for details.
    function apply(s) {
      current = { opacity: s.opacity, showDetails: s.showDetails };
      document.documentElement.style.setProperty("--widget-alpha", String(s.opacity));
      document.body.classList.toggle("hide-details", !s.showDetails);
      detailsBtn.setAttribute("aria-pressed", String(s.showDetails));
      range.value = String(Math.round((1 - s.opacity) * 100));
      out.textContent = `${range.value}%`;
    }

    detailsBtn.addEventListener("click", async () => {
      const res = await window.api.updateSettings({ showDetails: !current.showDetails });
      apply({ ...current, showDetails: res.showDetails });
    });

    // Live preview while dragging; the value is saved when the slider is released.
    range.addEventListener("input", () => {
      const opacity = 1 - Number(range.value) / 100;
      out.textContent = `${range.value}%`;
      document.documentElement.style.setProperty("--widget-alpha", String(opacity));
    });
    range.addEventListener("change", async () => {
      const res = await window.api.updateSettings({ opacity: 1 - Number(range.value) / 100 });
      apply({ ...current, opacity: res.opacity });
    });

    return {
      load: async () => apply(await window.api.getSettings()),
    };
  }

  // Settings: show/hidden, and the show/hide shortcut (user can record a new one).
  function setupSettings() {
    let defaultHotkey = "Control+Shift+W";
    let recording = false;
    const MODIFIER_KEYS = ["Control", "Shift", "Alt", "Meta"];

    const showMsg = (text) => {
      settingsMsg.textContent = text || "";
      settingsMsg.hidden = !text;
    };
    const showHint = (text) => {
      hotkeyHint.textContent = text || "";
      hotkeyHint.hidden = !text;
    };
    const displayHotkey = (acc) => {
      hotkeyValue.textContent = acc.replace("Control", "Ctrl").replace("Super", "Win");
    };

    // Builds an Electron accelerator such as "Control+Shift+W" from a key press.
    function accelFromEvent(e) {
      const mods = [];
      if (e.ctrlKey) mods.push("Control");
      if (e.shiftKey) mods.push("Shift");
      if (e.altKey) mods.push("Alt");
      if (e.metaKey) mods.push("Super");
      let key = e.key;
      if (key.length === 1) key = key.toUpperCase();
      else if (key.startsWith("Arrow")) key = key.slice(5);
      return mods.length ? [...mods, key].join("+") : null;
    }

    async function stopRecording() {
      recording = false;
      hotkeyChange.textContent = "Change";
      showHint("");
      document.removeEventListener("keydown", onKey, true);
      await window.api.resumeHotkey();
    }

    async function onKey(e) {
      if (!recording) return;
      e.preventDefault();
      e.stopPropagation();
      if (MODIFIER_KEYS.includes(e.key)) return; // wait for the real key
      const plain = !e.ctrlKey && !e.shiftKey && !e.altKey && !e.metaKey;
      if (e.key === "Escape" && plain) {
        await stopRecording();
        return;
      }
      const acc = accelFromEvent(e);
      if (!acc) {
        showHint("Hold Ctrl, Shift or Alt together with a key.");
        return;
      }
      const res = await window.api.setHotkey(acc);
      if (res.ok) {
        displayHotkey(acc);
        showMsg("");
      } else {
        showMsg(res.error);
      }
      await stopRecording();
    }

    async function loadState() {
      const s = await window.api.getSettings();
      defaultHotkey = s.defaultHotkey;
      displayHotkey(s.hotkey);
      const choice = document.querySelector(`input[name="visibility"][value="${s.visible ? "show" : "hidden"}"]`);
      if (choice) choice.checked = true;
    }

    settingsBtn.addEventListener("click", async () => {
      await loadState();
      showMsg("");
      if (!settingsDialog.open) settingsDialog.showModal();
    });

    document.querySelectorAll('input[name="visibility"]').forEach((radio) => {
      radio.addEventListener("change", () => {
        if (radio.checked) window.api.setVisible(radio.value === "show");
      });
    });

    hotkeyChange.addEventListener("click", async () => {
      if (recording) {
        await stopRecording();
        return;
      }
      recording = true;
      showMsg("");
      hotkeyChange.textContent = "Cancel";
      showHint("Press the new shortcut, e.g. Ctrl+Alt+T. Esc cancels.");
      await window.api.suspendHotkey(); // so the old shortcut does not fire while recording
      document.addEventListener("keydown", onKey, true);
    });

    hotkeyReset.addEventListener("click", async () => {
      if (recording) await stopRecording();
      const res = await window.api.setHotkey(defaultHotkey);
      if (res.ok) {
        displayHotkey(defaultHotkey);
        showMsg("");
      } else {
        showMsg(res.error);
      }
    });

    settingsClose.addEventListener("click", () => settingsDialog.close());
    settingsDialog.addEventListener("close", () => {
      if (recording) stopRecording();
    });
  }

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
      const protectedNow = await window.api.protection();
      document.getElementById("app-protection").textContent = protectedNow
        ? "on (Windows should exclude this window from screenshots)"
        : "off (not supported on this system)";
      if (!helpDialog.open) helpDialog.showModal();
    });
    helpClose.addEventListener("click", () => helpDialog.close());

    // Belt and braces: block text selection everywhere except the search box.
    document.addEventListener("selectstart", (e) => {
      if (!(e.target instanceof Element && e.target.closest("input, textarea"))) {
        e.preventDefault();
      }
    });

    setupSettings();
    await setupAppearance().load();
    setupDrag();
    setupCardReorder(store);
    startTicker(view);
  }

  init().catch((err) => {
    console.error(err);
    showToast("Something went wrong while starting the app.");
  });
})();
