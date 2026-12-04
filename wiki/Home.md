# 🌈 Rainbow Sidebar Wiki

Welcome to the official documentation for **Rainbow Sidebar** — a free, open-source, privacy-first **Arc-inspired Side Panel & New Tab Command Dashboard** for Google Chrome (Manifest V3).

Rainbow Sidebar gives Chrome vertical tabs, customizable **Workspaces**, a cross-device **Pinned Favorites** dock, bidirectional **To-Do** tabs, smart recency-sorted **Saved Folders**, a universal **`⌘K` Command Palette**, **Live Weather + 7-Day Forecast**, **Google Calendar (±12h)**, and inline **Ask Gemini** — with **zero accounts, zero telemetry, and zero third-party servers**.

---

## ✨ Highlighted Capabilities

- **Customizable Workspaces (`✦ All`, `💼 Work`, `⚡ Dev`, `🎨 Creative`, `✨ Personal`)** — Show, hide, or rename any workspace in Settings (or right-click any workspace pill in the Sidebar or Dashboard). Bidirectionally synced across the Side Panel and New Tab Dashboard.
- **Universal `⌘K` Command Palette** — Press `⌘K` (or `/`) on the New Tab Dashboard to fuzzy-search across Open Tabs, Synced Devices' Tabs, Pinned Favorites, To-Do Tabs, Saved Bookmarks, Workspaces, Studio Themes, and instant `> gemini <prompt>` queries.
- **Synced `★ Pinned Favorites` & Interactive `✓ To-Do` Tabs** — Drag tabs into your rearrangeable Pinned dock or To-Do list, double-click to rename To-Do items, check them off from either the Sidebar or Dashboard, and sync automatically via Chrome Bookmarks.
- **Unified Multi-Device Open Tabs** — See open tabs from your other signed-in desktop/laptop Chrome browsers alongside local tabs, complete with 1-click remote tab close.
- **Live Weather Console + 7-Day Forecast** — Powered by Open-Meteo (zero API key required), supporting custom city geocoding in Settings (`Seattle`, `London`, `Tokyo`) or automatic browser geolocation, complete with a 7-day forecast strip.
- **Google Calendar (`±12h`) & Inline Ask Gemini** — Optional BYO-key integrations stored strictly in `chrome.storage.local` on your device, with safe Markdown rendering, `‹ Prev / Today ±12h / Next ›` day navigation, 1-click Meet/Zoom `Join ↗`, and `+1d` same-time event rescheduling.
- **6 Synced Studio Themes** — `◐ Auto`, `☾ Dark`, `☀ Light`, `✦ Psychedelic Rainbow`, `◈ Midnight Ocean`, and `☀ Sunset Studio` (cycle anytime with `T`).

---

## 🏗️ Architecture Overview

```mermaid
flowchart TD
  subgraph UI["Extension Surfaces"]
    SP["Side Panel (sidepanel.html / sidepanel.js)"]
    NT["New Tab Dashboard (home.html / home.js)"]
    OP["Settings Page (options.html / options.js)"]
    OV["Hover Tab Preview (content/tab-preview-overlay.js)"]
  end

  subgraph Core["Shared Pure Modules (lib/)"]
    CAT["categorizer.js (Rules, Dedup, Spaces)"]
    CAL["calendar.js (±12h Window, +1d Shift, Join Links)"]
    MD["markdown.js (XSS-Safe Markdown Renderer)"]
    ST["storage.js & constants.js (Normalized Prefs)"]
  end

  subgraph BG["Background Service Worker (background.js)"]
    SW["Alarms, Tab Sweeps, Dedup, Remote Close, OAuth & Gemini"]
  end

  subgraph Chrome["Chrome Native Sync & Local APIs"]
    BM["chrome.bookmarks (Pinned, To-Do, Saved Folders)"]
    SY["chrome.storage.sync (Settings, Focus, Scratchpad, Spaces)"]
    LO["chrome.storage.local (API Keys, OAuth Token, Device Font Size)"]
  end

  SP <--> SW
  NT <--> SW
  OP <--> ST
  SW --> OV
  SP --> Core
  NT --> Core
  SW --> Core
  SW <--> BM
  ST <--> SY
  ST <--> LO
```

---

## 📚 Documentation Contents

1. **[Installation & Quick Start](./Installation-and-Quick-Start.md)** — Clone or download, load unpacked in 30 seconds, pin the Side Panel, first-run tour, and complete keyboard shortcuts reference.
2. **[Sidebar Guide](./Sidebar-Guide.md)** — Workspaces, Pinned Favorites, To-Do Tabs, Multi-Device Open Tabs & Remote Close, Drag-and-Drop Folders, Tab Deduplication, and the Auto-Organize Engine.
3. **[New Tab Command Dashboard](./New-Tab-Command-Dashboard.md)** — Synced Workspace Switcher, `⌘K` Command Palette, Synced Pinned Dock, Interactive To-Do & Quick Scratchpad, 7-Day Weather Console, Calendar Agenda, and Collapsible Modules.
4. **[Gemini AI & Google Calendar Setup](./Gemini-AI-and-Google-Calendar-Setup.md)** — Step-by-step setup for a free Google AI Studio Gemini API key and Google Cloud Console OAuth 2.0 Client ID.
5. **[Themes & Customization](./Themes-and-Customization.md)** — All 6 Studio Themes, per-device font & row density ergonomics, Workspace visibility & renaming, Custom Domain → Folder Rules, Protected Domains, and JSON Export/Import.
6. **[Privacy & Security](./Privacy-and-Security.md)** — Local-first zero-telemetry architecture, `chrome.storage.local` vs `chrome.storage.sync` separation, and transparent breakdown of every Chrome permission.
