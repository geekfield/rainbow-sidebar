import {
  DEFAULT_SPACES,
  PINNED_BOOKMARK_FOLDER_NAME,
  STORAGE_KEYS,
  THEME_META,
  THEME_MODES,
  TODO_BOOKMARK_FOLDER_NAME,
} from "./lib/constants.js";
import {
  findDuplicateOpenTabs,
  folderMatchesSpace,
  getVisibleSpaces,
  isArchivableUrl,
  normalizeUrlForDedup,
  reorderSpaceList,
  safeParseUrl,
  unwrapTab,
  unwrapTabUrl,
} from "./lib/categorizer.js";
import { extractEventJoinUrl, formatCalendarHeaderLabel } from "./lib/calendar.js";
import { escapeHtml, renderSafeMarkdown } from "./lib/markdown.js";
import { getSettings, saveSettings } from "./lib/storage.js";

const FOCUS_STORAGE_KEY = "rainbowDailyFocusItems";
const TOP_MISSION_STORAGE_KEY = "rainbowTopMission";
const NOTES_STORAGE_KEY = "rainbowQuickScratchpad";
const DASHBOARD_COLLAPSED_KEY = "rainbowDashboardCollapsedModules";
const WEATHER_CITY_CACHE_KEY = "rainbowWeatherCityCache";
const MARKETS_CACHE_KEY = "rainbowMarketsCache";

const els = {
  spacesBar: document.getElementById("dash-spaces-bar"),
  spaceLink: document.getElementById("dash-space-link"),
  cmdPaletteBtn: document.getElementById("cmd-palette-btn"),

  greeting: document.getElementById("greeting-title"),
  dateLabel: document.getElementById("date-label"),
  clockLabel: document.getElementById("clock-label"),
  dayMeterFill: document.getElementById("day-meter-fill"),
  dayMeterPct: document.getElementById("day-meter-pct"),
  dashThemeBtn: document.getElementById("dash-theme-btn"),
  dashRefreshBtn: document.getElementById("dash-refresh-btn"),
  dashSettingsBtn: document.getElementById("dash-settings-btn"),

  heroWidgetsGrid: document.getElementById("hero-widgets-grid"),

  weatherIcon: document.getElementById("weather-icon"),
  weatherTemp: document.getElementById("weather-temp"),
  weatherCond: document.getElementById("weather-cond"),
  weatherSub: document.getElementById("weather-sub"),
  weatherWind: document.getElementById("weather-wind"),
  weatherRain: document.getElementById("weather-rain"),
  weatherSun: document.getElementById("weather-sun"),
  weatherForecastStrip: document.getElementById("weather-forecast-strip"),

  pomoTime: document.getElementById("pomo-time"),
  pomoToggleBtn: document.getElementById("pomo-toggle-btn"),
  pomoResetBtn: document.getElementById("pomo-reset-btn"),
  pomoProgressFill: document.getElementById("pomo-progress-fill"),
  topMissionInput: document.getElementById("top-mission-input"),

  pulseDupPill: document.getElementById("pulse-dup-pill"),
  pulseOpenCount: document.getElementById("pulse-open-count"),
  pulseRemoteCount: document.getElementById("pulse-remote-count"),
  pulsePinnedCount: document.getElementById("pulse-pinned-count"),
  pulseTodoCount: document.getElementById("pulse-todo-count"),
  pulseCleanDupsBtn: document.getElementById("pulse-clean-dups-btn"),
  pulseOrganizeBtn: document.getElementById("pulse-organize-btn"),

  marketsStatusPill: document.getElementById("markets-status-pill"),
  marketBtc: document.getElementById("market-btc"),
  marketEth: document.getElementById("market-eth"),
  wcLax: document.getElementById("wc-lax"),
  wcNyc: document.getElementById("wc-nyc"),
  wcLon: document.getElementById("wc-lon"),
  wcTyo: document.getElementById("wc-tyo"),

  pinnedSection: document.getElementById("dash-pinned-section"),
  pinnedLabel: document.getElementById("dash-pinned-label"),
  pinnedCount: document.getElementById("dash-pinned-count"),
  pinnedGrid: document.getElementById("dash-pinned-grid"),

  aiCard: document.getElementById("ai-command-card"),
  aiToggleBtn: document.getElementById("ai-toggle-btn"),
  aiClearBtn: document.getElementById("ai-clear-btn"),
  chatLog: document.getElementById("chat-log"),
  chatForm: document.getElementById("chat-form"),
  chatInput: document.getElementById("chat-input"),
  chatSendBtn: document.getElementById("chat-send-btn"),

  todoAddForm: document.getElementById("todo-add-form"),
  todoUrlInput: document.getElementById("todo-url-input"),
  todoTabsList: document.getElementById("todo-tabs-list"),
  todoTabsPill: document.getElementById("todo-tabs-pill"),

  calWindowPill: document.getElementById("dash-cal-window-pill"),
  calUndoBtn: document.getElementById("dash-cal-undo"),
  calPrevBtn: document.getElementById("dash-cal-prev"),
  calTodayBtn: document.getElementById("dash-cal-today"),
  calNextBtn: document.getElementById("dash-cal-next"),
  calList: document.getElementById("cal-events-list"),

  focusForm: document.getElementById("focus-form"),
  focusInput: document.getElementById("focus-input"),
  focusList: document.getElementById("focus-list"),
  focusCountPill: document.getElementById("focus-count-pill"),
  focusClearDoneBtn: document.getElementById("focus-clear-done-btn"),

  scratchpadInput: document.getElementById("scratchpad-input"),
  notesStatusPill: document.getElementById("notes-status-pill"),
  notesCopyBtn: document.getElementById("notes-copy-btn"),

  cmdDialog: document.getElementById("cmd-palette"),
  cmdInput: document.getElementById("cmd-palette-input"),
  cmdResults: document.getElementById("cmd-palette-results"),
};

let currentSettings = {};
let currentThemeMode = "auto";
let chatExpanded = false;
let collapsedModules = new Set();
let dashCalDayOffset = 0;

// Cached live browser state for Pinned, To-Do & ⌘K Command Palette
let cachedTabs = [];
let cachedBookmarkTree = [];
let cachedDevices = [];
let cmdFilteredItems = [];
let cmdActiveIndex = 0;

function getDomain(rawUrl) {
  const parsed = safeParseUrl(unwrapTabUrl(rawUrl || ""));
  return parsed ? parsed.hostname.replace(/^www\./, "") : "";
}

function createFaviconNode(url, favIconUrl = "") {
  const parsed = safeParseUrl(unwrapTabUrl(url || ""));
  const host = parsed?.hostname || "";
  const isLocal = !host || host === "localhost" || /^(127\.|10\.|100\.|192\.168\.)/.test(host);
  const src =
    favIconUrl && /^(https?:|data:)/i.test(favIconUrl)
      ? favIconUrl
      : parsed && !isLocal && (parsed.protocol === "http:" || parsed.protocol === "https:")
        ? `https://www.google.com/s2/favicons?domain=${encodeURIComponent(host)}&sz=64`
        : "";
  if (src) {
    const img = document.createElement("img");
    img.className = "dash-pin-icon";
    img.src = src;
    img.alt = "";
    img.loading = "lazy";
    img.addEventListener("error", () => {
      const fb = document.createElement("span");
      fb.className = "dash-pin-fallback";
      fb.textContent = (host.replace(/^www\./, "")[0] || "•").toUpperCase();
      img.replaceWith(fb);
    });
    return img;
  }
  const fb = document.createElement("span");
  fb.className = "dash-pin-fallback";
  fb.textContent = (host.replace(/^www\./, "")[0] || "•").toUpperCase();
  return fb;
}

async function openOrFocusUrl(rawUrl) {
  if (!rawUrl) return;
  const targetNorm = normalizeUrlForDedup(rawUrl);
  if (currentSettings?.focusExistingTab !== false) {
    const existing = cachedTabs.find(
      (t) => t?.id !== undefined && t.url && normalizeUrlForDedup(unwrapTabUrl(t.url)) === targetNorm
    );
    if (existing) {
      await chrome.tabs.update(existing.id, { active: true });
      if (existing.windowId !== undefined) {
        await chrome.windows.update(existing.windowId, { focused: true });
      }
      return;
    }
  }
  await chrome.tabs.create({ url: rawUrl, active: true });
}

// --- Theme Sync ---
const systemLight = window.matchMedia("(prefers-color-scheme: light)");
function applyTheme(mode = "auto") {
  currentThemeMode = mode || "auto";
  const effective =
    !mode || mode === "auto"
      ? systemLight.matches
        ? "light"
        : "dark"
      : THEME_MODES.includes(mode)
        ? mode
        : "dark";
  document.documentElement.dataset.theme = effective;
  if (els.dashThemeBtn) {
    const meta = THEME_META[currentThemeMode] || THEME_META.auto;
    els.dashThemeBtn.textContent = `${meta.icon} ${meta.label}`;
  }
}

async function cycleTheme() {
  const next = THEME_MODES[(THEME_MODES.indexOf(currentThemeMode) + 1) % THEME_MODES.length];
  applyTheme(next);
  currentSettings.themeMode = next;
  await saveSettings({ themeMode: next }).catch(() => {});
}

systemLight.addEventListener("change", () => {
  if (currentThemeMode === "auto") applyTheme("auto");
});

els.dashThemeBtn?.addEventListener("click", cycleTheme);

els.dashRefreshBtn?.addEventListener("click", async () => {
  if (!els.dashRefreshBtn || els.dashRefreshBtn.disabled) return;
  els.dashRefreshBtn.disabled = true;
  els.dashRefreshBtn.textContent = "↻ Syncing…";
  updateClock();
  try {
    await Promise.all([refreshBrowserData(), loadWeather(), loadCalendar(), loadMarkets()]);
  } finally {
    els.dashRefreshBtn.disabled = false;
    els.dashRefreshBtn.textContent = "↻ Refresh";
  }
});

els.dashSettingsBtn?.addEventListener("click", () => {
  chrome.runtime.openOptionsPage();
});

// --- Customizable Draggable Workspaces Bar (Bidirectionally Synced with Sidebar) ---
let dragSpaceId = null;

function getActiveSpace() {
  const visible = getVisibleSpaces(currentSettings);
  const activeId = currentSettings?.activeSpaceId || "all";
  return visible.find((s) => s.id === activeId) || visible[0];
}

function syncHeroWidgetsVisibility() {
  const activeSpaceId = getActiveSpace()?.id || "all";
  els.heroWidgetsGrid?.classList.toggle("hidden", activeSpaceId !== "all");
}

async function selectWorkspace(spaceId) {
  const visible = getVisibleSpaces(currentSettings);
  if (!visible.some((s) => s.id === spaceId)) return;
  currentSettings.activeSpaceId = spaceId;
  renderSpacesBar();
  renderPinnedFavorites();
  renderBrowserPulse();
  await saveSettings({ activeSpaceId: spaceId }).catch(() => {});
}

async function promptRenameWorkspace(space) {
  const baseDefault = DEFAULT_SPACES.find((s) => s.id === space.id)?.name || space.name;
  const currentCustom = currentSettings?.spaceNames?.[space.id] || "";
  const nextRaw = window.prompt(
    `Rename "${space.displayName}" workspace (leave blank to reset to "${baseDefault}"):`,
    currentCustom || space.displayName
  );
  if (nextRaw === null) return;
  const trimmed = nextRaw.trim().slice(0, 28);
  const nextNames = { ...(currentSettings?.spaceNames || {}) };
  if (!trimmed || trimmed === baseDefault) delete nextNames[space.id];
  else nextNames[space.id] = trimmed;
  currentSettings.spaceNames = nextNames;
  renderSpacesBar();
  renderPinnedFavorites();
  await saveSettings({ spaceNames: nextNames }).catch(() => {});
}

function renderSpacesBar() {
  if (!els.spacesBar) return;
  const visible = getVisibleSpaces(currentSettings);
  const activeSpace = getActiveSpace();
  document.documentElement.style.setProperty("--space-accent", activeSpace.accent || "#38bdf8");
  syncHeroWidgetsVisibility();

  els.spacesBar.innerHTML = "";
  visible.forEach((space, idx) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.draggable = true;
    btn.dataset.spaceId = space.id;
    btn.className = `dash-space-pill${space.id === activeSpace.id ? " active" : ""}`;
    btn.style.setProperty("--pill-accent", space.accent);
    btn.title = `${space.displayName} (Option+${idx + 1}) · Drag to reorder · Right-click to rename`;
    btn.textContent = `${space.icon} ${space.displayName}`;
    btn.addEventListener("click", () => selectWorkspace(space.id));
    btn.addEventListener("contextmenu", (e) => {
      e.preventDefault();
      promptRenameWorkspace(space);
    });
    btn.addEventListener("dragstart", (e) => {
      dragSpaceId = space.id;
      btn.classList.add("dragging");
      if (e.dataTransfer) {
        e.dataTransfer.effectAllowed = "move";
        e.dataTransfer.setData("text/plain", space.id);
      }
    });
    btn.addEventListener("dragend", () => {
      dragSpaceId = null;
      btn.classList.remove("dragging");
      els.spacesBar?.querySelectorAll(".drag-over").forEach((el) => el.classList.remove("drag-over"));
    });
    btn.addEventListener("dragover", (e) => {
      if (!dragSpaceId || dragSpaceId === space.id) return;
      e.preventDefault();
      if (e.dataTransfer) e.dataTransfer.dropEffect = "move";
      btn.classList.add("drag-over");
    });
    btn.addEventListener("dragleave", () => {
      btn.classList.remove("drag-over");
    });
    btn.addEventListener("drop", async (e) => {
      e.preventDefault();
      btn.classList.remove("drag-over");
      const sourceId = dragSpaceId || e.dataTransfer?.getData("text/plain");
      dragSpaceId = null;
      if (!sourceId || sourceId === space.id) return;
      const nextOrder = reorderSpaceList(currentSettings, sourceId, space.id);
      currentSettings.spaceOrder = nextOrder;
      renderSpacesBar();
      await saveSettings({ spaceOrder: nextOrder }).catch(() => {});
    });
    els.spacesBar.appendChild(btn);
  });

  if (els.spaceLink) {
    const dash = activeSpace.id !== "all" ? currentSettings?.spaceDashboards?.[activeSpace.id] : null;
    if (dash?.url) {
      els.spaceLink.href = dash.url;
      els.spaceLink.textContent = `⊞ ${dash.label || `${activeSpace.displayName} Dashboard`} ↗`;
      els.spaceLink.classList.remove("hidden");
    } else {
      els.spaceLink.classList.add("hidden");
    }
  }
}

async function initSettings() {
  currentSettings = await getSettings().catch(() => ({}));
  applyTheme(currentSettings?.themeMode || "auto");
  renderSpacesBar();
  updateClock();
}

chrome.storage?.onChanged?.addListener((changes, areaName) => {
  if (changes[STORAGE_KEYS.SETTINGS]?.newValue) {
    const prevCity = currentSettings?.weatherCity || "";
    const prevCalHours = currentSettings?.calendarWindowHours || 12;
    getSettings()
      .then((merged) => {
        currentSettings = merged;
        applyTheme(currentSettings.themeMode || "auto");
        renderSpacesBar();
        renderPinnedFavorites();
        renderBrowserPulse();
        updateClock();
        if ((currentSettings.weatherCity || "") !== prevCity) {
          loadWeather();
        }
        if ((currentSettings.calendarWindowHours || 12) !== prevCalHours) {
          loadCalendar();
        }
      })
      .catch(() => {});
  }
  if (changes[FOCUS_STORAGE_KEY]?.newValue) {
    renderFocusList(changes[FOCUS_STORAGE_KEY].newValue || []);
  }
  if (
    areaName === "sync" &&
    typeof changes[TOP_MISSION_STORAGE_KEY]?.newValue === "string" &&
    els.topMissionInput &&
    document.activeElement !== els.topMissionInput
  ) {
    els.topMissionInput.value = changes[TOP_MISSION_STORAGE_KEY].newValue;
  }
  if (
    areaName === "sync" &&
    typeof changes[NOTES_STORAGE_KEY]?.newValue === "string" &&
    document.activeElement !== els.scratchpadInput
  ) {
    els.scratchpadInput.value = changes[NOTES_STORAGE_KEY].newValue;
    els.notesStatusPill.textContent = "Synced";
  }
});

// --- Clock, World Clocks & Greeting ---
const WORLD_CLOCK_ZONES = [
  ["wcLax", "America/Los_Angeles"],
  ["wcNyc", "America/New_York"],
  ["wcLon", "Europe/London"],
  ["wcTyo", "Asia/Tokyo"],
];

function updateWorldClocks(now = new Date()) {
  for (const [elKey, timeZone] of WORLD_CLOCK_ZONES) {
    const node = els[elKey];
    if (!node) continue;
    try {
      node.textContent = now.toLocaleTimeString(undefined, {
        timeZone,
        hour: "numeric",
        minute: "2-digit",
      });
    } catch {
      node.textContent = "--:--";
    }
  }
}

function updateClock() {
  const now = new Date();
  const hour = now.getHours();
  const greet =
    hour < 5 ? "Late night studio" : hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";
  const name = currentSettings?.displayName ? `, ${currentSettings.displayName}` : "";
  els.greeting.textContent = `${greet}${name}`;
  els.dateLabel.textContent = now.toLocaleDateString(undefined, {
    weekday: "long",
    month: "short",
    day: "numeric",
  });
  els.clockLabel.textContent = now.toLocaleTimeString(undefined, {
    hour: "numeric",
    minute: "2-digit",
  });
  const pct = Math.min(100, Math.max(0, Math.round(((hour * 60 + now.getMinutes()) / 1440) * 100)));
  els.dayMeterFill.style.width = `${pct}%`;
  els.dayMeterPct.textContent = `${pct}%`;
  updateWorldClocks(now);
}

// --- Focus Timer (Pomodoro 25m / 50m / 15m) & Synced Top Mission ---
let pomoDurationSec = 25 * 60;
let pomoRemainingSec = 25 * 60;
let pomoEndMs = 0;
let pomoTimerId = null;

function formatPomoSeconds(totalSec) {
  const clamped = Math.max(0, Math.round(totalSec));
  const mins = Math.floor(clamped / 60);
  const secs = clamped % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

function renderPomoUi() {
  if (!els.pomoTime || !els.pomoToggleBtn || !els.pomoProgressFill) return;
  const running = pomoTimerId !== null;
  const finished = !running && pomoRemainingSec === 0;
  els.pomoTime.textContent = finished ? "Done! 🎉" : formatPomoSeconds(pomoRemainingSec);
  els.pomoTime.classList.toggle("done", finished);
  els.pomoToggleBtn.textContent = running ? "⏸ Pause" : "▶ Start";
  els.pomoToggleBtn.classList.toggle("running", running);
  const progressPct =
    pomoDurationSec > 0
      ? Math.min(100, Math.max(0, ((pomoDurationSec - pomoRemainingSec) / pomoDurationSec) * 100))
      : 0;
  els.pomoProgressFill.style.width = `${progressPct}%`;
}

function stopPomoTimer() {
  if (pomoTimerId !== null) {
    clearInterval(pomoTimerId);
    pomoTimerId = null;
  }
}

function selectPomoPreset(minutes) {
  const mins = Number(minutes);
  if (!Number.isFinite(mins) || mins <= 0) return;
  stopPomoTimer();
  pomoDurationSec = mins * 60;
  pomoRemainingSec = pomoDurationSec;
  document.querySelectorAll(".pomo-preset").forEach((btn) => {
    btn.classList.toggle("active", Number(btn.dataset.minutes) === mins);
  });
  renderPomoUi();
}

function togglePomoTimer() {
  if (pomoTimerId !== null) {
    pomoRemainingSec = Math.max(0, Math.ceil((pomoEndMs - Date.now()) / 1000));
    stopPomoTimer();
    renderPomoUi();
    return;
  }
  if (pomoRemainingSec <= 0) {
    pomoRemainingSec = pomoDurationSec;
  }
  pomoEndMs = Date.now() + pomoRemainingSec * 1000;
  pomoTimerId = setInterval(() => {
    pomoRemainingSec = Math.max(0, Math.ceil((pomoEndMs - Date.now()) / 1000));
    if (pomoRemainingSec <= 0) {
      pomoRemainingSec = 0;
      stopPomoTimer();
    }
    renderPomoUi();
  }, 500);
  renderPomoUi();
}

document.querySelectorAll(".pomo-preset").forEach((btn) => {
  btn.addEventListener("click", () => selectPomoPreset(btn.dataset.minutes));
});
els.pomoToggleBtn?.addEventListener("click", togglePomoTimer);
els.pomoResetBtn?.addEventListener("click", () => {
  stopPomoTimer();
  pomoRemainingSec = pomoDurationSec;
  renderPomoUi();
});

let missionSaveTimer = null;
async function initTopMission() {
  if (!els.topMissionInput) return;
  const res = await chrome.storage.sync.get(TOP_MISSION_STORAGE_KEY).catch(() => ({}));
  if (typeof res?.[TOP_MISSION_STORAGE_KEY] === "string") {
    els.topMissionInput.value = res[TOP_MISSION_STORAGE_KEY];
  }
  const persistMission = () => {
    const val = els.topMissionInput.value.slice(0, 120);
    chrome.storage.sync.set({ [TOP_MISSION_STORAGE_KEY]: val }).catch(() => {});
  };
  els.topMissionInput.addEventListener("input", () => {
    clearTimeout(missionSaveTimer);
    missionSaveTimer = setTimeout(persistMission, 350);
  });
  els.topMissionInput.addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      clearTimeout(missionSaveTimer);
      persistMission();
      els.topMissionInput.blur();
    }
  });
}

// --- Live Crypto Spot Markets (Public Coinbase API + Graceful Offline Fallback) ---
function formatUsdSpot(val) {
  const num = Number(val);
  if (!Number.isFinite(num) || num <= 0) return "--";
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: num >= 1000 ? 0 : 2,
  }).format(num);
}

async function fetchCoinbaseSpot(pair) {
  const opts = typeof AbortSignal !== "undefined" && AbortSignal.timeout ? { signal: AbortSignal.timeout(6500) } : {};
  const resp = await fetch(`https://api.coinbase.com/v2/prices/${pair}/spot`, opts);
  if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
  const json = await resp.json();
  const amount = Number(json?.data?.amount);
  if (!Number.isFinite(amount) || amount <= 0) throw new Error("Invalid spot price");
  return amount;
}

async function loadMarkets() {
  if (!els.marketBtc || !els.marketEth) return;
  let cached = null;
  try {
    const stored = await chrome.storage.local.get(MARKETS_CACHE_KEY);
    cached = stored?.[MARKETS_CACHE_KEY] || null;
  } catch {
    cached = null;
  }

  try {
    const [btc, eth] = await Promise.all([fetchCoinbaseSpot("BTC-USD"), fetchCoinbaseSpot("ETH-USD")]);
    els.marketBtc.textContent = formatUsdSpot(btc);
    els.marketEth.textContent = formatUsdSpot(eth);
    if (els.marketsStatusPill) els.marketsStatusPill.textContent = "Live";
    chrome.storage.local.set({ [MARKETS_CACHE_KEY]: { btc, eth, updatedAt: Date.now() } }).catch(() => {});
  } catch {
    if (cached?.btc && cached?.eth) {
      els.marketBtc.textContent = formatUsdSpot(cached.btc);
      els.marketEth.textContent = formatUsdSpot(cached.eth);
      if (els.marketsStatusPill) els.marketsStatusPill.textContent = "Cached";
    } else {
      els.marketBtc.textContent = "--";
      els.marketEth.textContent = "--";
      if (els.marketsStatusPill) els.marketsStatusPill.textContent = "Offline";
    }
  }
}

// --- Live Weather + 7-Day Forecast (Open-Meteo Geocoding + Forecast, Zero API Key) ---
function weatherCodeMeta(code) {
  const map = {
    0: ["☀️", "Clear"],
    1: ["🌤️", "Mostly Clear"],
    2: ["⛅", "Partly Cloudy"],
    3: ["☁️", "Overcast"],
    45: ["🌫️", "Fog"],
    48: ["🌫️", "Rime Fog"],
    51: ["🌦️", "Light Drizzle"],
    53: ["🌦️", "Drizzle"],
    55: ["🌧️", "Heavy Drizzle"],
    56: ["🌨️", "Freezing Drizzle"],
    57: ["🌨️", "Freezing Drizzle"],
    61: ["🌧️", "Light Rain"],
    63: ["🌧️", "Rain"],
    65: ["🌧️", "Heavy Rain"],
    66: ["🌨️", "Freezing Rain"],
    67: ["🌨️", "Freezing Rain"],
    71: ["❄️", "Light Snow"],
    73: ["❄️", "Snow"],
    75: ["❄️", "Heavy Snow"],
    77: ["❄️", "Snow Grains"],
    80: ["🌦️", "Rain Showers"],
    81: ["🌧️", "Showers"],
    82: ["⛈️", "Heavy Showers"],
    85: ["🌨️", "Snow Showers"],
    86: ["❄️", "Snow Showers"],
    95: ["⛈️", "Thunderstorm"],
    96: ["⛈️", "Storm & Hail"],
    99: ["⛈️", "Severe Storm"],
  };
  return map[code] || ["⛅", "Conditions"];
}

async function geocodeWeatherCity(rawCity) {
  const cityQuery = String(rawCity || "").trim();
  if (!cityQuery) return null;

  try {
    const cachedRes = await chrome.storage.local.get(WEATHER_CITY_CACHE_KEY);
    const cached = cachedRes?.[WEATHER_CITY_CACHE_KEY];
    if (
      cached &&
      cached.query?.toLowerCase() === cityQuery.toLowerCase() &&
      Number.isFinite(cached.lat) &&
      Number.isFinite(cached.lon)
    ) {
      return cached;
    }
  } catch {
    // Ignore cache read error
  }

  const fetchGeo = async (nameParam) => {
    const geoUrl = `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(nameParam)}&count=5&language=en&format=json`;
    const resp = await fetch(geoUrl);
    if (!resp.ok) return null;
    const data = await resp.json();
    return Array.isArray(data?.results) && data.results.length > 0 ? data.results : null;
  };

  let results = await fetchGeo(cityQuery);
  let qualifier = "";
  if (!results && cityQuery.includes(",")) {
    const parts = cityQuery.split(",").map((p) => p.trim()).filter(Boolean);
    if (parts[0]) {
      qualifier = (parts[1] || "").toLowerCase();
      results = await fetchGeo(parts[0]);
    }
  }
  if (!results?.length) return null;

  const picked =
    (qualifier &&
      results.find(
        (r) =>
          (r.admin1 || "").toLowerCase().includes(qualifier) ||
          (r.country || "").toLowerCase().includes(qualifier) ||
          (r.country_code || "").toLowerCase() === qualifier
      )) ||
    results[0];

  const resolved = {
    query: cityQuery,
    lat: picked.latitude,
    lon: picked.longitude,
    label: picked.admin1 ? `${picked.name}, ${picked.admin1}` : picked.name,
  };
  chrome.storage.local.set({ [WEATHER_CITY_CACHE_KEY]: resolved }).catch(() => {});
  return resolved;
}

async function resolveCoords() {
  const configuredCity = (currentSettings?.weatherCity || "").trim();
  if (configuredCity) {
    const geocoded = await geocodeWeatherCity(configuredCity).catch(() => null);
    if (geocoded) return geocoded;
  }

  try {
    const cached = await chrome.storage.local.get("rainbowWeatherCoords");
    if (cached?.rainbowWeatherCoords?.lat) return cached.rainbowWeatherCoords;
  } catch {
    // Ignore
  }
  if (navigator.geolocation) {
    try {
      const pos = await new Promise((resolve, reject) =>
        navigator.geolocation.getCurrentPosition(resolve, reject, { timeout: 4500 })
      );
      const coords = {
        lat: pos.coords.latitude,
        lon: pos.coords.longitude,
        label: "Local",
      };
      chrome.storage.local.set({ rainbowWeatherCoords: coords }).catch(() => {});
      return coords;
    } catch {
      // Geolocation declined — fall back to New York
    }
  }
  return { lat: 40.7128, lon: -74.006, label: "New York" };
}

function formatForecastDayLabel(dateStr, index) {
  if (index === 0) return "Today";
  const parts = String(dateStr || "").split("-").map(Number);
  if (parts.length === 3 && parts.every(Number.isFinite)) {
    const dt = new Date(parts[0], parts[1] - 1, parts[2]);
    return dt.toLocaleDateString(undefined, { weekday: "short" });
  }
  return `Day ${index + 1}`;
}

function renderWeatherForecastStrip(daily) {
  if (!els.weatherForecastStrip) return;
  els.weatherForecastStrip.innerHTML = "";
  const dates = daily?.time || [];
  const count = Math.min(7, dates.length);
  for (let i = 0; i < count; i += 1) {
    const dayCode = daily?.weather_code?.[i] ?? 2;
    const [dayIcon, dayDesc] = weatherCodeMeta(dayCode);
    const hi = Math.round(Number(daily?.temperature_2m_max?.[i] ?? 0));
    const lo = Math.round(Number(daily?.temperature_2m_min?.[i] ?? 0));
    const rainPct = Math.round(Number(daily?.precipitation_probability_max?.[i] ?? 0));
    const dow = formatForecastDayLabel(dates[i], i);

    const cell = document.createElement("div");
    cell.className = `wf-day${i === 0 ? " today" : ""}`;
    cell.title = `${dow}: ${dayDesc} · High ${hi}° / Low ${lo}° · Rain ${rainPct}%`;
    cell.innerHTML = `
      <span class="wf-dow">${escapeHtml(dow)}</span>
      <span class="wf-icon" aria-hidden="true">${dayIcon}</span>
      <span class="wf-rain mono-num">💧 ${rainPct}%</span>
      <span class="wf-temps mono-num">${hi}° <span class="wf-lo">/ ${lo}°</span></span>
    `;
    els.weatherForecastStrip.appendChild(cell);
  }
}

async function loadWeather() {
  try {
    const { lat, lon, label } = await resolveCoords();
    const url =
      `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}` +
      `&current=temperature_2m,apparent_temperature,weather_code,wind_speed_10m` +
      `&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,sunset` +
      `&temperature_unit=fahrenheit&wind_speed_unit=mph&timezone=auto&forecast_days=7`;
    const resp = await fetch(url);
    const data = await resp.json();
    const cur = data?.current;
    const day = data?.daily;
    if (!cur) throw new Error("No weather data");

    const [icon, cond] = weatherCodeMeta(cur.weather_code);
    els.weatherIcon.textContent = icon;
    els.weatherTemp.textContent = `${Math.round(cur.temperature_2m)}°`;
    els.weatherCond.textContent = `${cond} · ${label}`;
    const hi = day?.temperature_2m_max?.[0];
    const lo = day?.temperature_2m_min?.[0];
    els.weatherSub.textContent = `Feels ${Math.round(cur.apparent_temperature)}° · Hi ${Math.round(hi)}° / Lo ${Math.round(lo)}°`;
    els.weatherWind.textContent = `💨 ${Math.round(cur.wind_speed_10m)} mph`;
    els.weatherRain.textContent = `💧 ${day?.precipitation_probability_max?.[0] ?? 0}%`;
    if (day?.sunset?.[0]) {
      const sunDate = new Date(day.sunset[0]);
      els.weatherSun.textContent = `🌅 ${sunDate.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" })}`;
    }
    renderWeatherForecastStrip(day);
  } catch {
    els.weatherCond.textContent = "Weather unavailable";
  }
}

// --- Live Browser State Refresh (Bookmarks + Tabs + Synced Devices) ---
function findFolderByName(nodes, name) {
  const needle = (name || "").trim().toLowerCase();
  for (const n of nodes || []) {
    if (!n.url && (n.title || "").trim().toLowerCase() === needle) return n;
    if (n.children?.length) {
      const found = findFolderByName(n.children, name);
      if (found) return found;
    }
  }
  return null;
}

async function refreshBrowserData() {
  const [tabs, tree, devices] = await Promise.all([
    chrome.tabs.query({}).catch(() => []),
    chrome.bookmarks.getTree().catch(() => []),
    chrome.sessions?.getDevices ? chrome.sessions.getDevices({ maxResults: 20 }).catch(() => []) : Promise.resolve([]),
  ]);
  cachedTabs = (tabs || []).map((t) => unwrapTab(t));
  cachedBookmarkTree = tree || [];
  cachedDevices = devices || [];
  renderPinnedFavorites();
  renderTodoTabs();
  renderBrowserPulse();
}

// --- Browser & Sync Pulse Card ---
function countRemoteDeviceTabs(devices) {
  let count = 0;
  for (const dev of devices || []) {
    for (const sess of dev.sessions || []) {
      const sTabs = sess.window?.tabs || (sess.tab ? [sess.tab] : []);
      for (const rt of sTabs) {
        if (isArchivableUrl(unwrapTabUrl(rt.url || ""))) count += 1;
      }
    }
  }
  return count;
}

function renderBrowserPulse() {
  if (!els.pulseOpenCount) return;
  const openCount = cachedTabs.length;
  const remoteCount = countRemoteDeviceTabs(cachedDevices);
  const pinnedCount = collectPinnedFavorites().length;
  const todoFolder = findFolderByName(cachedBookmarkTree, TODO_BOOKMARK_FOLDER_NAME);
  const todoCount = (todoFolder?.children || []).filter((c) => Boolean(c.url)).length;
  const dupCount = findDuplicateOpenTabs(cachedTabs).length;

  els.pulseOpenCount.textContent = String(openCount);
  els.pulseRemoteCount.textContent = String(remoteCount);
  els.pulsePinnedCount.textContent = `★ ${pinnedCount}`;
  els.pulseTodoCount.textContent = `✓ ${todoCount}`;
  if (els.pulseDupPill) {
    els.pulseDupPill.textContent = `${dupCount} ${dupCount === 1 ? "dup" : "dups"}`;
    els.pulseDupPill.classList.toggle("has-dups", dupCount > 0);
  }
}

els.pulseCleanDupsBtn?.addEventListener("click", async () => {
  if (!els.pulseCleanDupsBtn || els.pulseCleanDupsBtn.disabled) return;
  els.pulseCleanDupsBtn.disabled = true;
  try {
    const res = await chrome.runtime.sendMessage({ type: "CLOSE_DUPLICATES" }).catch(() => null);
    const closed = Number(res?.closedCount) || 0;
    els.pulseCleanDupsBtn.textContent = closed > 0 ? `✓ Cleaned ${closed}` : "✓ 0 Dups";
    await refreshBrowserData();
  } finally {
    setTimeout(() => {
      if (els.pulseCleanDupsBtn) {
        els.pulseCleanDupsBtn.disabled = false;
        els.pulseCleanDupsBtn.textContent = "🧹 Clean Dups";
      }
    }, 1500);
  }
});

els.pulseOrganizeBtn?.addEventListener("click", async () => {
  if (!els.pulseOrganizeBtn || els.pulseOrganizeBtn.disabled) return;
  els.pulseOrganizeBtn.disabled = true;
  els.pulseOrganizeBtn.textContent = "✦ Sorting…";
  try {
    const res = await chrome.runtime.sendMessage({ type: "ORGANIZE_ALL_NOW" }).catch(() => null);
    const filed = Number(res?.summary?.bookmarkedCount) || 0;
    els.pulseOrganizeBtn.textContent = filed > 0 ? `✓ Filed ${filed}` : "✓ All Clean";
    await refreshBrowserData();
  } finally {
    setTimeout(() => {
      if (els.pulseOrganizeBtn) {
        els.pulseOrganizeBtn.disabled = false;
        els.pulseOrganizeBtn.textContent = "✦ Organize Tabs";
      }
    }, 1700);
  }
});

// --- Synced ★ Pinned Favorites Squircles ---
function collectPinnedFavorites() {
  const openByNorm = new Map();
  for (const t of cachedTabs) {
    const clean = unwrapTabUrl(t.url || "");
    if (clean) openByNorm.set(normalizeUrlForDedup(clean), t);
  }

  const seen = new Set();
  const list = [];

  // Active workspace specific pins first (when filtering a workspace)
  const activeSpace = getActiveSpace();
  if (activeSpace.id !== "all") {
    const spacePins = currentSettings?.spacePins?.[activeSpace.id] ?? activeSpace.pins ?? [];
    for (const sp of spacePins) {
      if (!sp?.url) continue;
      const norm = normalizeUrlForDedup(sp.url);
      if (seen.has(norm)) continue;
      seen.add(norm);
      const live = openByNorm.get(norm) || null;
      list.push({
        title: sp.title || getDomain(sp.url) || sp.url,
        url: sp.url,
        favIconUrl: live?.favIconUrl || "",
        isOpen: Boolean(live),
      });
    }
  }

  // Live Chrome pinned tabs
  const livePinned = cachedTabs
    .filter((t) => t.pinned && isArchivableUrl(t.url))
    .sort((a, b) => (a.index ?? 0) - (b.index ?? 0));
  for (const t of livePinned) {
    const norm = normalizeUrlForDedup(t.url);
    if (seen.has(norm)) continue;
    seen.add(norm);
    list.push({
      title: t.title || getDomain(t.url) || t.url,
      url: t.url,
      favIconUrl: t.favIconUrl || "",
      isOpen: true,
    });
  }

  // Synced ★ Pinned Favorites folder
  const pinnedFolder = findFolderByName(cachedBookmarkTree, PINNED_BOOKMARK_FOLDER_NAME);
  for (const bm of pinnedFolder?.children || []) {
    if (!bm?.url) continue;
    const clean = unwrapTabUrl(bm.url);
    if (!isArchivableUrl(clean)) continue;
    const norm = normalizeUrlForDedup(clean);
    if (seen.has(norm)) continue;
    seen.add(norm);
    const live = openByNorm.get(norm) || null;
    list.push({
      title: bm.title || getDomain(clean) || clean,
      url: clean,
      favIconUrl: live?.favIconUrl || "",
      isOpen: Boolean(live),
    });
  }

  // Apply user's custom pinnedTabOrder if set
  const order = Array.isArray(currentSettings?.pinnedTabOrder) ? currentSettings.pinnedTabOrder : [];
  if (order.length > 0) {
    const idxMap = new Map(order.map((u, idx) => [u, idx]));
    list.sort((a, b) => {
      const ia = idxMap.has(normalizeUrlForDedup(a.url)) ? idxMap.get(normalizeUrlForDedup(a.url)) : 9999;
      const ib = idxMap.has(normalizeUrlForDedup(b.url)) ? idxMap.get(normalizeUrlForDedup(b.url)) : 9999;
      return ia - ib;
    });
  }

  return list;
}

function renderPinnedFavorites() {
  if (!els.pinnedSection || !els.pinnedGrid) return;
  const items = collectPinnedFavorites();
  const activeSpace = getActiveSpace();
  els.pinnedSection.classList.toggle("hidden", items.length === 0);
  if (items.length === 0) return;

  els.pinnedLabel.textContent =
    activeSpace.id === "all"
      ? "★ Pinned Favorites"
      : `★ Pinned Favorites · ${activeSpace.icon} ${activeSpace.displayName}`;
  els.pinnedCount.textContent = String(items.length);
  els.pinnedGrid.innerHTML = "";

  for (const item of items) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = `dash-pin-squircle${item.isOpen ? " is-open" : ""}`;
    btn.title = `${item.title}\n${item.url}${item.isOpen ? " · Currently open" : ""}`;
    btn.appendChild(createFaviconNode(item.url, item.favIconUrl));

    const titleSpan = document.createElement("span");
    titleSpan.className = "dash-pin-title";
    titleSpan.textContent = item.title.split(/[—–|·]/)[0].trim() || getDomain(item.url) || item.title;
    btn.appendChild(titleSpan);

    btn.addEventListener("click", () => openOrFocusUrl(item.url));
    els.pinnedGrid.appendChild(btn);
  }
}

// --- Interactive Bidirectional To-Do Tabs ---
function renderTodoTabs() {
  if (!els.todoTabsList) return;
  const todoFolder = findFolderByName(cachedBookmarkTree, TODO_BOOKMARK_FOLDER_NAME);
  const items = (todoFolder?.children || []).filter((c) => Boolean(c.url));
  els.todoTabsPill.textContent = String(items.length);

  if (items.length === 0) {
    els.todoTabsList.innerHTML =
      '<div class="brief-loading">Drag any tab into To-Do in Rainbow Sidebar or add a URL above.</div>';
    return;
  }

  const openByNorm = new Map();
  for (const t of cachedTabs) {
    if (t.url) openByNorm.set(normalizeUrlForDedup(unwrapTabUrl(t.url)), t);
  }

  els.todoTabsList.innerHTML = "";
  for (const bm of items.slice(0, 12)) {
    const clean = unwrapTabUrl(bm.url);
    const norm = normalizeUrlForDedup(clean);
    const liveTab = openByNorm.get(norm) || null;
    const host = getDomain(clean);

    const row = document.createElement("div");
    row.className = "todo-item-row";

    const checkBtn = document.createElement("button");
    checkBtn.type = "button";
    checkBtn.className = "todo-check-btn";
    checkBtn.textContent = "✓";
    checkBtn.title = "Complete To-Do (removes from synced To-Do)";
    checkBtn.addEventListener("click", async (e) => {
      e.stopPropagation();
      checkBtn.disabled = true;
      await chrome.runtime
        .sendMessage({
          type: "SYNC_TODO_TAB",
          action: "remove",
          bookmarkId: bm.id,
          url: clean,
        })
        .catch(() => {});
      await refreshBrowserData();
    });

    const body = document.createElement("div");
    body.className = "todo-item-body";
    body.title = `${bm.title || clean}\n${clean}`;

    const titleEl = document.createElement("div");
    titleEl.className = "todo-item-title";
    titleEl.textContent = bm.title || host || clean;

    const metaEl = document.createElement("div");
    metaEl.className = "todo-item-meta";
    metaEl.textContent = host || clean;

    body.append(titleEl, metaEl);
    body.addEventListener("click", () => openOrFocusUrl(clean));

    row.append(checkBtn, createFaviconNode(clean, liveTab?.favIconUrl || ""), body);
    if (liveTab) {
      const pill = document.createElement("span");
      pill.className = "todo-live-pill";
      pill.textContent = liveTab.active ? "● Active" : "● Open";
      row.appendChild(pill);
    }

    els.todoTabsList.appendChild(row);
  }
}

els.todoAddForm?.addEventListener("submit", async (e) => {
  e.preventDefault();
  const raw = els.todoUrlInput.value.trim();
  if (!raw) return;
  const normalizedUrl = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
  if (!isArchivableUrl(normalizedUrl)) return;
  els.todoUrlInput.value = "";
  const matchedOpen = cachedTabs.find(
    (t) => t.url && normalizeUrlForDedup(unwrapTabUrl(t.url)) === normalizeUrlForDedup(normalizedUrl)
  );
  const title = matchedOpen?.title || getDomain(normalizedUrl) || normalizedUrl;
  await chrome.runtime
    .sendMessage({
      type: "SYNC_TODO_TAB",
      action: "add",
      url: normalizedUrl,
      title,
    })
    .catch(() => {});
  await refreshBrowserData();
});

// --- Upgraded Live Google Calendar Agenda (‹ Prev / Today ±12h / Next › + +1d + Join ↗) ---
function updateCalendarHeaderUi() {
  const windowHours = currentSettings?.calendarWindowHours || 12;
  const label = formatCalendarHeaderLabel(Date.now(), windowHours, dashCalDayOffset);
  if (els.calWindowPill) {
    els.calWindowPill.textContent = dashCalDayOffset === 0 ? `±${windowHours}h` : label;
  }
  if (els.calTodayBtn) {
    els.calTodayBtn.textContent = `Today ±${windowHours}h`;
  }
}

async function loadCalendar() {
  updateCalendarHeaderUi();
  try {
    const windowHours = currentSettings?.calendarWindowHours || 12;
    const res = await chrome.runtime.sendMessage({
      type: "CALENDAR_LIST",
      dayOffset: dashCalDayOffset,
    });
    if (!res?.ok) {
      els.calList.innerHTML =
        '<div class="brief-loading">Connect Google Calendar in Settings to see your ±12h schedule.</div>';
      return;
    }
    const events = res.events || [];
    if (events.length === 0) {
      const emptyLabel =
        dashCalDayOffset === 0
          ? `Clear schedule within ±${windowHours} hours.`
          : `No events scheduled for ${formatCalendarHeaderLabel(Date.now(), windowHours, dashCalDayOffset)}.`;
      els.calList.innerHTML = `<div class="brief-loading">${escapeHtml(emptyLabel)}</div>`;
      return;
    }
    const nowMs = Date.now();
    els.calList.innerHTML = "";
    for (const ev of events) {
      const startMs = new Date(ev.start?.dateTime || ev.start?.date || 0).getTime();
      const endMs = new Date(ev.end?.dateTime || ev.end?.date || startMs + 3600000).getTime();
      const isNow = startMs <= nowMs && nowMs <= endMs;
      const timeStr = ev.start?.dateTime
        ? new Date(ev.start.dateTime).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" })
        : "All day";
      const joinUrl = extractEventJoinUrl(ev);

      const row = document.createElement("div");
      row.className = `cal-row${isNow ? " now" : ""}`;

      const info = document.createElement("div");
      info.className = "cal-info";

      const timeEl = document.createElement("div");
      timeEl.className = "cal-time mono-num";
      timeEl.textContent = `${timeStr}${isNow ? " · NOW" : ""}`;

      const titleEl = document.createElement("div");
      titleEl.className = `cal-title${ev.htmlLink ? " cal-title-link" : ""}`;
      titleEl.textContent = ev.summary || "Untitled";
      if (ev.htmlLink) {
        titleEl.title = "Open in Google Calendar";
        titleEl.addEventListener("click", () => chrome.tabs.create({ url: ev.htmlLink, active: true }));
      }

      info.append(timeEl, titleEl);

      const actions = document.createElement("div");
      actions.className = "cal-row-actions";

      if (joinUrl) {
        const joinLink = document.createElement("a");
        joinLink.className = "cal-join-btn";
        joinLink.href = joinUrl;
        joinLink.target = "_blank";
        joinLink.rel = "noopener noreferrer";
        joinLink.textContent = "Join ↗";
        joinLink.title = "Join video meeting";
        actions.appendChild(joinLink);
      }

      const pushBtn = document.createElement("button");
      pushBtn.type = "button";
      pushBtn.className = "cal-push-btn";
      pushBtn.textContent = "+1d";
      pushBtn.title = "Move event to tomorrow at the exact same time";
      pushBtn.addEventListener("click", async () => {
        pushBtn.disabled = true;
        const moveRes = await chrome.runtime
          .sendMessage({ type: "CALENDAR_PUSH_NEXT_DAY", event: ev })
          .catch(() => null);
        if (moveRes?.ok) {
          els.calUndoBtn?.classList.remove("hidden");
          await loadCalendar();
        } else {
          pushBtn.disabled = false;
        }
      });
      actions.appendChild(pushBtn);

      row.append(info, actions);
      els.calList.appendChild(row);
    }
  } catch {
    els.calList.innerHTML = '<div class="brief-loading">Calendar unavailable.</div>';
  }
}

els.calPrevBtn?.addEventListener("click", () => {
  dashCalDayOffset -= 1;
  loadCalendar();
});
els.calTodayBtn?.addEventListener("click", () => {
  dashCalDayOffset = 0;
  loadCalendar();
});
els.calNextBtn?.addEventListener("click", () => {
  dashCalDayOffset += 1;
  loadCalendar();
});
els.calUndoBtn?.addEventListener("click", async () => {
  const res = await chrome.runtime.sendMessage({ type: "CALENDAR_UNDO_PUSH" }).catch(() => null);
  if (res?.ok) {
    els.calUndoBtn.classList.add("hidden");
    await loadCalendar();
  }
});

// --- Today's Focus (Synced) ---
async function getFocusItems() {
  const res = await chrome.storage.sync.get(FOCUS_STORAGE_KEY).catch(() => ({}));
  return Array.isArray(res?.[FOCUS_STORAGE_KEY]) ? res[FOCUS_STORAGE_KEY] : [];
}

async function saveFocusItems(items) {
  await chrome.storage.sync.set({ [FOCUS_STORAGE_KEY]: items }).catch(() => {});
  renderFocusList(items);
}

function renderFocusList(items) {
  const doneCount = items.filter((i) => i.done).length;
  els.focusCountPill.textContent = `${doneCount} / ${items.length}`;
  els.focusList.innerHTML = "";
  if (items.length === 0) {
    els.focusList.innerHTML = '<li class="brief-loading">Add your top 1–3 priorities for today.</li>';
    return;
  }
  for (const item of items) {
    const li = document.createElement("li");
    li.className = `focus-item${item.done ? " done" : ""}`;
    const cb = document.createElement("input");
    cb.type = "checkbox";
    cb.className = "focus-check";
    cb.checked = Boolean(item.done);
    cb.addEventListener("change", async () => {
      const next = (await getFocusItems()).map((x) =>
        x.id === item.id ? { ...x, done: cb.checked } : x
      );
      await saveFocusItems(next);
    });
    const span = document.createElement("span");
    span.className = "focus-text";
    span.textContent = item.text;
    const del = document.createElement("button");
    del.type = "button";
    del.className = "focus-del";
    del.textContent = "×";
    del.addEventListener("click", async () => {
      const next = (await getFocusItems()).filter((x) => x.id !== item.id);
      await saveFocusItems(next);
    });
    li.append(cb, span, del);
    els.focusList.appendChild(li);
  }
}

els.focusForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  const text = els.focusInput.value.trim();
  if (!text) return;
  els.focusInput.value = "";
  const items = await getFocusItems();
  items.unshift({ id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`, text, done: false });
  await saveFocusItems(items.slice(0, 20));
});

els.focusClearDoneBtn.addEventListener("click", async () => {
  const items = await getFocusItems();
  await saveFocusItems(items.filter((i) => !i.done));
});

// --- Synced Quick Scratchpad ---
let notesTimer = null;
async function initScratchpad() {
  const res = await chrome.storage.sync.get(NOTES_STORAGE_KEY).catch(() => ({}));
  if (typeof res?.[NOTES_STORAGE_KEY] === "string") {
    els.scratchpadInput.value = res[NOTES_STORAGE_KEY];
  }
  els.scratchpadInput.addEventListener("input", () => {
    els.notesStatusPill.textContent = "Saving…";
    clearTimeout(notesTimer);
    notesTimer = setTimeout(async () => {
      await chrome.storage.sync.set({ [NOTES_STORAGE_KEY]: els.scratchpadInput.value.slice(0, 4000) }).catch(() => {});
      els.notesStatusPill.textContent = "Synced";
    }, 400);
  });
  els.notesCopyBtn?.addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(els.scratchpadInput.value || "");
      els.notesStatusPill.textContent = "Copied!";
      setTimeout(() => {
        els.notesStatusPill.textContent = "Synced";
      }, 1500);
    } catch {
      // Ignore clipboard failure
    }
  });
}

// --- Compact Expandable Ask Gemini Bar (with Safe Markdown Replies) ---
function setChatExpanded(expanded) {
  chatExpanded = expanded;
  els.chatLog.classList.toggle("collapsed", !expanded);
  els.aiCard.classList.toggle("expanded", expanded);
  const hasMessages = els.chatLog.children.length > 0;
  els.aiToggleBtn.classList.toggle("hidden", !hasMessages);
  els.aiClearBtn.classList.toggle("hidden", !hasMessages);
  els.aiToggleBtn.textContent = expanded ? "▾ Collapse" : "▸ Expand";
}

function appendChatMessage(role, text, { isError = false, markdown = false } = {}) {
  const div = document.createElement("div");
  div.className = `chat-msg ${role}${isError ? " error" : ""}${markdown ? " md-body" : ""}`;
  if (markdown) {
    div.innerHTML = renderSafeMarkdown(text);
  } else {
    div.textContent = text;
  }
  els.chatLog.appendChild(div);
  setChatExpanded(true);
  els.chatLog.scrollTop = els.chatLog.scrollHeight;
  return div;
}

async function sendPrompt(promptText) {
  const prompt = String(promptText || "").trim();
  if (!prompt) return;
  appendChatMessage("user", prompt);
  const thinking = appendChatMessage("ai", "Thinking…");
  els.chatSendBtn.disabled = true;
  try {
    const res = await chrome.runtime.sendMessage({ type: "ASK_GEMINI", prompt });
    if (!res?.ok) throw new Error(res?.error || "Gemini request failed");
    thinking.classList.add("md-body");
    thinking.innerHTML = renderSafeMarkdown(res.reply || "(Empty reply)");
  } catch (err) {
    thinking.classList.remove("md-body");
    thinking.classList.add("error");
    thinking.textContent = err?.message || String(err);
  } finally {
    els.chatSendBtn.disabled = false;
    els.chatLog.scrollTop = els.chatLog.scrollHeight;
  }
}

els.aiToggleBtn.addEventListener("click", () => setChatExpanded(!chatExpanded));
els.aiClearBtn.addEventListener("click", () => {
  els.chatLog.innerHTML = "";
  setChatExpanded(false);
});
els.chatForm.addEventListener("submit", (e) => {
  e.preventDefault();
  const text = els.chatInput.value.trim();
  if (!text) return;
  els.chatInput.value = "";
  sendPrompt(text);
});
els.chatInput.addEventListener("keydown", (e) => {
  if (e.key === "Enter" && !e.shiftKey) {
    e.preventDefault();
    els.chatForm.requestSubmit();
  }
});
document.querySelectorAll(".chip").forEach((chip) => {
  chip.addEventListener("click", () => {
    if (chip.dataset.prompt) sendPrompt(chip.dataset.prompt);
  });
});

// --- Collapsible Modules ---
function applyCollapsedModules() {
  document.querySelectorAll(".card[data-module]").forEach((card) => {
    const isCollapsed = collapsedModules.has(card.dataset.module);
    card.classList.toggle("module-collapsed", isCollapsed);
  });
}

async function initCollapsibleModules() {
  const res = await chrome.storage.sync.get(DASHBOARD_COLLAPSED_KEY).catch(() => ({}));
  if (Array.isArray(res?.[DASHBOARD_COLLAPSED_KEY])) {
    collapsedModules = new Set(res[DASHBOARD_COLLAPSED_KEY]);
  }
  document.querySelectorAll(".card[data-module]").forEach((card) => {
    const id = card.dataset.module;
    const tg = card.querySelector(".card-title-group");
    if (!id || !tg) return;
    const chev = document.createElement("span");
    chev.className = "module-chevron";
    chev.textContent = "▾";
    tg.prepend(chev);
    tg.addEventListener("click", () => {
      if (collapsedModules.has(id)) collapsedModules.delete(id);
      else collapsedModules.add(id);
      applyCollapsedModules();
      chrome.storage.sync.set({ [DASHBOARD_COLLAPSED_KEY]: [...collapsedModules] }).catch(() => {});
    });
  });
  applyCollapsedModules();
}

// --- Universal ⌘K Command Palette ---
function scoreFuzzyMatch(query, haystack) {
  if (!query) return 1;
  const q = query.toLowerCase();
  const h = (haystack || "").toLowerCase();
  if (!h) return 0;
  const exactIdx = h.indexOf(q);
  if (exactIdx === 0) return 120;
  if (exactIdx > 0) return 90 - Math.min(35, exactIdx);

  // Subsequence match
  let qi = 0;
  let streak = 0;
  let score = 0;
  for (let hi = 0; hi < h.length && qi < q.length; hi += 1) {
    if (h[hi] === q[qi]) {
      qi += 1;
      streak += 1;
      score += 4 + streak * 2;
    } else {
      streak = 0;
    }
  }
  return qi === q.length ? score : 0;
}

function buildCommandPaletteCatalog() {
  const catalog = [];
  const seenBookmarkNorms = new Set();

  // 1. Open Tabs
  for (const tab of cachedTabs) {
    if (!tab.url || tab.url.startsWith("chrome://newtab") || tab.url.endsWith("/home.html")) continue;
    catalog.push({
      kind: "Open Tab",
      glyph: tab.pinned ? "★" : "●",
      title: tab.title || getDomain(tab.url) || tab.url,
      subtitle: getDomain(tab.url) || tab.url,
      searchText: `${tab.title || ""} ${tab.url} open tab`,
      boost: 25,
      run: async () => {
        await chrome.tabs.update(tab.id, { active: true });
        if (tab.windowId !== undefined) {
          await chrome.windows.update(tab.windowId, { focused: true });
        }
      },
    });
  }

  // 2. Synced Devices' Open Tabs
  for (const dev of cachedDevices) {
    const devName = dev.deviceName || "Synced Device";
    for (const sess of dev.sessions || []) {
      const sTabs = sess.window?.tabs || (sess.tab ? [sess.tab] : []);
      for (const rt of sTabs) {
        const clean = unwrapTabUrl(rt.url || "");
        if (!isArchivableUrl(clean)) continue;
        catalog.push({
          kind: devName.slice(0, 16),
          glyph: "💻",
          title: rt.title || getDomain(clean) || clean,
          subtitle: `${devName} · ${getDomain(clean)}`,
          searchText: `${rt.title || ""} ${clean} ${devName} device`,
          boost: 10,
          run: () => openOrFocusUrl(clean),
        });
      }
    }
  }

  // 3. Pinned Favorites & To-Do Tabs & Saved Bookmarks
  const activeSpaceId = getActiveSpace().id;
  const walkBookmarks = (nodes, folderTitle = "") => {
    for (const node of nodes || []) {
      if (node.url) {
        const clean = unwrapTabUrl(node.url);
        if (!isArchivableUrl(clean)) continue;
        const norm = normalizeUrlForDedup(clean);
        if (seenBookmarkNorms.has(norm)) continue;
        seenBookmarkNorms.add(norm);
        const isPinned = folderTitle.toLowerCase() === PINNED_BOOKMARK_FOLDER_NAME.toLowerCase();
        const isTodo = folderTitle.toLowerCase() === TODO_BOOKMARK_FOLDER_NAME.toLowerCase();
        const inActiveSpace =
          isPinned || isTodo || folderMatchesSpace(folderTitle, activeSpaceId, currentSettings?.spaceFolderMap);
        catalog.push({
          kind: isPinned ? "Pinned" : isTodo ? "To-Do" : folderTitle || "Bookmark",
          glyph: isPinned ? "★" : isTodo ? "✓" : "📁",
          title: node.title || getDomain(clean) || clean,
          subtitle: `${folderTitle ? `${folderTitle} · ` : ""}${getDomain(clean)}`,
          searchText: `${node.title || ""} ${clean} ${folderTitle}`,
          boost: isTodo ? 20 : isPinned ? 18 : inActiveSpace ? 12 : 4,
          run: () => openOrFocusUrl(clean),
        });
      } else if (node.children?.length) {
        walkBookmarks(node.children, node.title || folderTitle);
      }
    }
  };
  walkBookmarks(cachedBookmarkTree);

  // 4. Workspaces
  for (const space of getVisibleSpaces(currentSettings)) {
    catalog.push({
      kind: "Workspace",
      glyph: space.icon,
      title: `Switch to ${space.displayName} Workspace`,
      subtitle: space.folders?.length ? space.folders.join(", ") : "Show all folders and pins",
      searchText: `workspace space ${space.displayName} ${space.name}`,
      boost: 14,
      run: () => selectWorkspace(space.id),
    });
  }

  // 5. Themes
  for (const mode of THEME_MODES) {
    const meta = THEME_META[mode] || { icon: "◐", label: mode };
    catalog.push({
      kind: "Theme",
      glyph: meta.icon,
      title: `Theme: ${meta.label}`,
      subtitle: "Apply studio theme across Sidebar, Dashboard & Settings",
      searchText: `theme appearance ${meta.label} ${mode}`,
      boost: 8,
      run: async () => {
        applyTheme(mode);
        currentSettings.themeMode = mode;
        await saveSettings({ themeMode: mode }).catch(() => {});
      },
    });
  }

  return catalog;
}

function renderCommandPaletteResults() {
  if (!els.cmdResults) return;
  const rawQuery = (els.cmdInput?.value || "").trim();
  const catalog = buildCommandPaletteCatalog();

  // Direct "> gemini <prompt>" command mode
  const geminiPrefixMatch = /^>\s*(?:gemini\b\s*)?(.*)$/i.exec(rawQuery);
  const results = [];

  if (geminiPrefixMatch) {
    const aiPrompt = geminiPrefixMatch[1].trim();
    results.push({
      kind: "Ask Gemini",
      glyph: "✦",
      title: aiPrompt ? `Ask Gemini: "${aiPrompt}"` : "Type a question after > gemini and press Enter…",
      subtitle: "Inline Gemini response on Dashboard",
      run: () => {
        if (aiPrompt) {
          sendPrompt(aiPrompt);
          els.aiCard?.scrollIntoView({ behavior: "smooth", block: "center" });
        } else {
          els.chatInput?.focus();
        }
      },
    });
  } else {
    for (const item of catalog) {
      const s = scoreFuzzyMatch(rawQuery, item.searchText);
      if (s > 0) {
        results.push({ ...item, _score: s + (rawQuery ? item.boost : item.boost * 2) });
      }
    }
    results.sort((a, b) => b._score - a._score);
    if (rawQuery.length >= 2) {
      results.push({
        kind: "Ask Gemini",
        glyph: "✦",
        title: `Ask Gemini: "${rawQuery}"`,
        subtitle: "Send prompt to inline Ask Gemini bar",
        _score: 1,
        run: () => {
          sendPrompt(rawQuery);
          els.aiCard?.scrollIntoView({ behavior: "smooth", block: "center" });
        },
      });
    }
  }

  cmdFilteredItems = results.slice(0, 32);
  cmdActiveIndex = Math.max(0, Math.min(cmdActiveIndex, Math.max(0, cmdFilteredItems.length - 1)));
  els.cmdResults.innerHTML = "";

  if (cmdFilteredItems.length === 0) {
    els.cmdResults.innerHTML = '<div class="cmd-empty">No matching tabs, bookmarks, or commands.</div>';
    return;
  }

  cmdFilteredItems.forEach((item, idx) => {
    const row = document.createElement("div");
    row.className = `cmd-result-row${idx === cmdActiveIndex ? " active" : ""}`;
    row.setAttribute("role", "option");
    row.setAttribute("aria-selected", String(idx === cmdActiveIndex));
    row.innerHTML = `
      <div class="cmd-result-left">
        <span class="cmd-result-glyph">${escapeHtml(item.glyph || "•")}</span>
        <div class="cmd-result-text">
          <div class="cmd-result-title">${escapeHtml(item.title)}</div>
          <div class="cmd-result-sub">${escapeHtml(item.subtitle || "")}</div>
        </div>
      </div>
      <span class="cmd-result-kind">${escapeHtml(item.kind)}</span>
    `;
    row.addEventListener("mouseenter", () => {
      cmdActiveIndex = idx;
      els.cmdResults.querySelectorAll(".cmd-result-row").forEach((r, i) => {
        r.classList.toggle("active", i === cmdActiveIndex);
      });
    });
    row.addEventListener("click", async () => {
      closeCommandPalette();
      await item.run();
    });
    els.cmdResults.appendChild(row);
  });
}

async function openCommandPalette(initialValue = "") {
  if (!els.cmdDialog) return;
  await refreshBrowserData();
  if (!els.cmdDialog.open) {
    els.cmdDialog.showModal();
  }
  els.cmdInput.value = initialValue;
  cmdActiveIndex = 0;
  renderCommandPaletteResults();
  els.cmdInput.focus();
  els.cmdInput.select();
}

function closeCommandPalette() {
  if (els.cmdDialog?.open) {
    els.cmdDialog.close();
  }
}

els.cmdPaletteBtn?.addEventListener("click", () => openCommandPalette());

els.cmdDialog?.addEventListener("click", (e) => {
  if (e.target === els.cmdDialog) {
    closeCommandPalette();
  }
});

els.cmdInput?.addEventListener("input", () => {
  cmdActiveIndex = 0;
  renderCommandPaletteResults();
});

els.cmdInput?.addEventListener("keydown", async (e) => {
  if (e.key === "ArrowDown") {
    if (!cmdFilteredItems.length) return;
    e.preventDefault();
    cmdActiveIndex = (cmdActiveIndex + 1) % cmdFilteredItems.length;
    const rows = els.cmdResults.querySelectorAll(".cmd-result-row");
    rows.forEach((r, i) => r.classList.toggle("active", i === cmdActiveIndex));
    rows[cmdActiveIndex]?.scrollIntoView({ block: "nearest" });
  } else if (e.key === "ArrowUp") {
    if (!cmdFilteredItems.length) return;
    e.preventDefault();
    cmdActiveIndex = (cmdActiveIndex - 1 + cmdFilteredItems.length) % cmdFilteredItems.length;
    const rows = els.cmdResults.querySelectorAll(".cmd-result-row");
    rows.forEach((r, i) => r.classList.toggle("active", i === cmdActiveIndex));
    rows[cmdActiveIndex]?.scrollIntoView({ block: "nearest" });
  } else if (e.key === "Enter") {
    const chosen = cmdFilteredItems[cmdActiveIndex];
    if (!chosen) return;
    e.preventDefault();
    closeCommandPalette();
    await chosen.run();
  }
});

// --- Global Dashboard Keyboard Shortcuts (⌘K, /, ⌘J, Alt+1..5, T) ---
document.addEventListener("keydown", (e) => {
  const tag = document.activeElement?.tagName;
  const isTyping = tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT";

  if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
    e.preventDefault();
    if (els.cmdDialog?.open) closeCommandPalette();
    else openCommandPalette();
    return;
  }

  if (e.key === "/" && !isTyping && !els.cmdDialog?.open) {
    e.preventDefault();
    openCommandPalette();
    return;
  }

  if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "j") {
    e.preventDefault();
    closeCommandPalette();
    if (els.chatLog.children.length > 0) setChatExpanded(true);
    els.chatInput?.focus();
    return;
  }

  if (!isTyping && !els.cmdDialog?.open && e.altKey && e.key >= "1" && e.key <= "9") {
    const visible = getVisibleSpaces(currentSettings);
    const idx = Number(e.key) - 1;
    if (visible[idx]) {
      e.preventDefault();
      selectWorkspace(visible[idx].id);
    }
    return;
  }

  if (!isTyping && !els.cmdDialog?.open && !e.metaKey && !e.ctrlKey && !e.altKey && e.key.toLowerCase() === "t") {
    e.preventDefault();
    cycleTheme();
  }
});

// Live bidirectional updates when bookmarks or tabs change in Sidebar
let browserRefreshTimer = null;
function scheduleBrowserRefresh() {
  clearTimeout(browserRefreshTimer);
  browserRefreshTimer = setTimeout(refreshBrowserData, 180);
}
chrome.bookmarks?.onCreated?.addListener(scheduleBrowserRefresh);
chrome.bookmarks?.onRemoved?.addListener(scheduleBrowserRefresh);
chrome.bookmarks?.onChanged?.addListener(scheduleBrowserRefresh);
chrome.bookmarks?.onMoved?.addListener(scheduleBrowserRefresh);
chrome.tabs?.onCreated?.addListener(scheduleBrowserRefresh);
chrome.tabs?.onRemoved?.addListener(scheduleBrowserRefresh);
chrome.tabs?.onUpdated?.addListener((_id, info) => {
  if (info.pinned !== undefined || info.status === "complete" || info.title) {
    scheduleBrowserRefresh();
  }
});

// --- Boot ---
(async () => {
  updateClock();
  renderPomoUi();
  setInterval(updateClock, 15_000);
  setInterval(loadMarkets, 60_000);
  await initSettings();
  await initCollapsibleModules();
  renderFocusList(await getFocusItems());
  await Promise.all([
    refreshBrowserData(),
    loadWeather(),
    loadMarkets(),
    loadCalendar(),
    initTopMission(),
    initScratchpad(),
  ]);
})();
