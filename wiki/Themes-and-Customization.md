# 🎨 Themes & Customization

Rainbow Sidebar is built to feel like a precision studio instrument — customizable across every surface while keeping sensible per-device ergonomics for multi-computer setups.

---

## 1. Six Synced Studio Themes

Switch themes anytime by pressing **`T`** (on the Dashboard or Sidebar), clicking **`✦ Theme`**, right-clicking the Sidebar theme icon (`◐`), using the **`⌘K` Command Palette**, or selecting one in **Settings**:

| Theme | Icon | Aesthetic |
| :--- | :---: | :--- |
| **Auto** | `◐` | Automatically follows macOS / Windows / Linux `prefers-color-scheme` (Dark at night, Light by day). |
| **Dark** | `☾` | Deep Studio Obsidian (`#0b0c10`) with crisp hairline borders and subtle prism accents. |
| **Light** | `☀` | Warm Studio Paper (`#f5f4f0`) with high-contrast slate typography for bright rooms. |
| **Psychedelic Rainbow** | `✦` | Animated iridescent conic rims, glowing active-tab halos, and slow-drifting aurora washes (honors `prefers-reduced-motion`). |
| **Midnight Ocean** | `◈` | Deep abyssal navy (`#060c18`) paired with bioluminescent cyan, seafoam, and indigo highlights. |
| **Sunset Studio** | `☀` | Warm analog dusk (`#130b0f`) accented with amber, coral, rose, and soft violet. |

### Ambient Rainbow Glow Intensity

In **Settings → Sidebar Style & Ergonomics**, adjust **DAW rainbow ambient glow**:
- **Subtle** *(default)* — Gentle prism top-line and active-tab rim.
- **Vibrant** — Higher saturation aura and stronger conic active borders.
- **Off** — Disables ambient glow and spin animations completely.

---

## 2. Per-Device Ergonomics (Desktop vs. Laptop)

While themes, rules, and workspaces sync across Chrome, **layout sizing stays local to each computer** (`arcDeviceUiPrefs` in `chrome.storage.local`) so your 27" monitor and 13" laptop each keep their ideal fit:

- **Side Panel Font Size (`11px` – `24px`):** Adjust via `A-` / `A+` in the Sidebar footer, `⌘+` / `⌘-`, or the live slider in Settings.
- **Row Density:**
  - **Slim (Arc)** *(default)* — Ultra-clean single-line rows (~15+ tabs visible at once).
  - **Compact** — Single-line title with domain subtitle line.
  - **2-Line (Comfortable)** — Wraps long page titles up to 2 lines.
- **Calendar Strip Height:** Drag the resize pill at the bottom of the Sidebar Calendar strip (double-click to reset to auto-fit).

---

## 3. Workspaces & Profiles

In **Settings → Workspaces & Profiles**:
- **Show or Hide Workspaces:** Toggle visibility switches for `💼 Work`, `⚡ Dev`, `🎨 Creative`, and `✨ Personal` (`✦ All` is always available). If you hide the currently active workspace, Rainbow Sidebar cleanly resets your view to `✦ All`.
- **Rename Workspaces:** Enter custom names (up to 28 characters) in Settings, or **right-click any workspace pill** in the Sidebar or Dashboard to rename on the fly.
- **Workspace Dashboard URL:** Assign an optional URL (e.g. Linear, Notion, GitHub Projects, Figma) per workspace to display a 1-click **`⊞ Dashboard ↗`** launch pill.

---

## 4. Custom Domain → Folder Rules & Live URL Tester

Custom rules run **top-to-bottom before** built-in categories:

- **Domain / Subdomain Match:** `ableton.com` or `*.github.io` → `Music & Audio` / `Dev & Code`
- **Host + Path Match:** `docs.google.com/spreadsheets` → `Finance & Business`
- **Keyword Match:** `podcast` (matches against URL + page title) → `Video & Media`

Use ↑ / ↓ buttons in **Settings → Custom Domain → Folder Rules** to reorder priority, and paste any link into **Test any URL live** to preview its exact destination folder and protection status before saving.

---

## 5. Never Auto-Archive (Protected Domains)

Add mission-critical domains in **Settings → Never Auto-Archive (Protected Domains)** (for example `mail.google.com`, `calendar.google.com`, `linear.app`):
- Tabs matching protected domains display a green **`Safe`** badge and are skipped by background stale sweeps even when unpinned.

---

## 6. Portable Settings JSON Export & Import

In the top-right corner of **Settings**:
- **Export:** Downloads a clean `rainbow-sidebar-settings.json` snapshot of your normalized preferences, workspaces, protected domains, and custom rules (**never** includes API keys or OAuth tokens).
- **Import:** Restores and syncs settings from any `rainbow-sidebar-settings.json` file.
- **Reset:** Restores factory defaults in one click.
