# 🔒 Privacy & Security

Rainbow Sidebar is engineered from the ground up to be **local-first, zero-telemetry, and transparent**.

---

## 1. Core Privacy Guarantees

- **Zero Telemetry or Analytics:** No tracking pixels, no crash reporters, no usage telemetry, and no developer-operated backend servers.
- **Zero Account Required:** Everything works out of the box using Chrome's local and built-in profile sync APIs.
- **Strict Secret Isolation:** Optional Gemini API keys and Google OAuth tokens are stored **exclusively in `chrome.storage.local`** on your machine — they are never written to `chrome.storage.sync` and never included in `rainbow-sidebar-settings.json` exports.
- **XSS-Safe Rendering:** All AI responses and bookmark/tab metadata pass through strict HTML entity escaping (`lib/markdown.js`) before rendering, allowing only `http://` and `https://` links with `rel="noopener noreferrer"`.

---

## 2. Storage Architecture (`local` vs. `sync` vs. `session`)

| Storage Area | What Is Stored | Synced Across Chrome? |
| :--- | :--- | :---: |
| **`chrome.bookmarks`** | `★ Pinned Favorites`, `✓ To-Do` tabs, and categorized **Saved Folders** under your chosen root folder. | Yes (via Chrome Sync) |
| **`chrome.storage.sync`** | Theme, idle threshold, custom folder rules, protected domains, workspace names/visibility, Today's Focus checklist, Quick Scratchpad, and remote tab-close queue. | Yes (via Chrome Sync) |
| **`chrome.storage.local`** | Optional Gemini API key, Google Calendar Client ID & OAuth access token, per-device font size / row density / calendar height, tab last-accessed timestamps, and geocoded city cache. | **Never** (Device-only) |
| **`chrome.storage.session`** | Ephemeral LRU tab hover preview thumbnails (max 35 in-memory/session JPEG snapshots, cleared when Chrome quits). | **Never** (RAM/Session-only) |

---

## 3. External Network Requests

Rainbow Sidebar makes network requests **only** to public APIs required by visible features:

1. **Open-Meteo Weather & Geocoding (`api.open-meteo.com`, `geocoding-api.open-meteo.com`)** — Fetches current weather, 7-day forecast, and city coordinates on the New Tab Dashboard (open-source weather API, no API key or personal identifier).
2. **Google Favicon Service (`www.google.com/s2/favicons`)** — Loads standard domain favicons for bookmarked links that aren't currently open (skipped automatically for `localhost` and private LAN/VPN IPs `127.*`, `10.*`, `100.*`, `192.168.*`).
3. **Google Gemini API (`generativelanguage.googleapis.com`)** — Called **only** when you enter a Gemini API key in Settings and send an Ask Gemini prompt (or enable AI categorization for unrecognized tabs).
4. **Google Calendar API (`accounts.google.com`, `www.googleapis.com/calendar/v3`)** — Called **only** when you configure your own OAuth Client ID and click **Connect Google Calendar**.

---

## 4. Chrome Permissions Breakdown (`manifest.json`)

| Permission | Why It Is Needed |
| :--- | :--- |
| `tabs` & `tabGroups` | Display, focus, pin, mute, deduplicate, and group open tabs in the Side Panel and `⌘K` Command Palette. |
| `bookmarks` | Read and organize synced Saved Folders, `★ Pinned Favorites`, and `✓ To-Do` tabs. |
| `storage` | Persist settings, per-device UI ergonomics, scratchpad notes, and local-only secrets. |
| `sidePanel` | Render Rainbow Sidebar inside Chrome's native vertical Side Panel (`Alt+S`). |
| `alarms` | Trigger periodic background stale-tab sweeps (every 15, 30, 60, or 120 minutes). |
| `sessions` | Display open tabs synced from your other signed-in Chrome devices (`Other Devices`). |
| `identity` | Launch Google OAuth 2.0 (`launchWebAuthFlow`) if you choose to connect Google Calendar. |
| `scripting` & `<all_urls>` | Capture live active-tab hover preview thumbnails (`captureVisibleTab`) and display the floating Shadow DOM preview card (`content/tab-preview-overlay.js`) on `http(s)` pages. |
