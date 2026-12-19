# Time Zone Clock: Architecture

Status: **approved; v1 implemented.** Unit tests pass (21). Smoke-tested under Linux with a virtual display; Windows packaging not yet built.
Decisions: Windows only, 24-hour time, zone cap 20, labels generated from zone names, no reordering, stack chosen by the developer (Electron).

## 1. Goal

A desktop app that shows the current time in several time zones at once. The user can add a zone, remove a zone, and keep the list between launches.

### In scope (v1)
- Live clock card per zone: city label, time, date, UTC offset.
- Add a zone by searching the IANA time zone list (e.g. `Asia/Tokyo`).
- Remove a zone from its card.
- Save the zone list and restore it on the next launch.
- The local zone is shown by default on first run.

### Out of scope (v1)
- Alarms, timers, world map, network time sync, drag-to-reorder, label editing.
- Mobile or web builds.

## 2. Tech stack

| Concern | Choice | Why |
|---|---|---|
| Desktop shell | **Electron** | Easy HTML/CSS UI. Target: Windows only. |
| UI | Plain HTML, CSS, ES modules | Small app; no framework needed. |
| Time math | Built-in `Intl.DateTimeFormat` with `timeZone` | Handles IANA zones and DST with no dependency. |
| Zone list | `Intl.supportedValuesOf("timeZone")` | Built into Chromium; no bundled database. |
| Storage | JSON file in Electron `app.getPath("userData")` | Zero dependencies; the data is a tiny list. |
| Unit tests | Vitest | Fast, works on plain ES modules. |
| E2E tests (optional) | Playwright for Electron | Only if we want automated UI checks. |
| Packaging | electron-builder | Produces a Windows installer (NSIS) and a portable `.exe`. |

Alternatives considered:
- **Tauri**: smaller binaries, but the backend is Rust. Adds a language to the project for no real gain here.
- **Python + Tkinter**: no web stack, but the UI is dated and harder to style.

## 3. Folder layout

```
timeApp/
├─ architecture.md
├─ package.json
├─ main/
│  ├─ main.js          # Electron entry: window, IPC handlers
│  ├─ preload.js       # Exposes a narrow API to the renderer
│  └─ storage.js       # Read/write zones.json (atomic writes)
├─ shared/
│  └─ timeCore.js      # Pure logic: zone validation, formatting, zone list
├─ renderer/
│  ├─ index.html
│  ├─ styles.css
│  ├─ app.js           # Wires store, view, ticker, dialog
│  ├─ zoneStore.js     # In-memory list of zones; emits change events
│  ├─ clockView.js     # Renders cards; updates text on each tick
│  └─ addZoneDialog.js # Search box over the IANA list
└─ tests/
   ├─ timeCore.test.js
   ├─ zoneStore.test.js
   └─ storage.test.js
```

## 4. Components

### Main process (`main/main.js`)
- Creates the `BrowserWindow` with `contextIsolation: true` and `nodeIntegration: false`.
- Registers two IPC handlers: `zones:load` and `zones:save`.
- Owns all file access. The renderer never touches the disk.

### Preload (`main/preload.js`)
- Exposes only `window.api = { loadZones(), saveZones(zones) }`.

### Storage (`main/storage.js`)
- Reads and writes `zones.json` under `userData`.
- Writes atomically: write a temp file, then rename it over the old file.
- If the file is corrupt, renames it to `zones.corrupt-<timestamp>.json` and starts with the local zone.
- Drops entries whose `id` is not a valid IANA zone, and logs each drop.

### Time core (`shared/timeCore.js`)
Pure functions with no DOM or Electron imports, so they can be unit tested.
- `isValidZone(id)`: true if `Intl.DateTimeFormat` accepts the id.
- `listZones()`: the sorted IANA list, for the search dialog.
- `labelFor(id)`: derives a display label, e.g. `America/New_York` → `New York`.
- `formatZoneTime(id, now)`: returns `{ time, date, offset }` strings for a given instant.
- `localZoneId()`: the system zone from `Intl.DateTimeFormat().resolvedOptions().timeZone`.

Every function that depends on the current time takes `now` as a parameter. The UI passes `new Date()`. Tests pass fixed dates, including DST transitions.

### Zone store (`renderer/zoneStore.js`)
- Holds `[{ id, label }]`.
- `add(id)`: rejects invalid ids and duplicates; caps the list at 20.
- `remove(id)`.
- `subscribe(fn)`: notifies the view and the saver on every change.

### Clock view (`renderer/clockView.js`)
- Renders one card per zone: label, `<time>` element, date, offset, and a remove button.
- One shared ticker updates every card's text once per second, aligned to the second boundary.
- The ticker updates text only. It does not rebuild the DOM on every tick.

### Add zone dialog (`renderer/addZoneDialog.js`)
- A text field that filters `listZones()` as the user types.
- Arrow keys to move, Enter to add, Escape to close.

### App wiring (`renderer/app.js`)
- Loads zones on start, builds the store, mounts the view, starts the ticker, and saves on every store change (debounced).

## 5. Data model

Zone entry:
```json
{ "id": "Asia/Tokyo", "label": "Tokyo" }
```

Stored file (`zones.json`):
```json
{ "version": 1, "zones": [ { "id": "Europe/Paris", "label": "Paris" } ] }
```

- `id` is the IANA name and is the unique key.
- `label` is derived from `id` in v1. The field exists so label editing can be added later without a format change.

## 6. Key flows

**Startup**
1. `main` loads `zones.json` via `storage.js`. If it is missing or empty, the list is `[localZone]`.
2. The renderer receives the list, renders the cards, and starts the ticker.

**Add a zone**
1. User opens the dialog and types a query.
2. User picks a zone. `zoneStore.add(id)` validates and appends it.
3. The view renders the new card. The saver calls `zones:save`.

**Remove a zone**
1. User clicks the card's remove button.
2. `zoneStore.remove(id)` runs. The card is removed and the list is saved.

**Tick**
1. Every second, `clockView` calls `formatZoneTime(id, new Date())` for each card and updates its text.

## 7. IPC contract

| Channel | Direction | Request | Response |
|---|---|---|---|
| `zones:load` | renderer → main | none | `{ version, zones }` |
| `zones:save` | renderer → main | `{ version, zones }` | `{ ok: true }` or `{ ok: false, error }` |

The main process validates the payload again before writing. It does not trust the renderer.

## 8. Error handling

| Situation | Behavior |
|---|---|
| Invalid zone id in add | Rejected in the dialog with a short message. |
| Invalid id found in the file on load | Dropped and logged. Other zones still load. |
| Corrupt `zones.json` | Backed up under a new name, then the app starts with the local zone. |
| Save fails | Non-blocking toast. In-memory state is kept and the save is retried on the next change. |
| Zone list at the 20-zone cap | Add is disabled with a message. |

## 9. Non-functional requirements
- Platform: Windows 10 and 11.
- Time format: 24-hour (`HH:mm:ss`), fixed in v1.
- Startup to first paint: under 1 second on a normal machine.
- Idle CPU: near zero. One timer, text-only updates.
- Keyboard: every action reachable without a mouse.
- Accessibility: each time is in a `<time>` element. The ticking text is not in an `aria-live` region, to avoid a screen reader announcing every second.
- Layout: responsive grid. Cards reflow as the window is resized.

## 10. Testing strategy
- **Unit (Vitest)**
  - `timeCore`: formatting for a fixed instant; a DST boundary (e.g. `America/New_York` on the spring-forward date); invalid zone ids; label derivation.
  - `zoneStore`: add, duplicate rejection, remove, 20-zone cap, change notifications.
  - `storage`: missing file, corrupt file, invalid ids in file, atomic write.
- **Manual checklist**: add and remove zones, restart and confirm persistence, resize the window, run with keyboard only, check a DST day.
- **E2E (optional)**: launch the app, add a zone, restart, confirm it is still there.

## 11. Milestones (start only after approval)
1. Scaffold the Electron project; empty window opens.
2. `timeCore` with unit tests.
3. Render one card for the local zone, with the live ticker.
4. Zone store and card rendering for many zones.
5. Add dialog with search, and remove button.
6. Persistence: storage, IPC, load on start.
7. Error handling, styling, keyboard pass.
8. Packaging with electron-builder.

## 12. Decisions and open items

**Decided**
1. **Stack**: Electron. The developer left the choice open, so this is the recommended option.
2. **Platform**: Windows only.
3. **Time format**: 24-hour.
4. **Zone cap**: 20 clocks maximum.
5. **Labels**: generated automatically from the zone name (e.g. "Tokyo"); not editable in v1.
6. **Reordering**: not in v1. Cards appear in the order they were added.

## 13. Install and update workflow

**Install (end user)**
1. Run `Time Zone Clock Setup <version>.exe` once. It installs per user (no admin rights) and creates a desktop and Start menu shortcut.
2. Open the app from the desktop shortcut.

**Release a new version (developer)**
1. Change `"version"` in `package.json` (e.g. `1.0.1`).
2. Run `npm run dist`. This creates `dist/Time Zone Clock Setup <version>.exe`, `latest.yml` and a `.blockmap` file.
3. Upload those three files to the folder set in `build.publish.url` in `package.json`.

**Update (end user)**
- On start, the installed app checks the update folder after 5 seconds.
- If a newer version exists, it downloads it in the background.
- When it is ready, the app asks "Restart now / Later". Otherwise the update installs when the app quits.
- User data (`zones.json`) is kept; it is not deleted on uninstall.

**Hosting**
- Source and releases: https://github.com/rosemarielucas19-lang/time-zone-clock (public).
- Download link for the installer: https://github.com/rosemarielucas19-lang/time-zone-clock/releases/latest
- Updates are read from `build.publish` in `package.json` (GitHub provider), so no login is needed on user PCs.

**Open items for this workflow**
- Releases are built on the VPS with Wine. To publish: `GH_TOKEN="$(gh auth token)" npx electron-builder --win nsis --x64 --publish always`. If the metadata or blockmap upload fails, upload those files to the release manually.
- Without a code-signing certificate, Windows SmartScreen shows a warning on first run. Signing needs a paid certificate.

## 14. Version 1.1.0: desktop widget

**Requirements changed**
- The app is a desktop widget, like the Windows 7 desktop gadgets, not a normal window.
- Clocks are stacked vertically, one per row.
- Installer size reduced: only the English language files are packaged.

**What changed**
- The window has no title bar. The header is the drag handle, and it has + (add) and × (close, which quits the app).
- The window is always on top and has no taskbar button.
- The window is translucent with rounded corners.
- Position and size are saved in `window.json` and restored on the next start. If the saved position is off-screen, the default position is used.
- Only one copy of the widget runs. A second launch brings the first one to the front.
- The clock list scrolls when it is longer than the window.

**Installer size**
- 120 MB in 1.0.0; 112 MB in 1.1.0.
- The English-only setting removed the other language files, but those were small. Most of the size is the Electron engine itself (about 239 MB unpacked, compressed in the installer).
- Smaller options remain: Tauri, which uses the Windows WebView2 component already on the PC (installer of a few MB), or a native framework. Neither is built yet.

**Not verified**
- Updating from 1.0.0 to 1.1.0 on a Windows PC.
- How the frameless, transparent window looks on Windows. Under Linux with a virtual display, the window opened at 260 px wide, always on top, with a transparent background.

## 15. Version 1.2.0: search by country

- Typing a country name (e.g. "japan") lists its cities and regions. Typing a city or region still works.
- Each result shows the city on the left and the country on the right.
- Country data comes from the IANA `zone.tab` file. It is stored in `shared/zoneCountries.js`, which is generated by `scripts/build-zone-countries.js`. Zones with no country (such as `UTC`) only match by name.
- Country names are English, from the browser's built-in region names. Abbreviations such as "USA" do not match; "United States" does.
- Search logic lives in `TimeCore.searchZones` and is covered by unit tests.

## 16. Version 1.3.0: drag anywhere, help dialog

- The whole widget can be dragged with the mouse. The cards, header and empty area all move the window. Buttons, the dialogs and the scrollbar of the clock list do not.
- Dragging is handled in the app (pointer events sent to the main process), not with Electron's drag region. This keeps clicks and scrolling working.
- A help button (?) opens a dialog that shows the app version (read from package.json) and short usage notes.
- Verified under a virtual display with real mouse input: dragging moved the window by exactly the mouse distance, and the help dialog showed the version.

## 17. Version 1.4.0: reorder clocks by dragging

- Drag a clock card up or down to change its place in the list. The card follows the mouse; the new order is saved when the mouse is released.
- Dragging a card does not move the window. The window still moves when dragging the header or empty space.
- Store: `setOrder(ids)` applies a new order and notifies subscribers once; unknown ids are ignored.
- This replaces the v1 decision "reordering: not in v1" (section 12).
- Verified under a virtual display with real mouse input: Tokyo dragged below Paris, and the window did not move.

## 18. Version 1.5.0: hidden from screenshots, no text selection

- The window is set to content protection (`setContentProtection(true)`), which asks Windows to exclude it from screenshots and screen-capture tools. This works on Windows 10 version 2004 and later. It does not stop a camera pointed at the screen.
- Text in the widget cannot be selected by dragging. The search box still allows selecting text.
- Verified here: dragging across clock text selected nothing. Content protection cannot be checked on Linux (Electron reports it as off), so it still needs a test on Windows.

## 19. Version 1.6.0: settings, show/hide shortcut, tray icon, screenshot check

- Settings (⚙): Widget Show / Hidden, and the show/hide shortcut (default Ctrl+Shift+W). The shortcut can be changed by pressing a new combination; Esc cancels. Invalid or already-used shortcuts are refused and the old one stays.
- Settings are saved in `settings.json` in the app data folder and restored on start. If the widget was hidden, it starts hidden.
- A tray icon shows and hides the widget, so a hidden widget can always be brought back.
- Screenshot protection is re-applied every time the window is shown. The help dialog shows whether it is on.
- Open: screenshot protection could not be tested on Windows from this machine. If the widget still appears in captures while the help dialog says "on", the capture tool ignores the flag, or the Windows version is older than 2004.

## 20. Version 1.7.0: transparency and simple view

- Transparency: a slider in Settings (0–60%) sets how see-through the widget background is. Stored as `opacity` (0.4–1.0, default 0.94). Only the background is affected, not the clock text.
- Simple view: the **i** button next to ⚙ shows or hides the date and UTC offset on each clock. Stored as `showDetails` (default: shown).
- Both settings are saved in `settings.json` and applied at startup.
