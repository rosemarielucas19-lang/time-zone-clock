// Search dialog over the IANA zone list.
// Keys: type to filter, ArrowUp/ArrowDown to move, Enter to add, Escape to close.
var AddZoneDialog = (function () {
  const MAX_RESULTS = 100; // keeps the DOM small; the user narrows the search instead

  function createAddZoneDialog(options) {
    const dialog = options.dialog;
    const input = options.input;
    const list = options.list;
    const errorEl = options.errorEl;
    const getAddedIds = options.getAddedIds;
    const onAdd = options.onAdd; // (id) => { ok, error? }

    const allZones = TimeCore.listZones();
    let results = [];
    let activeIndex = -1;

    function showError(msg) {
      errorEl.textContent = msg || "";
      errorEl.hidden = !msg;
    }

    function matches(id, query) {
      const haystack = id.replace(/[_/]/g, " ").toLowerCase();
      return haystack.includes(query);
    }

    function filter() {
      const query = input.value.trim().toLowerCase();
      const added = new Set(getAddedIds());
      results = allZones
        .filter((id) => !added.has(id))
        .filter((id) => query === "" || matches(id, query))
        .slice(0, MAX_RESULTS);
      activeIndex = results.length > 0 ? 0 : -1;
      renderList();
    }

    function renderList() {
      list.textContent = "";
      if (results.length === 0) {
        const empty = document.createElement("li");
        empty.className = "zone-empty";
        empty.textContent = "No matching time zones.";
        list.appendChild(empty);
        input.removeAttribute("aria-activedescendant");
        return;
      }
      results.forEach((id, i) => {
        const li = document.createElement("li");
        li.id = `zone-opt-${i}`;
        li.setAttribute("role", "option");
        li.className = "zone-option";
        li.textContent = id.replace(/_/g, " ");
        li.setAttribute("aria-selected", i === activeIndex ? "true" : "false");
        li.addEventListener("mousedown", (e) => e.preventDefault());
        li.addEventListener("click", () => choose(i));
        list.appendChild(li);
      });
      setActive(activeIndex);
    }

    function setActive(i) {
      activeIndex = i;
      const items = list.querySelectorAll('[role="option"]');
      items.forEach((el, idx) => {
        el.setAttribute("aria-selected", idx === i ? "true" : "false");
      });
      if (items[i]) {
        input.setAttribute("aria-activedescendant", items[i].id);
        items[i].scrollIntoView({ block: "nearest" });
      }
    }

    function choose(i) {
      const id = results[i];
      if (!id) return;
      const res = onAdd(id);
      if (res && res.ok) {
        close();
      } else {
        showError(res && res.error ? res.error : "Could not add that zone.");
      }
    }

    function open() {
      input.value = "";
      showError("");
      filter();
      if (!dialog.open) dialog.showModal();
      input.focus();
    }

    function close() {
      if (dialog.open) dialog.close();
    }

    input.addEventListener("input", () => {
      showError("");
      filter();
    });

    input.addEventListener("keydown", (e) => {
      if (e.key === "ArrowDown" && results.length > 0) {
        e.preventDefault();
        setActive(Math.min(activeIndex + 1, results.length - 1));
      } else if (e.key === "ArrowUp" && results.length > 0) {
        e.preventDefault();
        setActive(Math.max(activeIndex - 1, 0));
      } else if (e.key === "Enter") {
        e.preventDefault();
        if (activeIndex >= 0) choose(activeIndex);
      }
    });

    return { open, close };
  }

  return { createAddZoneDialog };
})();
