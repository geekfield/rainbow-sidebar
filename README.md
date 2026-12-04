# 🌈 Rainbow Sidebar

A free, open-source, privacy-first **Arc-inspired Side Panel & New Tab Command Dashboard** for Google Chrome (Manifest V3).

No accounts. No tracking. No external backend. Everything syncs natively through your own Chrome profile (`chrome.bookmarks` & `chrome.storage.sync`).

🌐 **[Official Website & Custom Setup Services →](https://rainbow.bradfieldenterprises.org)** · 📖 **[Documentation & Setup Wiki →](./wiki/Home.md)**

![Rainbow Sidebar — Open Source Arc-Inspired Side Panel & New Tab Command Dashboard for Chrome](./docs/social-card.jpg)

---

## 📸 Studio Screenshots

| New Tab Command Dashboard (`Dark`) | New Tab Command Dashboard (`Psychedelic`) |
| :---: | :---: |
| ![Command Dashboard — Dark Theme](./docs/dashboard-dark.png) | ![Command Dashboard — Psychedelic Theme](./docs/dashboard-psychedelic.png) |

| Side Panel (`Prism Rail`) | Prism Rail (`Apps Launchpad`) |
| :---: | :---: |
| <img src="./docs/sidebar-prism-rail.png" alt="Rainbow Sidebar — Prism Rail Layout" width="360" /> | <img src="./docs/sidebar-prism-apps.png" alt="Rainbow Sidebar — Prism Rail Apps Launchpad" width="360" /> |

| Side Panel (`Psychedelic — Classic`) | Side Panel (`Dark — Classic`) |
| :---: | :---: |
| <img src="./docs/sidebar-psychedelic.png" alt="Rainbow Sidebar — Psychedelic Theme" width="360" /> | <img src="./docs/sidebar-dark.png" alt="Rainbow Sidebar — Dark Theme" width="360" /> |

---

## ✨ Features

- **Toggleable Prism Rail & Classic Layouts (`◫` 1-Click Switch)** — Switch anytime between **Classic** and the new **Prism Rail** layout (42px vertical mini-rail with Spaces, pinned app icons, 1-click **Apps Launchpad**, and a flush bottom-left S-curve **`★ Ask AI`** tab).
- **Scalable Large-Font Ergonomics (`11px`–`24px`)** — Independent per-device font sizing with adaptive labels and clean 2-line wrapping so text stays legible and never clips mid-word.
- **Customizable Workspaces (`✦ All`, `💼 Work`, `⚡ Dev`, `🎨 Creative`, `✨ Personal`)** — Filter folders and space pins across both the Side Panel and New Tab Dashboard. Show, hide, or rename workspaces in Settings — or right-click any workspace pill to rename on the fly (`Alt + 1..5`).
- **Universal `⌘K` Command Palette** — Press `⌘K` or `/` on the New Tab Dashboard to fuzzy-search across Open Tabs, Synced Devices' Tabs, Pinned Favorites, To-Do Tabs, Bookmarks, Workspaces, Themes, and instant `> gemini <prompt>` AI queries.
- **Synced `★ Pinned Favorites` Dock** — Drag-and-drop rearrangeable pinned squircles synced automatically across all your Chrome computers via Chrome Bookmarks, displayed in both the Sidebar and Command Dashboard.
- **Interactive Bidirectional `✓ To-Do` Tabs** — Drag tabs into **To-Do** in the Sidebar (double-click to rename, max 4 visible + *View more*) or add/complete URLs directly from the New Tab Dashboard with full `⌘Z` Undo.
- **Unified Cross-Device Open Tabs** — Merges open tabs from your other desktop/laptop Chrome devices right alongside your current tabs, complete with 1-click remote tab close.
- **Recency-Sorted Saved Folders & Smart Categorization** — Automatically file tabs into clean bookmark folders (`Dev & Code`, `AI & Research`, `Work & Docs`, `Design & Creative`, `Shopping`, and custom Domain → Folder rules) without closing your open tabs.
- **Live Weather Console + 7-Day Forecast** — Powered by Open-Meteo (zero API key), supporting custom **Weather City** geocoding in Settings (`Seattle`, `London`, `Tokyo`) or automatic geolocation, plus a 7-day forecast strip (`Hi° / Lo°` & rain chance).
- **Google Calendar (`±12h`) & Inline Ask Gemini** — Day navigation (`‹ Prev / Today ±12h / Next ›`), 1-click Meet/Zoom `Join ↗`, `+1d` same-time event rescheduling, and XSS-safe Markdown Gemini replies.
- **6 Synced Studio Themes & Per-Device Sizing** — `◐ Auto`, `☾ Dark`, `☀ Light`, **✦ Psychedelic Rainbow**, **◈ Midnight Ocean**, and **☀ Sunset Studio** (press `T` anytime to cycle), paired with independent per-device font & density settings.

---

## 🚀 Install in 30 Seconds (Load Unpacked)

1. Download or clone this repository:
   ```bash
   git clone https://github.com/geekfield/rainbow-sidebar.git
   ```
2. Open Chrome and navigate to `chrome://extensions`.
3. Enable **Developer mode** (top-right toggle).
4. Click **Load unpacked** and select the `rainbow-sidebar` folder.
5. Click the **Rainbow Sidebar** icon in your Chrome toolbar (or press **`Alt + S`**) to open the Side Panel!

---

## ⚙️ Optional Integrations (100% Local Keys)

- **Ask Gemini & Smart Tab Categorization:** Get a free API key at [Google AI Studio](https://aistudio.google.com/apikey) and paste it in **Rainbow Sidebar → Settings**. Stored exclusively in `chrome.storage.local` on your device.
- **Google Calendar (`±12h`):** Create an OAuth 2.0 Web Client ID in Google Cloud Console, add the Redirect URI shown in **Rainbow Sidebar → Settings**, and click **Connect Google Calendar**. See the [Wiki Setup Guide](https://github.com/geekfield/rainbow-sidebar/wiki/Gemini-AI-and-Google-Calendar-Setup) for step-by-step screenshots & instructions.

---

## ⌨️ Keyboard Shortcuts

| Shortcut | Action |
| :--- | :--- |
| `Alt + S` | Toggle Rainbow Sidebar Side Panel |
| `⌘ / Ctrl + K` or `/` | Open `⌘K` Command Palette (Dashboard) or focus Search (`↑`/`↓`/`Enter` in Sidebar) |
| `⌘ / Ctrl + J` | Toggle Ask Gemini drawer (Sidebar) or focus Ask Gemini bar (Dashboard) |
| `Alt + 1..5` | Switch active Workspace (`All`, `Work`, `Dev`, `Creative`, `Personal`) |
| `T` | Cycle through all 6 Studio Themes |
| `⌘ / Ctrl + Z` | Undo last tab close, move, rename, or organize |
| `⌘ / Ctrl + Shift + Z` | Redo |
| `⌘ / Ctrl + +/-` | Adjust Sidebar font size (saved per-device) |
| Right-click Workspace pill | Rename workspace |
| Double-click Folder / To-Do | Rename folder or To-Do item inline |

---

## 📖 Documentation & Setup Wiki

- [🏠 Wiki Home & Architecture](./wiki/Home.md)
- [🚀 Installation & Quick Start](./wiki/Installation-and-Quick-Start.md)
- [🧭 Sidebar Guide](./wiki/Sidebar-Guide.md)
- [🖥️ New Tab Command Dashboard](./wiki/New-Tab-Command-Dashboard.md)
- [✦ Gemini AI & Google Calendar Setup](./wiki/Gemini-AI-and-Google-Calendar-Setup.md)
- [🎨 Themes & Customization](./wiki/Themes-and-Customization.md)
- [🔒 Privacy & Security](./wiki/Privacy-and-Security.md)

---

## 🧪 Running Unit Tests

Requires Node.js 20+:

```bash
npm test
```

---

## 🔒 Privacy

- Zero telemetry, zero analytics, zero third-party servers.
- API keys and OAuth tokens are stored exclusively in `chrome.storage.local`.
- Bookmarks, Workspaces, To-Do tabs, Pinned Favorites, Today's Focus, Quick Scratchpad, and theme preferences sync solely through Chrome's built-in Sync.

---

## 📄 License

[MIT](./LICENSE)
