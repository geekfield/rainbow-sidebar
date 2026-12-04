# 🧭 Sidebar Guide

Rainbow Sidebar brings an Arc-inspired vertical workflow directly into Chrome's native Side Panel (`sidepanel.html`), keeping your tabs, bookmarks, workspaces, calendar, and AI assistant one glance away.

---

## 1. Workspaces (Spaces)

At the bottom of the Side Panel sits the **Workspaces Bar**:

- **Default Workspaces:** `✦ All`, `💼 Work`, `⚡ Dev`, `🎨 Creative`, and `✨ Personal`.
- **Smart Folder Filtering:** Selecting a workspace filters **Saved Folders** to matching categories (and any custom folders you create or move into that workspace).
- **Space-Specific Pinned Shortcuts & Dashboards:** Each workspace (except `All`) reveals a dedicated **Space Pinned** strip at the top of the Sidebar:
  - Click **`+ Pin Tab`** to pin your active tab to that workspace.
  - Right-click any Space Pin to remove it.
  - Configure an optional **Space Dashboard URL** in Settings (or right-click the `⊞ Dashboard ↗` button) for 1-click access to your workspace portal.
- **Customizing Workspaces:**
  - **Right-click any workspace pill** in the Sidebar (or Dashboard) to rename it immediately.
  - Open **Settings → Workspaces & Profiles** to show/hide specific workspaces or customize names and dashboard URLs.
  - Press **`Alt + 1..5`** to switch between visible workspaces from the keyboard.

---

## 2. Synced `★ Pinned Favorites` Dock

Located at the top of the Sidebar, **Pinned** merges your live Chrome pinned tabs with a synced Chrome Bookmarks folder (`Rainbow Sidebar/★ Pinned Favorites`):

- **Drag to Pin:** Drag any open tab or saved bookmark onto the Pinned dock (a dashed `+` drop slot appears automatically).
- **Drag to Rearrange:** Drag pinned tiles left/right to customize their exact order across devices.
- **Right-Click Options:**
  - *Save Current URL as Pinned Default* & *Reset to Saved Pinned URL* (just like Arc's pinned tab home URLs when a tab navigates away).
  - *Replace with Active Tab*, *Mute/Unmute*, *Move to New Window*, or *Unpin*.

---

## 3. Synced `✓ To-Do` Thin-Tab Section

Right above **Today — Open Tabs**, **To-Do** holds your highest-priority action tabs (`Rainbow Sidebar/✓ To-Do`):

- **Add Tabs:** Drag any open tab, bookmark, or remote device tab into **To-Do**, or click **`+ Active`** to add your current tab.
- **Focused Cap:** Shows up to **4 items** by default with a **View N more** toggle so your open tabs stay high on screen.
- **Double-Click to Rename:** Double-click any To-Do item's title (or right-click → **✏️ Rename To-Do**) to give it an actionable task name (e.g. `"Review Q3 PR #142"`).
- **1-Click Check-Off & Undo:** Click **`✓`** to mark done — press **`⌘Z` / `Ctrl+Z`** anytime if you checked one off by mistake.
- **Bidirectional Dashboard Sync:** Changes appear immediately in the **📌 To-Do Tabs** card on the New Tab Command Dashboard.

---

## 4. Today — Open Tabs & Multi-Device Sync

- **Unified Cross-Device Open Tabs:** Open tabs from your other signed-in desktop/laptop Chrome browsers appear inline with a subtle device badge — click **`×`** on a remote tab to close it remotely on your other computer via `chrome.storage.sync`!
- **Sort Modes:** Click the sort button (`Newest` → `Frequent` → `Oldest` → `Order`) to view tabs by recency, visit count, idle age, or Chrome tab strip order.
- **Live Chrome Tab Groups:** Native Chrome Tab Groups render as collapsible color-coded folders and can be renamed or ungrouped via right-click.
- **Multi-Select Power Actions:** `Shift + Click` or `⌘/Ctrl + Click` multiple tabs, then right-click to:
  - Create a new folder & Tab Group for all selected tabs
  - Move selected tabs to a new window
  - Pin or close all selected tabs with full `⌘Z` Undo
- **Tear-Off to New Window:** Drag any tab or bookmark outside the Sidebar edge onto the webpage to pop it into a new Chrome window, or right-click → **◫ Open Side-by-Side** for instant 50/50 split screen.
- **Hover Tab Previews:** Hovering a tab shows a live thumbnail preview card floating cleanly over the webpage (never covering your Sidebar list).

---

## 5. Saved Folders, Deduplication & Auto-Organize Engine

- **Non-Destructive Auto-Organize:** Clicking the aurora **Organize All Tabs** button (or letting the background sweep run every 15–120 minutes) files archivable tabs into recency-sorted **Saved Folders** (`Dev & Code`, `AI & Research`, `Work & Docs`, `Design & Creative`, `Music & Audio`, `Video & Media`, `Shopping`, `Social`, etc.) **without closing your open tabs**.
- **2-Tier Categorization:**
  1. **Tier 1 (Instant, Local, Free):** Matches your custom Domain/Path/Keyword rules first, then built-in domain & keyword rules.
  2. **Tier 2 (Optional Gemini Flash-Lite):** If enabled with a local Gemini API key in Settings, only unrecognized (`Other`) tabs are batched to Gemini to reuse your existing folder names or suggest a clean topic folder.
- **Duplicate Tab Cleaner:** Whenever duplicate URLs are open (ignoring tracking parameters like `utm_*`, `fbclid`, `gclid`), a **`N dups`** badge appears in the top bar for 1-click cleanup (keeping active/pinned/newest tabs).
- **Global Bookmark Reorg:** Click **`Reorg`** on the Saved Folders header to deduplicate bookmarks across folders, unwrap legacy Tab Suspender URLs, and prune empty folders.
