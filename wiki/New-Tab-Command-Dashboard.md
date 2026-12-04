# 🖥️ New Tab Command Dashboard

Opening a new tab (`⌘T` / `Ctrl+T`) launches the **Rainbow Sidebar Command Dashboard** (`home.html`) — a fast, zero-clutter studio start page synced with your Sidebar.

> [!TIP]
> **Last-Tab Window Guard:** If you close the last open tab in a Chrome window from the Sidebar, Rainbow Sidebar automatically opens the Command Dashboard instead of letting Chrome close your window.

---

## 1. Synced Workspace Switcher Bar

At the very top of the Dashboard sits the **Workspace Switcher Bar** (`✦ All`, `💼 Work`, `⚡ Dev`, `🎨 Creative`, `✨ Personal`):

- **Bidirectional Sync:** Switching workspaces on the Dashboard updates `activeSpaceId` in `chrome.storage.sync`, immediately updating the Sidebar's active workspace (and vice versa).
- **Right-Click Rename:** Right-click any workspace pill to give it a custom title (leave blank to restore its default name).
- **Custom Space Dashboard Link:** When viewing a workspace that has a Dashboard URL configured in Settings, a **`⊞ <Workspace> Dashboard ↗`** pill appears on the top-right for 1-click launch.
- **Keyboard:** Press **`Alt + 1..5`** to jump directly between visible workspaces.

---

## 2. Universal `⌘K` Command Palette

Press **`⌘K` / `Ctrl+K`**, press **`/`** (when not typing), or click the **`⌕ Search ⌘K`** quick-link pill to open the Universal Command Palette modal (`<dialog id="cmd-palette">`):

- **Fuzzy Search Everything:**
  - **Open Tabs** — Jump straight to an already-open tab and focus its Chrome window.
  - **Synced Devices' Tabs** — Search tabs open on your other laptop or desktop.
  - **`★` Pinned Favorites & `✓` To-Do Tabs** — Prioritized near the top of results.
  - **Saved Bookmarks** — Search every bookmark across your Saved Folders (with active workspace boosting).
  - **Workspaces** — Type `work`, `dev`, or `space` to switch workspaces from the keyboard.
  - **Studio Themes** — Type `theme`, `psychedelic`, `midnight`, `sunset`, `dark`, or `light` to switch themes on the spot.
- **Inline AI Commands (`> gemini`):**
  - Type **`> gemini <your question>`** (or simply type any query and select the **`✦ Ask Gemini`** action) and press `Enter` to send your prompt straight to the Dashboard's Ask Gemini bar!
- **Keyboard Navigation:** Use `↑` / `↓` to highlight results, `Enter` to execute, and `Escape` (or backdrop click) to dismiss.

---

## 3. Live Weather Console + 7-Day Forecast Strip

The top-right **Weather Console** is powered by [Open-Meteo](https://open-meteo.com/) with **zero API keys or accounts**:

- **Current Telemetry:** Displays live temperature, weather icon & condition, city label, *Feels like*, daily High/Low, wind speed (`💨 mph`), rain probability (`💧 %`), and local sunset time (`🌅`).
- **7-Day Forecast Strip:** Right underneath current conditions, a compact 7-column strip shows **`Today`** plus the next 6 days (`Fri`, `Sat`, `Sun`, …) with each day's weather icon, precipitation probability (`💧 XX%`), and tabular **`Hi° / Lo°`** temperatures.
- **Custom Weather City (Settings):**
  - Open **Settings → Ask Gemini & Dashboard → Weather City** and enter any city (e.g. `Seattle`, `Austin, TX`, `London`, `Tokyo`).
  - Uses Open-Meteo's free Geocoding API (`https://geocoding-api.open-meteo.com/v1/search`) and caches coordinates locally.
  - Leave blank to use automatic browser geolocation (with a graceful fallback if location permission is declined).

---

## 4. Synced `★ Pinned Favorites` Squircles

Below the header, your **Pinned Favorites** (live pinned Chrome tabs + synced `★ Pinned Favorites` bookmarks + active Workspace pins) appear as crisp Arc-style squircle buttons:

- Green border highlight indicates favorites that are currently open in Chrome.
- Clicking a favorite switches to the existing open tab (when *Jump to already-open tabs* is enabled) instead of creating duplicates.

---

## 5. Expandable Ask Gemini Bar (Safe Markdown)

- Starts as a sleek single-line bar with 1-click prompt chips (**⚡ Deep Work Plan**, **🧭 Daily Reset**); press **`⌘J` / `Ctrl+J`** to focus anytime.
- Expands smoothly upon sending a prompt and renders Gemini's reply with **XSS-safe Markdown** (headings, bold/italic, bulleted & numbered lists, blockquotes, fenced code blocks, and safe `https://` links).

---

## 6. Collapsible Workspace Modules

Click any card's header title (with the `▾` chevron) to collapse or expand it — collapsed state syncs across Chrome:

1. **📌 To-Do Tabs** — Bidirectional view of your Sidebar `✓ To-Do` folder. Includes an inline **`+ Add URL`** bar, **`● Open` / `● Active`** indicators for open tabs, and interactive **`✓`** check-off buttons.
2. **📅 Schedule** — Shows your Google Calendar agenda with **`‹` Prev / `Today ±12h` / Next `›`** day navigation, 1-click **`Join ↗`** buttons for Google Meet / Zoom / Teams links, and **`+1d`** buttons (with `Undo`) to push an event to tomorrow at the exact same wall-clock time.
3. **✓ Today's Focus** — Lightweight daily checklist synced via `chrome.storage.sync` with completion counter (`done / total`) and 1-click **Clear done**.
4. **📝 Quick Scratchpad** — Auto-saving synced notepad (`chrome.storage.sync`) for meeting notes, snippets, and scratch links, complete with 1-click **Copy** and real-time cross-window updates.
