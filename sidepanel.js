import {
  ARC_IMPORT_ROOT_NAME,
  CATEGORY_COLORS,
  DEFAULT_SETTINGS,
  DEFAULT_SPACES,
  FONT_SIZE_BOUNDS,
  MS_PER_DAY,
  PINNED_BOOKMARK_FOLDER_NAME,
  STORAGE_KEYS,
  THEME_META,
  THEME_MODES,
  TODO_BOOKMARK_FOLDER_NAME,
} from "./lib/constants.js";
import {
  categorizeTab,
  filterArchivableTabs,
  findDuplicateOpenTabs,
  folderMatchesSpace,
  formatIdleAge,
  getVisibleSpaces,
  isArchivableUrl,
  isTabStale,
  isUrlProtected,
  normalizeUrlForDedup,
  reorderPinnedList,
  reorderSpaceList,
  resolveFolderSpaceId,
  resolveLastAccessed,
  safeParseUrl,
  shouldDetachTabToNewWindow,
  unwrapTab,
  unwrapTabUrl,
} from "./lib/categorizer.js";
import { formatCalendarHeaderLabel, formatEventTime } from "./lib/calendar.js";
import { renderSafeMarkdown } from "./lib/markdown.js";
import { getSettings, saveSettings } from "./lib/storage.js";

const state = {
  settings: { ...DEFAULT_SETTINGS },
  tabTimestamps: {},
  urlTimestamps: {},
  urlVisitCounts: {},
  urlOriginalTitles: {},
  lastSweep: null,
  searchQuery: "",
  activeFilter: "all", // all | open | bookmarks | stale | devices
  sortMode: "newest", // newest | frequent | oldest | order
  collapsedFolders: new Set(),
  expandedFolderLimits: new Map(), // folderKey -> count shown (default 4)
  bookmarksTree: [],
  openTabs: [],
  tabGroups: [],
  syncedDevices: [],
  dragTabId: null,
  dragSpaceId: null,
  selectedTabIds: new Set(),
  lastClickedTabId: null,
  visibleOpenTabIds: [],
  folderOpenedTabIds: new Map(), // Map<tabId, bmNormUrl>
  folderOpenedUrls: new Set(),
  aiOpen: false,
  lastAiPrompt: "",
  searchNavIndex: -1,
  railView: "feed", // "feed" | "apps" | "folders" | "todos" | "devices"
  railSpacesShowAll: false,
  appsFilterBySpace: false,
  customAppFormOpen: false,
  helpOpen: false,
  calendar: { open: false, loading: false, connected: false, needsClientId: false, needsAuth: false, dayOffset: 0, events: [], error: "" },
  undoKind: "tabs", // "tabs" | "calendar"
};

const els = {
  searchInput: document.getElementById("search-input"),
  searchKbd: document.getElementById("search-kbd"),
  searchClearBtn: document.getElementById("search-clear-btn"),
  organizeAllBtn: document.getElementById("organize-all-btn"),
  unsortedCountPill: document.getElementById("unsorted-count-pill"),
  organizeStaleBtn: document.getElementById("organize-stale-btn"),
  staleCountPill: document.getElementById("stale-count-pill"),
  dedupBtn: document.getElementById("dedup-btn"),
  dedupLabel: document.getElementById("dedup-label"),
  calendarToggleBtn: document.getElementById("calendar-toggle-btn"),
  calBtnCount: document.getElementById("cal-btn-count"),
  calendarStrip: document.getElementById("calendar-strip"),
  calPrevBtn: document.getElementById("cal-prev-btn"),
  calTitleBtn: document.getElementById("cal-title-btn"),
  calNextBtn: document.getElementById("cal-next-btn"),
  calRefreshBtn: document.getElementById("cal-refresh-btn"),
  calCloseBtn: document.getElementById("cal-close-btn"),
  calendarEventsList: document.getElementById("calendar-events-list"),
  calResizeHandle: document.getElementById("cal-resize-handle"),
  themeToggleBtn: document.getElementById("theme-toggle-btn"),
  themeIcon: document.getElementById("theme-icon"),
  dashboardBtn: document.getElementById("dashboard-btn"),
  refreshBtn: document.getElementById("refresh-btn"),
  settingsBtn: document.getElementById("settings-btn"),
  newTabBtn: document.getElementById("new-tab-btn"),
  fontDecBtn: document.getElementById("font-dec-btn"),
  fontIncBtn: document.getElementById("font-inc-btn"),
  fontSizeLabel: document.getElementById("font-size-label"),
  statusBanner: document.getElementById("status-banner"),
  statusText: document.getElementById("status-text"),
  undoBtn: document.getElementById("undo-btn"),
  pinnedSection: document.getElementById("pinned-section"),
  pinnedCount: document.getElementById("pinned-count"),
  pinnedGrid: document.getElementById("pinned-grid"),
  todoSection: document.getElementById("todo-section"),
  todoCount: document.getElementById("todo-count"),
  todoList: document.getElementById("todo-list"),
  todoAddActiveBtn: document.getElementById("todo-add-active-btn"),
  spacesBar: document.getElementById("spaces-bar"),
  spacePinsSection: document.getElementById("space-pins-section"),
  spacePinsDot: document.getElementById("space-pins-dot"),
  spacePinsLabel: document.getElementById("space-pins-label"),
  spacePinsGrid: document.getElementById("space-pins-grid"),
  spaceDashboardBtn: document.getElementById("space-dashboard-btn"),
  spaceDashboardLabel: document.getElementById("space-dashboard-label"),
  pinActiveToSpaceBtn: document.getElementById("pin-active-to-space-btn"),
  sectionBookmarks: document.getElementById("section-bookmarks"),
  bookmarksTitle: document.getElementById("bookmarks-section-title"),
  bookmarksCount: document.getElementById("bookmarks-count"),
  bookmarksList: document.getElementById("bookmarks-list"),
  reorgBookmarksBtn: document.getElementById("reorg-bookmarks-btn"),
  newFolderBtn: document.getElementById("new-folder-btn"),
  sectionArc: document.getElementById("section-arc"),
  arcCount: document.getElementById("arc-count"),
  arcList: document.getElementById("arc-list"),
  newArcFolderBtn: document.getElementById("new-arc-folder-btn"),
  sectionOpen: document.getElementById("section-open"),
  openTabsCount: document.getElementById("open-tabs-count"),
  openTabsList: document.getElementById("open-tabs-list"),
  tidyTopBarBtn: document.getElementById("tidy-top-bar-btn"),
  sortTabsBtn: document.getElementById("sort-tabs-btn"),
  sectionDevices: document.getElementById("section-devices"),
  devicesCount: document.getElementById("devices-count"),
  devicesList: document.getElementById("devices-list"),
  tabCountBookmarks: document.getElementById("tab-count-bookmarks"),
  tabCountOpen: document.getElementById("tab-count-open"),
  tabCountStale: document.getElementById("tab-count-stale"),
  tabCountDevices: document.getElementById("tab-count-devices"),
  footerRuleSummary: document.getElementById("footer-rule-summary"),
  footerLastSweep: document.getElementById("footer-last-sweep"),
  // AI Drawer
  aiDockToggle: document.getElementById("ai-dock-toggle"),
  aiDockBody: document.getElementById("ai-dock-body"),
  aiDockClose: document.getElementById("ai-dock-close"),
  geminiSubbar: document.getElementById("gemini-subbar"),
  geminiModelHint: document.getElementById("gemini-model-hint"),
  openGeminiTabBtn: document.getElementById("open-gemini-tab-btn"),
  aiIncludeTab: document.getElementById("ai-include-tab"),
  aiResponseBox: document.getElementById("ai-response-box"),
  aiResponseText: document.getElementById("ai-response-text"),
  aiCopyBtn: document.getElementById("ai-copy-btn"),
  aiOpenWebBtn: document.getElementById("ai-open-web-btn"),
  aiClearRespBtn: document.getElementById("ai-clear-resp-btn"),
  aiForm: document.getElementById("ai-form"),
  aiPrompt: document.getElementById("ai-prompt"),
  aiSendBtn: document.getElementById("ai-send-btn"),
  aiSendLabel: document.getElementById("ai-send-label"),
  // Prism Rail Elements
  topbarNewTabBtn: document.getElementById("topbar-new-tab-btn"),
  layoutToggleBtn: document.getElementById("layout-toggle-btn"),
  miniRail: document.getElementById("mini-rail"),
  railHomeBtn: document.getElementById("rail-home-btn"),
  railSpacesBtn: document.getElementById("rail-spaces-btn"),
  railAiBtn: document.getElementById("rail-ai-btn"),
  railCalBtn: document.getElementById("rail-cal-btn"),
  railCalDot: document.getElementById("rail-cal-dot"),
  railTodoDot: document.getElementById("rail-todo-dot"),
  railDevicesDot: document.getElementById("rail-devices-dot"),
  railUnsortedDot: document.getElementById("rail-unsorted-dot"),
  railNewTabBtn: document.getElementById("rail-new-tab-btn"),
  railOrganizeBtn: document.getElementById("rail-organize-btn"),
  railHelpBtn: document.getElementById("rail-help-btn"),
  railSettingsBtn: document.getElementById("rail-settings-btn"),
  railSpacesStack: document.getElementById("rail-spaces-stack"),
  railAppsPage: document.getElementById("rail-apps-page"),
  railTodosHeader: document.getElementById("rail-todos-header"),
  railPinActiveBtn: document.getElementById("rail-pin-active-btn"),
  railTreeDivider: document.getElementById("rail-tree-divider"),
  railAskAiFab: document.getElementById("rail-ask-ai-fab"),
  railThemeBtn: document.getElementById("rail-theme-btn"),
  railThemeIcon: document.getElementById("rail-theme-icon"),
  shortcutsPopover: document.getElementById("shortcuts-popover"),
  shortcutsCloseBtn: document.getElementById("shortcuts-close-btn"),
};

const systemLightMedia = window.matchMedia("(prefers-color-scheme: light)");

function resolveEffectiveTheme(themeMode) {
  if (!themeMode || themeMode === "auto") return systemLightMedia.matches ? "light" : "dark";
  return THEME_MODES.includes(themeMode) ? themeMode : "dark";
}

function isRailLayout() {
  return (state.settings.sidebarLayout || "rail") !== "classic";
}

function getFontTier(sizePx) {
  if (sizePx >= 19) return "xl";
  if (sizePx >= 16) return "lg";
  return "normal";
}

function applyAppearance(settings) {
  const clamped = Math.min(
    FONT_SIZE_BOUNDS.MAX,
    Math.max(FONT_SIZE_BOUNDS.MIN, Math.round(Number(settings.sidebarFontSize) || FONT_SIZE_BOUNDS.DEFAULT))
  );
  const mode = settings.themeMode || "auto";
  const effectiveTheme = resolveEffectiveTheme(mode);
  const layoutMode = settings.sidebarLayout === "classic" ? "classic" : "rail";
  const fontTier = getFontTier(clamped);
  document.documentElement.style.setProperty("--ui-font-size", `${clamped}px`);
  document.documentElement.dataset.glow = settings.glowMode || "subtle";
  document.documentElement.dataset.density = settings.density || "slim";
  document.documentElement.dataset.theme = effectiveTheme;
  document.documentElement.dataset.layout = layoutMode;
  document.documentElement.dataset.fontTier = fontTier;
  document.documentElement.dataset.fontWrap = clamped >= 17 ? "true" : "false";
  els.fontSizeLabel.textContent = `${clamped}px`;
  els.fontDecBtn.disabled = clamped <= FONT_SIZE_BOUNDS.MIN;
  els.fontIncBtn.disabled = clamped >= FONT_SIZE_BOUNDS.MAX;
  if (els.searchInput) {
    els.searchInput.placeholder =
      fontTier === "xl"
        ? "Search..."
        : fontTier === "lg"
          ? "Search tabs..."
          : "Search tabs & folders...";
  }
  if (els.bookmarksTitle) {
    els.bookmarksTitle.textContent = fontTier === "normal" ? "Saved Folders" : "Folders";
  }
  const meta = THEME_META[mode] || THEME_META.auto;
  const label = mode === "auto" ? `Auto (${effectiveTheme})` : meta.label;
  if (els.themeIcon && els.themeToggleBtn) {
    els.themeIcon.textContent = meta.icon;
    els.themeToggleBtn.title = `Theme: ${label} — Click for themes & settings menu (press T to cycle)`;
  }
  if (els.railThemeIcon && els.railThemeBtn) {
    els.railThemeIcon.textContent = meta.icon;
    els.railThemeBtn.title = `Theme: ${label} — Click for themes & settings menu (press T to cycle)`;
  }
  if (els.layoutToggleBtn) {
    els.layoutToggleBtn.setAttribute("aria-pressed", String(layoutMode === "rail"));
    els.layoutToggleBtn.title =
      layoutMode === "rail"
        ? "Layout: Prism Rail — Click to switch to Classic sidebar"
        : "Layout: Classic — Click to switch to Prism Rail sidebar";
  }
}

systemLightMedia.addEventListener("change", () => {
  if ((state.settings.themeMode || "auto") === "auto") {
    applyAppearance(state.settings);
  }
});

async function adjustFontSize(delta) {
  const current = state.settings.sidebarFontSize || FONT_SIZE_BOUNDS.DEFAULT;
  const next = Math.min(FONT_SIZE_BOUNDS.MAX, Math.max(FONT_SIZE_BOUNDS.MIN, current + delta));
  if (next === current) return;
  state.settings.sidebarFontSize = next;
  applyAppearance(state.settings);
  await saveSettings({ sidebarFontSize: next });
}

let statusTimer = null;
function showBanner(text, { isError = false, canUndo = false, undoKind = "tabs" } = {}) {
  clearTimeout(statusTimer);
  state.undoKind = undoKind;
  els.statusText.textContent = text;
  els.statusBanner.classList.toggle("error", isError);
  els.undoBtn.classList.toggle("hidden", !canUndo);
  els.statusBanner.classList.remove("hidden");
  statusTimer = setTimeout(() => {
    els.statusBanner.classList.add("hidden");
  }, canUndo ? 9500 : 5000);
}

function formatCompactCount(n) {
  const num = Number(n) || 0;
  if (num >= 1000) return `${(num / 1000).toFixed(1).replace(/\.0$/, "")}k`;
  return String(num);
}

function getDomain(url) {
  const parsed = safeParseUrl(unwrapTabUrl(url));
  return parsed ? parsed.hostname.replace(/^www\./, "") : "";
}

function createFaviconEl(favIconUrl, url) {
  const hasDirectIcon =
    favIconUrl &&
    (favIconUrl.startsWith("http://") ||
      favIconUrl.startsWith("https://") ||
      favIconUrl.startsWith("data:"));

  const parsed = safeParseUrl(unwrapTabUrl(url || ""));
  const hostname = parsed?.hostname || "";
  const isLocalHost =
    !hostname ||
    hostname === "localhost" ||
    /^127\./.test(hostname) ||
    /^10\./.test(hostname) ||
    /^100\./.test(hostname) ||
    /^192\.168\./.test(hostname);

  const googleFavicon =
    parsed && !isLocalHost && (parsed.protocol === "http:" || parsed.protocol === "https:")
      ? `https://www.google.com/s2/favicons?domain=${encodeURIComponent(hostname)}&sz=64`
      : "";
  const originFavicon =
    parsed && (parsed.protocol === "http:" || parsed.protocol === "https:")
      ? `${parsed.origin}/favicon.ico`
      : "";

  const primarySrc = hasDirectIcon ? favIconUrl : googleFavicon || originFavicon;
  if (primarySrc) {
    const img = document.createElement("img");
    img.className = "favicon";
    img.src = primarySrc;
    img.alt = "";
    img.loading = "lazy";
    let triedFallback = false;
    img.addEventListener("error", () => {
      if (!triedFallback && hasDirectIcon && googleFavicon && img.src !== googleFavicon) {
        triedFallback = true;
        img.src = googleFavicon;
        return;
      }
      if (!triedFallback && originFavicon && img.src !== originFavicon) {
        triedFallback = true;
        img.src = originFavicon;
        return;
      }
      img.replaceWith(createFallbackGlyph(url));
    });
    return img;
  }
  return createFallbackGlyph(url);
}

function createFallbackGlyph(url) {
  const span = document.createElement("span");
  span.className = "favicon-fallback";
  const domain = getDomain(url);
  span.textContent = domain ? domain[0] : "•";
  return span;
}

function matchesSearch(title, url, extra = "") {
  const q = state.searchQuery.trim().toLowerCase();
  if (!q) return true;
  return `${title || ""} ${url || ""} ${extra || ""}`.toLowerCase().includes(q);
}

function findFolderByName(nodes, targetName) {
  const needle = (targetName || "").trim().toLowerCase();
  for (const node of nodes || []) {
    if (!node.url && (node.title || "").trim().toLowerCase() === needle) {
      return node;
    }
    if (node.children?.length) {
      const found = findFolderByName(node.children, targetName);
      if (found) return found;
    }
  }
  return null;
}

async function openOrFocusUrl(url) {
  if (!url) return null;
  if (state.settings.focusExistingTab) {
    const targetNorm = normalizeUrlForDedup(url);
    // First check if a folder-opened tab already belongs to this bookmark (even after redirect!)
    let existing = null;
    for (const [tid, bmNorm] of state.folderOpenedTabIds.entries()) {
      if (bmNorm === targetNorm) {
        existing = state.openTabs.find((t) => t.id === tid) || null;
        if (existing) break;
      }
    }
    if (!existing) {
      existing = state.openTabs.find(
        (t) => t.url && normalizeUrlForDedup(t.url) === targetNorm
      );
    }
    if (existing) {
      await chrome.tabs.update(existing.id, { active: true });
      if (existing.windowId !== undefined) {
        await chrome.windows.update(existing.windowId, { focused: true });
      }
      return existing;
    }
  }
  const created = await chrome.tabs.create({ url });
  return created || null;
}

const FOLDER_OPENED_SESSION_KEY = "arcFolderOpenedTabsV2";
const FOLDER_RECENCY_KEY = "arcFolderLastUsedAt";
const COLLAPSED_FOLDERS_SYNC_KEY = "arcCollapsedFolders";
let folderOpenedHydrated = false;
let folderRecencyHydrated = false;
let collapsedFoldersHydrated = false;

let lastLocalCollapsedWriteAt = 0;

function persistCollapsedFolders() {
  lastLocalCollapsedWriteAt = Date.now();
  try {
    chrome.storage?.sync
      ?.set({ [COLLAPSED_FOLDERS_SYNC_KEY]: [...state.collapsedFolders].slice(-200) })
      .catch(() => {});
  } catch {
    // Ignore
  }
}

async function hydrateCollapsedFolders() {
  if (collapsedFoldersHydrated) return;
  collapsedFoldersHydrated = true;
  try {
    const res = await chrome.storage?.sync?.get(COLLAPSED_FOLDERS_SYNC_KEY);
    if (Array.isArray(res?.[COLLAPSED_FOLDERS_SYNC_KEY])) {
      state.collapsedFolders = new Set(res[COLLAPSED_FOLDERS_SYNC_KEY]);
    }
  } catch {
    // Ignore
  }
}

function touchFolderRecency(folderKey) {
  if (!folderKey) return;
  state.folderLastUsedAt = state.folderLastUsedAt || {};
  state.folderLastUsedAt[folderKey] = Date.now();
  chrome.storage?.local?.set({ [FOLDER_RECENCY_KEY]: state.folderLastUsedAt }).catch(() => {});
}

async function hydrateFolderRecency() {
  if (folderRecencyHydrated) return;
  folderRecencyHydrated = true;
  try {
    const res = await chrome.storage?.local?.get(FOLDER_RECENCY_KEY);
    if (res?.[FOLDER_RECENCY_KEY] && typeof res[FOLDER_RECENCY_KEY] === "object") {
      state.folderLastUsedAt = res[FOLDER_RECENCY_KEY];
    }
  } catch {
    // Ignore
  }
}

async function hydrateFolderOpenedUrls() {
  if (folderOpenedHydrated) return;
  folderOpenedHydrated = true;
  try {
    if (!chrome.storage?.session) return;
    const res = await chrome.storage.session.get(FOLDER_OPENED_SESSION_KEY);
    const entries = res?.[FOLDER_OPENED_SESSION_KEY];
    if (Array.isArray(entries)) {
      for (const pair of entries) {
        if (Array.isArray(pair) && typeof pair[0] === "number" && typeof pair[1] === "string") {
          state.folderOpenedTabIds.set(pair[0], pair[1]);
          state.folderOpenedUrls.add(pair[1]);
        }
      }
    }
  } catch {
    // Ignore
  }
}

function persistFolderOpenedUrls() {
  try {
    if (!chrome.storage?.session) return;
    chrome.storage.session
      .set({ [FOLDER_OPENED_SESSION_KEY]: [...state.folderOpenedTabIds.entries()] })
      .catch(() => {});
  } catch {
    // Ignore
  }
}

async function fetchAllData() {
  await Promise.all([hydrateFolderOpenedUrls(), hydrateFolderRecency(), hydrateCollapsedFolders()]);
  const [statusResp, tree, tabs, tabGroups, devices] = await Promise.all([
    chrome.runtime.sendMessage({ type: "GET_STATUS" }).catch(() => null),
    chrome.bookmarks.getTree().catch(() => []),
    chrome.tabs.query({}).catch(() => []),
    chrome.tabGroups?.query ? chrome.tabGroups.query({}).catch(() => []) : Promise.resolve([]),
    chrome.sessions?.getDevices
      ? chrome.sessions.getDevices({ maxResults: 25 }).catch(() => [])
      : Promise.resolve([]),
  ]);

  if (statusResp?.ok) {
    state.settings = statusResp.settings || (await getSettings());
    state.tabTimestamps = statusResp.tabTimestamps || {};
    state.urlTimestamps = statusResp.urlTimestamps || {};
    state.urlVisitCounts = statusResp.urlVisitCounts || {};
    state.urlOriginalTitles = statusResp.urlOriginalTitles || {};
    state.lastSweep = statusResp.lastSweep || null;
  } else {
    state.settings = await getSettings();
  }

  state.bookmarksTree = tree || [];
  state.openTabs = (tabs || []).map((t) => unwrapTab(t, state.urlOriginalTitles));
  state.tabGroups = tabGroups || [];
  state.syncedDevices = devices || [];

  // Prune folderOpenedTabIds when a tab is closed OR its bookmark no longer exists
  // (guarantees a live open tab can NEVER be hidden/orphaned from the sidebar!)
  const liveTabIds = new Set(state.openTabs.map((t) => t.id));
  const allBookmarkNormUrls = new Set();
  (function collectBmUrls(nodes) {
    for (const n of nodes || []) {
      if (n.url) allBookmarkNormUrls.add(normalizeUrlForDedup(n.url));
      if (n.children) collectBmUrls(n.children);
    }
  })(state.bookmarksTree);

  let pruned = false;
  for (const [tid, bmNorm] of [...state.folderOpenedTabIds.entries()]) {
    if (!liveTabIds.has(tid) || !allBookmarkNormUrls.has(bmNorm)) {
      state.folderOpenedTabIds.delete(tid);
      pruned = true;
    }
  }
  state.folderOpenedUrls = new Set(state.folderOpenedTabIds.values());
  if (pruned) persistFolderOpenedUrls();

  applyAppearance(state.settings);
  if (els.geminiModelHint) {
    els.geminiModelHint.textContent = `Fast cloud model · ${state.settings.geminiModel || "gemini-flash-lite-latest"}`;
  }
  if (state.settings.calendarPanelOpen && !state.calendar.open) {
    state.calendar.open = true;
    syncCalendarUi();
    fetchCalendarEvents();
  }
  renderAll();
}

// --- Google Calendar ±6h Slim Strip ---

function syncCalendarUi() {
  const open = Boolean(state.calendar.open);
  els.calendarStrip.classList.toggle("hidden", !open);
  els.calendarToggleBtn.classList.toggle("active", open);
  els.calendarToggleBtn.setAttribute("aria-expanded", String(open));
  els.railCalBtn?.classList.toggle("active", open);
  els.railCalBtn?.setAttribute("aria-expanded", String(open));
  applyCalendarHeight(state.settings.calendarHeightPx || 0);
}

function applyCalendarHeight(heightPx) {
  if (!els.calendarEventsList) return;
  els.calendarEventsList.style.height = "";
  if (heightPx && heightPx >= 54) {
    els.calendarEventsList.style.maxHeight = `${Math.min(420, Math.round(heightPx))}px`;
  } else {
    els.calendarEventsList.style.maxHeight = "";
  }
}

async function fetchCalendarEvents() {
  state.calendar.loading = true;
  renderCalendarStrip();
  const res = await chrome.runtime
    .sendMessage({ type: "CALENDAR_LIST", dayOffset: state.calendar.dayOffset })
    .catch(() => null);
  state.calendar.loading = false;
  if (res?.ok) {
    state.calendar.connected = true;
    state.calendar.needsClientId = false;
    state.calendar.needsAuth = false;
    state.calendar.error = "";
    state.calendar.events = res.events || [];
  } else {
    state.calendar.connected = Boolean(res?.connected);
    state.calendar.needsClientId = Boolean(res?.needsClientId);
    state.calendar.needsAuth = Boolean(res?.needsAuth);
    state.calendar.error = res?.error || "";
    state.calendar.events = [];
  }
  renderCalendarStrip();
}

function renderCalendarStrip() {
  const windowHours = state.settings.calendarWindowHours || 12;
  const label = formatCalendarHeaderLabel(Date.now(), windowHours, state.calendar.dayOffset);
  if (els.calTitleBtn) {
    els.calTitleBtn.textContent = label;
    els.calTitleBtn.title =
      state.calendar.dayOffset === 0
        ? `Showing events within ±${windowHours} hours of now`
        : `Click to return to ±${windowHours}h Today`;
  }

  const count = state.calendar.events.length;
  if (count > 0) {
    els.calBtnCount.textContent = String(count);
    els.calBtnCount.classList.remove("hidden");
    els.railCalDot?.classList.remove("hidden");
  } else {
    els.calBtnCount.classList.add("hidden");
    els.railCalDot?.classList.add("hidden");
  }

  if (!state.calendar.open) return;

  const container = els.calendarEventsList;
  container.innerHTML = "";

  if (state.calendar.loading) {
    const row = document.createElement("div");
    row.className = "cal-empty";
    row.textContent = `Loading ${label.toLowerCase()}...`;
    container.appendChild(row);
    return;
  }

  if (state.calendar.needsClientId) {
    const row = document.createElement("div");
    row.className = "cal-empty";
    const msg = document.createElement("span");
    msg.textContent = "Connect Google Calendar in Settings";
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "cal-push-btn";
    btn.textContent = "Setup";
    btn.addEventListener("click", () => chrome.runtime.openOptionsPage());
    row.append(msg, btn);
    container.appendChild(row);
    return;
  }

  if (state.calendar.needsAuth || !state.calendar.connected) {
    const row = document.createElement("div");
    row.className = "cal-empty";
    const msg = document.createElement("span");
    msg.textContent = state.calendar.error || "Sign in to view ±6h events";
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "cal-push-btn";
    btn.textContent = "Connect";
    btn.addEventListener("click", async () => {
      btn.disabled = true;
      const auth = await chrome.runtime.sendMessage({ type: "CALENDAR_CONNECT" }).catch(() => null);
      if (auth?.ok) {
        await fetchCalendarEvents();
      } else {
        showBanner(auth?.error || "Calendar sign-in failed", { isError: true });
        btn.disabled = false;
      }
    });
    row.append(msg, btn);
    container.appendChild(row);
    return;
  }

  if (count === 0) {
    const row = document.createElement("div");
    row.className = "cal-empty";
    row.textContent =
      state.calendar.dayOffset === 0
        ? `No events within ±${windowHours} hours.`
        : `No events for ${label}.`;
    container.appendChild(row);
    return;
  }

  for (const ev of state.calendar.events) {
    const status = ev._status || "upcoming";
    const row = document.createElement("div");
    row.className = `cal-event-row ${status}`;

    const dot = document.createElement("span");
    dot.className = "cal-dot";

    const timeEl = document.createElement("span");
    timeEl.className = "cal-time";
    timeEl.textContent = status === "now" ? "NOW" : formatEventTime(ev);
    if (!ev._isAllDay && ev._startMs) {
      timeEl.title = new Date(ev._startMs).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
    }

    const titleEl = document.createElement("span");
    titleEl.className = "cal-title";
    titleEl.textContent = ev.summary || "(No title)";
    titleEl.title = `${ev.summary || "(No title)"}${ev.location ? ` · ${ev.location}` : ""}\nClick to open in Google Calendar`;
    titleEl.addEventListener("click", () => {
      if (ev.htmlLink) chrome.tabs.create({ url: ev.htmlLink });
    });

    const pushBtns = [];
    const makePushBtn = (days, label, tooltip, movedLabel) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "cal-push-btn";
      btn.textContent = label;
      btn.title = tooltip;
      btn.addEventListener("click", async (e) => {
        e.stopPropagation();
        for (const b of pushBtns) b.disabled = true;
        const res = await chrome.runtime.sendMessage({
          type: "CALENDAR_PUSH_NEXT_DAY",
          event: ev,
          days,
        });
        if (res?.ok) {
          showBanner(`Moved "${(ev.summary || "Event").slice(0, 26)}" ${movedLabel}.`, {
            canUndo: true,
            undoKind: "calendar",
          });
          await fetchCalendarEvents();
        } else {
          showBanner(res?.error || "Could not move event", { isError: true });
          for (const b of pushBtns) b.disabled = false;
        }
      });
      pushBtns.push(btn);
      return btn;
    };

    const push1dBtn = makePushBtn(1, "+1d", "Push event to tomorrow at the same time", "to tomorrow same time");
    const push7dBtn = makePushBtn(7, "+7d", "Push event 7 days ahead at the same time", "ahead 7 days (same time)");

    row.append(dot, timeEl, titleEl, push1dBtn, push7dBtn);
    container.appendChild(row);
  }
}

function getActiveSpace() {
  const visible = getVisibleSpaces(state.settings);
  const id = state.settings.activeSpaceId || "all";
  return visible.find((s) => s.id === id) || visible[0];
}

function getPinsForSpace(space) {
  if (!space || space.id === "all") return [];
  const custom = state.settings.spacePins?.[space.id];
  if (Array.isArray(custom)) return custom;
  return space.pins || [];
}

function applySpaceTheme() {
  const space = getActiveSpace();
  document.documentElement.style.setProperty("--space-accent", space.accent || "#c084fc");
  document.documentElement.dataset.spaceActive = space.id === "all" ? "false" : "true";
}

async function selectSpace(spaceId) {
  const visible = getVisibleSpaces(state.settings);
  if (!visible.some((s) => s.id === spaceId)) return;
  state.settings.activeSpaceId = spaceId;
  applySpaceTheme();
  renderAll();
  await saveSettings({ activeSpaceId: spaceId });
}

async function promptRenameWorkspace(space) {
  const baseDefault = DEFAULT_SPACES.find((s) => s.id === space.id)?.name || space.name;
  const currentCustom = state.settings.spaceNames?.[space.id] || "";
  const nextRaw = window.prompt(
    `Rename "${space.displayName}" workspace (leave blank to reset to "${baseDefault}"):`,
    currentCustom || space.displayName
  );
  if (nextRaw === null) return;
  const trimmed = nextRaw.trim().slice(0, 28);
  const nextNames = { ...(state.settings.spaceNames || {}) };
  if (!trimmed || trimmed === baseDefault) delete nextNames[space.id];
  else nextNames[space.id] = trimmed;
  state.settings.spaceNames = nextNames;
  await saveSettings({ spaceNames: nextNames });
  renderAll();
  showBanner(
    trimmed && trimmed !== baseDefault
      ? `Renamed workspace to "${trimmed}".`
      : `Reset workspace name to "${baseDefault}".`
  );
}

function renderSpacesBar() {
  if (!els.spacesBar) return;
  els.spacesBar.innerHTML = "";
  const visible = getVisibleSpaces(state.settings);
  const activeId = getActiveSpace().id;
  for (let i = 0; i < visible.length; i += 1) {
    const space = visible[i];
    const btn = document.createElement("button");
    btn.type = "button";
    btn.draggable = true;
    btn.dataset.spaceId = space.id;
    btn.className = `space-pill${space.id === activeId ? " active" : ""}`;
    btn.style.setProperty("--pill-accent", space.accent);
    btn.title = `${space.displayName} Space (Option+${i + 1}) · Drag to reorder · Right-click to rename`;
    const icon = document.createElement("span");
    icon.className = "space-pill-icon";
    icon.textContent = space.icon;
    const label = document.createElement("span");
    label.textContent = space.displayName;
    btn.append(icon, label);
    btn.addEventListener("click", () => selectSpace(space.id));
    btn.addEventListener("contextmenu", (e) => {
      e.preventDefault();
      e.stopPropagation();
      promptRenameWorkspace(space);
    });
    btn.addEventListener("dragstart", (e) => {
      hideTabPreview();
      state.dragSpaceId = space.id;
      state.dragHandledInside = true;
      btn.classList.add("dragging");
      if (e.dataTransfer) {
        e.dataTransfer.effectAllowed = "move";
        e.dataTransfer.setData("application/x-rainbow-space", space.id);
      }
    });
    btn.addEventListener("dragend", () => {
      state.dragSpaceId = null;
      btn.classList.remove("dragging");
      els.spacesBar?.querySelectorAll(".drag-over").forEach((el) => el.classList.remove("drag-over"));
    });
    btn.addEventListener("dragover", (e) => {
      if (!state.dragSpaceId || state.dragSpaceId === space.id) return;
      e.preventDefault();
      e.stopPropagation();
      if (e.dataTransfer) e.dataTransfer.dropEffect = "move";
      btn.classList.add("drag-over");
    });
    btn.addEventListener("dragleave", () => {
      btn.classList.remove("drag-over");
    });
    btn.addEventListener("drop", async (e) => {
      e.preventDefault();
      e.stopPropagation();
      btn.classList.remove("drag-over");
      const sourceId = state.dragSpaceId || e.dataTransfer?.getData("application/x-rainbow-space");
      state.dragSpaceId = null;
      if (!sourceId || sourceId === space.id) return;
      const nextOrder = reorderSpaceList(state.settings, sourceId, space.id);
      state.settings.spaceOrder = nextOrder;
      renderSpacesBar();
      await saveSettings({ spaceOrder: nextOrder });
    });
    els.spacesBar.appendChild(btn);
  }
}

function renderSpacePins() {
  if (!els.spacePinsSection || !els.spacePinsGrid) return;
  const space = getActiveSpace();
  if (space.id === "all") {
    els.spacePinsSection.classList.add("hidden");
    return;
  }
  els.spacePinsSection.classList.remove("hidden");
  els.spacePinsDot.style.background = space.accent;
  els.spacePinsDot.style.boxShadow = `0 0 8px ${space.accent}`;
  els.spacePinsLabel.textContent = `${space.icon} ${space.displayName} Pinned`;

  if (els.spaceDashboardBtn && els.spaceDashboardLabel) {
    const dash = state.settings.spaceDashboards?.[space.id] || space.dashboard || null;
    els.spaceDashboardBtn.classList.toggle("hidden", !dash?.url);
    if (dash?.url) {
      els.spaceDashboardLabel.textContent = dash.label || "Dashboard";
      els.spaceDashboardBtn.title = `Open ${dash.label || "Dashboard"} (${dash.url})\nRight-click to set a custom URL`;
    }
  }

  const pins = getPinsForSpace(space);
  els.spacePinsGrid.innerHTML = "";
  if (pins.length === 0) {
    const empty = document.createElement("div");
    empty.className = "empty-state";
    empty.style.gridColumn = "1 / -1";
    empty.textContent = `No pins in ${space.displayName} yet — click "+ Pin Tab" to pin your active tab.`;
    els.spacePinsGrid.appendChild(empty);
    return;
  }

  for (const pin of pins) {
    const tile = document.createElement("button");
    tile.type = "button";
    tile.className = "space-pin-tile";
    tile.title = `${pin.title}\n${pin.url}\nClick to open · Right-click to remove`;
    tile.appendChild(createFaviconEl(null, pin.url));
    const lbl = document.createElement("span");
    lbl.className = "space-pin-label";
    lbl.textContent = pin.title;
    tile.appendChild(lbl);

    tile.addEventListener("click", () => openOrFocusUrl(pin.url));
    tile.addEventListener("contextmenu", async (e) => {
      e.preventDefault();
      const nextList = getPinsForSpace(space).filter((p) => p.url !== pin.url);
      const nextSpacePins = { ...(state.settings.spacePins || {}), [space.id]: nextList };
      state.settings.spacePins = nextSpacePins;
      await saveSettings({ spacePins: nextSpacePins });
      renderSpacePins();
      showBanner(`Removed "${pin.title}" from ${space.displayName} pins.`);
    });
    els.spacePinsGrid.appendChild(tile);
  }
}

function createRailFolderIconEl() {
  const wrap = document.createElement("span");
  wrap.className = "rail-folder-svg";
  wrap.setAttribute("aria-hidden", "true");
  wrap.innerHTML =
    '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.55" width="16" height="16"><path d="M2.6 5.6A1.7 1.7 0 0 1 4.3 3.9h3.3l1.6 1.8h6.5a1.7 1.7 0 0 1 1.7 1.7v7a1.7 1.7 0 0 1-1.7 1.7H4.3a1.7 1.7 0 0 1-1.7-1.7V5.6Z" stroke-linejoin="round"/></svg>';
  return wrap;
}

function createRailChevronEl() {
  const wrap = document.createElement("span");
  wrap.className = "rail-folder-chevron";
  wrap.setAttribute("aria-hidden", "true");
  wrap.innerHTML =
    '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.65" width="12" height="12"><path d="M4.2 6.2L8 9.8l3.8-3.6" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  return wrap;
}

const RAIL_FAVORITE_SPACE_IDS = ["work", "dev", "creative", "personal"];

const RAIL_LAUNCHPAD_CATEGORIES = [
  {
    id: "workspace",
    title: "Workspace",
    items: [
      { title: "Dashboard", sub: "New Tab Home", icon: "🌈", url: "__HOME__" },
      { title: "Gmail", sub: "mail.google.com", icon: "📬", url: "https://mail.google.com", spaces: ["work", "personal"] },
      { title: "Calendar", sub: "calendar.google.com", icon: "📅", url: "https://calendar.google.com", spaces: ["work", "personal"] },
      { title: "Drive", sub: "drive.google.com", icon: "📁", url: "https://drive.google.com", spaces: ["work", "creative"] },
    ],
  },
  {
    id: "build",
    title: "Build & Design",
    items: [
      { title: "GitHub", sub: "github.com", icon: "⚡", url: "https://github.com", spaces: ["dev"] },
      { title: "Linear", sub: "linear.app", icon: "📐", url: "https://linear.app", spaces: ["dev", "work"] },
      { title: "Figma", sub: "figma.com", icon: "🎨", url: "https://www.figma.com", spaces: ["creative", "dev"] },
      { title: "Vercel", sub: "vercel.com", icon: "▲", url: "https://vercel.com", spaces: ["dev"] },
    ],
  },
  {
    id: "knowledge",
    title: "Knowledge & AI",
    items: [
      { title: "Notion", sub: "notion.so", icon: "📝", url: "https://www.notion.so", spaces: ["work", "personal"] },
      { title: "Slack", sub: "app.slack.com", icon: "💬", url: "https://app.slack.com", spaces: ["work", "dev"] },
      { title: "Gemini", sub: "gemini.google.com", icon: "✦", url: "https://gemini.google.com", spaces: ["dev", "work", "creative"] },
      { title: "Claude", sub: "claude.ai", icon: "✨", url: "https://claude.ai", spaces: ["dev", "work", "creative"] },
    ],
  },
];

function renderRailSpacesStack() {
  if (!els.railSpacesStack) return;
  if (!isRailLayout() || (state.railView !== "feed" && state.railView !== "folders")) {
    els.railSpacesStack.classList.add("hidden");
    return;
  }
  els.railSpacesStack.classList.remove("hidden");
  els.railSpacesStack.innerHTML = "";

  const visible = getVisibleSpaces(state.settings);
  const activeSpace = getActiveSpace();
  const expanded = state.settings.railSpacesExpanded !== false && state.railView === "feed";
  els.railSpacesBtn?.classList.toggle("active", expanded && state.railSpacesShowAll);

  let stackSpaces = [activeSpace];
  if (expanded) {
    if (state.railSpacesShowAll) {
      stackSpaces = [activeSpace, ...visible.filter((s) => s.id !== activeSpace.id)];
    } else {
      const quickRest = visible.filter(
        (s) => s.id !== activeSpace.id && (RAIL_FAVORITE_SPACE_IDS.includes(s.id) || s.id === "all")
      );
      stackSpaces = [activeSpace, ...quickRest.slice(0, 3)];
    }
  }

  for (const space of stackSpaces) {
    const isActive = space.id === activeSpace.id;
    const displayName = space.displayName || space.name;

    const card = document.createElement("div");
    card.className = `rail-space-card${isActive ? " active" : ""}`;
    card.setAttribute("role", "button");
    card.tabIndex = 0;
    card.draggable = true;
    card.dataset.spaceId = space.id;
    card.style.setProperty("--pill-accent", space.accent || "#c084fc");
    card.title =
      space.id === "all"
        ? `${displayName} — Click to switch · Drag to reorder`
        : `${displayName} — Click to switch · Right-click to rename · Drag to reorder`;

    const icon = document.createElement("span");
    icon.className = "rail-space-icon";
    icon.textContent = space.icon;

    const title = document.createElement("span");
    title.className = "rail-space-title";
    title.textContent = displayName;

    const badges = document.createElement("span");
    badges.className = "rail-space-badges";

    const dash = state.settings.spaceDashboards?.[space.id] || null;
    if (dash?.url) {
      const dashBtn = document.createElement("button");
      dashBtn.type = "button";
      dashBtn.className = "rail-space-mini-badge";
      dashBtn.textContent = `${dash.label || "Dash"} ↗`;
      dashBtn.title = `Open ${displayName} dashboard (${dash.url})`;
      dashBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        openOrFocusUrl(dash.url);
      });
      badges.appendChild(dashBtn);
    }

    if (!dash?.url && !isActive) {
      const pipWrap = document.createElement("span");
      pipWrap.className = "rail-space-mini-badge";
      const pip = document.createElement("span");
      pip.className = "rail-space-dot-pip";
      pipWrap.appendChild(pip);
      badges.appendChild(pipWrap);
    }

    if (isActive && state.railView === "feed") {
      if (expanded && visible.length > stackSpaces.length) {
        const moreBtn = document.createElement("button");
        moreBtn.type = "button";
        moreBtn.className = "rail-space-mini-badge";
        moreBtn.textContent = `+${visible.length - stackSpaces.length}`;
        moreBtn.title = "Show all workspaces";
        moreBtn.addEventListener("click", (e) => {
          e.stopPropagation();
          state.railSpacesShowAll = true;
          renderRailSpacesStack();
        });
        badges.appendChild(moreBtn);
      } else if (expanded && state.railSpacesShowAll) {
        const compactBtn = document.createElement("button");
        compactBtn.type = "button";
        compactBtn.className = "rail-space-mini-badge";
        compactBtn.textContent = "Top";
        compactBtn.title = "Show top workspaces only";
        compactBtn.addEventListener("click", (e) => {
          e.stopPropagation();
          state.railSpacesShowAll = false;
          renderRailSpacesStack();
        });
        badges.appendChild(compactBtn);
      }

      const collapseBtn = document.createElement("button");
      collapseBtn.type = "button";
      collapseBtn.className = "rail-space-mini-badge";
      collapseBtn.textContent = expanded ? "▴" : "▾";
      collapseBtn.title = expanded
        ? "Collapse to active workspace only"
        : "Expand quick-switch workspace cards";
      collapseBtn.addEventListener("click", async (e) => {
        e.stopPropagation();
        const nextExpanded = !expanded;
        state.settings.railSpacesExpanded = nextExpanded;
        if (!nextExpanded) state.railSpacesShowAll = false;
        renderRailSpacesStack();
        await saveSettings({ railSpacesExpanded: nextExpanded });
      });
      badges.appendChild(collapseBtn);
    }

    card.append(icon, title, badges);
    card.addEventListener("click", () => selectSpace(space.id));
    card.addEventListener("keydown", (e) => {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        selectSpace(space.id);
      }
    });

    card.addEventListener("dragstart", (e) => {
      state.dragSpaceId = space.id;
      state.dragHandledInside = true;
      if (e.dataTransfer) {
        e.dataTransfer.effectAllowed = "move";
        e.dataTransfer.setData("text/x-space-id", space.id);
      }
    });
    card.addEventListener("dragover", (e) => {
      const srcId = state.dragSpaceId || e.dataTransfer?.getData("text/x-space-id");
      if (!srcId || srcId === space.id) return;
      e.preventDefault();
      card.classList.add("drag-over");
    });
    card.addEventListener("dragleave", () => card.classList.remove("drag-over"));
    card.addEventListener("drop", async (e) => {
      const srcId = e.dataTransfer?.getData("text/x-space-id") || state.dragSpaceId;
      card.classList.remove("drag-over");
      if (!srcId || srcId === space.id) return;
      e.preventDefault();
      e.stopPropagation();
      const nextOrder = reorderSpaceList(state.settings, srcId, space.id);
      state.settings.spaceOrder = nextOrder;
      renderAll();
      await saveSettings({ spaceOrder: nextOrder });
    });
    card.addEventListener("dragend", () => {
      state.dragSpaceId = null;
      state.dragHandledInside = false;
      els.railSpacesStack
        ?.querySelectorAll(".rail-space-card")
        .forEach((el) => el.classList.remove("drag-over"));
    });

    if (space.id !== "all") {
      card.addEventListener("contextmenu", async (e) => {
        e.preventDefault();
        await promptRenameWorkspace(space);
      });
    }

    els.railSpacesStack.appendChild(card);
  }
}

function renderRailAppsPage() {
  if (!els.railAppsPage) return;
  const visible = isRailLayout() && state.railView === "apps";
  els.railAppsPage.classList.toggle("hidden", !visible);
  if (!visible) return;

  els.railAppsPage.innerHTML = "";
  const activeSpace = getActiveSpace();
  const openDomains = new Set();
  const openNorms = new Set();
  for (const t of state.openTabs) {
    const u = unwrapTabUrl(t.url || "");
    if (!u) continue;
    openNorms.add(normalizeUrlForDedup(u));
    const d = getDomain(u);
    if (d) openDomains.add(d);
  }

  const head = document.createElement("div");
  head.className = "rail-subpage-head";
  const title = document.createElement("span");
  title.className = "rail-subpage-title";
  title.textContent = "Apps Launchpad";

  const actions = document.createElement("div");
  actions.className = "rail-subpage-actions";

  if (activeSpace.id !== "all") {
    const filterBtn = document.createElement("button");
    filterBtn.type = "button";
    filterBtn.className = "inline-action";
    filterBtn.textContent = state.appsFilterBySpace
      ? `${activeSpace.icon} ${activeSpace.displayName || activeSpace.name}`
      : "All Apps";
    filterBtn.title = "Toggle filtering apps by active Space";
    filterBtn.addEventListener("click", () => {
      state.appsFilterBySpace = !state.appsFilterBySpace;
      renderRailAppsPage();
    });
    actions.appendChild(filterBtn);
  }

  const addCustomBtn = document.createElement("button");
  addCustomBtn.type = "button";
  addCustomBtn.className = "inline-action";
  addCustomBtn.textContent = state.customAppFormOpen ? "Cancel" : "+ Custom App";
  addCustomBtn.addEventListener("click", () => {
    state.customAppFormOpen = !state.customAppFormOpen;
    renderRailAppsPage();
  });
  actions.appendChild(addCustomBtn);
  head.append(title, actions);
  els.railAppsPage.appendChild(head);

  if (state.customAppFormOpen) {
    const activeTab = state.openTabs.find((t) => t.active && isArchivableUrl(t.url));
    const activeReal = activeTab ? unwrapTab(activeTab) : null;
    const form = document.createElement("form");
    form.className = "rail-inline-form";

    const nameIn = document.createElement("input");
    nameIn.type = "text";
    nameIn.placeholder = "App name (e.g. Stripe Dashboard)";
    nameIn.value = activeReal ? (activeReal.title || "").split(/[—–|·-]/)[0].trim().slice(0, 32) : "";
    nameIn.required = true;

    const urlIn = document.createElement("input");
    urlIn.type = "text";
    urlIn.placeholder = "https://...";
    urlIn.value = activeReal?.url || "";
    urlIn.required = true;

    const row = document.createElement("div");
    row.className = "rail-inline-row";
    const saveBtn = document.createElement("button");
    saveBtn.type = "submit";
    saveBtn.className = "row-btn";
    saveBtn.textContent = "Save App Tile";
    row.appendChild(saveBtn);

    form.append(nameIn, urlIn, row);
    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      const rawName = nameIn.value.trim().slice(0, 40);
      let rawUrl = urlIn.value.trim();
      if (rawUrl && !/^https?:\/\//i.test(rawUrl)) rawUrl = `https://${rawUrl}`;
      if (!rawName || !/^https?:\/\//i.test(rawUrl)) return;
      const prev = Array.isArray(state.settings.customLaunchpadApps)
        ? state.settings.customLaunchpadApps
        : [];
      const next = [...prev.filter((a) => a.url !== rawUrl), { title: rawName, url: rawUrl, category: "Custom" }];
      state.settings.customLaunchpadApps = next;
      state.customAppFormOpen = false;
      await saveSettings({ customLaunchpadApps: next });
      renderRailAppsPage();
      showBanner(`Added "${rawName}" to Apps Launchpad.`);
    });
    els.railAppsPage.appendChild(form);
  }

  const customList = Array.isArray(state.settings.customLaunchpadApps)
    ? state.settings.customLaunchpadApps
    : [];
  const allCategories = [...RAIL_LAUNCHPAD_CATEGORIES];
  if (customList.length > 0) {
    allCategories.unshift({
      id: "custom",
      title: "Custom Apps",
      items: customList.map((c) => ({
        title: c.title,
        sub: getDomain(c.url) || c.url,
        icon: "",
        url: c.url,
        isCustom: true,
      })),
    });
  }

  let renderedCount = 0;
  for (const cat of allCategories) {
    const items = cat.items.filter((it) => {
      if (state.appsFilterBySpace && activeSpace.id !== "all" && Array.isArray(it.spaces)) {
        if (!it.spaces.includes(activeSpace.id)) return false;
      }
      return matchesSearch(it.title, it.url === "__HOME__" ? "dashboard home" : it.url, cat.title);
    });
    if (items.length === 0) continue;
    renderedCount += items.length;

    const block = document.createElement("div");
    block.className = "apps-cat-block";
    const lbl = document.createElement("div");
    lbl.className = "apps-cat-label";
    lbl.textContent = cat.title;
    const grid = document.createElement("div");
    grid.className = "rail-apps-grid";

    for (const item of items) {
      const tile = document.createElement("button");
      tile.type = "button";
      tile.className = "rail-app-tile";
      const targetUrl =
        item.url === "__HOME__"
          ? chrome.runtime?.getURL
            ? chrome.runtime.getURL("home.html")
            : "home.html"
          : item.url;
      const domain = item.url === "__HOME__" ? "" : getDomain(targetUrl);
      const isOpen =
        openNorms.has(normalizeUrlForDedup(targetUrl)) || (domain && openDomains.has(domain));

      tile.title = item.isCustom
        ? `${item.title}\n${targetUrl}\nClick to open · Right-click to pin or remove`
        : `${item.title}\n${targetUrl}\nClick to open · Right-click to pin`;

      const glyph = document.createElement("span");
      glyph.className = "rail-app-glyph";
      if (item.icon) {
        glyph.textContent = item.icon;
      } else {
        glyph.appendChild(createFaviconEl("", targetUrl));
      }

      const meta = document.createElement("span");
      meta.className = "rail-app-meta";
      const nameEl = document.createElement("span");
      nameEl.className = "rail-app-name";
      nameEl.textContent = item.title;
      const subEl = document.createElement("span");
      subEl.className = "rail-app-sub";
      subEl.textContent = item.sub || domain;
      meta.append(nameEl, subEl);

      tile.append(glyph, meta);
      if (isOpen) {
        const liveDot = document.createElement("span");
        liveDot.className = "rail-app-live";
        liveDot.title = "Currently open";
        tile.appendChild(liveDot);
      }

      tile.addEventListener("click", () => {
        if (item.url === "__HOME__") {
          els.dashboardBtn?.click();
        } else {
          openOrFocusUrl(targetUrl);
        }
      });

      tile.addEventListener("contextmenu", (e) => {
        if (item.url === "__HOME__") return;
        e.preventDefault();
        e.stopPropagation();
        closeTabContextMenu();
        const menu = document.createElement("div");
        menu.className = "arc-context-menu";
        menu.setAttribute("role", "menu");
        const pinItem = document.createElement("button");
        pinItem.type = "button";
        pinItem.className = "arc-ctx-item";
        pinItem.textContent = "📌 Pin to Favorites";
        pinItem.addEventListener("click", async () => {
          closeTabContextMenu();
          await chrome.runtime
            .sendMessage({
              type: "SYNC_PINNED_FAVORITE",
              action: "upsert",
              url: targetUrl,
              title: item.title,
            })
            .catch(() => {});
          await chrome.tabs.create({ url: targetUrl, pinned: true, active: false }).catch(() => {});
          showBanner(`Pinned "${item.title}".`);
          await fetchAllData();
        });
        menu.appendChild(pinItem);

        if (item.isCustom) {
          const delItem = document.createElement("button");
          delItem.type = "button";
          delItem.className = "arc-ctx-item danger";
          delItem.textContent = "🗑 Remove Custom App";
          delItem.addEventListener("click", async () => {
            closeTabContextMenu();
            const next = (state.settings.customLaunchpadApps || []).filter((a) => a.url !== targetUrl);
            state.settings.customLaunchpadApps = next;
            await saveSettings({ customLaunchpadApps: next });
            renderRailAppsPage();
            showBanner(`Removed "${item.title}".`);
          });
          menu.appendChild(delItem);
        }

        document.body.appendChild(menu);
        const rect = menu.getBoundingClientRect();
        menu.style.left = `${Math.min(Math.max(6, e.clientX), Math.max(6, window.innerWidth - rect.width - 8))}px`;
        menu.style.top = `${Math.min(Math.max(6, e.clientY), Math.max(6, window.innerHeight - rect.height - 8))}px`;
        activeContextMenuEl = menu;
      });

      grid.appendChild(tile);
    }

    block.append(lbl, grid);
    els.railAppsPage.appendChild(block);
  }

  if (renderedCount === 0) {
    const empty = document.createElement("div");
    empty.className = "empty-state";
    empty.textContent = "No apps match your search.";
    els.railAppsPage.appendChild(empty);
  }
}

function renderRailTodosSubpage() {
  if (!els.railTodosHeader) return;
  const visible = isRailLayout() && state.railView === "todos";
  els.railTodosHeader.classList.toggle("hidden", !visible);
  if (!visible) return;

  if (!els.railTodosHeader.querySelector("form")) {
    els.railTodosHeader.innerHTML = "";
    const head = document.createElement("div");
    head.className = "rail-subpage-head";
    const title = document.createElement("span");
    title.className = "rail-subpage-title";
    title.textContent = "To-Do List";
    head.appendChild(title);

    const form = document.createElement("form");
    form.className = "todo-quick-form";
    const input = document.createElement("input");
    input.type = "text";
    input.placeholder = "Quick task or paste URL…";
    input.setAttribute("aria-label", "Quick add To-Do task or URL");
    const btn = document.createElement("button");
    btn.type = "submit";
    btn.className = "inline-action";
    btn.textContent = "+ Add";
    form.append(input, btn);

    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      const val = input.value.trim();
      if (!val) return;
      input.value = "";
      if (/^https?:\/\//i.test(val)) {
        await addTabToTodo(val, getDomain(val) || val);
      } else if (/^[a-z0-9.-]+\.[a-z]{2,}(\/.*)?$/i.test(val) && !val.includes(" ")) {
        await addTabToTodo(`https://${val}`, val);
      } else {
        const base = chrome.runtime?.getURL ? chrome.runtime.getURL("home.html") : "https://example.com/";
        await addTabToTodo(`${base}#todo-${Date.now().toString(36)}`, val);
      }
    });

    els.railTodosHeader.append(head, form);
  }
}

function syncRailIndicators() {
  const todoCount = getSyncedTodoBookmarks().length;
  els.railTodoDot?.classList.toggle("hidden", todoCount === 0);
  const hasDevices = (state.syncedDevices || []).length > 0;
  els.railDevicesDot?.classList.toggle("hidden", !hasDevices);

  document.querySelectorAll(".rail-btn[data-rail-view]").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.railView === state.railView);
  });
}

function setRailView(view) {
  state.railView = view || "feed";
  syncRailIndicators();
  renderAll();
  const scrollArea = document.getElementById("scroll-area");
  if (scrollArea) scrollArea.scrollTop = 0;
}

function getVisitCountForUrl(url) {
  if (!url) return 0;
  return Number(state.urlVisitCounts?.[normalizeUrlForDedup(url)]) || 0;
}

function isCommandDashboardTab(tab) {
  const url = unwrapTabUrl(tab?.url || tab?.pendingUrl || "");
  if (!url) return false;
  const homeUrl = chrome.runtime?.getURL ? chrome.runtime.getURL("home.html") : "";
  return (
    (homeUrl && (url === homeUrl || url.startsWith(`${homeUrl}?`) || url.startsWith(`${homeUrl}#`))) ||
    url === "chrome://newtab/" ||
    url === "chrome://newtab"
  );
}

function renderAll() {
  const scrollArea = document.getElementById("scroll-area");
  const prevScrollTop = scrollArea ? scrollArea.scrollTop : 0;
  applySpaceTheme();
  renderSpacesBar();
  renderRailSpacesStack();
  renderRailAppsPage();
  renderSpacePins();
  const dashOpen = state.openTabs.some((t) => isCommandDashboardTab(t));
  const dashActive = state.openTabs.some((t) => t.active && isCommandDashboardTab(t));
  if (els.dashboardBtn) {
    els.dashboardBtn.classList.toggle("active-dashboard", dashActive);
    els.dashboardBtn.classList.toggle("is-open", dashOpen);
  }
  if (els.railHomeBtn) {
    els.railHomeBtn.classList.toggle("active-dashboard", dashActive);
    els.railHomeBtn.classList.toggle("is-open", dashOpen);
  }
  renderFooter();
  renderPinnedDock();
  renderTodoSection();
  renderRailTodosSubpage();
  renderOpenTabsSection();
  const activeSpaceId = getActiveSpace().id;
  const inSpecificSpace = activeSpaceId !== "all";

  // Deduplicate bookmarks against already-open tabs in "All" view (and across bookmark sections
  // in every view) EXCEPT tabs opened from a folder — those stay in their folder!
  const excludeUrls = new Set();
  const dedupAgainstOpen = isRailLayout()
    ? state.railView === "feed"
    : state.activeFilter === "all";
  if (dedupAgainstOpen) {
    for (const t of state.openTabs) {
      if (state.folderOpenedTabIds.has(t.id)) continue;
      if (t?.url && isArchivableUrl(t.url)) {
        const norm = normalizeUrlForDedup(t.url);
        if (!state.folderOpenedUrls.has(norm)) {
          excludeUrls.add(norm);
        }
      }
    }
  }

  const autoTabsCount = renderBookmarkTreeSection({
    rootName: state.settings.rootFolderName,
    container: els.bookmarksList,
    countEl: els.bookmarksCount,
    sectionEl: els.sectionBookmarks,
    emptyText: inSpecificSpace
      ? `No ${getActiveSpace().displayName} folders yet. Click + Folder or right-click any folder to move it here.`
      : `No bookmarks in Saved Folders yet. Click Organize All Tabs or wait for the ${state.settings.idleDays}d sweep.`,
    defaultFoldersCollapsed: false,
    hideIfMissing: false,
    excludeUrls,
  });
  const arcCount = renderBookmarkTreeSection({
    rootName: ARC_IMPORT_ROOT_NAME,
    container: els.arcList,
    countEl: els.arcCount,
    sectionEl: els.sectionArc,
    emptyText: "",
    defaultFoldersCollapsed: true,
    hideIfMissing: true,
    excludeUrls,
  });
  els.tabCountBookmarks.textContent = formatCompactCount(autoTabsCount + arcCount);
  els.tabCountBookmarks.title = `${autoTabsCount + arcCount} saved bookmarks`;
  renderDevicesSection();
  applySectionVisibility();
  syncRailIndicators();
  if (scrollArea) {
    scrollArea.scrollTop = prevScrollTop;
    requestAnimationFrame(() => {
      if (scrollArea) scrollArea.scrollTop = prevScrollTop;
    });
  }
}

function applySectionVisibility() {
  if (!isRailLayout()) {
    const f = state.activeFilter;
    els.railAppsPage?.classList.add("hidden");
    els.railTodosHeader?.classList.add("hidden");
    els.railSpacesStack?.classList.add("hidden");
    els.railTreeDivider?.classList.add("hidden");
    const hasPinned = (els.pinnedGrid?.children.length || 0) > 0;
    els.pinnedSection?.classList.toggle("hidden", !hasPinned || (f !== "all" && f !== "open"));
    els.sectionBookmarks.classList.toggle("hidden", f !== "all" && f !== "bookmarks");
    els.sectionOpen.classList.toggle("hidden", f !== "all" && f !== "open" && f !== "stale");
    els.sectionDevices.classList.toggle("hidden", f !== "all" && f !== "devices");
    els.newTabBtn.classList.toggle("hidden", f === "stale");
    return;
  }

  const rv = state.railView || "feed";
  const hasSearch = Boolean(state.searchQuery.trim());
  const inSpecificSpace = getActiveSpace().id !== "all";

  if (rv === "apps") {
    els.spacePinsSection?.classList.add("hidden");
    els.pinnedSection?.classList.add("hidden");
    els.railTreeDivider?.classList.add("hidden");
    els.todoSection?.classList.add("hidden");
    els.sectionOpen.classList.add("hidden");
    els.sectionBookmarks.classList.add("hidden");
    els.sectionDevices.classList.add("hidden");
    els.sectionArc.classList.add("hidden");
    return;
  }

  if (rv === "folders") {
    els.spacePinsSection?.classList.add("hidden");
    els.pinnedSection?.classList.add("hidden");
    els.railTreeDivider?.classList.add("hidden");
    els.todoSection?.classList.add("hidden");
    els.sectionOpen.classList.add("hidden");
    els.sectionBookmarks.classList.remove("hidden");
    els.sectionDevices.classList.add("hidden");
    return;
  }

  if (rv === "todos") {
    els.spacePinsSection?.classList.add("hidden");
    els.pinnedSection?.classList.add("hidden");
    els.railTreeDivider?.classList.add("hidden");
    els.todoSection?.classList.remove("hidden");
    els.sectionOpen.classList.add("hidden");
    els.sectionBookmarks.classList.add("hidden");
    els.sectionDevices.classList.add("hidden");
    els.sectionArc.classList.add("hidden");
    return;
  }

  if (rv === "devices") {
    els.spacePinsSection?.classList.add("hidden");
    els.pinnedSection?.classList.add("hidden");
    els.railTreeDivider?.classList.add("hidden");
    els.todoSection?.classList.add("hidden");
    els.sectionOpen.classList.add("hidden");
    els.sectionBookmarks.classList.add("hidden");
    els.sectionDevices.classList.remove("hidden");
    els.sectionArc.classList.add("hidden");
    return;
  }

  // Default: rv === "feed"
  els.spacePinsSection?.classList.toggle("hidden", !inSpecificSpace);
  const pinnedVisible = !els.pinnedSection.classList.contains("hidden");
  els.railTreeDivider?.classList.toggle("hidden", !pinnedVisible && !inSpecificSpace);
  els.todoSection?.classList.remove("hidden");
  els.sectionOpen.classList.remove("hidden");
  els.sectionBookmarks.classList.remove("hidden");
  els.sectionDevices.classList.toggle("hidden", !hasSearch);
  els.newTabBtn.classList.remove("hidden");
}

function renderFooter() {
  const days = state.settings.idleDays;
  const closeLabel = state.settings.autoClose ? "auto-close" : "keep open";
  els.footerRuleSummary.textContent = `Idle ≥ ${days}d · ${closeLabel}`;
  const clamped = Math.min(
    FONT_SIZE_BOUNDS.MAX,
    Math.max(FONT_SIZE_BOUNDS.MIN, Math.round(Number(state.settings.sidebarFontSize) || FONT_SIZE_BOUNDS.DEFAULT))
  );
  els.bookmarksTitle.textContent = getFontTier(clamped) === "normal" ? "Saved Folders" : "Folders";
  els.bookmarksTitle.title = `Synced Chrome Bookmarks folder: ${state.settings.rootFolderName}`;

  if (state.lastSweep?.timestamp) {
    const ago = formatIdleAge(Date.now() - state.lastSweep.timestamp);
    els.footerLastSweep.textContent = ago === "Now" ? "Swept just now" : `Swept ${ago} ago`;
  } else {
    els.footerLastSweep.textContent = `Every ${state.settings.sweepIntervalMinutes || 30}m`;
  }
}

// --- Arc Core Window / Tab Helpers & Right-Click Context Menu ---

const TAB_PREVIEW_DELAY_MS = 650;
const MAX_HISTORY_STACK = 30;
const undoStack = [];
const redoStack = [];
let historyBusy = false;

function pushUndoAction(label, undoFn, redoFn) {
  undoStack.push({ label, undo: undoFn, redo: redoFn });
  if (undoStack.length > MAX_HISTORY_STACK) undoStack.shift();
  redoStack.length = 0;
}

async function runUndoShortcut() {
  if (historyBusy) return;
  if (undoStack.length === 0) {
    // Fall back to background sweep/calendar undo if available
    const res = await chrome.runtime.sendMessage({ type: "UNDO_LAST" }).catch(() => null);
    if (res?.ok && (res.restoredTabs || res.removedBookmarks)) {
      showBanner(`Undid last organize (${res.restoredTabs || 0} reopened, ${res.removedBookmarks || 0} unfiled).`);
      await fetchAllData();
      return;
    }
    if (chrome.sessions?.restore) {
      const restored = await chrome.sessions.restore().catch(() => null);
      if (restored) {
        showBanner("Reopened last closed tab.");
        await fetchAllData();
        return;
      }
    }
    showBanner("Nothing to undo.");
    return;
  }
  historyBusy = true;
  const entry = undoStack.pop();
  try {
    await entry.undo();
    redoStack.push(entry);
    showBanner(`Undid: ${entry.label} (⌘⇧Z to redo)`);
    await fetchAllData();
  } catch (err) {
    showBanner(err?.message || `Could not undo ${entry.label}.`, { isError: true });
  } finally {
    historyBusy = false;
  }
}

async function runRedoShortcut() {
  if (historyBusy) return;
  if (redoStack.length === 0) {
    showBanner("Nothing to redo.");
    return;
  }
  historyBusy = true;
  const entry = redoStack.pop();
  try {
    await entry.redo();
    undoStack.push(entry);
    showBanner(`Redid: ${entry.label}`);
    await fetchAllData();
  } catch (err) {
    showBanner(err?.message || `Could not redo ${entry.label}.`, { isError: true });
  } finally {
    historyBusy = false;
  }
}

const displayOrderTimestamps = new Map();
const lastSeenActiveByWindow = new Map(); // windowId -> tabId | null
const promoteTimersByWindow = new Map(); // windowId -> timerId
let tabPreviewTimer = null;
let tabPreviewShownInPage = false;
let tabPreviewWindowId = null;
let tabPreviewRequestSeq = 0;

function hideTabPreview() {
  if (tabPreviewTimer) {
    clearTimeout(tabPreviewTimer);
    tabPreviewTimer = null;
  }
  tabPreviewRequestSeq += 1;
  if (tabPreviewShownInPage) {
    tabPreviewShownInPage = false;
    chrome.runtime
      .sendMessage({ type: "HIDE_TAB_PREVIEW", windowId: tabPreviewWindowId })
      .catch(() => {});
  }
}

function scheduleTabPreview(tab, anchorEl) {
  hideTabPreview();
  const reqId = ++tabPreviewRequestSeq;
  tabPreviewTimer = setTimeout(async () => {
    tabPreviewTimer = null;
    if (reqId !== tabPreviewRequestSeq || !anchorEl.isConnected) return;
    const realTab = unwrapTab(tab);
    const anchorRect = anchorEl.getBoundingClientRect();
    let winId = null;
    try {
      const curWin = await chrome.windows.getCurrent();
      winId = curWin?.id ?? null;
    } catch {
      winId = null;
    }
    let resp = null;
    try {
      resp = await chrome.runtime.sendMessage({
        type: "SHOW_TAB_PREVIEW",
        tabId: tab.id,
        windowId: winId,
        title: realTab.title || realTab.url || "Untitled",
        url: realTab.url || "",
        favIconUrl: tab.favIconUrl || "",
        topPx: Math.round(anchorRect.top),
        theme: document.documentElement.dataset.theme === "light" ? "light" : "dark",
      });
    } catch {
      resp = null;
    }
    if (reqId !== tabPreviewRequestSeq || !anchorEl.isConnected) {
      if (resp?.shownInPage) {
        chrome.runtime
          .sendMessage({ type: "HIDE_TAB_PREVIEW", windowId: winId })
          .catch(() => {});
      }
      return;
    }

    // Popped out to the right on the active webpage — NEVER cover up sidebar tabs!
    if (resp?.shownInPage) {
      tabPreviewShownInPage = true;
      tabPreviewWindowId = winId;
    }
  }, TAB_PREVIEW_DELAY_MS);
}

let activeContextMenuEl = null;

function closeTabContextMenu() {
  if (activeContextMenuEl) {
    activeContextMenuEl.remove();
    activeContextMenuEl = null;
  }
}

document.addEventListener("click", () => {
  closeTabContextMenu();
  hideTabPreview();
});
document.addEventListener("scroll", () => {
  closeTabContextMenu();
  hideTabPreview();
}, true);
document.addEventListener("keydown", hideTabPreview, true);
window.addEventListener("blur", () => {
  closeTabContextMenu();
  hideTabPreview();
});

function optimisticRemoveTab(tabId) {
  hideTabPreview();
  displayOrderTimestamps.delete(tabId);
  state.selectedTabIds.delete(tabId);
  const before = state.openTabs.length;
  state.openTabs = state.openTabs.filter((t) => t.id !== tabId);
  if (state.openTabs.length !== before) {
    const scrollArea = document.getElementById("scroll-area");
    const prevScrollTop = scrollArea ? scrollArea.scrollTop : 0;
    renderPinnedDock();
    renderOpenTabsSection();
    if (scrollArea) scrollArea.scrollTop = prevScrollTop;
  }
}

function getSelectedOpenTabs() {
  if (!state.selectedTabIds.size) return [];
  const openMap = new Map(state.openTabs.map((t) => [t.id, t]));
  const ordered = [];
  for (const id of state.visibleOpenTabIds) {
    if (state.selectedTabIds.has(id) && openMap.has(id)) {
      ordered.push(openMap.get(id));
    }
  }
  for (const id of state.selectedTabIds) {
    if (openMap.has(id) && !ordered.some((t) => t.id === id)) {
      ordered.push(openMap.get(id));
    }
  }
  return ordered;
}

function clearTabSelection(rerender = true) {
  if (!state.selectedTabIds.size) return;
  state.selectedTabIds.clear();
  if (rerender) renderOpenTabsSection();
}

async function moveTabsToNewWindow(tabs) {
  if (!tabs.length) return;
  try {
    const first = tabs[0];
    const win = await chrome.windows.create({ tabId: first.id, focused: true });
    if (tabs.length > 1 && win?.id !== undefined) {
      const restIds = tabs.slice(1).map((t) => t.id).filter((id) => id !== undefined);
      if (restIds.length) {
        await chrome.tabs.move(restIds, { windowId: win.id, index: -1 });
      }
    }
    clearTabSelection(false);
    showBanner(`Moved ${tabs.length} tab(s) to a new window.`);
    await fetchAllData();
  } catch (err) {
    showBanner(err?.message || "Could not move tabs to new window.", { isError: true });
  }
}

async function closeTabsWithUndo(tabsOrIds) {
  const list = Array.isArray(tabsOrIds) ? tabsOrIds : [tabsOrIds];
  const openMap = new Map(state.openTabs.map((t) => [t.id, t]));
  const snapshots = [];
  const ids = [];
  for (const item of list) {
    const id = typeof item === "object" ? item.id : item;
    if (id === undefined) continue;
    const t = openMap.get(id) || (typeof item === "object" ? item : null);
    ids.push(id);
    if (t?.url && isArchivableUrl(t.url)) {
      snapshots.push({
        url: unwrapTab(t).url,
        pinned: Boolean(t.pinned),
        windowId: t.windowId,
        index: t.index,
      });
    }
  }
  if (!ids.length) return;

  // Last-tab guard: if closing these tab(s) would empty a window, open our AI Chat + Weather + Newsletter
  // lander page in that window FIRST so Chrome never closes the window/app!
  const closingSet = new Set(ids);
  const byWindow = new Map();
  for (const t of state.openTabs) {
    if (t.windowId === undefined) continue;
    if (!byWindow.has(t.windowId)) byWindow.set(t.windowId, []);
    byWindow.get(t.windowId).push(t);
  }
  for (const [winId, winTabs] of byWindow.entries()) {
    const anyClosingHere = winTabs.some((t) => closingSet.has(t.id));
    const remainingHere = winTabs.filter((t) => !closingSet.has(t.id));
    if (anyClosingHere && remainingHere.length === 0) {
      const homeUrl = chrome.runtime.getURL("home.html");
      // If the only remaining tab is already home.html, just keep it open!
      if (winTabs.length === 1 && winTabs[0].url === homeUrl) {
        return;
      }
      await chrome.tabs.create({ windowId: winId, url: homeUrl, active: true }).catch(() => {});
    }
  }

  for (const id of ids) optimisticRemoveTab(id);
  try {
    await chrome.tabs.remove(ids);
  } catch {
    for (const id of ids) {
      try {
        await chrome.tabs.remove(id);
      } catch {
        // Already closed
      }
    }
  }
  if (snapshots.length > 0) {
    let reopenedIds = [];
    const label = snapshots.length === 1 ? "Close tab" : `Close ${snapshots.length} tabs`;
    pushUndoAction(
      label,
      async () => {
        reopenedIds = [];
        for (let i = 0; i < snapshots.length; i++) {
          const snap = snapshots[i];
          const created = await chrome.tabs.create({
            url: snap.url,
            pinned: snap.pinned,
            active: snapshots.length === 1 && i === 0,
          });
          if (created?.id !== undefined) reopenedIds.push(created.id);
        }
      },
      async () => {
        if (reopenedIds.length) {
          for (const rid of reopenedIds) optimisticRemoveTab(rid);
          await chrome.tabs.remove(reopenedIds).catch(() => {});
          reopenedIds = [];
        }
      }
    );
    showBanner(
      snapshots.length === 1
        ? `Closed "${(snapshots[0].title || "tab").slice(0, 34)}".`
        : `Closed ${snapshots.length} tabs.`,
      { canUndo: true, undoKind: "history" }
    );
  }
}

async function closeTabImmediately(tabId) {
  await closeTabsWithUndo([tabId]);
}

async function detachTabToNewWindow(tabId) {
  try {
    await chrome.windows.create({ tabId, focused: true });
    showBanner("Moved tab to new window.");
    await fetchAllData();
  } catch (err) {
    showBanner(err?.message || "Could not open tab in new window", { isError: true });
  }
}

async function openUrlInNewWindow(url) {
  if (!url) return;
  try {
    await chrome.windows.create({ url, focused: true });
    showBanner("Opened in new window.");
  } catch (err) {
    showBanner(err?.message || "Could not open in new window", { isError: true });
  }
}

async function openSplitSideBySide(tab) {
  try {
    const currentWin = await chrome.windows.getCurrent();
    const left = typeof currentWin.left === "number" ? currentWin.left : 0;
    const top = typeof currentWin.top === "number" ? currentWin.top : 0;
    const width = typeof currentWin.width === "number" ? currentWin.width : 1440;
    const height = typeof currentWin.height === "number" ? currentWin.height : 900;
    const halfW = Math.max(480, Math.floor(width / 2));

    if (currentWin.id !== undefined) {
      await chrome.windows.update(currentWin.id, {
        state: "normal",
        left,
        top,
        width: halfW,
        height,
      });
    }
    await chrome.windows.create({
      tabId: tab.id,
      left: left + halfW,
      top,
      width: Math.max(480, width - halfW),
      height,
      focused: true,
    });
    showBanner("Opened side-by-side split window.");
    await fetchAllData();
  } catch {
    await detachTabToNewWindow(tab.id);
  }
}

async function copyUrlToClipboard(url) {
  if (!url) return;
  try {
    await navigator.clipboard.writeText(url);
    showBanner("Copied URL to clipboard.");
  } catch {
    showBanner("Could not copy URL.", { isError: true });
  }
}

async function saveTabToSpecificFolder(tabId, folderId, folderTitle) {
  const rawTab = state.openTabs.find((t) => t.id === tabId);
  if (!rawTab) return;
  const tab = unwrapTab(rawTab);
  if (!isArchivableUrl(tab.url)) {
    showBanner("Internal browser pages cannot be bookmarked.", { isError: true });
    return;
  }
  let existing = [];
  try {
    existing = await chrome.bookmarks.getChildren(folderId);
  } catch {
    showBanner(`Folder "${folderTitle}" was moved or deleted — refreshing.`, { isError: true });
    await fetchAllData();
    return;
  }
  const norm = normalizeUrlForDedup(tab.url);
  const alreadyThere = existing.some((c) => c.url && normalizeUrlForDedup(c.url) === norm);
  if (alreadyThere) {
    showBanner(`Already saved in ${folderTitle} (tab kept open).`);
    return;
  }
  let createdBm;
  try {
    createdBm = await chrome.bookmarks.create({
      parentId: folderId,
      index: 0,
      title: (tab.title || tab.url).trim(),
      url: tab.url,
    });
  } catch (err) {
    showBanner(err?.message || `Could not save to ${folderTitle}.`, { isError: true });
    await fetchAllData();
    return;
  }
  let bmId = createdBm.id;
  const bmTitle = (tab.title || tab.url).trim();
  const bmUrl = tab.url;
  pushUndoAction(
    `Save to ${folderTitle}`,
    async () => {
      if (bmId) await chrome.bookmarks.remove(bmId).catch(() => {});
    },
    async () => {
      const recreated = await chrome.bookmarks.create({
        parentId: folderId,
        index: 0,
        title: bmTitle,
        url: bmUrl,
      });
      bmId = recreated.id;
    }
  );
  showBanner(`Saved to ${folderTitle} (tab kept open).`);
  await fetchAllData();
}

function showTabContextMenu(tab, clientX, clientY) {
  closeTabContextMenu();
  const realTab = unwrapTab(tab);
  const isMuted = Boolean(tab.mutedInfo?.muted);
  const isMultiSelected = state.selectedTabIds.size > 1 && state.selectedTabIds.has(tab.id);
  const selectedTabs = isMultiSelected ? getSelectedOpenTabs() : [tab];

  const menu = document.createElement("div");
  menu.className = "arc-context-menu";
  menu.setAttribute("role", "menu");

  const addItem = (label, onClick, { kbd = "", danger = false } = {}) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = `arc-ctx-item${danger ? " danger" : ""}`;
    const span = document.createElement("span");
    span.textContent = label;
    btn.appendChild(span);
    if (kbd) {
      const k = document.createElement("span");
      k.className = "arc-ctx-kbd";
      k.textContent = kbd;
      btn.appendChild(k);
    }
    btn.addEventListener("click", async (e) => {
      e.stopPropagation();
      closeTabContextMenu();
      await onClick();
    });
    menu.appendChild(btn);
  };

  const addSep = () => {
    const sep = document.createElement("div");
    sep.className = "arc-ctx-sep";
    menu.appendChild(sep);
  };

  if (isMultiSelected) {
    const count = selectedTabs.length;
    addItem(`📁 New Folder for ${count} Tabs`, () => {
      startNewFolderInline(
        state.settings.rootFolderName,
        els.openTabsList,
        els.sectionOpen,
        { tabsToSave: selectedTabs }
      );
    });
    addItem(`↗ Move ${count} Tabs to New Window`, () => moveTabsToNewWindow(selectedTabs));
    addItem(`Pin ${count} Tabs to Favorites`, async () => {
      const tabIds = selectedTabs.map((t) => t.id);
      for (const id of tabIds) {
        await chrome.tabs.update(id, { pinned: true });
      }
      pushUndoAction(
        `Pin ${count} tabs`,
        async () => {
          for (const id of tabIds) await chrome.tabs.update(id, { pinned: false }).catch(() => {});
        },
        async () => {
          for (const id of tabIds) await chrome.tabs.update(id, { pinned: true }).catch(() => {});
        }
      );
      clearTabSelection(false);
      await fetchAllData();
    });
    addSep();
    addItem(
      `Close ${count} Selected Tabs`,
      () => closeTabsWithUndo(selectedTabs),
      { danger: true }
    );
    addItem("Clear Selection", () => clearTabSelection(true), { kbd: "Esc" });
  } else {
    addItem("📁 New Folder for This Tab", () => {
      startNewFolderInline(
        state.settings.rootFolderName,
        els.openTabsList,
        els.sectionOpen,
        { tabsToSave: [tab] }
      );
    });
    addItem("↗ Move to New Window", () => detachTabToNewWindow(tab.id));
    addItem("◫ Open Side-by-Side", () => openSplitSideBySide(tab));
    addItem("Copy URL", () => copyUrlToClipboard(realTab.url), { kbd: "⌘⇧C" });
    addSep();
    addItem("Duplicate Tab", async () => {
      await chrome.tabs.duplicate(tab.id);
      await fetchAllData();
    });
    addItem(isMuted ? "🔊 Unmute Tab" : "🔇 Mute Tab", async () => {
      await chrome.tabs.update(tab.id, { muted: !isMuted });
      await fetchAllData();
    });
    addItem(tab.pinned ? "Unpin from Favorites" : "Pin to Favorites", async () => {
      await chrome.tabs.update(tab.id, { pinned: !tab.pinned });
      await fetchAllData();
    });
    if (isArchivableUrl(realTab.url)) {
      addItem("✓ Add to To-Do", async () => {
        await addTabToTodo(realTab.url, realTab.title || realTab.url);
      });
      addItem("Save to Saved Folders", async () => {
        const res = await chrome.runtime.sendMessage({ type: "ARCHIVE_TAB", tabId: tab.id });
        if (res?.ok) {
          showBanner(`Saved to ${state.settings.rootFolderName}/${res.category} (tab kept open).`);
          await fetchAllData();
        }
      });
    }
    addSep();
    addItem("Close Tab", () => closeTabImmediately(tab.id), { danger: true });
  }

  document.body.appendChild(menu);
  const rect = menu.getBoundingClientRect();
  const left = Math.min(Math.max(6, clientX), Math.max(6, window.innerWidth - rect.width - 8));
  const top = Math.min(Math.max(6, clientY), Math.max(6, window.innerHeight - rect.height - 8));
  menu.style.left = `${left}px`;
  menu.style.top = `${top}px`;
  activeContextMenuEl = menu;
}

const PINNED_HOME_KEY = "pinnedTabHomeUrls";

async function getPinnedHomeUrls() {
  const res = await chrome.storage.local.get(PINNED_HOME_KEY).catch(() => ({}));
  return res?.[PINNED_HOME_KEY] || {};
}

async function savePinnedHomeUrl(tabId, url) {
  const map = await getPinnedHomeUrls();
  map[String(tabId)] = url;
  await chrome.storage.local.set({ [PINNED_HOME_KEY]: map });
}

async function showPinnedContextMenu(tab, clientX, clientY) {
  closeTabContextMenu();
  hideTabPreview();
  const realTab = unwrapTab(tab);
  const isMuted = Boolean(tab.mutedInfo?.muted);
  const homeMap = await getPinnedHomeUrls();
  const savedHomeUrl = homeMap[String(tab.id)] || "";
  const activeTab = state.openTabs.find((t) => t.active);
  const activeReal = activeTab ? unwrapTab(activeTab) : null;

  const menu = document.createElement("div");
  menu.className = "arc-context-menu";
  menu.setAttribute("role", "menu");

  const addItem = (label, onClick, { kbd = "", danger = false } = {}) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = `arc-ctx-item${danger ? " danger" : ""}`;
    const span = document.createElement("span");
    span.textContent = label;
    btn.appendChild(span);
    if (kbd) {
      const k = document.createElement("span");
      k.className = "arc-ctx-kbd";
      k.textContent = kbd;
      btn.appendChild(k);
    }
    btn.addEventListener("click", async (e) => {
      e.stopPropagation();
      closeTabContextMenu();
      await onClick();
    });
    menu.appendChild(btn);
  };

  const addSep = () => {
    const sep = document.createElement("div");
    sep.className = "arc-ctx-sep";
    menu.appendChild(sep);
  };

  if (savedHomeUrl && normalizeUrlForDedup(savedHomeUrl) !== normalizeUrlForDedup(realTab.url)) {
    addItem("↺ Reset to Saved Pinned URL", async () => {
      await chrome.tabs.update(tab.id, { url: savedHomeUrl, active: true });
      showBanner("Reset pinned tab to its saved URL.");
    });
  }
  addItem("📌 Save Current URL as Pinned Default", async () => {
    const prevHomeUrl = savedHomeUrl || pinnedBookmarkByTabId.get(tab.id) || "";
    await savePinnedHomeUrl(tab.id, realTab.url);
    pinnedBookmarkByTabId.set(tab.id, normalizeUrlForDedup(realTab.url));
    await chrome.runtime
      .sendMessage({
        type: "SYNC_PINNED_FAVORITE",
        action: prevHomeUrl ? "replace" : "upsert",
        oldUrl: prevHomeUrl,
        newUrl: realTab.url,
        url: realTab.url,
        title: realTab.title || realTab.url,
      })
      .catch(() => {});
    showBanner("Saved & synced pinned default URL.");
    await fetchAllData();
  });
  if (activeReal && activeTab.id !== tab.id && isArchivableUrl(activeReal.url)) {
    addItem("⇄ Replace with Active Tab", async () => {
      const prevUrl = realTab.url;
      const prevTitle = realTab.title || prevUrl;
      await chrome.tabs.update(tab.id, { url: activeReal.url, active: true });
      await savePinnedHomeUrl(tab.id, activeReal.url);
      await chrome.runtime
        .sendMessage({
          type: "SYNC_PINNED_FAVORITE",
          action: "replace",
          oldUrl: prevUrl,
          newUrl: activeReal.url,
          title: activeReal.title || activeReal.url,
        })
        .catch(() => {});
      pushUndoAction(
        "Replace pinned tab",
        async () => {
          await chrome.tabs.update(tab.id, { url: prevUrl }).catch(() => {});
          await savePinnedHomeUrl(tab.id, prevUrl);
          await chrome.runtime
            .sendMessage({
              type: "SYNC_PINNED_FAVORITE",
              action: "replace",
              oldUrl: activeReal.url,
              newUrl: prevUrl,
              title: prevTitle,
            })
            .catch(() => {});
        },
        async () => {
          await chrome.tabs.update(tab.id, { url: activeReal.url }).catch(() => {});
          await savePinnedHomeUrl(tab.id, activeReal.url);
          await chrome.runtime
            .sendMessage({
              type: "SYNC_PINNED_FAVORITE",
              action: "replace",
              oldUrl: prevUrl,
              newUrl: activeReal.url,
              title: activeReal.title || activeReal.url,
            })
            .catch(() => {});
        }
      );
      showBanner(`Replaced pinned tab with ${getDomain(activeReal.url)}.`);
    });
  }
  addSep();
  addItem("Copy URL", () => copyUrlToClipboard(realTab.url), { kbd: "⌘⇧C" });
  addItem("↗ Move to New Window", () => detachTabToNewWindow(tab.id));
  addItem("Duplicate Tab", async () => {
    await chrome.tabs.duplicate(tab.id);
    await fetchAllData();
  });
  addItem(isMuted ? "🔊 Unmute Tab" : "🔇 Mute Tab", async () => {
    await chrome.tabs.update(tab.id, { muted: !isMuted });
    await fetchAllData();
  });
  addSep();
  addItem("Unpin from Favorites", async () => {
    await chrome.tabs.update(tab.id, { pinned: false });
    pushUndoAction(
      `Unpin "${(realTab.title || getDomain(realTab.url)).slice(0, 24)}"`,
      async () => {
        await chrome.tabs.update(tab.id, { pinned: true }).catch(() => {});
      },
      async () => {
        await chrome.tabs.update(tab.id, { pinned: false }).catch(() => {});
      }
    );
    await fetchAllData();
  });
  addItem("Close Tab", () => closeTabImmediately(tab.id), { danger: true });

  document.body.appendChild(menu);
  const rect = menu.getBoundingClientRect();
  const left = Math.min(Math.max(6, clientX), Math.max(6, window.innerWidth - rect.width - 8));
  const top = Math.min(Math.max(6, clientY), Math.max(6, window.innerHeight - rect.height - 8));
  menu.style.left = `${left}px`;
  menu.style.top = `${top}px`;
  activeContextMenuEl = menu;
}

/**
 * Read cross-device synced Pinned Favorites stored under <RootFolder> / ★ Pinned Favorites.
 * Scans all matching root folders (both Account Bookmarks and Local Bookmarks) so an empty
 * local folder can never shadow synced account bookmarks.
 */
function getSyncedPinnedBookmarks() {
  const rootNeedle = (state.settings.rootFolderName || "").trim().toLowerCase();
  const pinnedNeedle = PINNED_BOOKMARK_FOLDER_NAME.trim().toLowerCase();
  const results = [];
  const seen = new Set();

  function walk(nodes) {
    for (const node of nodes || []) {
      if (!node.url && (node.title || "").trim().toLowerCase() === rootNeedle) {
        for (const child of node.children || []) {
          if (!child.url && (child.title || "").trim().toLowerCase() === pinnedNeedle) {
            for (const bm of child.children || []) {
              if (!bm.url) continue;
              const norm = normalizeUrlForDedup(unwrapTabUrl(bm.url));
              if (seen.has(norm)) continue;
              seen.add(norm);
              results.push(bm);
            }
          }
        }
      }
      if (node.children?.length) {
        walk(node.children);
      }
    }
  }

  walk(state.bookmarksTree);
  return results;
}

function showSyncedPinnedContextMenu(bm, clientX, clientY) {
  closeTabContextMenu();
  hideTabPreview();
  const menu = document.createElement("div");
  menu.className = "arc-context-menu";
  menu.setAttribute("role", "menu");

  const addItem = (label, onClick, { danger = false } = {}) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = `arc-ctx-item${danger ? " danger" : ""}`;
    const span = document.createElement("span");
    span.textContent = label;
    btn.appendChild(span);
    btn.addEventListener("click", async (e) => {
      e.stopPropagation();
      closeTabContextMenu();
      await onClick();
    });
    menu.appendChild(btn);
  };

  addItem("📌 Open Pinned Tab", async () => {
    await chrome.tabs.create({ url: bm.url, pinned: true, active: true });
    await fetchAllData();
  });
  addItem("Copy URL", () => copyUrlToClipboard(bm.url));
  const sep = document.createElement("div");
  sep.className = "arc-ctx-sep";
  menu.appendChild(sep);
  addItem(
    "Remove Synced Favorite",
    async () => {
      await chrome.runtime
        .sendMessage({ type: "SYNC_PINNED_FAVORITE", action: "remove", url: bm.url })
        .catch(() => {});
      pushUndoAction(
        `Remove favorite "${(bm.title || getDomain(bm.url)).slice(0, 24)}"`,
        async () => {
          await chrome.runtime
            .sendMessage({
              type: "SYNC_PINNED_FAVORITE",
              action: "upsert",
              url: bm.url,
              title: bm.title || bm.url,
            })
            .catch(() => {});
        },
        async () => {
          await chrome.runtime
            .sendMessage({ type: "SYNC_PINNED_FAVORITE", action: "remove", url: bm.url })
            .catch(() => {});
        }
      );
      await fetchAllData();
    },
    { danger: true }
  );

  document.body.appendChild(menu);
  const rect = menu.getBoundingClientRect();
  const left = Math.min(Math.max(6, clientX), Math.max(6, window.innerWidth - rect.width - 8));
  const top = Math.min(Math.max(6, clientY), Math.max(6, window.innerHeight - rect.height - 8));
  menu.style.left = `${left}px`;
  menu.style.top = `${top}px`;
  activeContextMenuEl = menu;
}

let pinnedBootstrapTriggered = false;
const pinnedBookmarkByTabId = new Map();

/**
 * Render draggable, rearrangeable Arc-style Pinned Favorites Dock.
 * Merges live Chrome pinned tabs + cross-device synced Pinned Favorites from Chrome Bookmarks.
 */
function renderPinnedDock() {
  const pinnedTabs = state.openTabs
    .filter((t) => t.pinned && matchesSearch(t.title, t.url))
    .sort((a, b) => (a.index ?? 0) - (b.index ?? 0));

  const allSyncedPinned = getSyncedPinnedBookmarks();
  if (!pinnedBootstrapTriggered && allSyncedPinned.length === 0 && state.openTabs.some((t) => t.pinned)) {
    pinnedBootstrapTriggered = true;
    chrome.runtime
      .sendMessage({ type: "SYNC_PINNED_FAVORITE", action: "bootstrap" })
      .catch(() => {});
  }

  // Prune closed tabs from pinnedBookmarkByTabId
  const openPinnedIdSet = new Set(state.openTabs.filter((t) => t.pinned).map((t) => t.id));
  for (const tid of pinnedBookmarkByTabId.keys()) {
    if (!openPinnedIdSet.has(tid)) pinnedBookmarkByTabId.delete(tid);
  }

  // Match live pinned tabs against synced bookmarks by:
  // 1) exact normalized URL, 2) tracked tabId -> original bookmark URL (survives redirects!),
  // 3) 1-to-1 hostname fallback (e.g. mail.google.com/#inbox -> mail.google.com/#inbox/msg123)
  const livePinnedNorms = new Set();
  const unmatchedLiveHostCounts = new Map();
  for (const t of state.openTabs) {
    if (!t.pinned) continue;
    const clean = unwrapTabUrl(t.url || t.pendingUrl || "");
    if (clean) {
      livePinnedNorms.add(normalizeUrlForDedup(clean));
      const host = safeParseUrl(clean)?.hostname || "";
      if (host) unmatchedLiveHostCounts.set(host, (unmatchedLiveHostCounts.get(host) || 0) + 1);
    }
    const origNorm = pinnedBookmarkByTabId.get(t.id);
    if (origNorm) livePinnedNorms.add(origNorm);
  }

  // First pass: consume host counts for exact/tracked matches
  const seenSyncedNorms = new Set();
  const remainingAfterExact = [];
  for (const bm of allSyncedPinned) {
    const clean = unwrapTabUrl(bm.url || "");
    if (!clean) continue;
    const norm = normalizeUrlForDedup(clean);
    if (seenSyncedNorms.has(norm)) continue;
    seenSyncedNorms.add(norm);
    if (livePinnedNorms.has(norm)) {
      const host = safeParseUrl(clean)?.hostname || "";
      if (host && (unmatchedLiveHostCounts.get(host) || 0) > 0) {
        unmatchedLiveHostCounts.set(host, unmatchedLiveHostCounts.get(host) - 1);
      }
      continue;
    }
    remainingAfterExact.push({ bm, clean });
  }

  // Second pass: 1-to-1 hostname match for redirected live pinned tabs
  const syncedOnlyPinned = [];
  for (const { bm, clean } of remainingAfterExact) {
    const host = safeParseUrl(clean)?.hostname || "";
    if (host && (unmatchedLiveHostCounts.get(host) || 0) > 0) {
      unmatchedLiveHostCounts.set(host, unmatchedLiveHostCounts.get(host) - 1);
      continue;
    }
    if (matchesSearch(bm.title, clean)) {
      syncedOnlyPinned.push(bm);
    }
  }

  // Build one unified canonical order combining savedOrder + synced bookmark folder order
  // so opening a synced tile, closing a live pinned tab, or navigating/redirecting inside
  // a pinned tab NEVER shifts its position in the dock!
  const savedOrder = Array.isArray(state.settings.pinnedTabOrder) ? state.settings.pinnedTabOrder : [];
  const effectiveOrder = [];
  const seenOrder = new Set();
  for (const u of savedOrder) {
    if (u && !seenOrder.has(u)) {
      seenOrder.add(u);
      effectiveOrder.push(u);
    }
  }
  for (const bm of allSyncedPinned) {
    const clean = unwrapTabUrl(bm.url || "");
    const norm = clean ? normalizeUrlForDedup(clean) : "";
    if (norm && !seenOrder.has(norm)) {
      seenOrder.add(norm);
      effectiveOrder.push(norm);
    }
  }
  const orderIndex = new Map(effectiveOrder.map((u, idx) => [u, idx]));
  const claimedOrderSlots = new Set();
  const hostToOrderSlots = new Map();
  effectiveOrder.forEach((u, idx) => {
    const h = safeParseUrl(u)?.hostname || "";
    if (!h) return;
    if (!hostToOrderSlots.has(h)) hostToOrderSlots.set(h, []);
    hostToOrderSlots.get(h).push({ norm: u, idx });
  });

  const rawDockItems = [
    ...pinnedTabs.map((tab) => {
      const cleanUrl = unwrapTabUrl(tab.url || tab.pendingUrl || "");
      const currentNorm = normalizeUrlForDedup(cleanUrl) || String(tab.id);
      const trackedNorm = pinnedBookmarkByTabId.get(tab.id) || "";
      let canonicalNorm = currentNorm;
      let orderPos = null;
      if (orderIndex.has(currentNorm)) {
        orderPos = orderIndex.get(currentNorm);
        claimedOrderSlots.add(orderPos);
        pinnedBookmarkByTabId.set(tab.id, currentNorm);
      } else if (trackedNorm && orderIndex.has(trackedNorm)) {
        canonicalNorm = trackedNorm;
        orderPos = orderIndex.get(trackedNorm);
        claimedOrderSlots.add(orderPos);
      }
      return {
        kind: "live",
        tab,
        cleanUrl,
        norm: canonicalNorm,
        orderPos,
        fallbackIdx: tab.index ?? 0,
      };
    }),
    ...syncedOnlyPinned.map((bm, i) => {
      const cleanUrl = unwrapTabUrl(bm.url || "");
      const norm = normalizeUrlForDedup(cleanUrl) || bm.id;
      let orderPos = null;
      if (orderIndex.has(norm)) {
        orderPos = orderIndex.get(norm);
        claimedOrderSlots.add(orderPos);
      }
      return {
        kind: "synced",
        bm,
        cleanUrl,
        norm,
        orderPos,
        fallbackIdx: 1000 + i,
      };
    }),
  ];

  // Second pass: match navigated/redirected live pinned tabs to their unclaimed hostname slot in savedOrder
  for (const item of rawDockItems) {
    if (item.orderPos !== null) continue;
    const h = safeParseUrl(item.cleanUrl)?.hostname || "";
    const slots = h ? hostToOrderSlots.get(h) : null;
    if (!slots) continue;
    const match = slots.find((s) => !claimedOrderSlots.has(s.idx));
    if (match) {
      item.orderPos = match.idx;
      item.norm = match.norm;
      claimedOrderSlots.add(match.idx);
      if (item.kind === "live" && item.tab?.id !== undefined) {
        pinnedBookmarkByTabId.set(item.tab.id, match.norm);
      }
    }
  }

  const dockItems = rawDockItems;
  if (orderIndex.size > 0) {
    dockItems.sort((a, b) => {
      const ia = a.orderPos !== null ? a.orderPos : 10000 + a.fallbackIdx;
      const ib = b.orderPos !== null ? b.orderPos : 10000 + b.fallbackIdx;
      return ia - ib;
    });
  }

  const totalCount = dockItems.length;
  const showDock =
    totalCount > 0 &&
    (isRailLayout()
      ? state.railView === "feed"
      : state.activeFilter === "all" || state.activeFilter === "open");

  els.pinnedSection.classList.toggle("hidden", !showDock);
  if (!showDock) return;

  els.pinnedCount.textContent = String(totalCount);
  els.pinnedGrid.innerHTML = "";

  const currentDockOrder = dockItems.map((it) => it.norm);

  const handlePinnedTileReorderDrop = async (e, targetItem, tile) => {
    e.preventDefault();
    e.stopPropagation();
    state.dragHandledInside = true;
    tile.classList.remove("drag-over");
    els.pinnedGrid.classList.remove("drop-zone-active");

    const sourceNorm = (e.dataTransfer.getData("text/x-pinned-norm") || state.dragPinnedNorm || "").trim();
    const draggedId = Number(e.dataTransfer.getData("text/plain")) || state.dragTabId;

    // Case 1: Reordering an existing pinned tile (live or synced-only) onto another pinned tile
    if (sourceNorm && sourceNorm !== targetItem.norm) {
      const sourceItem = dockItems.find((it) => it.norm === sourceNorm);
      const nextOrder = currentDockOrder.includes(sourceNorm)
        ? reorderPinnedList(currentDockOrder, sourceNorm, targetItem.norm)
        : [...currentDockOrder, sourceNorm];

      // If both are live tabs, also reorder in Chrome's live tab strip
      if (sourceItem?.kind === "live" && targetItem.kind === "live" && chrome.tabs?.move) {
        const targetIndex = targetItem.tab.index ?? 0;
        await chrome.tabs
          .move(sourceItem.tab.id, { windowId: targetItem.tab.windowId, index: targetIndex })
          .catch(() => {});
      }

      state.settings.pinnedTabOrder = nextOrder;
      renderPinnedDock();
      await saveSettings({ pinnedTabOrder: nextOrder });
      await chrome.runtime
        .sendMessage({
          type: "SYNC_PINNED_FAVORITE",
          action: "reorder",
          orderedUrls: nextOrder,
        })
        .catch(() => {});
      await fetchAllData();
      return;
    }

    // Case 2: Dropping an unpinned open tab or folder bookmark onto a pinned tile -> pin it & place it here!
    if (draggedId && (targetItem.kind !== "live" || draggedId !== targetItem.tab.id)) {
      const draggedTab = state.openTabs.find((t) => t.id === draggedId);
      if (draggedTab) {
        if (!draggedTab.pinned) {
          await chrome.tabs.update(draggedId, { pinned: true });
        }
        if (targetItem.kind === "live" && chrome.tabs?.move) {
          await chrome.tabs
            .move(draggedId, { windowId: targetItem.tab.windowId, index: targetItem.tab.index ?? 0 })
            .catch(() => {});
        }
        const draggedNorm = normalizeUrlForDedup(unwrapTabUrl(draggedTab.url || "")) || String(draggedId);
        const nextOrder = reorderPinnedList(
          currentDockOrder.includes(draggedNorm) ? currentDockOrder : [...currentDockOrder, draggedNorm],
          draggedNorm,
          targetItem.norm
        );
        state.settings.pinnedTabOrder = nextOrder;
        await saveSettings({ pinnedTabOrder: nextOrder });
        await chrome.runtime
          .sendMessage({ type: "SYNC_PINNED_FAVORITE", action: "reorder", orderedUrls: nextOrder })
          .catch(() => {});
        await fetchAllData();
        return;
      }
    }

    if (state.dragBookmark) {
      await pinDroppedItem(e);
    }
  };

  for (const item of dockItems) {
    if (item.kind === "live") {
      const tab = item.tab;
      const tile = document.createElement("button");
      tile.type = "button";
      tile.draggable = true;
      tile.dataset.tabId = String(tab.id);
      tile.dataset.tabIndex = String(tab.index ?? 0);
      tile.className = `pinned-tile${tab.active ? " active-tab" : ""}`;
      tile.title = `${tab.title || "Pinned tab"}\n${getDomain(tab.url)} — Drag to reorder · Right-click for options`;

      tile.appendChild(createFaviconEl(tab.favIconUrl, tab.url));
      if (tab.audible) {
        const dot = document.createElement("span");
        dot.className = "audio-dot";
        tile.appendChild(dot);
      }

      tile.addEventListener("click", async () => {
        await chrome.tabs.update(tab.id, { active: true });
        if (tab.windowId !== undefined) {
          await chrome.windows.update(tab.windowId, { focused: true });
        }
      });

      tile.addEventListener("contextmenu", (e) => {
        e.preventDefault();
        e.stopPropagation();
        showPinnedContextMenu(tab, e.clientX, e.clientY);
      });

      tile.addEventListener("mouseenter", () => scheduleTabPreview(tab, tile));
      tile.addEventListener("mouseleave", hideTabPreview);
      tile.addEventListener("mousedown", hideTabPreview);

      tile.addEventListener("dragstart", (e) => {
        hideTabPreview();
        state.dragTabId = tab.id;
        state.dragPinnedNorm = item.norm;
        state.dragHandledInside = false;
        tile.classList.add("dragging");
        e.dataTransfer.effectAllowed = "move";
        e.dataTransfer.setData("text/x-pinned-norm", item.norm);
        e.dataTransfer.setData("text/plain", String(tab.id));
      });

      tile.addEventListener("dragend", async (e) => {
        const handled = Boolean(state.dragHandledInside);
        state.dragTabId = null;
        state.dragPinnedNorm = null;
        state.dragHandledInside = false;
        tile.classList.remove("dragging");
        els.pinnedGrid.classList.remove("drop-zone-active");
        els.pinnedGrid.querySelectorAll(".drag-over").forEach((el) => el.classList.remove("drag-over"));

        if (
          shouldDetachTabToNewWindow({
            clientX: e.clientX,
            clientY: e.clientY,
            viewportWidth: window.innerWidth,
            viewportHeight: window.innerHeight,
            dropEffect: e.dataTransfer?.dropEffect,
            handledInside: handled,
          })
        ) {
          await detachTabToNewWindow(tab.id);
        }
      });

      tile.addEventListener("dragover", (e) => {
        e.preventDefault();
        if (state.dragPinnedNorm === item.norm || state.dragTabId === tab.id) return;
        e.dataTransfer.dropEffect = "move";
        tile.classList.add("drag-over");
      });
      tile.addEventListener("dragleave", () => tile.classList.remove("drag-over"));
      tile.addEventListener("drop", (e) => handlePinnedTileReorderDrop(e, item, tile));

      els.pinnedGrid.appendChild(tile);
    } else {
      const bm = item.bm;
      const tile = document.createElement("button");
      tile.type = "button";
      tile.draggable = true;
      tile.className = "pinned-tile synced-only";
      tile.title = `${bm.title || getDomain(bm.url)}\n${getDomain(bm.url)} — Synced favorite · Drag to reorder · Click to open pinned`;
      tile.appendChild(createFaviconEl("", bm.url));

      tile.addEventListener("click", async () => {
        if (tile.disabled) return;
        tile.disabled = true;
        const bmNorm = item.norm || normalizeUrlForDedup(unwrapTabUrl(bm.url || ""));
        if (!savedOrder.includes(bmNorm)) {
          state.settings.pinnedTabOrder = currentDockOrder.slice();
          saveSettings({ pinnedTabOrder: state.settings.pinnedTabOrder }).catch(() => {});
        }
        const created = await chrome.tabs.create({ url: bm.url, pinned: true, active: true }).catch(() => null);
        if (created?.id !== undefined && bmNorm) {
          pinnedBookmarkByTabId.set(created.id, bmNorm);
        }
        await fetchAllData();
      });

      tile.addEventListener("contextmenu", (e) => {
        e.preventDefault();
        e.stopPropagation();
        showSyncedPinnedContextMenu(bm, e.clientX, e.clientY);
      });

      tile.addEventListener("dragstart", (e) => {
        hideTabPreview();
        state.dragPinnedNorm = item.norm;
        state.dragHandledInside = true;
        tile.classList.add("dragging");
        e.dataTransfer.effectAllowed = "move";
        e.dataTransfer.setData("text/x-pinned-norm", item.norm);
        e.dataTransfer.setData("text/plain", bm.url);
      });

      tile.addEventListener("dragend", () => {
        state.dragPinnedNorm = null;
        state.dragHandledInside = false;
        tile.classList.remove("dragging");
        els.pinnedGrid.classList.remove("drop-zone-active");
        els.pinnedGrid.querySelectorAll(".drag-over").forEach((el) => el.classList.remove("drag-over"));
      });

      tile.addEventListener("dragover", (e) => {
        e.preventDefault();
        if (state.dragPinnedNorm === item.norm) return;
        e.dataTransfer.dropEffect = "move";
        tile.classList.add("drag-over");
      });
      tile.addEventListener("dragleave", () => tile.classList.remove("drag-over"));
      tile.addEventListener("drop", (e) => handlePinnedTileReorderDrop(e, item, tile));

      els.pinnedGrid.appendChild(tile);
    }
  }
}

// --- Pinned To-Do Thin-Tab Section (Synced via <RootFolder> / ✓ To-Do, Max 4 + View More) ---
const TODO_VISIBLE_LIMIT = 4;

function getSyncedTodoBookmarks() {
  const rootFolder = findFolderByName(state.bookmarksTree, state.settings.rootFolderName);
  if (!rootFolder?.children?.length) return [];
  const needle = TODO_BOOKMARK_FOLDER_NAME.trim().toLowerCase();
  const todoFolder = rootFolder.children.find(
    (c) => !c.url && (c.title || "").trim().toLowerCase() === needle
  );
  if (!todoFolder?.children?.length) return [];
  return todoFolder.children.filter((c) => Boolean(c.url));
}

async function addTabToTodo(rawUrl, rawTitle = "") {
  const cleanUrl = unwrapTabUrl(rawUrl || "");
  if (!isArchivableUrl(cleanUrl)) {
    showBanner("Only web pages can be added to To-Do.", { isError: true });
    return;
  }
  const cleanTitle = rawTitle || getDomain(cleanUrl) || cleanUrl;
  const res = await chrome.runtime
    .sendMessage({
      type: "SYNC_TODO_TAB",
      action: "add",
      url: cleanUrl,
      title: cleanTitle,
    })
    .catch(() => null);
  if (res?.ok) {
    pushUndoAction(
      `Add "${cleanTitle.slice(0, 24)}" to To-Do`,
      async () => {
        await chrome.runtime
          .sendMessage({ type: "SYNC_TODO_TAB", action: "remove", url: cleanUrl })
          .catch(() => {});
      },
      async () => {
        await chrome.runtime
          .sendMessage({ type: "SYNC_TODO_TAB", action: "add", url: cleanUrl, title: cleanTitle })
          .catch(() => {});
      }
    );
    showBanner(res.existing ? "Already in To-Do." : `Added to To-Do: ${cleanTitle.slice(0, 36)}`);
    await fetchAllData();
  }
}

async function removeTodoItem(bm) {
  await chrome.runtime
    .sendMessage({
      type: "SYNC_TODO_TAB",
      action: "remove",
      bookmarkId: bm.id,
      url: bm.url,
    })
    .catch(() => {});
  pushUndoAction(
    `Complete To-Do "${(bm.title || getDomain(bm.url)).slice(0, 24)}"`,
    async () => {
      await chrome.runtime
        .sendMessage({
          type: "SYNC_TODO_TAB",
          action: "add",
          url: bm.url,
          title: bm.title || bm.url,
        })
        .catch(() => {});
    },
    async () => {
      await chrome.runtime
        .sendMessage({ type: "SYNC_TODO_TAB", action: "remove", url: bm.url })
        .catch(() => {});
    }
  );
  await fetchAllData();
}

function startRenameTodoInline(bm, titleEl) {
  if (!bm?.id || !titleEl?.isConnected) return;
  const parent = titleEl.parentElement;
  if (!parent || parent.querySelector(".folder-inline-input")) return;

  const input = document.createElement("input");
  input.type = "text";
  input.className = "folder-inline-input";
  input.value = bm.title || getDomain(bm.url) || "";

  let done = false;
  const restore = () => {
    if (done) return;
    done = true;
    input.replaceWith(titleEl);
  };

  const commit = async () => {
    if (done) return;
    const nextTitle = input.value.trim().slice(0, 140);
    const oldTitle = bm.title || "";
    if (!nextTitle || nextTitle === oldTitle) {
      restore();
      return;
    }
    done = true;
    try {
      await chrome.runtime.sendMessage({
        type: "SYNC_TODO_TAB",
        action: "rename",
        bookmarkId: bm.id,
        title: nextTitle,
      });
      pushUndoAction(
        `Rename To-Do "${oldTitle.slice(0, 20)}" → "${nextTitle.slice(0, 20)}"`,
        async () => {
          await chrome.runtime.sendMessage({
            type: "SYNC_TODO_TAB",
            action: "rename",
            bookmarkId: bm.id,
            title: oldTitle,
          });
        },
        async () => {
          await chrome.runtime.sendMessage({
            type: "SYNC_TODO_TAB",
            action: "rename",
            bookmarkId: bm.id,
            title: nextTitle,
          });
        }
      );
      showBanner(`Renamed To-Do to "${nextTitle.slice(0, 32)}".`);
      await fetchAllData();
    } catch (err) {
      input.replaceWith(titleEl);
      showBanner(err?.message || "Could not rename To-Do.", { isError: true });
    }
  };

  input.addEventListener("click", (e) => e.stopPropagation());
  input.addEventListener("dblclick", (e) => e.stopPropagation());
  input.addEventListener("keydown", (e) => {
    e.stopPropagation();
    if (e.key === "Enter") {
      e.preventDefault();
      commit();
    } else if (e.key === "Escape") {
      e.preventDefault();
      restore();
    }
  });
  input.addEventListener("blur", commit);

  titleEl.replaceWith(input);
  input.focus();
  input.select();
}

function renderTodoSection() {
  if (!els.todoSection || !els.todoList) return;
  const show = isRailLayout()
    ? state.railView === "feed" || state.railView === "todos"
    : state.activeFilter === "all" || state.activeFilter === "open";
  els.todoSection.classList.toggle("hidden", !show);
  if (!show) return;

  const allTodos = getSyncedTodoBookmarks();
  const hasSearch = Boolean(state.searchQuery.trim());
  const filtered = allTodos.filter((bm) => matchesSearch(bm.title, bm.url));
  els.todoCount.textContent = String(filtered.length);
  els.todoList.innerHTML = "";

  if (filtered.length === 0) {
    const empty = document.createElement("div");
    empty.className = "todo-empty-drop";
    empty.textContent = hasSearch
      ? "No To-Do tabs match your search."
      : "Drag any tab here for important to-dos";
    els.todoList.appendChild(empty);
    return;
  }

  // Index currently open tabs by normalized URL so live To-Do items show an active indicator
  const openByNorm = new Map();
  for (const t of state.openTabs) {
    const real = unwrapTab(t);
    if (real.url) openByNorm.set(normalizeUrlForDedup(real.url), t);
  }

  const fullTodoPage = isRailLayout() && state.railView === "todos";
  const expanded = Boolean(state.todoExpanded) || hasSearch || fullTodoPage;
  const visible = expanded ? filtered : filtered.slice(0, TODO_VISIBLE_LIMIT);

  for (const bm of visible) {
    const norm = normalizeUrlForDedup(unwrapTabUrl(bm.url || ""));
    const liveTab = openByNorm.get(norm) || null;

    const row = document.createElement("div");
    row.className = `item-row todo-row${liveTab?.active ? " active-tab" : ""}`;
    row.draggable = true;
    row.dataset.todoBookmarkId = bm.id;
    row.title = `${bm.title || getDomain(bm.url)}\n${bm.url} — Click to open · Double-click to rename · Drag to reorder`;

    const content = document.createElement("div");
    content.className = "item-content";

    const titleEl = document.createElement("div");
    titleEl.className = "item-title";
    titleEl.textContent = bm.title || getDomain(bm.url) || "Untitled";

    const metaLine = document.createElement("div");
    metaLine.className = "item-meta-line";

    const domainEl = document.createElement("span");
    domainEl.className = "item-domain";
    domainEl.textContent = getDomain(bm.url) || bm.url || "";

    const actions = document.createElement("div");
    actions.className = "row-actions";

    const doneBtn = document.createElement("button");
    doneBtn.className = "row-btn";
    doneBtn.type = "button";
    doneBtn.textContent = "✓";
    doneBtn.title = "Mark done (remove from To-Do)";
    doneBtn.addEventListener("click", async (e) => {
      e.stopPropagation();
      await removeTodoItem(bm);
    });
    actions.appendChild(doneBtn);

    metaLine.append(domainEl, actions);
    content.append(titleEl, metaLine);

    row.append(createFaviconEl(liveTab?.favIconUrl || "", bm.url), content);
    if (liveTab) {
      const liveDot = document.createElement("span");
      liveDot.className = "todo-live-dot";
      liveDot.title = "Currently open";
      row.appendChild(liveDot);
    }

    let todoClickTimer = null;
    row.addEventListener("click", () => {
      if (row.querySelector(".folder-inline-input")) return;
      clearTimeout(todoClickTimer);
      todoClickTimer = setTimeout(() => {
        if (liveTab) {
          chrome.tabs.update(liveTab.id, { active: true });
          if (liveTab.windowId !== undefined) {
            chrome.windows.update(liveTab.windowId, { focused: true });
          }
        } else {
          openOrFocusUrl(bm.url);
        }
      }, 170);
    });

    row.addEventListener("dblclick", (e) => {
      e.preventDefault();
      e.stopPropagation();
      clearTimeout(todoClickTimer);
      startRenameTodoInline(bm, titleEl);
    });

    row.addEventListener("contextmenu", (e) => {
      e.preventDefault();
      e.stopPropagation();
      closeTabContextMenu();
      const menu = document.createElement("div");
      menu.className = "arc-context-menu";
      menu.setAttribute("role", "menu");
      const addItem = (label, onClick, { danger = false } = {}) => {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = `arc-ctx-item${danger ? " danger" : ""}`;
        btn.textContent = label;
        btn.addEventListener("click", async (ev) => {
          ev.stopPropagation();
          closeTabContextMenu();
          await onClick();
        });
        menu.appendChild(btn);
      };
      addItem("✏️ Rename To-Do", () => startRenameTodoInline(bm, titleEl));
      addItem("↗ Open in New Window", () => openUrlInNewWindow(bm.url));
      addItem("Copy URL", () => copyUrlToClipboard(bm.url));
      const sep = document.createElement("div");
      sep.className = "arc-ctx-sep";
      menu.appendChild(sep);
      addItem("✓ Complete To-Do", () => removeTodoItem(bm), { danger: true });
      document.body.appendChild(menu);
      const rect = menu.getBoundingClientRect();
      menu.style.left = `${Math.min(Math.max(6, e.clientX), Math.max(6, window.innerWidth - rect.width - 8))}px`;
      menu.style.top = `${Math.min(Math.max(6, e.clientY), Math.max(6, window.innerHeight - rect.height - 8))}px`;
      activeContextMenuEl = menu;
    });

    // Drag to reorder inside To-Do
    row.addEventListener("dragstart", (e) => {
      state.dragTodoBookmarkId = bm.id;
      state.dragHandledInside = true;
      row.classList.add("dragging");
      e.dataTransfer.effectAllowed = "move";
      e.dataTransfer.setData("text/x-todo-id", bm.id);
    });
    row.addEventListener("dragend", () => {
      state.dragTodoBookmarkId = null;
      row.classList.remove("dragging");
      els.todoList.querySelectorAll(".drag-over-row").forEach((el) => el.classList.remove("drag-over-row"));
    });
    row.addEventListener("dragover", (e) => {
      if (!state.dragTodoBookmarkId || state.dragTodoBookmarkId === bm.id) return;
      e.preventDefault();
      row.classList.add("drag-over-row");
    });
    row.addEventListener("dragleave", () => row.classList.remove("drag-over-row"));
    row.addEventListener("drop", async (e) => {
      const srcTodoId = e.dataTransfer.getData("text/x-todo-id") || state.dragTodoBookmarkId;
      if (!srcTodoId || srcTodoId === bm.id) return;
      e.preventDefault();
      e.stopPropagation();
      row.classList.remove("drag-over-row");
      await chrome.runtime
        .sendMessage({
          type: "SYNC_TODO_TAB",
          action: "reorder",
          sourceId: srcTodoId,
          targetId: bm.id,
        })
        .catch(() => {});
      await fetchAllData();
    });

    els.todoList.appendChild(row);
  }

  // Max 4 items cap with "View N more" / "Show less" toggle
  if (!hasSearch && filtered.length > TODO_VISIBLE_LIMIT) {
    const moreBtn = document.createElement("button");
    moreBtn.type = "button";
    moreBtn.className = "todo-view-more-btn";
    const hiddenCount = filtered.length - TODO_VISIBLE_LIMIT;
    moreBtn.textContent = state.todoExpanded ? "Show less" : `View ${hiddenCount} more`;
    moreBtn.addEventListener("click", () => {
      state.todoExpanded = !state.todoExpanded;
      renderTodoSection();
    });
    els.todoList.appendChild(moreBtn);
  }
}

// Drag & drop any open tab (or bookmark) onto the To-Do section
if (els.todoSection) {
  els.todoSection.addEventListener("dragover", (e) => {
    if (state.dragTodoBookmarkId) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = "move";
    els.todoSection.classList.add("drag-over");
  });
  els.todoSection.addEventListener("dragleave", (e) => {
    if (!els.todoSection.contains(e.relatedTarget)) {
      els.todoSection.classList.remove("drag-over");
    }
  });
  els.todoSection.addEventListener("drop", async (e) => {
    if (state.dragTodoBookmarkId) return;
    e.preventDefault();
    e.stopPropagation();
    state.dragHandledInside = true;
    els.todoSection.classList.remove("drag-over");
    hidePinnedDropSlot();

    const rawText = (e.dataTransfer.getData("text/plain") || "").trim();
    const draggedId = Number(rawText) || state.dragTabId;
    if (draggedId) {
      const draggedTab = state.openTabs.find((t) => t.id === draggedId);
      if (draggedTab) {
        const real = unwrapTab(draggedTab);
        await addTabToTodo(real.url, real.title || real.url);
        return;
      }
    }

    const droppedUrl = (e.dataTransfer.getData("text/uri-list") || rawText || "").trim();
    if (/^https?:\/\//i.test(droppedUrl)) {
      await addTabToTodo(droppedUrl, getDomain(droppedUrl) || droppedUrl);
    }
  });
}

els.todoAddActiveBtn?.addEventListener("click", async () => {
  const activeTab = state.openTabs.find((t) => t.active);
  if (!activeTab) return;
  const real = unwrapTab(activeTab);
  await addTabToTodo(real.url, real.title || real.url);
});

async function pinDroppedItem(e) {
  const rawText = (e.dataTransfer?.getData("text/plain") || "").trim();
  const draggedId = Number(rawText) || state.dragTabId;
  if (draggedId) {
    const draggedTab = state.openTabs.find((t) => t.id === draggedId);
    if (draggedTab && !draggedTab.pinned) {
      await chrome.tabs.update(draggedId, { pinned: true });
      await fetchAllData();
      return true;
    }
    if (draggedTab?.pinned) return true;
  }

  const droppedUrl = (
    state.dragBookmark?.url ||
    e.dataTransfer?.getData("text/uri-list") ||
    rawText ||
    ""
  ).trim();
  const droppedTitle = state.dragBookmark?.title || getDomain(droppedUrl) || droppedUrl;
  if (/^https?:\/\//i.test(droppedUrl)) {
    const cleanUrl = unwrapTabUrl(droppedUrl);
    await chrome.runtime
      .sendMessage({
        type: "SYNC_PINNED_FAVORITE",
        action: "upsert",
        url: cleanUrl,
        title: droppedTitle,
      })
      .catch(() => {});
    const existing = state.openTabs.find(
      (t) => t.url && normalizeUrlForDedup(unwrapTabUrl(t.url)) === normalizeUrlForDedup(cleanUrl)
    );
    if (existing) {
      await chrome.tabs.update(existing.id, { pinned: true });
    } else {
      await chrome.tabs.create({ url: cleanUrl, pinned: true, active: false });
    }
    showBanner(`Pinned ${getDomain(cleanUrl) || droppedTitle} to Favorites.`);
    await fetchAllData();
    return true;
  }
  return false;
}

// Show an empty dashed "+ Pin" slot inside #pinned-grid while dragging an unpinned tab or bookmark
// (automatically opens a new row when the current 5-column row is full!)
function showPinnedDropSlot() {
  if (!els.pinnedGrid || !els.pinnedSection) return;
  els.pinnedSection.classList.remove("hidden");
  if (els.pinnedGrid.querySelector(".pinned-drop-slot")) return;
  const slot = document.createElement("div");
  slot.className = "pinned-drop-slot";
  slot.textContent = "+";
  slot.title = "Drop here to pin tab";
  slot.addEventListener("dragover", (e) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = "move";
    slot.classList.add("drag-over");
  });
  slot.addEventListener("dragleave", () => slot.classList.remove("drag-over"));
  slot.addEventListener("drop", async (e) => {
    e.preventDefault();
    e.stopPropagation();
    state.dragHandledInside = true;
    hidePinnedDropSlot();
    await pinDroppedItem(e);
  });
  els.pinnedGrid.appendChild(slot);
}

function hidePinnedDropSlot() {
  if (!els.pinnedGrid) return;
  els.pinnedGrid.querySelectorAll(".pinned-drop-slot").forEach((el) => el.remove());
  els.pinnedGrid.classList.remove("drop-zone-active");
  const hasPinned = state.openTabs.some((t) => t.pinned) || getSyncedPinnedBookmarks().length > 0;
  if (!hasPinned) {
    els.pinnedSection?.classList.add("hidden");
  }
}

// Allow dropping an unpinned open tab or folder bookmark onto the Pinned section or grid itself
els.pinnedSection.addEventListener("dragover", (e) => {
  if (state.dragPinnedNorm || state.dragTodoBookmarkId) return;
  if (!state.dragTabId && !state.dragBookmark) return;
  e.preventDefault();
  e.dataTransfer.dropEffect = "move";
  els.pinnedGrid.classList.add("drop-zone-active");
});
els.pinnedSection.addEventListener("drop", async (e) => {
  if (state.dragPinnedNorm || state.dragTodoBookmarkId) return;
  if (!state.dragTabId && !state.dragBookmark) return;
  e.preventDefault();
  e.stopPropagation();
  state.dragHandledInside = true;
  hidePinnedDropSlot();
  await pinDroppedItem(e);
});

// Allow dropping an unpinned open tab or bookmark onto the Pinned container itself
els.pinnedGrid.addEventListener("dragover", (e) => {
  if (state.dragPinnedNorm || state.dragTodoBookmarkId) return;
  if (!state.dragTabId && !state.dragBookmark) return;
  e.preventDefault();
  e.dataTransfer.dropEffect = "move";
  els.pinnedGrid.classList.add("drop-zone-active");
});

// Smooth edge auto-scroll inside #scroll-area while dragging tabs up or down
(() => {
  const scrollArea = document.getElementById("scroll-area");
  if (!scrollArea) return;
  const EDGE_ZONE_PX = 58;
  const MAX_SPEED_PX = 16;
  let scrollSpeed = 0;
  let rafId = null;

  function step() {
    if (scrollSpeed !== 0) {
      scrollArea.scrollTop += scrollSpeed;
      rafId = requestAnimationFrame(step);
    } else {
      rafId = null;
    }
  }

  function stopAutoScroll() {
    scrollSpeed = 0;
    if (rafId !== null) {
      cancelAnimationFrame(rafId);
      rafId = null;
    }
  }

  document.addEventListener("dragover", (e) => {
    if (!state.dragTabId && !state.dragBookmark) {
      stopAutoScroll();
      return;
    }
    const rect = scrollArea.getBoundingClientRect();
    const y = e.clientY;
    if (y < rect.top + EDGE_ZONE_PX && y >= rect.top - 40) {
      const ratio = Math.min(1, Math.max(0.15, (rect.top + EDGE_ZONE_PX - y) / EDGE_ZONE_PX));
      scrollSpeed = -Math.round(ratio * MAX_SPEED_PX);
    } else if (y > rect.bottom - EDGE_ZONE_PX && y <= rect.bottom + 40) {
      const ratio = Math.min(1, Math.max(0.15, (y - (rect.bottom - EDGE_ZONE_PX)) / EDGE_ZONE_PX));
      scrollSpeed = Math.round(ratio * MAX_SPEED_PX);
    } else {
      scrollSpeed = 0;
    }
    if (scrollSpeed !== 0 && rafId === null) {
      rafId = requestAnimationFrame(step);
    }
  });

  document.addEventListener("dragend", stopAutoScroll);
  document.addEventListener("drop", stopAutoScroll);
  window.addEventListener("blur", stopAutoScroll);
})();
els.pinnedGrid.addEventListener("dragleave", (e) => {
  if (!els.pinnedGrid.contains(e.relatedTarget)) {
    els.pinnedGrid.classList.remove("drop-zone-active");
  }
});
els.pinnedGrid.addEventListener("drop", async (e) => {
  if (state.dragPinnedNorm || state.dragTodoBookmarkId) return;
  if (!state.dragTabId && !state.dragBookmark) return;
  e.preventDefault();
  e.stopPropagation();
  state.dragHandledInside = true;
  hidePinnedDropSlot();
  await pinDroppedItem(e);
});

async function ensureRootBookmarkFolder(rootName) {
  const existing = findFolderByName(state.bookmarksTree, rootName);
  if (existing) return existing;
  const tree = await chrome.bookmarks.getTree();
  const root = tree[0];
  const otherBookmarks =
    root?.children?.find((c) => c.id === "2") ||
    root?.children?.[root.children.length - 1] ||
    root;
  return chrome.bookmarks.create({
    parentId: otherBookmarks.id,
    title: rootName,
  });
}

function startNewFolderInline(rootName, container, sectionEl, { tabsToSave = [] } = {}) {
  if (!container) return;
  const existingDraft = container.querySelector(".new-folder-draft");
  if (existingDraft) {
    existingDraft.remove();
  }
  if (sectionEl?.classList.contains("collapsed")) {
    sectionEl.classList.remove("collapsed");
    const btn = sectionEl.querySelector(".arc-collapse-btn");
    if (btn) btn.setAttribute("aria-expanded", "true");
  }
  sectionEl?.classList.remove("hidden");

  const row = document.createElement("div");
  row.className = "new-folder-draft";

  const dot = document.createElement("span");
  dot.className = "folder-dot";
  dot.style.background = "#38bdf8";
  dot.style.color = "#38bdf8";

  const input = document.createElement("input");
  input.type = "text";
  input.className = "folder-inline-input";
  input.placeholder =
    tabsToSave.length > 0
      ? `Folder name for ${tabsToSave.length} tab(s)… (Enter)`
      : "New folder name… (Enter to save)";

  let done = false;
  const cleanup = () => {
    if (done) return;
    done = true;
    row.remove();
  };

  const commit = async () => {
    if (done) return;
    const title = input.value.trim();
    if (!title) {
      cleanup();
      return;
    }
    done = true;
    try {
      const rootFolder = await ensureRootBookmarkFolder(rootName);
      const created = await chrome.bookmarks.create({
        parentId: rootFolder.id,
        index: 0,
        title,
      });
      const activeSpaceId = getActiveSpace().id;
      if (activeSpaceId !== "all") {
        const nextMap = { ...(state.settings.spaceFolderMap || {}), [title]: activeSpaceId };
        state.settings.spaceFolderMap = nextMap;
        await saveSettings({ spaceFolderMap: nextMap });
      }
      let savedCount = 0;
      const savedEntries = [];
      let groupedTabIds = [];
      let createdGroupId = null;

      if (tabsToSave.length > 0) {
        // 1. Group live open tabs into a real Chrome Tab Group (collapsible folder right in Today!)
        const groupableIds = tabsToSave
          .filter((t) => t?.id !== undefined && !t.pinned)
          .map((t) => t.id);
        if (groupableIds.length > 0 && chrome.tabs?.group) {
          try {
            // Group tabs in the same window as the first selected tab
            const targetWinId = tabsToSave[0].windowId;
            const sameWinIds = tabsToSave
              .filter((t) => t?.id !== undefined && !t.pinned && t.windowId === targetWinId)
              .map((t) => t.id);
            if (sameWinIds.length > 0) {
              createdGroupId = await chrome.tabs.group({ tabIds: sameWinIds });
              if (chrome.tabGroups?.update) {
                const colors = ["blue", "cyan", "purple", "green", "orange", "pink", "yellow"];
                const color = colors[Math.abs(title.length + sameWinIds.length) % colors.length];
                await chrome.tabGroups.update(createdGroupId, { title, color, collapsed: false });
              }
              groupedTabIds = sameWinIds;
            }
          } catch (groupErr) {
            console.warn("[Arc Sidebar] chrome.tabs.group failed:", groupErr);
          }
        }

        // 2. Also save all selected tabs into the synced bookmark folder
        const seen = new Set();
        for (const rawT of [...tabsToSave].reverse()) {
          const t = unwrapTab(rawT);
          if (!isArchivableUrl(t.url)) continue;
          const norm = normalizeUrlForDedup(t.url);
          if (seen.has(norm)) continue;
          seen.add(norm);
          const itemTitle = (t.title || t.url).trim();
          await chrome.bookmarks.create({
            parentId: created.id,
            index: 0,
            title: itemTitle,
            url: t.url,
          });
          savedEntries.push({ title: itemTitle, url: t.url });
          savedCount += 1;
        }
        clearTabSelection(false);
      }

      let folderIdRef = created.id;
      const parentRootId = rootFolder.id;
      pushUndoAction(
        groupedTabIds.length > 0
          ? `Group ${groupedTabIds.length} tab(s) into "${title}"`
          : savedCount > 0
            ? `Create folder "${title}" (${savedCount})`
            : `Create folder "${title}"`,
        async () => {
          if (groupedTabIds.length > 0 && chrome.tabs?.ungroup) {
            await chrome.tabs.ungroup(groupedTabIds).catch(() => {});
          }
          if (folderIdRef) await chrome.bookmarks.removeTree(folderIdRef).catch(() => {});
        },
        async () => {
          if (groupedTabIds.length > 0 && chrome.tabs?.group) {
            try {
              const gid = await chrome.tabs.group({ tabIds: groupedTabIds });
              if (chrome.tabGroups?.update) {
                await chrome.tabGroups.update(gid, { title, collapsed: false });
              }
            } catch {
              // Tabs may have been closed
            }
          }
          const recreated = await chrome.bookmarks.create({
            parentId: parentRootId,
            index: 0,
            title,
          });
          folderIdRef = recreated.id;
          for (const item of savedEntries) {
            await chrome.bookmarks.create({
              parentId: recreated.id,
              index: 0,
              title: item.title,
              url: item.url,
            });
          }
        }
      );
      state.collapsedFolders.add(`open:bm:${rootName}:${created.id}`);
      row.remove();
      showBanner(
        groupedTabIds.length > 0
          ? `Grouped ${groupedTabIds.length} tab(s) into "${title}".`
          : savedCount > 0
            ? `Created "${title}" with ${savedCount} tab(s).`
            : `Created folder "${title}".`
      );
      await fetchAllData();
    } catch (err) {
      row.remove();
      showBanner(err?.message || "Could not create folder.", { isError: true });
    }
  };

  const okBtn = document.createElement("button");
  okBtn.type = "button";
  okBtn.className = "row-btn";
  okBtn.textContent = "✓";
  okBtn.title = "Create folder";
  okBtn.addEventListener("mousedown", (e) => {
    e.preventDefault(); // prevent blur cancelling before click
    commit();
  });

  input.addEventListener("keydown", (e) => {
    e.stopPropagation();
    if (e.key === "Enter") {
      e.preventDefault();
      commit();
    } else if (e.key === "Escape") {
      e.preventDefault();
      cleanup();
    }
  });
  input.addEventListener("blur", () => {
    if (input.value.trim()) commit();
    else cleanup();
  });

  row.append(dot, input, okBtn);
  container.prepend(row);
  row.scrollIntoView({ block: "nearest", behavior: "smooth" });
  input.focus();
}

function startRenameFolderInline(folder, nameEl) {
  if (!folder?.id || String(folder.id).endsWith("-loose")) return;
  const header = nameEl.parentElement;
  if (!header || header.querySelector(".folder-inline-input")) return;

  const input = document.createElement("input");
  input.type = "text";
  input.className = "folder-inline-input";
  input.value = folder.title || "";

  let done = false;
  const restore = () => {
    if (done) return;
    done = true;
    input.replaceWith(nameEl);
  };

  const commit = async () => {
    if (done) return;
    const nextTitle = input.value.trim();
    if (!nextTitle || nextTitle === folder.title) {
      restore();
      return;
    }
    done = true;
    try {
      const oldTitle = folder.title;
      await chrome.bookmarks.update(folder.id, { title: nextTitle });
      pushUndoAction(
        `Rename "${oldTitle}" → "${nextTitle}"`,
        async () => {
          await chrome.bookmarks.update(folder.id, { title: oldTitle });
        },
        async () => {
          await chrome.bookmarks.update(folder.id, { title: nextTitle });
        }
      );
      showBanner(`Renamed folder to "${nextTitle}".`);
      await fetchAllData();
    } catch (err) {
      input.replaceWith(nameEl);
      showBanner(err?.message || "Could not rename folder.", { isError: true });
    }
  };

  input.addEventListener("click", (e) => e.stopPropagation());
  input.addEventListener("dblclick", (e) => e.stopPropagation());
  input.addEventListener("keydown", (e) => {
    e.stopPropagation();
    if (e.key === "Enter") {
      e.preventDefault();
      commit();
    } else if (e.key === "Escape") {
      e.preventDefault();
      restore();
    }
  });
  input.addEventListener("blur", commit);

  nameEl.replaceWith(input);
  input.focus();
  input.select();
}

function showFolderContextMenu(folder, items, nameEl, clientX, clientY) {
  if (!folder?.id || String(folder.id).endsWith("-loose")) return;
  closeTabContextMenu();

  const menu = document.createElement("div");
  menu.className = "arc-context-menu";
  menu.setAttribute("role", "menu");

  const addItem = (label, onClick, { danger = false } = {}) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = `arc-ctx-item${danger ? " danger" : ""}`;
    btn.textContent = label;
    btn.addEventListener("click", async (e) => {
      e.stopPropagation();
      closeTabContextMenu();
      await onClick();
    });
    menu.appendChild(btn);
  };

  addItem("✏️ Rename Folder", () => startRenameFolderInline(folder, nameEl));
  if (items.length > 0) {
    addItem(`↗ Open Top ${Math.min(items.length, 15)} Bookmarks`, () => {
      for (const bm of items.slice(0, 15)) {
        chrome.tabs.create({ url: bm.url, active: false });
      }
    });
  }
  const spaceSep = document.createElement("div");
  spaceSep.className = "arc-ctx-sep";
  menu.appendChild(spaceSep);

  const currentSpaceId = resolveFolderSpaceId(folder.title, state.settings.spaceFolderMap);
  for (const sp of getVisibleSpaces(state.settings)) {
    if (sp.id === "all" || sp.id === currentSpaceId) continue;
    addItem(`→ Move to ${sp.icon} ${sp.displayName}`, async () => {
      const prevMap = { ...(state.settings.spaceFolderMap || {}) };
      const nextMap = { ...prevMap, [folder.title]: sp.id };
      state.settings.spaceFolderMap = nextMap;
      await saveSettings({ spaceFolderMap: nextMap });
      pushUndoAction(
        `Move "${folder.title}" to ${sp.displayName}`,
        async () => {
          state.settings.spaceFolderMap = prevMap;
          await saveSettings({ spaceFolderMap: prevMap });
        },
        async () => {
          state.settings.spaceFolderMap = nextMap;
          await saveSettings({ spaceFolderMap: nextMap });
        }
      );
      showBanner(`Moved "${folder.title}" to ${sp.displayName} space.`);
      renderAll();
    });
  }

  const sep = document.createElement("div");
  sep.className = "arc-ctx-sep";
  menu.appendChild(sep);

  addItem(
    items.length === 0 ? "🗑 Delete Empty Folder" : `🗑 Delete Folder (${items.length})`,
    async () => {
      const parentId = folder.parentId;
      const folderTitle = folder.title;
      const savedItems = items.map((b) => ({ title: b.title || b.url, url: b.url }));
      if (items.length > 0) {
        const ok = window.confirm(
          `Delete folder "${folder.title}" and its ${items.length} bookmark(s)?`
        );
        if (!ok) return;
        await chrome.bookmarks.removeTree(folder.id).catch(() => {});
      } else {
        await chrome.bookmarks.remove(folder.id).catch(() => {});
      }
      let restoredId = null;
      if (parentId) {
        pushUndoAction(
          `Delete folder "${folderTitle}"`,
          async () => {
            const recreated = await chrome.bookmarks.create({
              parentId,
              index: 0,
              title: folderTitle,
            });
            restoredId = recreated.id;
            for (const item of [...savedItems].reverse()) {
              await chrome.bookmarks.create({
                parentId: recreated.id,
                index: 0,
                title: item.title,
                url: item.url,
              });
            }
          },
          async () => {
            if (restoredId) {
              await chrome.bookmarks.removeTree(restoredId).catch(() => {});
              restoredId = null;
            }
          }
        );
      }
      showBanner(`Deleted folder "${folder.title}".`);
      await fetchAllData();
    },
    { danger: true }
  );

  document.body.appendChild(menu);
  const rect = menu.getBoundingClientRect();
  const left = Math.min(Math.max(6, clientX), Math.max(6, window.innerWidth - rect.width - 8));
  const top = Math.min(Math.max(6, clientY), Math.max(6, window.innerHeight - rect.height - 8));
  menu.style.left = `${left}px`;
  menu.style.top = `${top}px`;
  activeContextMenuEl = menu;
}

function showBookmarkContextMenu(bm, liveTab, clientX, clientY) {
  closeTabContextMenu();
  hideTabPreview();
  const norm = normalizeUrlForDedup(bm.url);

  const menu = document.createElement("div");
  menu.className = "arc-context-menu";
  menu.setAttribute("role", "menu");

  const addItem = (label, onClick, { danger = false } = {}) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = `arc-ctx-item${danger ? " danger" : ""}`;
    btn.textContent = label;
    btn.addEventListener("click", async (e) => {
      e.stopPropagation();
      closeTabContextMenu();
      await onClick();
    });
    menu.appendChild(btn);
  };

  addItem("↑ Move to Today — Open Tabs", async () => {
    for (const [tid, u] of [...state.folderOpenedTabIds.entries()]) {
      if (u === norm || (liveTab && tid === liveTab.id)) {
        state.folderOpenedTabIds.delete(tid);
      }
    }
    state.folderOpenedUrls = new Set(state.folderOpenedTabIds.values());
    persistFolderOpenedUrls();
    const opened = await openOrFocusUrl(bm.url);
    if (opened?.id !== undefined) {
      displayOrderTimestamps.set(opened.id, Date.now());
    }
    await fetchAllData();
  });
  addItem("↗ Open in New Window", () => openUrlInNewWindow(bm.url));
  addItem("Copy URL", () => copyUrlToClipboard(bm.url));
  if (liveTab?.id !== undefined) {
    addItem("× Close Live Tab (Keep Bookmark)", async () => {
      state.folderOpenedTabIds.delete(liveTab.id);
      state.folderOpenedUrls = new Set(state.folderOpenedTabIds.values());
      persistFolderOpenedUrls();
      await closeTabImmediately(liveTab.id);
    });
  }
  const sep = document.createElement("div");
  sep.className = "arc-ctx-sep";
  menu.appendChild(sep);
  addItem(
    "🗑 Remove Bookmark",
    async () => {
      const parentId = bm.parentId;
      const title = bm.title || bm.url;
      const url = bm.url;
      let restoredId = null;
      try {
        await chrome.bookmarks.remove(bm.id);
      } catch {
        await fetchAllData();
        return;
      }
      if (liveTab?.id !== undefined) {
        state.folderOpenedTabIds.delete(liveTab.id);
        state.folderOpenedUrls = new Set(state.folderOpenedTabIds.values());
        persistFolderOpenedUrls();
      }
      if (parentId) {
        pushUndoAction(
          `Remove bookmark "${title.slice(0, 28)}"`,
          async () => {
            const recreated = await chrome.bookmarks.create({
              parentId,
              index: 0,
              title,
              url,
            });
            restoredId = recreated.id;
          },
          async () => {
            if (restoredId) {
              await chrome.bookmarks.remove(restoredId).catch(() => {});
              restoredId = null;
            }
          }
        );
      }
    },
    { danger: true }
  );

  document.body.appendChild(menu);
  const rect = menu.getBoundingClientRect();
  const left = Math.min(Math.max(6, clientX), Math.max(6, window.innerWidth - rect.width - 8));
  const top = Math.min(Math.max(6, clientY), Math.max(6, window.innerHeight - rect.height - 8));
  menu.style.left = `${left}px`;
  menu.style.top = `${top}px`;
  activeContextMenuEl = menu;
}

/**
 * Reusable live bookmark tree renderer for Saved Folders and Arc Organized.
 */
function renderBookmarkTreeSection({
  rootName,
  container,
  countEl,
  sectionEl,
  emptyText,
  defaultFoldersCollapsed = false,
  hideIfMissing = false,
  excludeUrls = null,
}) {
  container.innerHTML = "";
  const rootFolder = findFolderByName(state.bookmarksTree, rootName);
  const f = state.activeFilter;
  const filterAllows = f === "all" || f === "bookmarks";

  if (!rootFolder || !rootFolder.children?.length) {
    countEl.textContent = "0";
    if (hideIfMissing) {
      sectionEl.classList.add("hidden");
      return 0;
    }
    const empty = document.createElement("div");
    empty.className = "empty-state";
    empty.textContent = emptyText;
    container.appendChild(empty);
    return 0;
  }

  sectionEl.classList.toggle("hidden", !filterAllows);

  const folders = [];
  const looseLinks = [];
  const pinnedFolderNeedle = PINNED_BOOKMARK_FOLDER_NAME.trim().toLowerCase();
  const todoFolderNeedle = TODO_BOOKMARK_FOLDER_NAME.trim().toLowerCase();
  for (const child of rootFolder.children) {
    if (child.url) {
      looseLinks.push(child);
    } else {
      const lower = (child.title || "").trim().toLowerCase();
      if (lower !== pinnedFolderNeedle && lower !== todoFolderNeedle) {
        folders.push(child);
      }
    }
  }
  if (looseLinks.length) {
    folders.push({ id: `${rootFolder.id}-loose`, title: "Uncategorized", children: looseLinks });
  }

  const activeSpaceId = getActiveSpace().id;
  const visibleFolders = folders.filter((folder) =>
    folderMatchesSpace(folder.title, activeSpaceId, state.settings.spaceFolderMap)
  );

  // Sort folders by most recently opened/created first; empty folders go to bottom
  const recencyMap = state.folderLastUsedAt || {};
  const getFolderRecency = (folder) => {
    const urlCount = (folder.children || []).filter((c) => Boolean(c.url)).length;
    if (urlCount === 0) return -1;
    const key = `bm:${rootName}:${(folder.title || "").trim().toLowerCase()}`;
    const legacyKey = `${rootName}:${folder.title}`;
    const touched = Number(recencyMap[key] || recencyMap[legacyKey] || 0);
    const created = Number(folder.dateAdded || 0);
    let newestChild = 0;
    for (const c of folder.children || []) {
      if (c.dateAdded && c.dateAdded > newestChild) newestChild = c.dateAdded;
    }
    const isCatchAll = /^(other|uncategorized)$/i.test((folder.title || "").trim());
    if (isCatchAll && !touched) return 0;
    return Math.max(touched, created, newestChild);
  };
  visibleFolders.sort((a, b) => getFolderRecency(b) - getFolderRecency(a));

  const isPrimaryFolders = rootName === state.settings.rootFolderName;
  const liveGroups = isPrimaryFolders && Array.isArray(state.liveTabGroups) ? state.liveTabGroups : [];

  if (visibleFolders.length === 0 && liveGroups.length === 0) {
    countEl.textContent = "0";
    if (hideIfMissing) {
      sectionEl.classList.add("hidden");
      return 0;
    }
    const empty = document.createElement("div");
    empty.className = "empty-state";
    empty.textContent = emptyText;
    container.appendChild(empty);
    return 0;
  }

  // Merge live Chrome Tab Groups + saved bookmark folders into one single recency-sorted list
  // so opening any folder naturally moves it above Watch (and vice versa).
  const mergedEntries = [
    ...liveGroups.map((g) => ({ kind: "liveGroup", recency: g.recency || 0, el: g.el })),
    ...visibleFolders.map((folder) => ({ kind: "folder", recency: getFolderRecency(folder), folder })),
  ];
  mergedEntries.sort((a, b) => b.recency - a.recency);

  let totalMatched = 0;
  let totalAll = 0;
  const hasSearch = Boolean(state.searchQuery.trim());

  for (const entry of mergedEntries) {
    if (entry.kind === "liveGroup") {
      container.appendChild(entry.el);
      continue;
    }
    const folder = entry.folder;
    const rawItems = (folder.children || []).filter((b) => b.url);
    const allItems = [];
    for (const b of rawItems) {
      const norm = normalizeUrlForDedup(b.url);
      if (excludeUrls && excludeUrls.has(norm)) continue;
      if (excludeUrls) excludeUrls.add(norm);
      allItems.push(b);
    }
    // Hide folders whose every item is already shown open up top (avoid empty duplicate folders)
    if (rawItems.length > 0 && allItems.length === 0) continue;
    totalAll += allItems.length;
    const items = allItems.filter((b) => matchesSearch(b.title, b.url, folder.title));
    if (state.sortMode === "frequent") {
      items.sort((a, b) => getVisitCountForUrl(b.url) - getVisitCountForUrl(a.url));
    } else {
      // Sort by most recently opened/accessed first (falling back to dateAdded)
      items.sort((a, b) => {
        const na = normalizeUrlForDedup(a.url);
        const nb = normalizeUrlForDedup(b.url);
        const ta = Number(state.urlTimestamps?.[na]) || Number(a.dateAdded) || 0;
        const tb = Number(state.urlTimestamps?.[nb]) || Number(b.dateAdded) || 0;
        return tb - ta;
      });
    }
    if (hasSearch && items.length === 0) continue;
    totalMatched += items.length;

    const group = document.createElement("div");
    group.className = "folder-group";
    // Use stable cross-device folder title key so open/closed status syncs across devices
    const folderKey = `bm:${rootName}:${(folder.title || "").trim().toLowerCase()}`;
    const isCollapsed = hasSearch
      ? false
      : defaultFoldersCollapsed
        ? !state.collapsedFolders.has(`open:${folderKey}`)
        : state.collapsedFolders.has(folderKey);
    if (isCollapsed) group.classList.add("collapsed");

    const header = document.createElement("div");
    header.className = "folder-header";

    const dot = document.createElement("span");
    dot.className = "folder-dot";
    const color = CATEGORY_COLORS[folder.title] || "#94a3b8";
    dot.style.background = color;
    dot.style.color = color;

    const name = document.createElement("span");
    name.className = "folder-name";
    name.textContent = folder.title;
    const isRealFolder = !String(folder.id).endsWith("-loose");
    if (isRealFolder) {
      name.title = `${folder.title} — Double-click or right-click to rename`;
      name.addEventListener("dblclick", (e) => {
        e.stopPropagation();
        startRenameFolderInline(folder, name);
      });
      header.addEventListener("contextmenu", (e) => {
        e.preventDefault();
        e.stopPropagation();
        showFolderContextMenu(folder, items, name, e.clientX, e.clientY);
      });
    }

    const openAllBtn = document.createElement("button");
    openAllBtn.className = "folder-open-all";
    openAllBtn.type = "button";
    openAllBtn.textContent = "Open";
    openAllBtn.title = `Open top bookmarks in ${folder.title}`;
    openAllBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      // Safety cap at 15 tabs if folder is huge
      for (const bm of items.slice(0, 15)) {
        chrome.tabs.create({ url: bm.url, active: false });
      }
    });

    const count = document.createElement("span");
    count.className = "folder-meta";
    count.textContent = String(items.length);

    header.append(createRailFolderIconEl(), dot, name);
    if (items.length > 0 && items.length <= 20) header.append(openAllBtn);
    header.append(count, createRailChevronEl());

    // Allow dropping an open tab OR a bookmark from another folder onto any Saved Folder
    const targetParentId = isRealFolder ? folder.id : rootFolder.id;
    const canDropOnFolder = () => Boolean(state.dragTabId || state.dragBookmark);
    const onFolderDragOver = (e) => {
      if (!canDropOnFolder()) return;
      if (state.dragBookmark?.parentId === targetParentId) return;
      e.preventDefault();
      e.dataTransfer.dropEffect = "move";
      header.classList.add("drop-zone-active");
    };
    const onFolderDragLeave = (e) => {
      if (!group.contains(e.relatedTarget)) {
        header.classList.remove("drop-zone-active");
      }
    };
    const onFolderDrop = async (e) => {
      if (!canDropOnFolder()) return;
      if (state.dragBookmark?.parentId === targetParentId) return;
      e.preventDefault();
      e.stopPropagation();
      state.dragHandledInside = true;
      header.classList.remove("drop-zone-active");
      hidePinnedDropSlot();
      touchFolderRecency(folderKey);

      if (state.dragBookmark?.id) {
        const bmDrag = state.dragBookmark;
        const oldParentId = bmDrag.parentId;
        state.dragBookmark = null;
        try {
          await chrome.bookmarks.move(bmDrag.id, { parentId: targetParentId, index: 0 });
          if (oldParentId) {
            pushUndoAction(
              `Move "${(bmDrag.title || getDomain(bmDrag.url)).slice(0, 24)}" to ${folder.title}`,
              async () => {
                await chrome.bookmarks.move(bmDrag.id, { parentId: oldParentId, index: 0 }).catch(() => {});
              },
              async () => {
                await chrome.bookmarks.move(bmDrag.id, { parentId: targetParentId, index: 0 }).catch(() => {});
              }
            );
          }
          showBanner(`Moved to ${folder.title}.`);
          await fetchAllData();
        } catch (err) {
          showBanner(`Could not move bookmark: ${err?.message || err}`, { isError: true });
        }
        return;
      }

      if (state.dragBookmark?.url) {
        const bmDrag = state.dragBookmark;
        state.dragBookmark = null;
        await chrome.bookmarks
          .create({ parentId: targetParentId, index: 0, title: bmDrag.title || bmDrag.url, url: bmDrag.url })
          .catch(() => {});
        showBanner(`Saved to ${folder.title}.`);
        await fetchAllData();
        return;
      }

      const draggedId = Number(e.dataTransfer.getData("text/plain")) || state.dragTabId;
      if (!draggedId) return;
      await saveTabToSpecificFolder(draggedId, targetParentId, folder.title);
    };
    group.addEventListener("dragover", onFolderDragOver);
    group.addEventListener("dragleave", onFolderDragLeave);
    group.addEventListener("drop", onFolderDrop);

    const itemsWrap = document.createElement("div");
    itemsWrap.className = "folder-items";

    // Lazy-render folders: show 4 most recently opened items by default with a "Show more" button
    const DEFAULT_FOLDER_VISIBLE = 4;
    const populateFolderItems = (forceRedraw = false) => {
      if (!forceRedraw && itemsWrap.dataset.rendered === "1") return;
      itemsWrap.dataset.rendered = "1";
      itemsWrap.innerHTML = "";
      const currentLimit = hasSearch
        ? 80
        : state.expandedFolderLimits.get(folderKey) || DEFAULT_FOLDER_VISIBLE;
      const slice = items.slice(0, currentLimit);
      const openTabByNorm = new Map();
      const openTabById = new Map();
      for (const t of state.openTabs) {
        openTabById.set(t.id, t);
        if (t?.url) openTabByNorm.set(normalizeUrlForDedup(t.url), t);
      }
      // Map folder-opened tabs back to their originating bookmark URL even if they redirected!
      for (const [tid, origBmNorm] of state.folderOpenedTabIds.entries()) {
        const t = openTabById.get(tid);
        if (t) openTabByNorm.set(origBmNorm, t);
      }
      for (const bm of slice) {
        const bmNorm = normalizeUrlForDedup(bm.url);
        const liveTab = openTabByNorm.get(bmNorm) || null;
        const row = document.createElement("div");
        row.className = `item-row${liveTab?.active ? " active-tab" : ""}`;
        row.draggable = true;
        row.title = `${bm.title}\n${bm.url}\nClick to open in place · Right-click for options`;
        row.addEventListener("contextmenu", (e) => {
          e.preventDefault();
          e.stopPropagation();
          showBookmarkContextMenu(bm, liveTab, e.clientX, e.clientY);
        });
        row.addEventListener("dragstart", (e) => {
          state.dragHandledInside = false;
          state.dragBookmark = {
            id: bm.id,
            parentId: bm.parentId || folder.id,
            url: bm.url,
            title: bm.title || bm.url,
          };
          e.dataTransfer.effectAllowed = "copyMove";
          e.dataTransfer.setData("text/uri-list", bm.url);
          e.dataTransfer.setData("text/plain", bm.url);
          showPinnedDropSlot();
        });
        row.addEventListener("dragend", async (e) => {
          const handled = Boolean(state.dragHandledInside);
          state.dragHandledInside = false;
          state.dragBookmark = null;
          hidePinnedDropSlot();
          if (
            shouldDetachTabToNewWindow({
              clientX: e.clientX,
              clientY: e.clientY,
              viewportWidth: window.innerWidth,
              viewportHeight: window.innerHeight,
              dropEffect: e.dataTransfer?.dropEffect,
              handledInside: handled,
            })
          ) {
            await openUrlInNewWindow(bm.url);
          }
        });

        const content = document.createElement("div");
        content.className = "item-content";

        const titleEl = document.createElement("div");
        titleEl.className = "item-title";
        titleEl.textContent = bm.title || bm.url;

        const metaLine = document.createElement("div");
        metaLine.className = "item-meta-line";

        const domainEl = document.createElement("span");
        domainEl.className = "item-domain";
        domainEl.textContent = getDomain(bm.url);

        const actions = document.createElement("div");
        actions.className = "row-actions";
        const delBtn = document.createElement("button");
        delBtn.className = "row-btn danger";
        delBtn.type = "button";
        delBtn.textContent = "×";
        delBtn.title = liveTab
          ? "Close open tab (keeps bookmark in folder)"
          : "Remove bookmark";
        delBtn.addEventListener("click", async (e) => {
          e.stopPropagation();
          // Arc behavior: if this folder bookmark is currently OPEN, × closes the live tab
          // and keeps the bookmark in the folder!
          if (liveTab?.id !== undefined) {
            state.folderOpenedTabIds.delete(liveTab.id);
            state.folderOpenedUrls = new Set(state.folderOpenedTabIds.values());
            persistFolderOpenedUrls();
            await closeTabImmediately(liveTab.id);
            renderAll();
            return;
          }
          const parentId = bm.parentId;
          const title = bm.title || bm.url;
          const url = bm.url;
          let restoredId = null;
          row.style.opacity = "0.25";
          row.style.pointerEvents = "none";
          try {
            await chrome.bookmarks.remove(bm.id);
          } catch {
            // Bookmark already removed or moved by Chrome Sync
            await fetchAllData();
            return;
          }
          row.remove();
          if (parentId) {
            pushUndoAction(
              `Remove bookmark "${title.slice(0, 28)}"`,
              async () => {
                const recreated = await chrome.bookmarks.create({
                  parentId,
                  index: 0,
                  title,
                  url,
                });
                restoredId = recreated.id;
              },
              async () => {
                if (restoredId) {
                  await chrome.bookmarks.remove(restoredId).catch(() => {});
                  restoredId = null;
                }
              }
            );
          }
          await fetchAllData();
        });
        actions.append(delBtn);

        const bmRight = document.createElement("div");
        bmRight.className = "item-right";
        if (liveTab) {
          if (liveTab.audible || liveTab.mutedInfo?.muted) {
            const isMuted = Boolean(liveTab.mutedInfo?.muted);
            const audioTag = document.createElement("button");
            audioTag.type = "button";
            audioTag.className = `tag-badge audio-toggle${isMuted ? " muted" : ""}`;
            audioTag.textContent = isMuted ? "🔇" : "♪";
            audioTag.title = isMuted ? "Unmute tab" : "Mute tab";
            audioTag.addEventListener("click", async (e) => {
              e.stopPropagation();
              await chrome.tabs.update(liveTab.id, { muted: !isMuted });
              await fetchAllData();
            });
            bmRight.appendChild(audioTag);
          }
          const liveBadge = document.createElement("span");
          liveBadge.className = `age-badge hide-on-hover${liveTab.active ? " active" : ""}`;
          liveBadge.textContent = liveTab.active ? "Active" : "Open";
          bmRight.appendChild(liveBadge);
        }
        bmRight.appendChild(actions);

        metaLine.append(domainEl, bmRight);
        content.append(titleEl, metaLine);

        row.append(createFaviconEl(null, bm.url), content);
        row.addEventListener("click", async () => {
          // Stay inside this folder — track by tab.id so redirects never pull it into Today!
          touchFolderRecency(folderKey);
          state.folderOpenedUrls.add(bmNorm);
          const openedTab = await openOrFocusUrl(bm.url);
          if (openedTab?.id !== undefined) {
            state.folderOpenedTabIds.set(openedTab.id, bmNorm);
            persistFolderOpenedUrls();
            renderAll();
          }
        });
        itemsWrap.appendChild(row);
      }
      if (!hasSearch && items.length > currentLimit) {
        const remaining = items.length - currentLimit;
        const moreBtn = document.createElement("button");
        moreBtn.type = "button";
        moreBtn.className = "folder-show-more";
        moreBtn.textContent = `Show more (+${remaining})`;
        moreBtn.addEventListener("click", (e) => {
          e.stopPropagation();
          const nextLimit = remaining <= 25 ? items.length : currentLimit + 20;
          state.expandedFolderLimits.set(folderKey, nextLimit);
          populateFolderItems(true);
        });
        itemsWrap.appendChild(moreBtn);
      } else if (!hasSearch && currentLimit > DEFAULT_FOLDER_VISIBLE && items.length > DEFAULT_FOLDER_VISIBLE) {
        const lessBtn = document.createElement("button");
        lessBtn.type = "button";
        lessBtn.className = "folder-show-more";
        lessBtn.textContent = "Show less";
        lessBtn.addEventListener("click", (e) => {
          e.stopPropagation();
          state.expandedFolderLimits.delete(folderKey);
          populateFolderItems(true);
        });
        itemsWrap.appendChild(lessBtn);
      }
    };

    if (!isCollapsed) populateFolderItems();

    header.addEventListener("click", () => {
      const nowCollapsed = group.classList.toggle("collapsed");
      if (defaultFoldersCollapsed) {
        if (nowCollapsed) state.collapsedFolders.delete(`open:${folderKey}`);
        else state.collapsedFolders.add(`open:${folderKey}`);
      } else {
        if (nowCollapsed) state.collapsedFolders.add(folderKey);
        else state.collapsedFolders.delete(folderKey);
      }
      persistCollapsedFolders();
      if (!nowCollapsed) {
        touchFolderRecency(folderKey);
        populateFolderItems();
      }
    });

    group.append(header, itemsWrap);
    container.appendChild(group);
  }

  // Auto-expand Arc Organized section during active search when there are matches
  if (hideIfMissing && hasSearch && totalMatched > 0) {
    sectionEl.classList.remove("collapsed");
  }

  countEl.textContent = String(totalMatched);
  if (totalMatched === 0 && hasSearch && !hideIfMissing) {
    const empty = document.createElement("div");
    empty.className = "empty-state";
    empty.textContent = `No bookmarks in ${rootName} match your search.`;
    container.appendChild(empty);
  }

  return totalAll;
}

function renderOpenTabsSection() {
  const scrollArea = document.getElementById("scroll-area");
  const prevScrollTop = scrollArea ? scrollArea.scrollTop : 0;
  try {
    renderOpenTabsSectionInner();
  } finally {
    if (scrollArea) {
      scrollArea.scrollTop = prevScrollTop;
      requestAnimationFrame(() => {
        if (scrollArea) scrollArea.scrollTop = prevScrollTop;
      });
    }
  }
}

function renderOpenTabsSectionInner() {
  state.liveTabGroups = [];
  const container = els.openTabsList;
  container.innerHTML = "";
  const now = Date.now();
  const thresholdMs = state.settings.idleDays * MS_PER_DAY;

  const duplicates = findDuplicateOpenTabs(
    state.openTabs,
    state.tabTimestamps,
    state.urlTimestamps,
    now
  );
  if (duplicates.length > 0) {
    els.dedupLabel.textContent = `${duplicates.length} dup${duplicates.length === 1 ? "" : "s"}`;
    els.dedupBtn.classList.remove("hidden");
  } else {
    els.dedupBtn.classList.add("hidden");
  }

  // Count ALL current unsorted archivable tabs (for primary Organize All Tabs button!)
  const archivableNow = filterArchivableTabs(state.openTabs, {
    skipPinned: state.settings.skipPinned,
    skipAudible: state.settings.skipAudible,
    protectedDomains: state.settings.protectedDomains,
  });
  if (archivableNow.length > 0) {
    els.unsortedCountPill.textContent = String(archivableNow.length);
    els.unsortedCountPill.classList.remove("hidden");
    els.railUnsortedDot?.classList.remove("hidden");
  } else {
    els.unsortedCountPill.classList.add("hidden");
    els.railUnsortedDot?.classList.add("hidden");
  }

  // Seed frozen display order timestamps from dwell-verified stored tabTimestamps first
  // (never Chrome's tab.lastAccessed on click!) so clicking a tab never jumps it prematurely.
  const openIds = new Set(state.openTabs.map((t) => t.id));
  for (const id of displayOrderTimestamps.keys()) {
    if (!openIds.has(id)) displayOrderTimestamps.delete(id);
  }
  for (const tab of state.openTabs) {
    if (!displayOrderTimestamps.has(tab.id)) {
      const storedTabTs = state.tabTimestamps?.[String(tab.id)];
      const seedTs =
        typeof storedTabTs === "number" && Number.isFinite(storedTabTs) && storedTabTs > 0
          ? storedTabTs
          : resolveLastAccessed(tab, state.tabTimestamps, state.urlTimestamps, now);
      displayOrderTimestamps.set(tab.id, seedTs);
    }
  }

  // Per-window dwell tracking (including pinned tabs so switching to a pinned tab cancels dwell!)
  const tabsByWindow = new Map();
  for (const t of state.openTabs) {
    const winId = t.windowId ?? -1;
    if (!tabsByWindow.has(winId)) tabsByWindow.set(winId, []);
    tabsByWindow.get(winId).push(t);
  }
  for (const winId of [...lastSeenActiveByWindow.keys()]) {
    if (!tabsByWindow.has(winId)) {
      lastSeenActiveByWindow.delete(winId);
      if (promoteTimersByWindow.has(winId)) {
        clearTimeout(promoteTimersByWindow.get(winId));
        promoteTimersByWindow.delete(winId);
      }
    }
  }
  for (const [winId, winTabs] of tabsByWindow.entries()) {
    const activeTab = winTabs.find((t) => t.active) || null;
    const activeId = activeTab ? activeTab.id : null;
    if (!lastSeenActiveByWindow.has(winId)) {
      lastSeenActiveByWindow.set(winId, activeId);
    } else if (lastSeenActiveByWindow.get(winId) !== activeId) {
      lastSeenActiveByWindow.set(winId, activeId);
      if (promoteTimersByWindow.has(winId)) {
        clearTimeout(promoteTimersByWindow.get(winId));
        promoteTimersByWindow.delete(winId);
      }
      const delaySec = state.settings.tabPromoteDelaySeconds ?? 15;
      if (activeTab && !activeTab.pinned && activeId !== null && delaySec >= 0) {
        if (delaySec === 0) {
          displayOrderTimestamps.set(activeId, now);
          state.tabTimestamps[String(activeId)] = now;
        } else {
          const timer = setTimeout(() => {
            promoteTimersByWindow.delete(winId);
            const currentDelay = state.settings.tabPromoteDelaySeconds ?? 15;
            if (
              currentDelay >= 0 &&
              lastSeenActiveByWindow.get(winId) === activeId &&
              displayOrderTimestamps.has(activeId) &&
              state.openTabs.some((t) => t.id === activeId && t.active && !t.pinned)
            ) {
              const promotedAt = Date.now();
              displayOrderTimestamps.set(activeId, promotedAt);
              state.tabTimestamps[String(activeId)] = promotedAt;
              renderOpenTabsSection();
            }
          }, delaySec * 1000);
          promoteTimersByWindow.set(winId, timer);
        }
      }
    }
  }

  let staleCount = 0;
  const enriched = state.openTabs.map((tab) => {
    const lastAccessed = resolveLastAccessed(
      tab,
      state.tabTimestamps,
      state.urlTimestamps,
      now
    );
    const idleMs = tab.active ? 0 : Math.max(0, now - lastAccessed);
    const stale = isTabStale(tab, {
      thresholdDays: state.settings.idleDays,
      now,
      tabTimestamps: state.tabTimestamps,
      urlTimestamps: state.urlTimestamps,
      skipPinned: state.settings.skipPinned,
      skipAudible: state.settings.skipAudible,
      protectedDomains: state.settings.protectedDomains,
    });
    const isProtected = isUrlProtected(tab.url, state.settings.protectedDomains);
    if (stale) staleCount += 1;
    const displayTs = displayOrderTimestamps.get(tab.id) ?? lastAccessed;
    const displayIdleMs = Math.max(0, now - displayTs);
    const visitCount = getVisitCountForUrl(tab.url);
    return { tab, lastAccessed, displayTs, displayIdleMs, visitCount, idleMs, stale, isProtected };
  });

  els.tabCountOpen.textContent = String(
    state.openTabs.filter((t) => !isCommandDashboardTab(t)).length
  );
  els.tabCountStale.textContent = String(staleCount);
  els.tabCountStale.classList.toggle("has-items", staleCount > 0);
  if (staleCount > 0) {
    els.staleCountPill.textContent = String(staleCount);
    els.organizeStaleBtn.classList.remove("hidden");
  } else {
    els.organizeStaleBtn.classList.add("hidden");
  }

  const todoNorms = new Set(
    getSyncedTodoBookmarks()
      .map((bm) => normalizeUrlForDedup(unwrapTabUrl(bm.url || "")))
      .filter(Boolean)
  );
  const pinnedNorms = new Set([
    ...state.openTabs
      .filter((t) => t.pinned && t.url)
      .map((t) => normalizeUrlForDedup(unwrapTabUrl(t.url))),
    ...getSyncedPinnedBookmarks().map((bm) => normalizeUrlForDedup(unwrapTabUrl(bm.url || ""))),
  ]);
  const localOpenNorms = new Set(
    state.openTabs
      .map((t) => normalizeUrlForDedup(unwrapTabUrl(t.url || t.pendingUrl || "")))
      .filter(Boolean)
  );

  let filtered = enriched.filter(({ tab, stale }) => {
    if (isCommandDashboardTab(tab)) return false;
    if (!matchesSearch(tab.title, tab.url)) return false;
    if (state.activeFilter === "stale") return stale;
    if ((state.activeFilter === "all" || state.activeFilter === "open") && tab.pinned) {
      return false;
    }
    // Tabs pinned to To-Do live exclusively in the To-Do section (no duplicate in Open Tabs)
    if (
      (state.activeFilter === "all" || state.activeFilter === "open") &&
      !tab.audible &&
      tab.url &&
      todoNorms.has(normalizeUrlForDedup(unwrapTabUrl(tab.url)))
    ) {
      return false;
    }
    // Tabs opened from a saved folder stay inside their folder (unless playing audio
    // or explicitly moved to Today — audio tabs stay visible so you can always mute/close them!)
    if (
      (state.activeFilter === "all" || state.activeFilter === "open") &&
      !tab.audible &&
      (state.folderOpenedTabIds.has(tab.id) ||
        (tab.url && state.folderOpenedUrls.has(normalizeUrlForDedup(tab.url))))
    ) {
      return false;
    }
    return true;
  });

  // Merge other desktop/laptop devices' open tabs into one unified Today — Open Tabs list!
  if (state.activeFilter === "all" || state.activeFilter === "open") {
    const seenRemoteNorms = new Set();
    for (const device of state.syncedDevices || []) {
      const devName = device.deviceName || "";
      if (/iphone|ipad|android|pixel|galaxy/i.test(devName)) continue;
      const deviceTag = devName.split(/\s+/)[0].slice(0, 8) || "Device";

      for (const session of device.sessions || []) {
        const sessionTabs = session.window?.tabs || (session.tab ? [session.tab] : []);
        const sessionTs = (session.lastModified || 0) * 1000 || Date.now();
        for (const rTab of sessionTabs) {
          const cleanUrl = unwrapTabUrl(rTab.url || "");
          if (!isArchivableUrl(cleanUrl)) continue;
          const norm = normalizeUrlForDedup(cleanUrl);
          if (
            !norm ||
            localOpenNorms.has(norm) ||
            pinnedNorms.has(norm) ||
            todoNorms.has(norm) ||
            seenRemoteNorms.has(norm)
          ) {
            continue;
          }
          if (state.pendingRemoteClosedUrls?.has(`${devName}::${norm}`)) continue;
          if (!matchesSearch(rTab.title, cleanUrl, devName)) continue;

          seenRemoteNorms.add(norm);
          const tabTs = (rTab.lastModified ? rTab.lastModified * 1000 : sessionTs) || Date.now();
          const remoteIdleMs = Math.max(0, now - tabTs);
          filtered.push({
            isRemote: true,
            deviceName: devName,
            deviceTag,
            tab: { ...rTab, url: cleanUrl, groupId: -1 },
            lastAccessed: tabTs,
            displayTs: tabTs,
            displayIdleMs: remoteIdleMs,
            visitCount: getVisitCountForUrl(cleanUrl),
            idleMs: remoteIdleMs,
            stale: false,
            isProtected: false,
          });
        }
      }
    }
  }

  if (state.sortMode === "newest") {
    filtered.sort((a, b) => b.displayTs - a.displayTs);
  } else if (state.sortMode === "frequent") {
    filtered.sort((a, b) => b.visitCount - a.visitCount || b.displayTs - a.displayTs);
  } else if (state.sortMode === "oldest") {
    filtered.sort((a, b) => b.displayIdleMs - a.displayIdleMs);
  }

  els.openTabsCount.textContent = String(filtered.length);
  els.sortTabsBtn.textContent =
    state.sortMode === "newest"
      ? "Newest"
      : state.sortMode === "frequent"
        ? "Frequent"
        : state.sortMode === "oldest"
          ? "Oldest"
          : "Order";
  els.sortTabsBtn.title = "Cycle sort: Newest → Frequent (Most Visited) → Oldest → Tab Order";

  if (filtered.length === 0) {
    const empty = document.createElement("div");
    empty.className = "empty-state";
    if (state.activeFilter === "stale") {
      empty.textContent = `No tabs idle ≥ ${state.settings.idleDays}d.`;
    } else if (state.searchQuery) {
      empty.textContent = "No open tabs match your search.";
    } else {
      empty.textContent = "No unpinned open tabs.";
    }
    container.appendChild(empty);
    return;
  }

  const buildTabRow = (entry) => {
    const { tab, visitCount, idleMs, displayIdleMs, stale, isProtected, isRemote, deviceName, deviceTag } = entry;

    if (isRemote) {
      const row = document.createElement("div");
      row.className = "item-row remote-open-row";
      row.draggable = true;
      row.title = `${tab.title || tab.url}\nOpen on ${deviceName || deviceTag} — Click to open here · Drag to To-Do`;

      row.addEventListener("dragstart", (e) => {
        state.dragHandledInside = false;
        e.dataTransfer.effectAllowed = "copyMove";
        e.dataTransfer.setData("text/uri-list", tab.url);
        e.dataTransfer.setData("text/plain", tab.url);
      });

      const content = document.createElement("div");
      content.className = "item-content";

      const titleEl = document.createElement("div");
      titleEl.className = "item-title";
      titleEl.textContent = tab.title || getDomain(tab.url) || "Untitled";

      const metaLine = document.createElement("div");
      metaLine.className = "item-meta-line";

      const domainEl = document.createElement("span");
      domainEl.className = "item-domain";
      domainEl.textContent = getDomain(tab.url) || "";

      const rightBox = document.createElement("div");
      rightBox.className = "item-right";

      const devPill = document.createElement("span");
      devPill.className = "device-badge hide-on-hover";
      devPill.textContent = deviceTag;
      devPill.title = `Open on ${deviceName}`;
      rightBox.appendChild(devPill);

      const actions = document.createElement("div");
      actions.className = "row-actions";

      const saveBtn = document.createElement("button");
      saveBtn.className = "row-btn";
      saveBtn.type = "button";
      saveBtn.textContent = "Save";
      saveBtn.addEventListener("click", async (e) => {
        e.stopPropagation();
        const res = await chrome.runtime.sendMessage({
          type: "SAVE_EXTERNAL_URL",
          url: tab.url,
          title: tab.title,
        });
        if (res?.ok) {
          showBanner(`Saved to ${state.settings.rootFolderName}/${res.category}`);
          fetchAllData();
        }
      });
      actions.appendChild(saveBtn);

      const closeRemoteBtn = document.createElement("button");
      closeRemoteBtn.className = "row-btn danger";
      closeRemoteBtn.type = "button";
      closeRemoteBtn.textContent = "×";
      closeRemoteBtn.title = `Close this tab on ${deviceName || deviceTag}`;
      closeRemoteBtn.addEventListener("click", async (e) => {
        e.stopPropagation();
        row.style.opacity = "0.3";
        row.style.pointerEvents = "none";
        const res = await chrome.runtime
          .sendMessage({
            type: "REMOTE_CLOSE_TAB",
            url: tab.url,
            deviceName: deviceName || deviceTag,
          })
          .catch(() => null);
        if (res?.ok) {
          state.pendingRemoteClosedUrls = state.pendingRemoteClosedUrls || new Set();
          state.pendingRemoteClosedUrls.add(`${deviceName || ""}::${normalizeUrlForDedup(tab.url)}`);
          row.remove();
          showBanner(`Sent close to ${deviceName || deviceTag}.`);
        } else {
          row.style.opacity = "";
          row.style.pointerEvents = "";
        }
      });
      actions.appendChild(closeRemoteBtn);

      rightBox.appendChild(actions);
      metaLine.append(domainEl, rightBox);
      content.append(titleEl, metaLine);

      row.append(createFaviconEl(tab.favIconUrl, tab.url), content);
      row.addEventListener("click", () => openOrFocusUrl(tab.url));
      return row;
    }

    const predictedCategory = isArchivableUrl(tab.url)
      ? categorizeTab(tab, state.settings.customRules)
      : null;

    const row = document.createElement("div");
    const isSelected = state.selectedTabIds.has(tab.id);
    row.className = `item-row${tab.active ? " active-tab" : ""}${isSelected ? " selected-tab" : ""}`;
    row.draggable = true;
    row.title = `${tab.title || "Untitled"}\n${getDomain(tab.url)}${predictedCategory ? ` → ${state.settings.rootFolderName}/${predictedCategory}` : ""}`;

    row.addEventListener("mouseenter", () => scheduleTabPreview(tab, row));
    row.addEventListener("mouseleave", hideTabPreview);
    row.addEventListener("mousedown", hideTabPreview);

    row.addEventListener("dragstart", (e) => {
      hideTabPreview();
      state.dragTabId = tab.id;
      state.dragHandledInside = false;
      row.classList.add("dragging");
      e.dataTransfer.effectAllowed = "move";
      e.dataTransfer.setData("text/plain", String(tab.id));
      if (!tab.pinned) showPinnedDropSlot();
    });
    row.addEventListener("dragend", async (e) => {
      const handled = Boolean(state.dragHandledInside);
      state.dragTabId = null;
      state.dragHandledInside = false;
      row.classList.remove("dragging");
      hidePinnedDropSlot();
      document.querySelectorAll(".folder-header.drop-zone-active").forEach((el) =>
        el.classList.remove("drop-zone-active")
      );
      if (
        shouldDetachTabToNewWindow({
          clientX: e.clientX,
          clientY: e.clientY,
          viewportWidth: window.innerWidth,
          viewportHeight: window.innerHeight,
          dropEffect: e.dataTransfer?.dropEffect,
          handledInside: handled,
        })
      ) {
        await detachTabToNewWindow(tab.id);
      }
    });
    row.addEventListener("contextmenu", (e) => {
      e.preventDefault();
      e.stopPropagation();
      showTabContextMenu(tab, e.clientX, e.clientY);
    });
    row.addEventListener("auxclick", async (e) => {
      if (e.button === 1) {
        e.preventDefault();
        e.stopPropagation();
        await closeTabImmediately(tab.id);
      }
    });

    const content = document.createElement("div");
    content.className = "item-content";

    const titleEl = document.createElement("div");
    titleEl.className = "item-title";
    titleEl.textContent = tab.title || tab.url || "Untitled";

    const metaLine = document.createElement("div");
    metaLine.className = "item-meta-line";

    const domainEl = document.createElement("span");
    domainEl.className = "item-domain";
    domainEl.textContent = getDomain(tab.url) || tab.url || "";

    const rightWrap = document.createElement("div");
    rightWrap.className = "item-right";

    const badgesWrap = document.createElement("div");
    badgesWrap.className = "item-right hide-on-hover";

    if (tab.audible || tab.mutedInfo?.muted) {
      const isMuted = Boolean(tab.mutedInfo?.muted);
      const audioTag = document.createElement("button");
      audioTag.type = "button";
      audioTag.className = `tag-badge audio-toggle${isMuted ? " muted" : ""}`;
      audioTag.textContent = isMuted ? "🔇" : "♪";
      audioTag.title = isMuted ? "Unmute tab" : "Mute tab";
      audioTag.addEventListener("click", async (e) => {
        e.stopPropagation();
        await chrome.tabs.update(tab.id, { muted: !isMuted });
        await fetchAllData();
      });
      badgesWrap.appendChild(audioTag);
    }
    if (isProtected) {
      const protTag = document.createElement("span");
      protTag.className = "tag-badge protected";
      protTag.textContent = "Safe";
      badgesWrap.appendChild(protTag);
    }

    if (state.sortMode === "frequent" && visitCount > 0) {
      const freqTag = document.createElement("span");
      freqTag.className = "tag-badge";
      freqTag.textContent = `${visitCount}×`;
      freqTag.title = `Visited ${visitCount} time(s)`;
      badgesWrap.appendChild(freqTag);
    }

    const ageEl = document.createElement("span");
    ageEl.className = "age-badge";
    const ageMs = typeof displayIdleMs === "number" ? displayIdleMs : idleMs;
    if (tab.active) {
      ageEl.classList.add("active");
      ageEl.textContent = "Active";
    } else {
      ageEl.textContent = formatIdleAge(ageMs);
      if (stale) ageEl.classList.add("stale");
      else if (ageMs >= thresholdMs * 0.6) ageEl.classList.add("aging");
    }
    badgesWrap.appendChild(ageEl);

    const actions = document.createElement("div");
    actions.className = "row-actions";

    if (isArchivableUrl(tab.url)) {
      const saveBtn = document.createElement("button");
      saveBtn.className = "row-btn";
      saveBtn.type = "button";
      saveBtn.textContent = "Save";
      saveBtn.title = `Save to ${state.settings.rootFolderName}/${predictedCategory}`;
      saveBtn.addEventListener("click", async (e) => {
        e.stopPropagation();
        const res = await chrome.runtime.sendMessage({
          type: "ARCHIVE_TAB",
          tabId: tab.id,
        });
        if (res?.ok) {
          showBanner(`Saved to ${state.settings.rootFolderName}/${res.category}`, {
            canUndo: Boolean(res.canUndo),
          });
          fetchAllData();
        } else {
          showBanner(res?.error || "Could not archive tab", { isError: true });
        }
      });
      actions.appendChild(saveBtn);
    }

    const pinBtn = document.createElement("button");
    pinBtn.className = "row-btn";
    pinBtn.type = "button";
    pinBtn.textContent = tab.pinned ? "Unpin" : "Pin";
    pinBtn.addEventListener("click", async (e) => {
      e.stopPropagation();
      await chrome.tabs.update(tab.id, { pinned: !tab.pinned });
    });
    actions.appendChild(pinBtn);

    const closeBtn = document.createElement("button");
    closeBtn.className = "row-btn danger";
    closeBtn.type = "button";
    closeBtn.textContent = "×";
    closeBtn.title = "Close tab";
    closeBtn.addEventListener("click", async (e) => {
      e.preventDefault();
      e.stopPropagation();
      closeBtn.blur();
      await closeTabImmediately(tab.id);
    });
    actions.appendChild(closeBtn);

    rightWrap.append(badgesWrap, actions);
    metaLine.append(domainEl, rightWrap);
    content.append(titleEl, metaLine);

    row.append(createFaviconEl(tab.favIconUrl, tab.url), content);
    row.addEventListener("click", async (e) => {
      if (e.shiftKey) {
        e.preventDefault();
        const ids = state.visibleOpenTabIds;
        const anchorId =
          state.lastClickedTabId !== null && ids.includes(state.lastClickedTabId)
            ? state.lastClickedTabId
            : state.openTabs.find((t) => t.active && ids.includes(t.id))?.id ?? tab.id;
        const fromIdx = ids.indexOf(anchorId);
        const toIdx = ids.indexOf(tab.id);
        if (fromIdx !== -1 && toIdx !== -1) {
          const [start, end] = fromIdx <= toIdx ? [fromIdx, toIdx] : [toIdx, fromIdx];
          if (!e.metaKey && !e.ctrlKey) state.selectedTabIds.clear();
          for (let i = start; i <= end; i += 1) {
            state.selectedTabIds.add(ids[i]);
          }
          renderOpenTabsSection();
          return;
        }
      }
      if (e.metaKey || e.ctrlKey) {
        e.preventDefault();
        if (state.selectedTabIds.has(tab.id)) {
          state.selectedTabIds.delete(tab.id);
        } else {
          state.selectedTabIds.add(tab.id);
        }
        state.lastClickedTabId = tab.id;
        renderOpenTabsSection();
        return;
      }
      if (state.selectedTabIds.size > 0) {
        state.selectedTabIds.clear();
        renderOpenTabsSection();
      }
      state.lastClickedTabId = tab.id;
      await chrome.tabs.update(tab.id, { active: true });
      if (tab.windowId !== undefined) {
        await chrome.windows.update(tab.windowId, { focused: true });
      }
    });

    return row;
  };

  const splitIntoRecent =
    state.activeFilter !== "stale" && !state.searchQuery.trim();

  if (!splitIntoRecent) {
    state.visibleOpenTabIds = filtered.map((item) => item.tab.id);
    for (const item of filtered) {
      container.appendChild(buildTabRow(item));
    }
    return;
  }

  const CHROME_GROUP_COLORS = {
    grey: "#94a3b8",
    blue: "#3b82f6",
    red: "#ef4444",
    yellow: "#eab308",
    green: "#10b981",
    pink: "#ec4899",
    purple: "#a855f7",
    cyan: "#06b6d4",
    orange: "#f97316",
  };
  const groupMetaById = new Map((state.tabGroups || []).map((g) => [g.id, g]));
  const groupedBuckets = new Map();
  const todayTabs = [];
  const recentTabs = [];

  for (const item of filtered) {
    const gid = item.tab.groupId;
    const gMeta = groupMetaById.get(gid);
    const isTopBarStashGroup =
      gMeta && String(gMeta.title || "").trim().toLowerCase() === "tabs" && gMeta.color === "grey";
    if (
      !item.isRemote &&
      typeof gid === "number" &&
      gid > -1 &&
      !isTopBarStashGroup &&
      !state.settings.autoCollapseTopBarGroups
    ) {
      if (!groupedBuckets.has(gid)) groupedBuckets.set(gid, []);
      groupedBuckets.get(gid).push(item);
    } else if (item.displayIdleMs < MS_PER_DAY) {
      todayTabs.push(item);
    } else {
      recentTabs.push(item);
    }
  }

  const orderedIds = [];
  for (const list of groupedBuckets.values()) {
    for (const item of list) orderedIds.push(item.tab.id);
  }
  for (const item of todayTabs) orderedIds.push(item.tab.id);
  for (const item of recentTabs) orderedIds.push(item.tab.id);
  state.visibleOpenTabIds = orderedIds;

  // 1. Live Chrome Tab Groups (merged & recency-sorted alongside saved folders below Open Tabs)
  state.liveTabGroups = [];
  const recencyMap = state.folderLastUsedAt || {};
  const sortedGroupEntries = [...groupedBuckets.entries()].sort(([, itemsA], [, itemsB]) => {
    const maxA = Math.max(...itemsA.map((x) => x.displayTs || 0));
    const maxB = Math.max(...itemsB.map((x) => x.displayTs || 0));
    return maxB - maxA;
  });
  for (const [gid, items] of sortedGroupEntries) {
    const meta = groupMetaById.get(gid) || { id: gid, title: "Tab Group", color: "blue", collapsed: false };
    const groupKey = `tabgroup:${gid}`;
    const groupEl = document.createElement("div");
    groupEl.className = "folder-group";
    const isCollapsed = state.collapsedFolders.has(groupKey) || Boolean(meta.collapsed);
    if (isCollapsed) groupEl.classList.add("collapsed");

    const header = document.createElement("div");
    header.className = "folder-header";
    header.title = `${meta.title || "Tab Group"} (${items.length} tabs) — Click to collapse · Right-click to rename or ungroup`;

    const dot = document.createElement("span");
    dot.className = "folder-dot";
    const col = CHROME_GROUP_COLORS[meta.color] || "#38bdf8";
    dot.style.background = col;
    dot.style.color = col;

    const name = document.createElement("span");
    name.className = "folder-name";
    name.textContent = meta.title || "Tab Group";

    const count = document.createElement("span");
    count.className = "folder-meta";
    count.textContent = String(items.length);

    header.append(createRailFolderIconEl(), dot, name, count, createRailChevronEl());

    // Allow dropping an open tab onto a live Tab Group to add it!
    header.addEventListener("dragover", (e) => {
      if (!state.dragTabId) return;
      e.preventDefault();
      e.dataTransfer.dropEffect = "move";
      header.classList.add("drop-zone-active");
    });
    header.addEventListener("dragleave", () => header.classList.remove("drop-zone-active"));
    header.addEventListener("drop", async (e) => {
      const draggedId = Number(e.dataTransfer.getData("text/plain")) || state.dragTabId;
      if (!draggedId || !chrome.tabs?.group) return;
      e.preventDefault();
      e.stopPropagation();
      state.dragHandledInside = true;
      header.classList.remove("drop-zone-active");
      try {
        await chrome.tabs.group({ groupId: gid, tabIds: [draggedId] });
        touchFolderRecency(groupKey);
        await fetchAllData();
      } catch {
        // Different window or pinned tab
      }
    });

    header.addEventListener("click", async () => {
      const nowCollapsed = groupEl.classList.toggle("collapsed");
      if (nowCollapsed) state.collapsedFolders.add(groupKey);
      else {
        state.collapsedFolders.delete(groupKey);
        touchFolderRecency(groupKey);
      }
      persistCollapsedFolders();
      if (chrome.tabGroups?.update) {
        await chrome.tabGroups.update(gid, { collapsed: nowCollapsed }).catch(() => {});
      }
    });

    header.addEventListener("contextmenu", (e) => {
      e.preventDefault();
      e.stopPropagation();
      closeTabContextMenu();
      const menu = document.createElement("div");
      menu.className = "arc-context-menu";
      menu.setAttribute("role", "menu");
      const addItem = (label, onClick, { danger = false } = {}) => {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = `arc-ctx-item${danger ? " danger" : ""}`;
        btn.textContent = label;
        btn.addEventListener("click", async (ev) => {
          ev.stopPropagation();
          closeTabContextMenu();
          await onClick();
        });
        menu.appendChild(btn);
      };
      addItem("✏️ Rename Group", () => {
        const input = document.createElement("input");
        input.type = "text";
        input.className = "folder-inline-input";
        input.value = meta.title || "";
        let done = false;
        const restore = () => { if (!done) { done = true; input.replaceWith(name); } };
        const commit = async () => {
          if (done) return;
          done = true;
          const nextTitle = input.value.trim();
          if (nextTitle && chrome.tabGroups?.update) {
            await chrome.tabGroups.update(gid, { title: nextTitle }).catch(() => {});
            await fetchAllData();
          } else {
            input.replaceWith(name);
          }
        };
        input.addEventListener("click", (ev) => ev.stopPropagation());
        input.addEventListener("keydown", (ev) => {
          ev.stopPropagation();
          if (ev.key === "Enter") { ev.preventDefault(); commit(); }
          else if (ev.key === "Escape") { ev.preventDefault(); restore(); }
        });
        input.addEventListener("blur", commit);
        name.replaceWith(input);
        input.focus();
        input.select();
      });
      addItem("Ungroup Tabs", async () => {
        const tabIds = items.map((x) => x.tab.id);
        if (chrome.tabs?.ungroup && tabIds.length) {
          await chrome.tabs.ungroup(tabIds).catch(() => {});
          showBanner(`Ungrouped ${tabIds.length} tab(s).`);
          await fetchAllData();
        }
      });
      addItem("Close All Tabs in Group", () => closeTabsWithUndo(items.map((x) => x.tab)), { danger: true });
      document.body.appendChild(menu);
      const rect = menu.getBoundingClientRect();
      menu.style.left = `${Math.min(Math.max(6, e.clientX), Math.max(6, window.innerWidth - rect.width - 8))}px`;
      menu.style.top = `${Math.min(Math.max(6, e.clientY), Math.max(6, window.innerHeight - rect.height - 8))}px`;
      activeContextMenuEl = menu;
    });

    const itemsWrap = document.createElement("div");
    itemsWrap.className = "folder-items";
    for (const item of items) {
      itemsWrap.appendChild(buildTabRow(item));
    }
    groupEl.append(header, itemsWrap);
    const maxTabTs = Math.max(0, ...items.map((x) => x.displayTs || 0));
    const groupRecency = Math.max(Number(recencyMap[groupKey] || 0), maxTabTs);
    state.liveTabGroups.push({ el: groupEl, recency: groupRecency });
  }

  els.openTabsCount.textContent = String(todayTabs.length + recentTabs.length);

  for (const item of todayTabs) {
    container.appendChild(buildTabRow(item));
  }

  if (recentTabs.length > 0) {
    const recentKey = "open:recent-24h";
    const group = document.createElement("div");
    group.className = "folder-group";
    if (state.collapsedFolders.has(recentKey)) {
      group.classList.add("collapsed");
    }

    const header = document.createElement("div");
    header.className = "folder-header";
    const idleDays = state.settings.idleDays || 14;
    const idleLabel = idleDays === 14 ? "2 weeks" : `${idleDays} day${idleDays === 1 ? "" : "s"}`;
    header.title = `Tabs from previous days — stay here for ${idleLabel}, then move to permanent folders`;

    const dot = document.createElement("span");
    dot.className = "folder-dot";
    dot.style.background = "#38bdf8";
    dot.style.color = "#38bdf8";

    const name = document.createElement("span");
    name.className = "folder-name";
    name.textContent = "Recent (Previous Days)";

    const count = document.createElement("span");
    count.className = "folder-meta";
    count.textContent = String(recentTabs.length);

    header.append(createRailFolderIconEl(), dot, name, count, createRailChevronEl());
    header.addEventListener("click", () => {
      const nowCollapsed = group.classList.toggle("collapsed");
      if (nowCollapsed) state.collapsedFolders.add(recentKey);
      else state.collapsedFolders.delete(recentKey);
    });

    const itemsWrap = document.createElement("div");
    itemsWrap.className = "folder-items";
    const recentLimit = state.expandedFolderLimits.get(recentKey) || 4;
    for (const item of recentTabs.slice(0, recentLimit)) {
      itemsWrap.appendChild(buildTabRow(item));
    }
    if (recentTabs.length > recentLimit) {
      const moreBtn = document.createElement("button");
      moreBtn.type = "button";
      moreBtn.className = "folder-show-more";
      moreBtn.textContent = `Show more (+${recentTabs.length - recentLimit})`;
      moreBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        state.expandedFolderLimits.set(recentKey, recentTabs.length);
        renderOpenTabsSection();
      });
      itemsWrap.appendChild(moreBtn);
    } else if (recentLimit > 4 && recentTabs.length > 4) {
      const lessBtn = document.createElement("button");
      lessBtn.type = "button";
      lessBtn.className = "folder-show-more";
      lessBtn.textContent = "Show less";
      lessBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        state.expandedFolderLimits.delete(recentKey);
        renderOpenTabsSection();
      });
      itemsWrap.appendChild(lessBtn);
    }

    group.append(header, itemsWrap);
    container.appendChild(group);
  }
}

function renderDevicesSection() {
  const container = els.devicesList;
  container.innerHTML = "";

  const devices = state.syncedDevices || [];
  let totalMatchedTabs = 0;
  let totalAllTabs = 0;
  const hasSearch = Boolean(state.searchQuery.trim());

  for (const device of devices) {
    const allTabs = [];
    for (const session of device.sessions || []) {
      if (session.window?.tabs) {
        for (const tab of session.window.tabs) {
          allTabs.push({ ...tab, lastModified: session.lastModified || tab.lastModified || 0 });
        }
      } else if (session.tab) {
        allTabs.push({ ...session.tab, lastModified: session.lastModified || 0 });
      }
    }

    totalAllTabs += allTabs.length;
    const matchingTabs = allTabs.filter((t) => {
      if (state.pendingRemoteClosedUrls?.has(`${device.deviceName || ""}::${normalizeUrlForDedup(t.url || "")}`)) {
        return false;
      }
      return matchesSearch(t.title, t.url, device.deviceName);
    });
    if (hasSearch && matchingTabs.length === 0) continue;
    totalMatchedTabs += matchingTabs.length;

    const group = document.createElement("div");
    group.className = "folder-group";
    const devKey = `dev:${device.deviceName}`;
    if (!hasSearch && state.collapsedFolders.has(devKey)) {
      group.classList.add("collapsed");
    }

    const header = document.createElement("div");
    header.className = "folder-header";

    const dot = document.createElement("span");
    dot.className = "folder-dot";
    dot.style.background = "#a78bfa";
    dot.style.color = "#a78bfa";

    const name = document.createElement("span");
    name.className = "folder-name";
    name.textContent = device.deviceName || "Synced Device";

    const count = document.createElement("span");
    count.className = "folder-meta";
    count.textContent = String(matchingTabs.length);

    header.append(createRailFolderIconEl(), dot, name, count, createRailChevronEl());
    header.addEventListener("click", () => {
      if (state.collapsedFolders.has(devKey)) {
        state.collapsedFolders.delete(devKey);
        group.classList.remove("collapsed");
      } else {
        state.collapsedFolders.add(devKey);
        group.classList.add("collapsed");
      }
    });

    const itemsWrap = document.createElement("div");
    itemsWrap.className = "folder-items";

    for (const tab of matchingTabs) {
      const row = document.createElement("div");
      row.className = "item-row";
      row.title = `${tab.title || tab.url}\n${tab.url || ""}`;

      const content = document.createElement("div");
      content.className = "item-content";

      const titleEl = document.createElement("div");
      titleEl.className = "item-title";
      titleEl.textContent = tab.title || tab.url || "Untitled";

      const metaLine = document.createElement("div");
      metaLine.className = "item-meta-line";

      const domainEl = document.createElement("span");
      domainEl.className = "item-domain";
      domainEl.textContent = getDomain(tab.url) || tab.url || "";

  const actions = document.createElement("div");
      actions.className = "row-actions";
      const isMobileDevice = /iphone|ipad|android|pixel|galaxy/i.test(device.deviceName || "");
      if (isArchivableUrl(tab.url)) {
        const saveBtn = document.createElement("button");
        saveBtn.className = "row-btn";
        saveBtn.type = "button";
        saveBtn.textContent = "Save";
        saveBtn.addEventListener("click", async (e) => {
          e.stopPropagation();
          const res = await chrome.runtime.sendMessage({
            type: "SAVE_EXTERNAL_URL",
            url: tab.url,
            title: tab.title,
          });
          if (res?.ok) {
            showBanner(`Saved to ${state.settings.rootFolderName}/${res.category}`);
            fetchAllData();
          }
        });
        actions.appendChild(saveBtn);
      }

      if (!isMobileDevice && tab.url) {
        const closeRemoteBtn = document.createElement("button");
        closeRemoteBtn.className = "row-btn danger";
        closeRemoteBtn.type = "button";
        closeRemoteBtn.textContent = "×";
        closeRemoteBtn.title = `Close this tab on ${device.deviceName || "other Mac"}`;
        closeRemoteBtn.addEventListener("click", async (e) => {
          e.stopPropagation();
          row.style.opacity = "0.35";
          row.style.pointerEvents = "none";
          const res = await chrome.runtime
            .sendMessage({
              type: "REMOTE_CLOSE_TAB",
              url: tab.url,
              deviceName: device.deviceName || "other Mac",
            })
            .catch(() => null);
          if (res?.ok) {
            state.pendingRemoteClosedUrls = state.pendingRemoteClosedUrls || new Set();
            state.pendingRemoteClosedUrls.add(`${device.deviceName || ""}::${normalizeUrlForDedup(tab.url)}`);
            row.remove();
            showBanner(`Sent close to ${device.deviceName || "other Mac"} (syncs in a few seconds).`);
          } else {
            row.style.opacity = "";
            row.style.pointerEvents = "";
            showBanner("Failed to queue remote close.", { isError: true });
          }
        });
        actions.appendChild(closeRemoteBtn);
      }

      metaLine.append(domainEl, actions);
      content.append(titleEl, metaLine);

      row.append(createFaviconEl(tab.favIconUrl, tab.url), content);
      row.addEventListener("click", () => openOrFocusUrl(tab.url));

      itemsWrap.appendChild(row);
    }

    group.append(header, itemsWrap);
    container.appendChild(group);
  }

  els.devicesCount.textContent = String(totalMatchedTabs);
  els.tabCountDevices.textContent = String(totalAllTabs);

  if (totalMatchedTabs === 0) {
    const empty = document.createElement("div");
    empty.className = "empty-state";
    empty.textContent = hasSearch
      ? "No tabs from other devices match your search."
      : "No other synced devices found yet. Enable Chrome Sync (Open Tabs) on your other devices.";
    container.appendChild(empty);
  }
}

// --- Ask Gemini Inline Drawer ---

els.openGeminiTabBtn.addEventListener("click", async () => {
  const prompt = els.aiPrompt.value.trim();
  if (prompt) {
    try {
      await navigator.clipboard.writeText(prompt);
      showBanner("Prompt copied — paste into Gemini tab.");
    } catch {
      // Ignore clipboard error
    }
  }
  await chrome.tabs.create({ url: "https://gemini.google.com/app" });
});

function setAiDrawerOpen(open) {
  state.aiOpen = open;
  els.aiDockToggle.classList.toggle("hidden", open);
  els.aiDockBody.classList.toggle("hidden", !open);
  els.aiDockToggle.setAttribute("aria-expanded", String(open));
  els.railAiBtn?.classList.toggle("active", open);
  els.railAskAiFab?.classList.toggle("on", open);
  els.railAskAiFab?.setAttribute("aria-expanded", String(open));
  if (open) {
    els.aiPrompt.focus();
  }
}

function showAiResponse(text, { showOpenWeb = false, markdown = false } = {}) {
  els.aiResponseText.dataset.rawText = text || "";
  if (markdown) {
    els.aiResponseText.classList.add("md-body");
    els.aiResponseText.innerHTML = renderSafeMarkdown(text);
  } else {
    els.aiResponseText.classList.remove("md-body");
    els.aiResponseText.textContent = text;
  }
  els.aiOpenWebBtn.classList.toggle("hidden", !showOpenWeb);
  els.aiResponseBox.classList.remove("hidden");
}

async function getActiveTabContext() {
  if (!els.aiIncludeTab.checked) return null;
  const active = state.openTabs.find((t) => t.active && isArchivableUrl(t.url));
  if (!active) return null;
  return { title: active.title || "", url: active.url };
}

els.aiDockToggle.addEventListener("click", () => setAiDrawerOpen(true));
els.aiDockClose.addEventListener("click", () => setAiDrawerOpen(false));

els.aiClearRespBtn.addEventListener("click", () => {
  els.aiResponseBox.classList.add("hidden");
});

els.aiCopyBtn.addEventListener("click", async () => {
  try {
    const raw = els.aiResponseText.dataset.rawText || els.aiResponseText.textContent || "";
    await navigator.clipboard.writeText(raw);
    showBanner("Copied to clipboard.");
  } catch {
    showBanner("Copy failed.", { isError: true });
  }
});

els.aiOpenWebBtn.addEventListener("click", async () => {
  if (state.lastAiPrompt) {
    try {
      await navigator.clipboard.writeText(state.lastAiPrompt);
    } catch {
      // Ignore clipboard failure
    }
  }
  await chrome.tabs.create({ url: "https://gemini.google.com/app" });
});

els.aiPrompt.addEventListener("keydown", (e) => {
  if (e.key === "Enter" && !e.shiftKey) {
    e.preventDefault();
    els.aiForm.requestSubmit();
  }
});

els.aiForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  const prompt = els.aiPrompt.value.trim();
  if (!prompt) return;

  const pageContext = await getActiveTabContext();
  state.lastAiPrompt = pageContext
    ? `${prompt}\n\nTab: ${pageContext.title} (${pageContext.url})`
    : prompt;

  els.aiSendBtn.disabled = true;
  try {
    showAiResponse("Thinking with Gemini...");
    const res = await chrome.runtime.sendMessage({
      type: "ASK_GEMINI",
      prompt,
      pageContext,
    });
    if (res?.ok) {
      showAiResponse(res.reply, { markdown: true });
      els.aiPrompt.value = "";
    } else if (res?.needsSetup) {
      showAiResponse(
        "Add your free Gemini API key in Settings for inline answers — or click 'Open Gemini Web' to paste your prompt directly!",
        { showOpenWeb: true }
      );
    } else {
      showAiResponse(`Gemini error: ${res?.error || "Request failed"}`, { showOpenWeb: true });
    }
  } finally {
    els.aiSendBtn.disabled = false;
  }
});

// --- Main Toolbar Event Wiring & Search Keyboard Nav ---

function getNavigableSearchRows() {
  const root = document.getElementById("scroll-area");
  if (!root) return [];
  return [...root.querySelectorAll(".item-row")].filter((el) => el.offsetParent !== null);
}

function applySearchKeyboardHighlight() {
  const rows = getNavigableSearchRows();
  rows.forEach((r) => r.classList.remove("kb-focus"));
  if (state.searchNavIndex < 0 || rows.length === 0) return;
  const clamped = Math.max(0, Math.min(state.searchNavIndex, rows.length - 1));
  state.searchNavIndex = clamped;
  const activeRow = rows[clamped];
  if (activeRow) {
    activeRow.classList.add("kb-focus");
    activeRow.scrollIntoView({ block: "nearest" });
  }
}

els.searchInput.addEventListener("input", () => {
  state.searchQuery = els.searchInput.value;
  const hasQ = Boolean(state.searchQuery);
  els.searchClearBtn.classList.toggle("hidden", !hasQ);
  els.searchKbd.classList.toggle("hidden", hasQ);
  state.searchNavIndex = state.searchQuery.trim() ? 0 : -1;
  renderAll();
  applySearchKeyboardHighlight();
});

els.searchInput.addEventListener("keydown", (e) => {
  if (e.key === "ArrowDown") {
    const rows = getNavigableSearchRows();
    if (!rows.length) return;
    e.preventDefault();
    state.searchNavIndex = state.searchNavIndex < 0 ? 0 : (state.searchNavIndex + 1) % rows.length;
    applySearchKeyboardHighlight();
  } else if (e.key === "ArrowUp") {
    const rows = getNavigableSearchRows();
    if (!rows.length) return;
    e.preventDefault();
    state.searchNavIndex =
      state.searchNavIndex <= 0 ? rows.length - 1 : state.searchNavIndex - 1;
    applySearchKeyboardHighlight();
  } else if (e.key === "Enter") {
    const rows = getNavigableSearchRows();
    if (!rows.length) return;
    e.preventDefault();
    const target = rows[state.searchNavIndex >= 0 ? state.searchNavIndex : 0];
    if (target) target.click();
  } else if (e.key === "Escape") {
    if (state.searchQuery) {
      e.preventDefault();
      els.searchClearBtn.click();
    } else {
      state.searchNavIndex = -1;
      applySearchKeyboardHighlight();
      els.searchInput.blur();
    }
  }
});

els.searchClearBtn.addEventListener("click", () => {
  els.searchInput.value = "";
  state.searchQuery = "";
  state.searchNavIndex = -1;
  els.searchClearBtn.classList.add("hidden");
  els.searchKbd.classList.remove("hidden");
  renderAll();
  els.searchInput.focus();
});

document.addEventListener("keydown", (e) => {
  const tag = document.activeElement?.tagName;
  const isTyping = tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT";
  if (!isTyping && (e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "z") {
    e.preventDefault();
    if (e.shiftKey) runRedoShortcut();
    else runUndoShortcut();
    return;
  }
  if (!isTyping && e.ctrlKey && !e.metaKey && e.key.toLowerCase() === "y") {
    e.preventDefault();
    runRedoShortcut();
    return;
  }
  if ((e.key === "/" && !isTyping) || ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k")) {
    e.preventDefault();
    els.searchInput.focus();
    els.searchInput.select();
  } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "j") {
    e.preventDefault();
    setAiDrawerOpen(!state.aiOpen);
  } else if (!isTyping && !e.metaKey && !e.ctrlKey && !e.altKey && e.key.toLowerCase() === "t") {
    e.preventDefault();
    cycleThemeMode();
  } else if ((e.metaKey || e.ctrlKey) && e.shiftKey && e.key.toLowerCase() === "c") {
    e.preventDefault();
    const activeTab = state.openTabs.find((t) => t.active);
    if (activeTab?.url) {
      copyUrlToClipboard(unwrapTab(activeTab).url);
    }
  } else if (e.altKey && !isTyping && e.key >= "1" && e.key <= "9") {
    const visible = getVisibleSpaces(state.settings);
    const idx = Number(e.key) - 1;
    if (visible[idx]) {
      e.preventDefault();
      selectSpace(visible[idx].id);
    }
  } else if (e.key === "Escape" && state.helpOpen) {
    setHelpPopoverOpen(false);
  } else if (e.key === "Escape" && activeContextMenuEl) {
    closeTabContextMenu();
  } else if (e.key === "Escape" && state.selectedTabIds.size > 0) {
    clearTabSelection(true);
  } else if (e.key === "Escape" && state.searchQuery) {
    els.searchClearBtn.click();
  } else if ((e.metaKey || e.ctrlKey) && (e.key === "=" || e.key === "+")) {
    e.preventDefault();
    adjustFontSize(1);
  } else if ((e.metaKey || e.ctrlKey) && e.key === "-") {
    e.preventDefault();
    adjustFontSize(-1);
  }
});

document.querySelectorAll(".filter-pill").forEach((pill) => {
  pill.addEventListener("click", () => {
    document.querySelectorAll(".filter-pill").forEach((p) => p.classList.remove("active"));
    pill.classList.add("active");
    state.activeFilter = pill.dataset.filter || "all";
    renderAll();
    document.getElementById("scroll-area").scrollTop = 0;
  });
});

async function runOrganizeAction(messageType, buttonEl) {
  buttonEl.disabled = true;
  try {
    const res = await chrome.runtime.sendMessage({ type: messageType });
    if (res?.ok && res.summary) {
      const s = res.summary;
      if (s.totalProcessed === 0) {
        showBanner(
          messageType === "ORGANIZE_ALL_NOW"
            ? "No open tabs older than 1 hour to organize."
            : `All clean — 0 tabs idle ≥ ${s.thresholdDays}d.`
        );
      } else {
        const dupNote = s.duplicateCount ? `, ${s.duplicateCount} already saved` : "";
        showBanner(`Organized ${s.bookmarkedCount} tab(s) into folders${dupNote} (tabs kept open).`, {
          canUndo: Boolean(s.canUndo),
        });
      }
      await fetchAllData();
    } else {
      showBanner(res?.error || "Organize failed", { isError: true });
    }
  } catch (err) {
    showBanner(err?.message || "Organize failed", { isError: true });
  } finally {
    buttonEl.disabled = false;
  }
}

els.organizeAllBtn.addEventListener("click", () =>
  runOrganizeAction("ORGANIZE_ALL_NOW", els.organizeAllBtn)
);
els.organizeStaleBtn.addEventListener("click", () =>
  runOrganizeAction("ORGANIZE_NOW", els.organizeStaleBtn)
);

els.dedupBtn.addEventListener("click", async () => {
  const res = await chrome.runtime.sendMessage({ type: "CLOSE_DUPLICATES" });
  if (res?.ok) {
    if (res.closedCount > 0) {
      showBanner(`Closed ${res.closedCount} duplicate tab(s).`, {
        canUndo: Boolean(res.canUndo),
      });
      await fetchAllData();
    } else {
      showBanner("No duplicate open tabs found.");
    }
  }
});

els.undoBtn.addEventListener("click", async () => {
  if (state.undoKind === "tidy") {
    const curWin = await chrome.windows.getCurrent().catch(() => null);
    const res = await chrome.runtime.sendMessage({
      type: "UNGROUP_TOP_BAR",
      windowId: curWin?.id,
    });
    if (res?.ok) {
      showBanner(`Ungrouped ${res.ungroupedCount || 0} tab(s).`);
      await fetchAllData();
    } else {
      showBanner(res?.error || "Could not ungroup tabs.", { isError: true });
    }
    return;
  }
  if (state.undoKind === "calendar") {
    const res = await chrome.runtime.sendMessage({ type: "CALENDAR_UNDO_PUSH" });
    if (res?.ok) {
      showBanner(`Restored "${res.summary || "event"}" to original time.`);
      await fetchCalendarEvents();
    } else {
      showBanner(res?.error || "Could not undo calendar change.", { isError: true });
    }
    return;
  }
  if (state.undoKind === "history" || undoStack.length > 0) {
    await runUndoShortcut();
    return;
  }
  const res = await chrome.runtime.sendMessage({ type: "UNDO_LAST" });
  if (res?.ok) {
    showBanner(`Restored ${res.restoredTabs} tab(s).`);
    await fetchAllData();
  }
});

async function toggleCalendarPanel(forceState) {
  const next = typeof forceState === "boolean" ? forceState : !state.calendar.open;
  state.calendar.open = next;
  state.settings.calendarPanelOpen = next;
  syncCalendarUi();
  saveSettings({ calendarPanelOpen: next });
  if (next) {
    await fetchCalendarEvents();
  }
}

els.calendarToggleBtn.addEventListener("click", () => toggleCalendarPanel());
els.calCloseBtn.addEventListener("click", () => toggleCalendarPanel(false));
els.calRefreshBtn.addEventListener("click", () => fetchCalendarEvents());
els.calPrevBtn.addEventListener("click", () => {
  state.calendar.dayOffset -= 1;
  fetchCalendarEvents();
});
els.calNextBtn.addEventListener("click", () => {
  state.calendar.dayOffset += 1;
  fetchCalendarEvents();
});
els.calTitleBtn.addEventListener("click", () => {
  if (state.calendar.dayOffset !== 0) {
    state.calendar.dayOffset = 0;
    fetchCalendarEvents();
  }
});

// Draggable bottom handle to resize/expand the Calendar box (persisted in sync storage)
(() => {
  const handle = els.calResizeHandle;
  if (!handle) return;

  handle.addEventListener("dblclick", () => {
    state.settings.calendarHeightPx = 0;
    applyCalendarHeight(0);
    saveSettings({ calendarHeightPx: 0 });
  });

  handle.addEventListener("pointerdown", (e) => {
    e.preventDefault();
    const startY = e.clientY;
    const startH = els.calendarEventsList.getBoundingClientRect().height;
    handle.classList.add("resizing");
    handle.setPointerCapture?.(e.pointerId);

    const onMove = (ev) => {
      const nextH = Math.min(420, Math.max(54, Math.round(startH + (ev.clientY - startY))));
      state.settings.calendarHeightPx = nextH;
      applyCalendarHeight(nextH);
    };

    const onUp = () => {
      handle.classList.remove("resizing");
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      saveSettings({ calendarHeightPx: state.settings.calendarHeightPx || 0 });
    };

    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
  });
})();

els.newTabBtn.addEventListener("click", () => chrome.tabs.create({}));
els.reorgBookmarksBtn?.addEventListener("click", async (e) => {
  e.stopPropagation();
  els.reorgBookmarksBtn.disabled = true;
  els.reorgBookmarksBtn.textContent = "Sorting…";
  try {
    const res = await chrome.runtime.sendMessage({ type: "REORGANIZE_ALL_BOOKMARKS" });
    if (res?.ok) {
      showBanner(
        `Organized ${res.totalOrganized} bookmarks into ${res.folderCount} folders (removed ${res.removedDuplicates} duplicates).`
      );
      await fetchAllData();
    } else {
      showBanner(res?.error || "Reorganization failed.", { isError: true });
    }
  } finally {
    els.reorgBookmarksBtn.disabled = false;
    els.reorgBookmarksBtn.textContent = "Reorg";
  }
});
els.newFolderBtn?.addEventListener("click", (e) => {
  e.stopPropagation();
  startNewFolderInline(state.settings.rootFolderName, els.bookmarksList, els.sectionBookmarks);
});
els.newArcFolderBtn?.addEventListener("click", (e) => {
  e.stopPropagation();
  startNewFolderInline(ARC_IMPORT_ROOT_NAME, els.arcList, els.sectionArc);
});
els.pinActiveToSpaceBtn?.addEventListener("click", async () => {
  const space = getActiveSpace();
  if (space.id === "all") return;
  const activeTab = state.openTabs.find((t) => t.active);
  if (!activeTab) {
    showBanner("No active tab to pin.", { isError: true });
    return;
  }
  const realTab = unwrapTab(activeTab);
  if (!isArchivableUrl(realTab.url)) {
    showBanner("Internal browser pages cannot be pinned to a Space.", { isError: true });
    return;
  }
  const currentPins = getPinsForSpace(space);
  const norm = normalizeUrlForDedup(realTab.url);
  if (currentPins.some((p) => normalizeUrlForDedup(p.url) === norm)) {
    showBanner(`Already pinned in ${space.displayName}.`);
    return;
  }
  const shortTitle = (realTab.title || getDomain(realTab.url) || "Pinned").split(/[—–|·-]/)[0].trim().slice(0, 28);
  const nextList = [...currentPins, { title: shortTitle || getDomain(realTab.url), url: realTab.url }];
  const nextSpacePins = { ...(state.settings.spacePins || {}), [space.id]: nextList };
  state.settings.spacePins = nextSpacePins;
  await saveSettings({ spacePins: nextSpacePins });
  renderSpacePins();
  showBanner(`Pinned "${shortTitle}" to ${space.displayName}.`);
});
els.spaceDashboardBtn?.addEventListener("click", () => {
  const space = getActiveSpace();
  const dash = state.settings.spaceDashboards?.[space.id] || space.dashboard;
  if (dash?.url) openOrFocusUrl(dash.url);
});
els.spaceDashboardBtn?.addEventListener("contextmenu", async (e) => {
  e.preventDefault();
  e.stopPropagation();
  const space = getActiveSpace();
  const current = state.settings.spaceDashboards?.[space.id] || space.dashboard || { label: `${space.displayName} Dash`, url: "" };
  const nextUrl = window.prompt(`Dashboard URL for ${space.displayName} Space:`, current.url || "https://");
  if (!nextUrl || !/^https?:\/\//i.test(nextUrl.trim())) return;
  const nextDashboards = {
    ...(state.settings.spaceDashboards || {}),
    [space.id]: { label: current.label || `${space.displayName} Dash`, url: nextUrl.trim() },
  };
  state.settings.spaceDashboards = nextDashboards;
  await saveSettings({ spaceDashboards: nextDashboards });
  renderSpacePins();
  showBanner(`Updated ${space.displayName} dashboard URL.`);
});
async function cycleThemeMode() {
  const cur = state.settings.themeMode || "auto";
  const next = THEME_MODES[(THEME_MODES.indexOf(cur) + 1) % THEME_MODES.length];
  state.settings.themeMode = next;
  applyAppearance(state.settings);
  await saveSettings({ themeMode: next });
  showBanner(`Theme: ${THEME_META[next]?.label || next}`);
}

function openThemeContextMenu(clientX, clientY, anchorEl = null) {
  const alreadyThemeMenu = activeContextMenuEl?.dataset?.menuKind === "theme-settings";
  closeTabContextMenu();
  if (alreadyThemeMenu && anchorEl) return;

  const menu = document.createElement("div");
  menu.className = "arc-context-menu";
  menu.dataset.menuKind = "theme-settings";
  menu.setAttribute("role", "menu");
  const cur = state.settings.themeMode || "auto";
  for (const mode of THEME_MODES) {
    const meta = THEME_META[mode] || { label: mode, icon: "•" };
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "arc-ctx-item";
    btn.innerHTML = `<span>${meta.icon} ${meta.label}${cur === mode ? " ✓" : ""}</span>`;
    btn.addEventListener("click", async () => {
      closeTabContextMenu();
      state.settings.themeMode = mode;
      applyAppearance(state.settings);
      await saveSettings({ themeMode: mode });
    });
    menu.appendChild(btn);
  }

  const sep = document.createElement("div");
  sep.className = "arc-ctx-sep";
  menu.appendChild(sep);

  const layoutBtn = document.createElement("button");
  layoutBtn.type = "button";
  layoutBtn.className = "arc-ctx-item";
  const isRail = isRailLayout();
  layoutBtn.textContent = isRail ? "☰ Switch to Classic Layout" : "◫ Switch to Prism Rail";
  layoutBtn.addEventListener("click", async () => {
    closeTabContextMenu();
    await switchSidebarLayout(isRail ? "classic" : "rail");
  });
  menu.appendChild(layoutBtn);

  const settingsBtn = document.createElement("button");
  settingsBtn.type = "button";
  settingsBtn.className = "arc-ctx-item";
  settingsBtn.textContent = "⚙ Open Sidebar Settings...";
  settingsBtn.addEventListener("click", () => {
    closeTabContextMenu();
    chrome.runtime.openOptionsPage();
  });
  menu.appendChild(settingsBtn);

  menu.addEventListener("click", (e) => e.stopPropagation());
  document.body.appendChild(menu);
  const rect = menu.getBoundingClientRect();
  let left = clientX;
  let top = clientY;
  if (anchorEl) {
    const a = anchorEl.getBoundingClientRect();
    left = a.left;
    top = a.top > rect.height + 12 ? a.top - rect.height - 6 : a.bottom + 6;
  }
  menu.style.left = `${Math.min(Math.max(6, left), Math.max(6, window.innerWidth - rect.width - 8))}px`;
  menu.style.top = `${Math.min(Math.max(6, top), Math.max(6, window.innerHeight - rect.height - 8))}px`;
  activeContextMenuEl = menu;
}

els.themeToggleBtn.addEventListener("click", (e) => {
  e.preventDefault();
  e.stopPropagation();
  openThemeContextMenu(e.clientX, e.clientY, els.themeToggleBtn);
});
els.themeToggleBtn.addEventListener("contextmenu", (e) => {
  e.preventDefault();
  e.stopPropagation();
  openThemeContextMenu(e.clientX, e.clientY, els.themeToggleBtn);
});
els.railThemeBtn?.addEventListener("click", (e) => {
  e.preventDefault();
  e.stopPropagation();
  openThemeContextMenu(e.clientX, e.clientY, els.railThemeBtn);
});
els.railThemeBtn?.addEventListener("contextmenu", (e) => {
  e.preventDefault();
  e.stopPropagation();
  openThemeContextMenu(e.clientX, e.clientY, els.railThemeBtn);
});

// --- Prism Rail Event Wiring ---

function setHelpPopoverOpen(open) {
  state.helpOpen = Boolean(open);
  els.shortcutsPopover?.classList.toggle("hidden", !state.helpOpen);
  els.railHelpBtn?.classList.toggle("active", state.helpOpen);
  els.railHelpBtn?.setAttribute("aria-expanded", String(state.helpOpen));
}

async function switchSidebarLayout(next) {
  state.settings.sidebarLayout = next;
  if (next === "classic") {
    state.railView = "feed";
    state.activeFilter = "all";
    document.querySelectorAll(".filter-pill").forEach((b) => {
      b.classList.toggle("active", b.dataset.filter === "all");
    });
    setHelpPopoverOpen(false);
  }
  applyAppearance(state.settings);
  renderAll();
  await saveSettings({ sidebarLayout: next });
  await fetchAllData();
  showBanner(next === "rail" ? "Switched to Prism Rail layout." : "Switched to Classic layout.");
}

els.layoutToggleBtn?.addEventListener("click", async () => {
  await switchSidebarLayout(isRailLayout() ? "classic" : "rail");
});

els.topbarNewTabBtn?.addEventListener("click", () => chrome.tabs.create({}));
els.railNewTabBtn?.addEventListener("click", () => chrome.tabs.create({}));
els.railHomeBtn?.addEventListener("click", () => els.dashboardBtn?.click());

document.querySelectorAll(".rail-btn[data-rail-view]").forEach((btn) => {
  btn.addEventListener("click", () => {
    setHelpPopoverOpen(false);
    setRailView(btn.dataset.railView || "feed");
  });
});

els.railSpacesBtn?.addEventListener("click", async () => {
  setHelpPopoverOpen(false);
  if (state.railView !== "feed") {
    state.settings.railSpacesExpanded = true;
    state.railSpacesShowAll = true;
    setRailView("feed");
    await saveSettings({ railSpacesExpanded: true });
    return;
  }
  if (state.settings.railSpacesExpanded === false) {
    state.settings.railSpacesExpanded = true;
    state.railSpacesShowAll = false;
  } else if (!state.railSpacesShowAll) {
    state.railSpacesShowAll = true;
  } else {
    state.railSpacesShowAll = false;
    state.settings.railSpacesExpanded = false;
  }
  renderRailSpacesStack();
  await saveSettings({ railSpacesExpanded: state.settings.railSpacesExpanded });
});

els.railAiBtn?.addEventListener("click", () => {
  setHelpPopoverOpen(false);
  setAiDrawerOpen(!state.aiOpen);
});

els.railAskAiFab?.addEventListener("click", () => {
  setHelpPopoverOpen(false);
  setAiDrawerOpen(!state.aiOpen);
});

els.railCalBtn?.addEventListener("click", () => {
  setHelpPopoverOpen(false);
  toggleCalendarPanel();
});

els.railOrganizeBtn?.addEventListener("click", () => {
  setHelpPopoverOpen(false);
  runOrganizeAction("ORGANIZE_ALL_NOW", els.railOrganizeBtn);
});

els.railHelpBtn?.addEventListener("click", (e) => {
  e.stopPropagation();
  setHelpPopoverOpen(!state.helpOpen);
});
els.shortcutsCloseBtn?.addEventListener("click", () => setHelpPopoverOpen(false));
els.shortcutsPopover?.addEventListener("click", (e) => e.stopPropagation());
document.addEventListener("click", () => {
  if (state.helpOpen) setHelpPopoverOpen(false);
});

els.railSettingsBtn?.addEventListener("click", () => chrome.runtime.openOptionsPage());
els.railSettingsBtn?.addEventListener("contextmenu", (e) => {
  e.preventDefault();
  e.stopPropagation();
  openThemeContextMenu(e.clientX, e.clientY);
});

els.railPinActiveBtn?.addEventListener("click", async () => {
  const activeTab = state.openTabs.find((t) => t.active);
  if (!activeTab) {
    setRailView("apps");
    return;
  }
  if (activeTab.pinned) {
    showBanner("Active tab is already pinned.");
    return;
  }
  const real = unwrapTab(activeTab);
  await chrome.tabs.update(activeTab.id, { pinned: true });
  if (isArchivableUrl(real.url)) {
    await chrome.runtime
      .sendMessage({
        type: "SYNC_PINNED_FAVORITE",
        action: "upsert",
        url: real.url,
        title: real.title || real.url,
      })
      .catch(() => {});
  }
  pushUndoAction(
    `Pin "${(real.title || getDomain(real.url)).slice(0, 22)}"`,
    async () => {
      await chrome.tabs.update(activeTab.id, { pinned: false }).catch(() => {});
    },
    async () => {
      await chrome.tabs.update(activeTab.id, { pinned: true }).catch(() => {});
    }
  );
  showBanner("Pinned active tab.");
  await fetchAllData();
});
els.railPinActiveBtn?.addEventListener("contextmenu", (e) => {
  e.preventDefault();
  e.stopPropagation();
  setRailView("apps");
});
els.dashboardBtn?.addEventListener("click", async () => {
  const homeUrl = chrome.runtime.getURL("home.html");
  const existing = state.openTabs.find((t) => isCommandDashboardTab(t));
  if (existing) {
    await chrome.tabs.update(existing.id, { active: true });
    if (existing.windowId !== undefined) {
      await chrome.windows.update(existing.windowId, { focused: true });
    }
  } else {
    await chrome.tabs.create({ url: homeUrl, active: true });
  }
});
els.refreshBtn.addEventListener("click", () => {
  fetchAllData();
});
els.settingsBtn.addEventListener("click", () => chrome.runtime.openOptionsPage());
els.fontDecBtn.addEventListener("click", () => adjustFontSize(-1));
els.fontIncBtn.addEventListener("click", () => adjustFontSize(1));
async function runTidyTopBar(overrideMode = null) {
  try {
    const curWin = await chrome.windows.getCurrent().catch(() => null);
    const msg = { type: "TIDY_TOP_BAR", windowId: curWin?.id };
    if (overrideMode === "space" || overrideMode === "stash") {
      msg.mode = overrideMode;
    }
    const res = await chrome.runtime.sendMessage(msg);
    await fetchAllData();
    if (!res?.ok) {
      showBanner(res?.error || "Could not tidy top tab bar.", { isError: true });
      return;
    }
    if (res.totalGroupedTabs > 0) {
      const grpWord = res.collapsedGroups === 1 ? "collapsed group" : "collapsed groups";
      showBanner(
        `Tidied ${res.totalGroupedTabs} tabs into ${res.collapsedGroups} ${grpWord}.`,
        { canUndo: true, undoKind: "tidy" }
      );
    } else {
      showBanner("No tabs to tidy in this window.");
    }
  } catch (err) {
    showBanner(err?.message || "Could not tidy top tab bar.", { isError: true });
  }
}

async function runUngroupTopBar() {
  try {
    const curWin = await chrome.windows.getCurrent().catch(() => null);
    const res = await chrome.runtime.sendMessage({
      type: "UNGROUP_TOP_BAR",
      windowId: curWin?.id,
    });
    await fetchAllData();
    if (!res?.ok) {
      showBanner(res?.error || "Could not ungroup tabs.", { isError: true });
      return;
    }
    showBanner(
      res.ungroupedCount > 0
        ? `Ungrouped ${res.ungroupedCount} tab(s).`
        : "No tab groups in this window."
    );
  } catch (err) {
    showBanner(err?.message || "Could not ungroup tabs.", { isError: true });
  }
}

function openTidyTopBarContextMenu(clientX, clientY) {
  closeTabContextMenu();

  const menu = document.createElement("div");
  menu.className = "arc-context-menu";
  menu.dataset.menuKind = "tidy-top-bar";
  menu.setAttribute("role", "menu");

  const curMode = state.settings.topBarGroupMode || "space";
  const autoCollapse = Boolean(state.settings.autoCollapseTopBarGroups);

  const spaceItem = document.createElement("button");
  spaceItem.type = "button";
  spaceItem.className = "arc-ctx-item";
  spaceItem.textContent = `◫ Group by Space${curMode === "space" ? " ✓" : ""}`;
  spaceItem.addEventListener("click", async () => {
    closeTabContextMenu();
    state.settings.topBarGroupMode = "space";
    await saveSettings({ topBarGroupMode: "space" });
    await runTidyTopBar("space");
  });
  menu.appendChild(spaceItem);

  const stashItem = document.createElement("button");
  stashItem.type = "button";
  stashItem.className = "arc-ctx-item";
  stashItem.textContent = `📦 Single Collapsed Stash${curMode === "stash" ? " ✓" : ""}`;
  stashItem.addEventListener("click", async () => {
    closeTabContextMenu();
    state.settings.topBarGroupMode = "stash";
    await saveSettings({ topBarGroupMode: "stash" });
    await runTidyTopBar("stash");
  });
  menu.appendChild(stashItem);

  const sep = document.createElement("div");
  sep.className = "arc-ctx-sep";
  menu.appendChild(sep);

  const autoItem = document.createElement("button");
  autoItem.type = "button";
  autoItem.className = "arc-ctx-item";
  autoItem.textContent = `Auto-collapse on tab switch${autoCollapse ? " ✓" : ""}`;
  autoItem.addEventListener("click", async () => {
    closeTabContextMenu();
    const next = !autoCollapse;
    state.settings.autoCollapseTopBarGroups = next;
    await saveSettings({ autoCollapseTopBarGroups: next });
    showBanner(
      next
        ? "Auto-collapse on tab switch enabled."
        : "Auto-collapse on tab switch disabled."
    );
  });
  menu.appendChild(autoItem);

  const ungroupItem = document.createElement("button");
  ungroupItem.type = "button";
  ungroupItem.className = "arc-ctx-item";
  ungroupItem.textContent = "↩ Ungroup all tabs in window";
  ungroupItem.addEventListener("click", async () => {
    closeTabContextMenu();
    await runUngroupTopBar();
  });
  menu.appendChild(ungroupItem);

  menu.addEventListener("click", (e) => e.stopPropagation());
  document.body.appendChild(menu);
  const rect = menu.getBoundingClientRect();
  menu.style.left = `${Math.min(Math.max(6, clientX), Math.max(6, window.innerWidth - rect.width - 8))}px`;
  menu.style.top = `${Math.min(Math.max(6, clientY), Math.max(6, window.innerHeight - rect.height - 8))}px`;
  activeContextMenuEl = menu;
}

els.tidyTopBarBtn?.addEventListener("click", () => {
  runTidyTopBar();
});
els.tidyTopBarBtn?.addEventListener("contextmenu", (e) => {
  e.preventDefault();
  e.stopPropagation();
  openTidyTopBarContextMenu(e.clientX, e.clientY);
});

els.sortTabsBtn.addEventListener("click", () => {
  const order = ["newest", "frequent", "oldest", "order"];
  const nextIdx = (order.indexOf(state.sortMode) + 1) % order.length;
  state.sortMode = order[nextIdx];
  renderAll();
});

document.querySelectorAll(".arc-collapse-btn").forEach((btn) => {
  btn.addEventListener("click", () => {
    const section = btn.closest(".arc-section");
    const isCollapsed = section.classList.toggle("collapsed");
    btn.setAttribute("aria-expanded", String(!isCollapsed));
  });
});

let refreshDebounce = null;
function scheduleRefresh() {
  clearTimeout(refreshDebounce);
  refreshDebounce = setTimeout(fetchAllData, 150);
}

chrome.bookmarks?.onCreated?.addListener(scheduleRefresh);
chrome.bookmarks?.onRemoved?.addListener(scheduleRefresh);
chrome.bookmarks?.onChanged?.addListener(scheduleRefresh);
chrome.bookmarks?.onMoved?.addListener(scheduleRefresh);

chrome.tabs?.onCreated?.addListener(scheduleRefresh);
chrome.tabs?.onRemoved?.addListener((tabId) => {
  optimisticRemoveTab(tabId);
  scheduleRefresh();
});
chrome.tabs?.onActivated?.addListener(scheduleRefresh);
chrome.tabs?.onMoved?.addListener(scheduleRefresh);
chrome.tabGroups?.onCreated?.addListener(scheduleRefresh);
chrome.tabGroups?.onUpdated?.addListener(scheduleRefresh);
chrome.tabGroups?.onRemoved?.addListener(scheduleRefresh);
chrome.tabs?.onUpdated?.addListener((_id, info) => {
  if (
    info.title ||
    info.url ||
    info.pinned !== undefined ||
    info.audible !== undefined ||
    info.status === "complete"
  ) {
    scheduleRefresh();
  }
});

chrome.runtime?.onMessage?.addListener((msg) => {
  if (msg?.type === "TAB_PROMOTED" && msg.tabId !== undefined) {
    const delaySec = state.settings.tabPromoteDelaySeconds ?? 15;
    if (delaySec >= 0 && displayOrderTimestamps.has(msg.tabId)) {
      const promotedTab = state.openTabs.find((t) => t.id === msg.tabId);
      if (promotedTab && !promotedTab.active) return;
      if (promotedTab?.windowId !== undefined && promoteTimersByWindow.has(promotedTab.windowId)) {
        clearTimeout(promoteTimersByWindow.get(promotedTab.windowId));
        promoteTimersByWindow.delete(promotedTab.windowId);
      }
      const promotedAt = Date.now();
      displayOrderTimestamps.set(msg.tabId, promotedAt);
      state.tabTimestamps[String(msg.tabId)] = promotedAt;
      renderOpenTabsSection();
    }
  }
});

chrome.storage?.onChanged?.addListener((changes) => {
  if (changes[STORAGE_KEYS.SETTINGS]?.newValue || changes.arcDeviceUiPrefs?.newValue) {
    getSettings().then((merged) => {
      state.settings = merged;
      if ((merged.tabPromoteDelaySeconds ?? 15) < 0) {
        for (const timer of promoteTimersByWindow.values()) clearTimeout(timer);
        promoteTimersByWindow.clear();
      }
      applyAppearance(state.settings);
      renderAll();
    });
  }
  if (Array.isArray(changes[COLLAPSED_FOLDERS_SYNC_KEY]?.newValue)) {
    // Ignore our own immediate echo so opening/closing a folder never jumps the scroll view
    if (Date.now() - lastLocalCollapsedWriteAt < 1500) return;
    const incoming = new Set(changes[COLLAPSED_FOLDERS_SYNC_KEY].newValue);
    const same =
      incoming.size === state.collapsedFolders.size &&
      [...incoming].every((k) => state.collapsedFolders.has(k));
    if (!same) {
      state.collapsedFolders = incoming;
      renderAll();
    }
  }
});

fetchAllData();
