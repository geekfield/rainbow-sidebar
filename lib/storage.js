import {
  DEFAULT_SETTINGS,
  DEFAULT_SPACES,
  DENSITY_OPTIONS,
  FONT_SIZE_BOUNDS,
  GLOW_MODES,
  SIDEBAR_LAYOUTS,
  STORAGE_KEYS,
  SWEEP_INTERVAL_OPTIONS,
  THEME_MODES,
  TOP_BAR_GROUP_MODES,
} from "./constants.js";
import { sanitizeCustomRules, sanitizeProtectedDomains } from "./categorizer.js";

/**
 * Clamp and validate settings object.
 */
export function normalizeSettings(raw = {}) {
  const idleDaysNum = Number(raw.idleDays);
  const idleDays =
    Number.isFinite(idleDaysNum) && idleDaysNum >= 0.01 && idleDaysNum <= 365
      ? Math.round(idleDaysNum * 100) / 100
      : DEFAULT_SETTINGS.idleDays;

  const sweepNum = Number(raw.sweepIntervalMinutes);
  const sweepIntervalMinutes = SWEEP_INTERVAL_OPTIONS.includes(sweepNum)
    ? sweepNum
    : DEFAULT_SETTINGS.sweepIntervalMinutes;

  // Never auto-close open tabs: always file into folders/archive and leave tabs open.
  const autoClose = false;

  const skipPinned =
    typeof raw.skipPinned === "boolean" ? raw.skipPinned : DEFAULT_SETTINGS.skipPinned;

  const skipAudible =
    typeof raw.skipAudible === "boolean" ? raw.skipAudible : DEFAULT_SETTINGS.skipAudible;

  const focusExistingTab =
    typeof raw.focusExistingTab === "boolean"
      ? raw.focusExistingTab
      : DEFAULT_SETTINGS.focusExistingTab;

  let tabPromoteDelaySeconds = DEFAULT_SETTINGS.tabPromoteDelaySeconds;
  if (
    raw.tabPromoteDelaySeconds !== undefined &&
    raw.tabPromoteDelaySeconds !== null &&
    raw.tabPromoteDelaySeconds !== "" &&
    typeof raw.tabPromoteDelaySeconds !== "boolean"
  ) {
    const n = Number(raw.tabPromoteDelaySeconds);
    if (Number.isFinite(n)) {
      tabPromoteDelaySeconds = n < 0 ? -1 : Math.min(86400, Math.max(0, Math.round(n)));
    }
  }

  const rootFolderName =
    typeof raw.rootFolderName === "string" && raw.rootFolderName.trim()
      ? raw.rootFolderName.trim()
      : DEFAULT_SETTINGS.rootFolderName;

  const fontSizeNum = Number(raw.sidebarFontSize);
  const sidebarFontSize = Number.isFinite(fontSizeNum)
    ? Math.min(FONT_SIZE_BOUNDS.MAX, Math.max(FONT_SIZE_BOUNDS.MIN, Math.round(fontSizeNum)))
    : DEFAULT_SETTINGS.sidebarFontSize;

  const density = DENSITY_OPTIONS.includes(raw.density)
    ? raw.density
    : DEFAULT_SETTINGS.density;

  const glowMode = GLOW_MODES.includes(raw.glowMode)
    ? raw.glowMode
    : DEFAULT_SETTINGS.glowMode;

  const themeMode = THEME_MODES.includes(raw.themeMode)
    ? raw.themeMode
    : DEFAULT_SETTINGS.themeMode;

  const sidebarLayout = SIDEBAR_LAYOUTS.includes(raw.sidebarLayout)
    ? raw.sidebarLayout
    : DEFAULT_SETTINGS.sidebarLayout;

  const railSpacesExpanded =
    typeof raw.railSpacesExpanded === "boolean"
      ? raw.railSpacesExpanded
      : DEFAULT_SETTINGS.railSpacesExpanded;

  const topBarGroupMode = TOP_BAR_GROUP_MODES.includes(raw.topBarGroupMode)
    ? raw.topBarGroupMode
    : DEFAULT_SETTINGS.topBarGroupMode;

  const autoCollapseTopBarGroups =
    typeof raw.autoCollapseTopBarGroups === "boolean"
      ? raw.autoCollapseTopBarGroups
      : DEFAULT_SETTINGS.autoCollapseTopBarGroups;

  const customLaunchpadApps = Array.isArray(raw.customLaunchpadApps)
    ? raw.customLaunchpadApps
        .filter((a) => a && typeof a.url === "string" && /^https?:\/\//i.test(a.url.trim()))
        .slice(0, 30)
        .map((a) => ({
          title: String(a.title || a.url).trim().slice(0, 40),
          url: a.url.trim(),
          category: String(a.category || "Custom").trim().slice(0, 28),
        }))
    : [];

  const protectedDomains = sanitizeProtectedDomains(
    raw.protectedDomains ?? DEFAULT_SETTINGS.protectedDomains
  );

  const customRules = sanitizeCustomRules(raw.customRules ?? DEFAULT_SETTINGS.customRules);

  const pinnedTabOrder = Array.isArray(raw.pinnedTabOrder)
    ? raw.pinnedTabOrder.filter((u) => typeof u === "string" && u.trim()).slice(0, 60)
    : [];

  const displayName = typeof raw.displayName === "string" ? raw.displayName.trim().slice(0, 40) : "";
  const weatherCity = typeof raw.weatherCity === "string" ? raw.weatherCity.trim().slice(0, 60) : "";

  const geminiModel =
    typeof raw.geminiModel === "string" && raw.geminiModel.trim()
      ? raw.geminiModel.trim()
      : DEFAULT_SETTINGS.geminiModel;

  const aiCategorizeEnabled =
    typeof raw.aiCategorizeEnabled === "boolean"
      ? raw.aiCategorizeEnabled
      : DEFAULT_SETTINGS.aiCategorizeEnabled;

  const aiCategorizeModel =
    typeof raw.aiCategorizeModel === "string" && raw.aiCategorizeModel.trim()
      ? raw.aiCategorizeModel.trim()
      : DEFAULT_SETTINGS.aiCategorizeModel;

  const calendarPanelOpen =
    typeof raw.calendarPanelOpen === "boolean"
      ? raw.calendarPanelOpen
      : DEFAULT_SETTINGS.calendarPanelOpen;

  const calHoursNum = Number(raw.calendarWindowHours);
  const calendarWindowHours =
    Number.isFinite(calHoursNum) && calHoursNum >= 1 && calHoursNum <= 24
      ? Math.round(calHoursNum)
      : DEFAULT_SETTINGS.calendarWindowHours;

  const calHeightNum = Number(raw.calendarHeightPx);
  const calendarHeightPx =
    Number.isFinite(calHeightNum) && calHeightNum >= 54
      ? Math.min(420, Math.round(calHeightNum))
      : 0;

  const validSpaceIds = new Set(DEFAULT_SPACES.map((s) => s.id));
  const defaultSpaceNameById = new Map(DEFAULT_SPACES.map((s) => [s.id, s.name]));

  const spaceOrder = [];
  const seenOrder = new Set();
  if (Array.isArray(raw.spaceOrder)) {
    for (const sid of raw.spaceOrder) {
      if (typeof sid === "string" && validSpaceIds.has(sid) && !seenOrder.has(sid)) {
        seenOrder.add(sid);
        spaceOrder.push(sid);
      }
    }
  }

  const hiddenSpaces = [];
  const seenHidden = new Set();
  if (Array.isArray(raw.hiddenSpaces)) {
    for (const sid of raw.hiddenSpaces) {
      if (typeof sid === "string" && validSpaceIds.has(sid) && sid !== "all" && !seenHidden.has(sid)) {
        seenHidden.add(sid);
        hiddenSpaces.push(sid);
      }
    }
  }

  const spaceNames = {};
  if (raw.spaceNames && typeof raw.spaceNames === "object" && !Array.isArray(raw.spaceNames)) {
    for (const [sid, customName] of Object.entries(raw.spaceNames)) {
      if (!validSpaceIds.has(sid) || typeof customName !== "string") continue;
      const cleaned = customName.trim().slice(0, 28);
      if (cleaned && cleaned !== defaultSpaceNameById.get(sid)) {
        spaceNames[sid] = cleaned;
      }
    }
  }

  const rawActiveSpace =
    typeof raw.activeSpaceId === "string" && validSpaceIds.has(raw.activeSpaceId)
      ? raw.activeSpaceId
      : DEFAULT_SETTINGS.activeSpaceId;
  const activeSpaceId = seenHidden.has(rawActiveSpace) ? "all" : rawActiveSpace;

  const spaceFolderMap = {};
  if (raw.spaceFolderMap && typeof raw.spaceFolderMap === "object" && !Array.isArray(raw.spaceFolderMap)) {
    for (const [folderTitle, sid] of Object.entries(raw.spaceFolderMap)) {
      if (folderTitle && typeof sid === "string" && validSpaceIds.has(sid) && sid !== "all") {
        spaceFolderMap[folderTitle] = sid;
      }
    }
  }

  const spacePins = {};
  if (raw.spacePins && typeof raw.spacePins === "object" && !Array.isArray(raw.spacePins)) {
    for (const [sid, list] of Object.entries(raw.spacePins)) {
      if (!validSpaceIds.has(sid) || sid === "all" || !Array.isArray(list)) continue;
      spacePins[sid] = list
        .filter((p) => p && typeof p.url === "string" && p.url.trim())
        .slice(0, 12)
        .map((p) => ({
          title: String(p.title || p.url).trim().slice(0, 40),
          url: p.url.trim(),
        }));
    }
  }

  const spaceDashboards = {};
  if (raw.spaceDashboards && typeof raw.spaceDashboards === "object" && !Array.isArray(raw.spaceDashboards)) {
    for (const [sid, d] of Object.entries(raw.spaceDashboards)) {
      if (!validSpaceIds.has(sid) || !d || typeof d.url !== "string" || !d.url.trim()) continue;
      spaceDashboards[sid] = {
        label: String(d.label || "Dashboard").trim().slice(0, 24),
        url: d.url.trim(),
      };
    }
  }

  return {
    idleDays,
    sweepIntervalMinutes,
    autoClose,
    skipPinned,
    skipAudible,
    focusExistingTab,
    tabPromoteDelaySeconds,
    rootFolderName,
    sidebarFontSize,
    density,
    glowMode,
    themeMode,
    sidebarLayout,
    railSpacesExpanded,
    topBarGroupMode,
    autoCollapseTopBarGroups,
    customLaunchpadApps,
    protectedDomains,
    customRules,
    pinnedTabOrder,
    displayName,
    weatherCity,
    geminiModel,
    aiCategorizeEnabled,
    aiCategorizeModel,
    calendarPanelOpen,
    calendarWindowHours,
    calendarHeightPx,
    activeSpaceId,
    spaceOrder,
    hiddenSpaces,
    spaceNames,
    spaceFolderMap,
    spacePins,
    spaceDashboards,
  };
}

export const DEVICE_UI_PREFS_KEY = "arcDeviceUiPrefs";
const DEVICE_LOCAL_SETTING_KEYS = ["sidebarFontSize", "density", "calendarHeightPx"];

async function getDeviceUiPrefs() {
  try {
    const res = await chrome.storage.local.get(DEVICE_UI_PREFS_KEY);
    return res?.[DEVICE_UI_PREFS_KEY] && typeof res[DEVICE_UI_PREFS_KEY] === "object"
      ? res[DEVICE_UI_PREFS_KEY]
      : {};
  } catch {
    return {};
  }
}

export async function getSettings() {
  let syncRaw = null;
  let localRaw = null;
  try {
    const res = await chrome.storage.sync.get(STORAGE_KEYS.SETTINGS);
    if (res && res[STORAGE_KEYS.SETTINGS]) syncRaw = res[STORAGE_KEYS.SETTINGS];
  } catch {
    // Sync unavailable
  }
  try {
    const localRes = await chrome.storage.local.get(STORAGE_KEYS.SETTINGS);
    if (localRes && localRes[STORAGE_KEYS.SETTINGS]) localRaw = localRes[STORAGE_KEYS.SETTINGS];
  } catch {
    // Local unavailable
  }
  const syncTs = Number(syncRaw?.updatedAt || 0);
  const localTs = Number(localRaw?.updatedAt || 0);
  const baseRaw =
    syncRaw && localRaw ? (localTs > syncTs ? localRaw : syncRaw) : syncRaw || localRaw || {};
  // One-time migration: upgrade legacy 3-day default to 14 days (2 weeks) so previous-day
  // tabs remain in Recent (Previous Days) for 2 weeks before moving to permanent folders.
  const IDLE_MIGRATION_KEY = "rainbowIdleDays14MigrationDone";
  let effectiveBase = baseRaw;
  if (Number(baseRaw?.idleDays) === 3) {
    try {
      const mig = await chrome.storage.local.get(IDLE_MIGRATION_KEY);
      if (!mig?.[IDLE_MIGRATION_KEY]) {
        effectiveBase = { ...baseRaw, idleDays: 14, updatedAt: Date.now() };
        await chrome.storage.local.set({
          [IDLE_MIGRATION_KEY]: true,
          [STORAGE_KEYS.SETTINGS]: effectiveBase,
        });
        try {
          await chrome.storage.sync.set({ [STORAGE_KEYS.SETTINGS]: effectiveBase });
        } catch {
          // Ignore sync quota/availability errors
        }
      }
    } catch {
      // Non-fatal
    }
  }
  const devicePrefs = await getDeviceUiPrefs();
  return normalizeSettings({ ...effectiveBase, ...devicePrefs });
}

export async function saveSettings(partial = {}) {
  const devicePatch = {};
  const syncedPatch = {};
  for (const [k, v] of Object.entries(partial || {})) {
    if (DEVICE_LOCAL_SETTING_KEYS.includes(k)) devicePatch[k] = v;
    else syncedPatch[k] = v;
  }
  if (Object.keys(devicePatch).length > 0) {
    const prevDevice = await getDeviceUiPrefs();
    await chrome.storage.local.set({ [DEVICE_UI_PREFS_KEY]: { ...prevDevice, ...devicePatch } });
  }
  const current = await getSettings();
  const next = normalizeSettings({ ...current, ...partial });
  if (Object.keys(syncedPatch).length > 0) {
    let syncBase = null;
    try {
      const res = await chrome.storage.sync.get(STORAGE_KEYS.SETTINGS);
      syncBase = res?.[STORAGE_KEYS.SETTINGS] || null;
    } catch {
      syncBase = null;
    }
    const nextSynced = {
      ...normalizeSettings({ ...(syncBase || current), ...syncedPatch }),
      updatedAt: Date.now(),
    };
    try {
      await chrome.storage.sync.set({ [STORAGE_KEYS.SETTINGS]: nextSynced });
    } catch {
      // Keep local copy with newer updatedAt
    }
    await chrome.storage.local.set({ [STORAGE_KEYS.SETTINGS]: nextSynced });
  }
  return next;
}

export const DEFAULT_GOOGLE_CLIENT_ID = "";

/**
 * Local-only secrets (optional Gemini API key + Google Calendar OAuth tokens) — NEVER synced.
 */
export async function getLocalSecrets() {
  const data = await chrome.storage.local.get(STORAGE_KEYS.LOCAL_SECRETS);
  const stored = data?.[STORAGE_KEYS.LOCAL_SECRETS] || {};
  return {
    geminiApiKey: "",
    googleClientId: DEFAULT_GOOGLE_CLIENT_ID,
    googleAccessToken: "",
    googleTokenExpiry: 0,
    googleLoginHint: "",
    ...stored,
    ...(stored.googleClientId ? {} : { googleClientId: DEFAULT_GOOGLE_CLIENT_ID }),
  };
}

export async function saveLocalSecrets(partial) {
  const current = await getLocalSecrets();
  const next = {
    ...current,
    ...(typeof partial.geminiApiKey === "string"
      ? { geminiApiKey: partial.geminiApiKey.trim() }
      : {}),
    ...(typeof partial.googleClientId === "string"
      ? { googleClientId: partial.googleClientId.trim() }
      : {}),
    ...(typeof partial.googleAccessToken === "string"
      ? { googleAccessToken: partial.googleAccessToken }
      : {}),
    ...(typeof partial.googleTokenExpiry === "number"
      ? { googleTokenExpiry: partial.googleTokenExpiry }
      : {}),
    ...(typeof partial.googleLoginHint === "string"
      ? { googleLoginHint: partial.googleLoginHint.trim() }
      : {}),
  };
  await chrome.storage.local.set({ [STORAGE_KEYS.LOCAL_SECRETS]: next });
  return next;
}

export async function getTimestampMaps() {
  const data = await chrome.storage.local.get([
    STORAGE_KEYS.TAB_TIMESTAMPS,
    STORAGE_KEYS.URL_TIMESTAMPS,
  ]);
  return {
    tabTimestamps: data?.[STORAGE_KEYS.TAB_TIMESTAMPS] || {},
    urlTimestamps: data?.[STORAGE_KEYS.URL_TIMESTAMPS] || {},
  };
}

export async function setTimestampMaps(tabTimestamps, urlTimestamps) {
  await chrome.storage.local.set({
    [STORAGE_KEYS.TAB_TIMESTAMPS]: tabTimestamps,
    [STORAGE_KEYS.URL_TIMESTAMPS]: urlTimestamps,
  });
}

export async function getVisitCounts() {
  const data = await chrome.storage.local.get(STORAGE_KEYS.URL_VISIT_COUNTS);
  return data?.[STORAGE_KEYS.URL_VISIT_COUNTS] || {};
}

export async function incrementVisitCount(normUrl) {
  if (!normUrl) return;
  const counts = await getVisitCounts();
  counts[normUrl] = (Number(counts[normUrl]) || 0) + 1;
  // Cap map size cleanly to 2000 most-visited URLs
  const keys = Object.keys(counts);
  if (keys.length > 2000) {
    keys.sort((a, b) => (counts[a] || 0) - (counts[b] || 0));
    for (const k of keys.slice(0, keys.length - 1800)) delete counts[k];
  }
  await chrome.storage.local.set({ [STORAGE_KEYS.URL_VISIT_COUNTS]: counts });
}

export async function getOriginalTitles() {
  const data = await chrome.storage.local.get(STORAGE_KEYS.URL_ORIGINAL_TITLES);
  return data?.[STORAGE_KEYS.URL_ORIGINAL_TITLES] || {};
}

export async function saveOriginalTitle(normUrl, title) {
  if (!normUrl || !title) return;
  const cleaned = String(title).trim();
  if (!cleaned) return;
  const map = await getOriginalTitles();
  if (map[normUrl] === cleaned) return;
  map[normUrl] = cleaned;
  const keys = Object.keys(map);
  if (keys.length > 2000) {
    for (const k of keys.slice(0, keys.length - 1800)) delete map[k];
  }
  await chrome.storage.local.set({ [STORAGE_KEYS.URL_ORIGINAL_TITLES]: map });
}

export async function getLastSweepSummary() {
  const data = await chrome.storage.local.get(STORAGE_KEYS.LAST_RUN);
  return data?.[STORAGE_KEYS.LAST_RUN] || null;
}

export async function saveLastSweepSummary(summary) {
  await chrome.storage.local.set({ [STORAGE_KEYS.LAST_RUN]: summary });
}

export async function getLastUndoBatch() {
  const data = await chrome.storage.local.get(STORAGE_KEYS.LAST_UNDO);
  return data?.[STORAGE_KEYS.LAST_UNDO] || null;
}

export async function saveLastUndoBatch(batch) {
  await chrome.storage.local.set({ [STORAGE_KEYS.LAST_UNDO]: batch });
}
