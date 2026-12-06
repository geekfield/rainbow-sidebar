import {
  ALARM_NAME,
  DEFAULT_SPACES,
  PINNED_BOOKMARK_FOLDER_NAME,
  STORAGE_KEYS,
  TODO_BOOKMARK_FOLDER_NAME,
} from "./lib/constants.js";
import {
  buildAiCategorizationPrompt,
  categorizeTab,
  cleanSuspendedTitle,
  deduplicateTabsAgainstBookmarks,
  filterArchivableTabs,
  filterStaleTabs,
  findDuplicateOpenTabs,
  isArchivableUrl,
  normalizeUrlForDedup,
  parseAiCategoryAssignments,
  planTopBarTabGroups,
  resolveLastAccessed,
  unwrapTab,
  unwrapTabUrl,
} from "./lib/categorizer.js";
import {
  filterEventsWithinRange,
  getCalendarQueryRange,
  shiftEventByDays,
} from "./lib/calendar.js";
import {
  getLastSweepSummary,
  getLastUndoBatch,
  getLocalSecrets,
  getOriginalTitles,
  getSettings,
  getTimestampMaps,
  getVisitCounts,
  incrementVisitCount,
  saveLastSweepSummary,
  saveLastUndoBatch,
  saveLocalSecrets,
  saveOriginalTitle,
  saveSettings,
  setTimestampMaps,
} from "./lib/storage.js";

const MAX_URL_TIMESTAMPS = 1500;
const CALENDAR_SCOPE = "https://www.googleapis.com/auth/calendar.events";
let sweepInProgress = false;
let lastCalendarUndo = null;

async function syncAlarmSchedule(periodInMinutes) {
  const period = Math.max(1, Number(periodInMinutes) || 30);
  const existing = await chrome.alarms.get(ALARM_NAME);
  if (!existing || existing.periodInMinutes !== period) {
    await chrome.alarms.clear(ALARM_NAME);
    await chrome.alarms.create(ALARM_NAME, {
      delayInMinutes: 1,
      periodInMinutes: period,
    });
  }
}

async function initExtension() {
  try {
    if (chrome.sidePanel?.setPanelBehavior) {
      await chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true });
    }
    if (chrome.sidePanel?.setOptions) {
      await chrome.sidePanel.setOptions({ enabled: true, path: "sidepanel.html" });
    }
  } catch (err) {
    console.warn("[Rainbow Sidebar] setPanelBehavior failed:", err);
  }

  const settings = await getSettings();
  await syncAlarmSchedule(settings.sweepIntervalMinutes);
  await seedAllOpenTabTimestamps();
  if (settings.autoCollapseTopBarGroups) {
    const wins = await chrome.windows?.getAll?.({ windowTypes: ["normal"] }).catch(() => []) || [];
    for (const w of wins) {
      if (typeof w.id === "number") {
        tidyTopBarGroups({ windowId: w.id, mode: settings.topBarGroupMode || "stash" }).catch(() => {});
      }
    }
  }

  // Recover any broken Tab Suspender placeholder tabs still open in Chrome right now
  await recoverBrokenParkedTabs();

  // Bootstrap cross-device synced Pinned Favorites from current pinned tabs if empty
  await bootstrapPinnedFavoritesIfEmpty();
  // Process any remote tab-close commands sent while this computer was asleep
  await processRemoteTabCloseQueue();
}

/**
 * Automatically unwrap & restore any currently open broken Tab Suspender
 * placeholder tabs (chrome-extension://.../park.html?url=...) back to their real URL.
 */
async function recoverBrokenParkedTabs() {
  let recoveredCount = 0;
  try {
    const tabs = await chrome.tabs.query({});
    for (const tab of tabs) {
      if (!tab?.id || !tab.url || !tab.url.startsWith("chrome-extension://")) continue;
      const realUrl = unwrapTabUrl(tab.url);
      if (realUrl && realUrl !== tab.url && /^https?:\/\//i.test(realUrl)) {
        try {
          await chrome.tabs.update(tab.id, { url: realUrl });
          recoveredCount += 1;
        } catch {
          // Tab closed or restricted
        }
      }
    }
  } catch {
    // Ignore
  }
  return { recoveredCount };
}

async function seedAllOpenTabTimestamps() {
  const [tabs, maps] = await Promise.all([
    chrome.tabs.query({}),
    getTimestampMaps(),
  ]);

  const now = Date.now();
  const nextTabMap = {};
  const nextUrlMap = { ...maps.urlTimestamps };

  for (const tab of tabs) {
    if (tab.id === undefined) continue;
    const existingTabTs = maps.tabTimestamps[String(tab.id)];
    const effective =
      typeof existingTabTs === "number" && Number.isFinite(existingTabTs) && existingTabTs > 0
        ? existingTabTs
        : resolveLastAccessed(tab, maps.tabTimestamps, maps.urlTimestamps, now);
    nextTabMap[String(tab.id)] = effective;
    if (tab.url && isArchivableUrl(tab.url)) {
      const norm = normalizeUrlForDedup(tab.url);
      nextUrlMap[norm] = Math.max(effective, nextUrlMap[norm] || 0);
    }
  }

  pruneUrlTimestamps(nextUrlMap);
  await setTimestampMaps(nextTabMap, nextUrlMap);
}

function pruneUrlTimestamps(urlMap) {
  const entries = Object.entries(urlMap);
  if (entries.length <= MAX_URL_TIMESTAMPS) return;
  entries.sort((a, b) => b[1] - a[1]);
  for (const [key] of entries.slice(MAX_URL_TIMESTAMPS)) {
    delete urlMap[key];
  }
}

async function touchTab(tabId, url, timestamp = Date.now()) {
  if (tabId === undefined || tabId === null) return;
  const maps = await getTimestampMaps();
  maps.tabTimestamps[String(tabId)] = timestamp;
  if (url && isArchivableUrl(url)) {
    maps.urlTimestamps[normalizeUrlForDedup(url)] = timestamp;
    pruneUrlTimestamps(maps.urlTimestamps);
  }
  await setTimestampMaps(maps.tabTimestamps, maps.urlTimestamps);
}

async function findOrCreateRootFolder(rootFolderName) {
  const tree = await chrome.bookmarks.getTree();
  const existing = findFolderByName(tree, rootFolderName);
  if (existing) return existing;

  const rootChildren = tree[0]?.children || [];
  const otherBookmarks =
    rootChildren.find((n) => n.id === "2") ||
    rootChildren.find((n) => /other/i.test(n.title || "")) ||
    rootChildren[1] ||
    rootChildren[0];

  const parentId = otherBookmarks ? otherBookmarks.id : "1";
  return chrome.bookmarks.create({
    parentId,
    title: rootFolderName,
  });
}

function findFolderByName(nodes, targetName) {
  const needle = targetName.trim().toLowerCase();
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

// --- Cross-Device Synced Pinned Favorites (backed by Chrome Bookmarks + local backup) ---
const PINNED_BACKUP_KEY = "rainbowPinnedFavoritesBackup";
let pinnedSyncQueue = Promise.resolve();

async function snapshotPinnedFavoritesBackup(folderId, { allowEmpty = false } = {}) {
  try {
    const children = await chrome.bookmarks.getChildren(folderId).catch(() => []);
    const entries = children
      .filter((c) => Boolean(c.url))
      .map((c) => ({ title: c.title || c.url, url: c.url }));
    if (entries.length > 0 || allowEmpty) {
      await chrome.storage.local.set({ [PINNED_BACKUP_KEY]: entries });
    }
  } catch {
    // Non-fatal
  }
}

function enqueuePinnedSync(taskFn) {
  pinnedSyncQueue = pinnedSyncQueue
    .then(() => taskFn())
    .catch((err) => {
      console.warn("[Arc Sidebar] Pinned favorites sync error:", err);
      return { error: String(err?.message || err) };
    });
  return pinnedSyncQueue;
}

async function findOrCreatePinnedFolder(rootFolderName) {
  const rootFolder = await findOrCreateRootFolder(rootFolderName);
  const children = await chrome.bookmarks.getChildren(rootFolder.id).catch(() => []);
  const needle = PINNED_BOOKMARK_FOLDER_NAME.trim().toLowerCase();
  const existing = children.find(
    (c) => !c.url && (c.title || "").trim().toLowerCase() === needle
  );
  if (existing) return existing;
  return chrome.bookmarks.create({
    parentId: rootFolder.id,
    title: PINNED_BOOKMARK_FOLDER_NAME,
  });
}

async function upsertSyncedPinnedBookmark(rawUrl, rawTitle = "") {
  const cleanUrl = unwrapTabUrl(rawUrl || "");
  if (!isArchivableUrl(cleanUrl)) return { skipped: true };
  const settings = await getSettings();
  const folder = await findOrCreatePinnedFolder(settings.rootFolderName);
  const children = await chrome.bookmarks.getChildren(folder.id).catch(() => []);
  const norm = normalizeUrlForDedup(cleanUrl);
  const cleanTitle = cleanSuspendedTitle(rawTitle || "") || cleanUrl;

  const existing = children.find(
    (c) => c.url && normalizeUrlForDedup(unwrapTabUrl(c.url)) === norm
  );
  if (existing) {
    if (cleanTitle && existing.title !== cleanTitle) {
      await chrome.bookmarks.update(existing.id, { title: cleanTitle }).catch(() => {});
    }
    await snapshotPinnedFavoritesBackup(folder.id);
    return { updated: true, id: existing.id };
  }
  const created = await chrome.bookmarks.create({
    parentId: folder.id,
    title: cleanTitle,
    url: cleanUrl,
  });
  await snapshotPinnedFavoritesBackup(folder.id);
  return { created: true, id: created.id };
}

async function removeSyncedPinnedBookmark(rawUrl) {
  const cleanUrl = unwrapTabUrl(rawUrl || "");
  if (!cleanUrl) return { removed: 0 };
  const settings = await getSettings();
  const folder = await findOrCreatePinnedFolder(settings.rootFolderName);
  const children = await chrome.bookmarks.getChildren(folder.id).catch(() => []);
  const norm = normalizeUrlForDedup(cleanUrl);
  let removed = 0;
  for (const child of children) {
    if (child.url && normalizeUrlForDedup(unwrapTabUrl(child.url)) === norm) {
      await chrome.bookmarks.remove(child.id).catch(() => {});
      removed += 1;
    }
  }
  if (removed > 0) {
    await snapshotPinnedFavoritesBackup(folder.id, { allowEmpty: true });
  }
  return { removed };
}

async function replaceSyncedPinnedBookmark(oldUrl, newUrl, newTitle = "") {
  const cleanNew = unwrapTabUrl(newUrl || "");
  if (!isArchivableUrl(cleanNew)) return { skipped: true };
  const settings = await getSettings();
  const folder = await findOrCreatePinnedFolder(settings.rootFolderName);
  const children = await chrome.bookmarks.getChildren(folder.id).catch(() => []);
  const oldNorm = normalizeUrlForDedup(unwrapTabUrl(oldUrl || ""));
  const cleanTitle = cleanSuspendedTitle(newTitle || "") || cleanNew;

  const existing = oldNorm
    ? children.find((c) => c.url && normalizeUrlForDedup(unwrapTabUrl(c.url)) === oldNorm)
    : null;
  if (existing) {
    await chrome.bookmarks
      .update(existing.id, { url: cleanNew, title: cleanTitle })
      .catch(() => {});
    await snapshotPinnedFavoritesBackup(folder.id);
    return { replaced: true, id: existing.id };
  }
  return upsertSyncedPinnedBookmark(cleanNew, cleanTitle);
}

async function reorderSyncedPinnedBookmarks(orderedUrls = []) {
  if (!Array.isArray(orderedUrls) || orderedUrls.length === 0) return { reordered: 0 };
  const settings = await getSettings();
  const folder = await findOrCreatePinnedFolder(settings.rootFolderName);
  const children = await chrome.bookmarks.getChildren(folder.id).catch(() => []);
  const byNorm = new Map();
  for (const child of children) {
    if (!child.url) continue;
    const norm = normalizeUrlForDedup(unwrapTabUrl(child.url));
    if (!byNorm.has(norm)) byNorm.set(norm, child);
  }
  let targetIndex = 0;
  for (const u of orderedUrls) {
    const norm = normalizeUrlForDedup(unwrapTabUrl(u || ""));
    const bm = byNorm.get(norm);
    if (bm) {
      await chrome.bookmarks.move(bm.id, { parentId: folder.id, index: targetIndex }).catch(() => {});
      byNorm.delete(norm);
      targetIndex += 1;
    }
  }
  await snapshotPinnedFavoritesBackup(folder.id);
  return { reordered: targetIndex };
}

async function bootstrapPinnedFavoritesIfEmpty() {
  return enqueuePinnedSync(async () => {
    const settings = await getSettings();
    const folder = await findOrCreatePinnedFolder(settings.rootFolderName);
    const children = await chrome.bookmarks.getChildren(folder.id).catch(() => []);
    if (children.some((c) => Boolean(c.url))) {
      await snapshotPinnedFavoritesBackup(folder.id);
      return { bootstrapped: 0, existing: children.length };
    }
    const pinnedTabs = await chrome.tabs.query({ pinned: true }).catch(() => []);
    pinnedTabs.sort((a, b) => (a.windowId - b.windowId) || ((a.index ?? 0) - (b.index ?? 0)));
    const backupRes = await chrome.storage.local.get(PINNED_BACKUP_KEY).catch(() => ({}));
    const backupEntries = Array.isArray(backupRes?.[PINNED_BACKUP_KEY])
      ? backupRes[PINNED_BACKUP_KEY]
      : [];
    const seen = new Set();
    let added = 0;
    const candidates = [
      ...pinnedTabs.map((tab) => ({
        url: unwrapTabUrl(tab.url || tab.pendingUrl || ""),
        title: cleanSuspendedTitle(tab.title || ""),
      })),
      ...backupEntries.map((entry) => ({
        url: unwrapTabUrl(entry?.url || ""),
        title: cleanSuspendedTitle(entry?.title || ""),
      })),
    ];
    for (const item of candidates) {
      if (!isArchivableUrl(item.url)) continue;
      const norm = normalizeUrlForDedup(item.url);
      if (seen.has(norm)) continue;
      seen.add(norm);
      await chrome.bookmarks
        .create({
          parentId: folder.id,
          title: item.title || item.url,
          url: item.url,
        })
        .catch(() => {});
      added += 1;
    }
    if (added > 0) {
      await snapshotPinnedFavoritesBackup(folder.id);
    }
    return { bootstrapped: added };
  });
}

async function handleSyncPinnedFavoriteMessage(message) {
  const action = message?.action;
  if (action === "upsert") {
    return enqueuePinnedSync(() => upsertSyncedPinnedBookmark(message.url, message.title));
  }
  if (action === "remove") {
    return enqueuePinnedSync(() => removeSyncedPinnedBookmark(message.url));
  }
  if (action === "replace") {
    return enqueuePinnedSync(() =>
      replaceSyncedPinnedBookmark(message.oldUrl, message.newUrl, message.title)
    );
  }
  if (action === "reorder") {
    return enqueuePinnedSync(() => reorderSyncedPinnedBookmarks(message.orderedUrls || []));
  }
  if (action === "bootstrap") {
    return bootstrapPinnedFavoritesIfEmpty();
  }
  return { ignored: true };
}

// --- Cross-Device Synced To-Do Tabs (backed by Rainbow Sidebar / ✓ To-Do) ---
async function findOrCreateTodoFolder(rootFolderName) {
  const rootFolder = await findOrCreateRootFolder(rootFolderName);
  const children = await chrome.bookmarks.getChildren(rootFolder.id).catch(() => []);
  const needle = TODO_BOOKMARK_FOLDER_NAME.trim().toLowerCase();
  const existing = children.find(
    (c) => !c.url && (c.title || "").trim().toLowerCase() === needle
  );
  if (existing) return existing;
  return chrome.bookmarks.create({
    parentId: rootFolder.id,
    title: TODO_BOOKMARK_FOLDER_NAME,
  });
}

async function handleSyncTodoTabMessage(message) {
  return enqueuePinnedSync(async () => {
    const action = message?.action;
    const settings = await getSettings();
    const folder = await findOrCreateTodoFolder(settings.rootFolderName);
    const children = await chrome.bookmarks.getChildren(folder.id).catch(() => []);

    if (action === "add") {
      const cleanUrl = unwrapTabUrl(message.url || "");
      if (!isArchivableUrl(cleanUrl)) return { skipped: true };
      const norm = normalizeUrlForDedup(cleanUrl);
      const cleanTitle = cleanSuspendedTitle(message.title || "") || cleanUrl;
      const existing = children.find(
        (c) => c.url && normalizeUrlForDedup(unwrapTabUrl(c.url)) === norm
      );
      if (existing) {
        if (cleanTitle && existing.title !== cleanTitle) {
          await chrome.bookmarks.update(existing.id, { title: cleanTitle }).catch(() => {});
        }
        return { existing: true, id: existing.id };
      }
      const created = await chrome.bookmarks.create({
        parentId: folder.id,
        index: 0,
        title: cleanTitle,
        url: cleanUrl,
      });
      return { created: true, id: created.id };
    }

    if (action === "remove") {
      if (message.bookmarkId) {
        await chrome.bookmarks.remove(String(message.bookmarkId)).catch(() => {});
        return { removed: 1 };
      }
      const cleanUrl = unwrapTabUrl(message.url || "");
      const norm = normalizeUrlForDedup(cleanUrl);
      let removed = 0;
      for (const c of children) {
        if (c.url && normalizeUrlForDedup(unwrapTabUrl(c.url)) === norm) {
          await chrome.bookmarks.remove(c.id).catch(() => {});
          removed += 1;
        }
      }
      return { removed };
    }

    if (action === "rename" && message.bookmarkId) {
      const cleanTitle = cleanSuspendedTitle(message.title || "").trim();
      if (!cleanTitle) return { skipped: true };
      await chrome.bookmarks
        .update(String(message.bookmarkId), { title: cleanTitle.slice(0, 140) })
        .catch(() => {});
      return { renamed: true, id: String(message.bookmarkId), title: cleanTitle.slice(0, 140) };
    }

    if (action === "reorder" && message.sourceId && message.targetId) {
      const sourceIdx = children.findIndex((c) => c.id === String(message.sourceId));
      const targetIdx = children.findIndex((c) => c.id === String(message.targetId));
      if (targetIdx >= 0) {
        const destIndex = sourceIdx >= 0 && sourceIdx < targetIdx ? targetIdx + 1 : targetIdx;
        await chrome.bookmarks
          .move(String(message.sourceId), { parentId: folder.id, index: destIndex })
          .catch(() => {});
        return { moved: true, index: destIndex };
      }
    }

    return { ignored: true };
  });
}

async function findOrCreateCategoryFolder(rootFolderId, categoryName) {
  const children = await chrome.bookmarks.getChildren(rootFolderId);
  const needle = categoryName.trim().toLowerCase();
  const existing = children.find(
    (node) => !node.url && (node.title || "").trim().toLowerCase() === needle
  );
  if (existing) return existing;

  return chrome.bookmarks.create({
    parentId: rootFolderId,
    title: categoryName,
  });
}

/**
 * Tier-2 AI classifier ONLY for ambiguous ("Other") tabs.
 * Runs only if the user enters an optional Gemini API key in Settings.
 */
async function aiCategorizeAmbiguousTabs(ambiguousTabs, existingFolderNames, settings) {
  if (!settings.aiCategorizeEnabled || !ambiguousTabs.length) return {};

  const batch = ambiguousTabs.slice(0, 40);
  const prompt = buildAiCategorizationPrompt(batch, existingFolderNames);

  try {
    const secrets = await getLocalSecrets();
    if (secrets?.geminiApiKey) {
      const model = settings.aiCategorizeModel || "gemini-2.5-flash-lite";
      const apiModel = model === "gemini-flash-lite-latest" ? "gemini-2.5-flash-lite" : model;
      const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(apiModel)}:generateContent?key=${encodeURIComponent(secrets.geminiApiKey)}`;
      const resp = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }],
          generationConfig: { responseMimeType: "application/json", temperature: 0.1 },
        }),
      });
      if (resp.ok) {
        const data = await resp.json().catch(() => ({}));
        const raw = data?.candidates?.[0]?.content?.parts?.map((p) => p.text || "").join("") || "";
        return parseAiCategoryAssignments(raw);
      }
    }
  } catch {
    // Graceful fallback — never block archiving
  }

  return {};
}

/**
 * Archive tabs into <RootFolder>/<Category>, placing the most recent tabs at the TOP (index 0)
 * of each folder, deduplicating by URL, and keeping open tabs intact.
 */
async function archiveTabs(
  tabsToArchive,
  settings,
  { tabTimestamps = {}, urlTimestamps = {} } = {}
) {
  // Never close open tabs — always file them into folders/archive and keep them open.
  const closeTabs = false;
  const rootFolder = await findOrCreateRootFolder(settings.rootFolderName);
  const now = Date.now();

  // Tier 1: Instant zero-cost categorization (User Custom Rules -> Built-in Topic Rules)
  // Unwrap Tab Suspender parked URLs so we bookmark the REAL https:// URL and title!
  const archivable = tabsToArchive
    .filter((t) => isArchivableUrl(t.url))
    .map((t) => unwrapTab(t));
  const initialAssignments = new Map();
  const ambiguousTabs = [];

  for (let i = 0; i < archivable.length; i += 1) {
    const tab = archivable[i];
    const key = String(tab.id ?? i);
    const cat = categorizeTab(tab, settings.customRules);
    initialAssignments.set(key, cat);
    if (cat === "Other") {
      ambiguousTabs.push({ ...tab, id: tab.id ?? i });
    }
  }

  // Tier 2: Affordable Flash-Lite AI batch fallback ONLY for "Other" tabs
  if (settings.aiCategorizeEnabled && ambiguousTabs.length > 0) {
    const existingChildren = await chrome.bookmarks.getChildren(rootFolder.id);
    const existingFolderNames = existingChildren.filter((c) => !c.url).map((c) => c.title);
    const aiMap = await aiCategorizeAmbiguousTabs(ambiguousTabs, existingFolderNames, settings);
    for (const [k, folder] of Object.entries(aiMap)) {
      if (folder && initialAssignments.has(k)) {
        initialAssignments.set(k, folder);
      }
    }
  }

  const byCategory = new Map();
  for (let i = 0; i < archivable.length; i += 1) {
    const tab = archivable[i];
    const key = String(tab.id ?? i);
    const category = initialAssignments.get(key) || "Other";
    if (!byCategory.has(category)) byCategory.set(category, []);
    byCategory.get(category).push(tab);
  }

  let bookmarkedCount = 0;
  let duplicateCount = 0;
  let closedCount = 0;
  const tabIdsToClose = [];
  const closedSnapshots = [];
  const createdBookmarkIds = [];
  const categoryBreakdown = {};

  for (const [category, catTabs] of byCategory.entries()) {
    const folder = await findOrCreateCategoryFolder(rootFolder.id, category);
    const existingChildren = await chrome.bookmarks.getChildren(folder.id);
    const existingUrls = existingChildren.filter((c) => c.url).map((c) => c.url);

    // Sort oldest -> newest so inserting each at index 0 leaves the MOST RECENT at the very top!
    const sortedOldestFirst = [...catTabs].sort((a, b) => {
      const tsA = resolveLastAccessed(a, tabTimestamps, urlTimestamps, now);
      const tsB = resolveLastAccessed(b, tabTimestamps, urlTimestamps, now);
      return tsA - tsB;
    });

    const { toCreate, skippedDuplicates } = deduplicateTabsAgainstBookmarks(
      sortedOldestFirst,
      existingUrls
    );

    for (const tab of toCreate) {
      const created = await chrome.bookmarks.create({
        parentId: folder.id,
        index: 0,
        title: (tab.title || tab.url).trim(),
        url: tab.url,
      });
      createdBookmarkIds.push(created.id);
      bookmarkedCount += 1;
      categoryBreakdown[category] = (categoryBreakdown[category] || 0) + 1;
      if (tab.id !== undefined) {
        tabIdsToClose.push(tab.id);
        closedSnapshots.push({ url: tab.url, title: tab.title || tab.url });
      }
    }

    for (const dupTab of skippedDuplicates) {
      duplicateCount += 1;
      if (dupTab.id !== undefined) {
        tabIdsToClose.push(dupTab.id);
        closedSnapshots.push({ url: dupTab.url, title: dupTab.title || dupTab.url });
      }
    }
  }

  if (closeTabs && tabIdsToClose.length > 0) {
    try {
      await chrome.tabs.remove(tabIdsToClose);
      closedCount = tabIdsToClose.length;
    } catch {
      for (const id of tabIdsToClose) {
        try {
          await chrome.tabs.remove(id);
          closedCount += 1;
        } catch {
          // Tab already closed
        }
      }
    }
  }

  if (closedSnapshots.length > 0 || createdBookmarkIds.length > 0) {
    await saveLastUndoBatch({
      timestamp: Date.now(),
      closedTabs: closeTabs ? closedSnapshots : [],
      createdBookmarkIds,
    });
  }

  return {
    bookmarkedCount,
    duplicateCount,
    closedCount,
    totalProcessed: bookmarkedCount + duplicateCount,
    categoryBreakdown,
    rootFolderId: rootFolder.id,
    canUndo: (closeTabs && closedSnapshots.length > 0) || createdBookmarkIds.length > 0,
  };
}

/**
 * Run a stale-only sweep (used by 30-min alarm and the Stale button).
 */
async function runStaleSweep(trigger = "alarm") {
  if (sweepInProgress) {
    return { skipped: true, reason: "Sweep already running" };
  }
  sweepInProgress = true;

  try {
    const [settings, tabs, maps] = await Promise.all([
      getSettings(),
      chrome.tabs.query({}),
      getTimestampMaps(),
    ]);

    const now = Date.now();
    const staleTabs = filterStaleTabs(tabs, {
      thresholdDays: settings.idleDays,
      now,
      tabTimestamps: maps.tabTimestamps,
      urlTimestamps: maps.urlTimestamps,
      skipPinned: settings.skipPinned,
      skipAudible: settings.skipAudible,
      protectedDomains: settings.protectedDomains,
    });

    let result = {
      bookmarkedCount: 0,
      duplicateCount: 0,
      closedCount: 0,
      totalProcessed: 0,
      categoryBreakdown: {},
      canUndo: false,
    };

    if (staleTabs.length > 0) {
      result = await archiveTabs(staleTabs, settings, {
        tabTimestamps: maps.tabTimestamps,
        urlTimestamps: maps.urlTimestamps,
      });
    }

    const summary = {
      ...result,
      mode: "stale",
      trigger,
      thresholdDays: settings.idleDays,
      timestamp: now,
    };

    await saveLastSweepSummary(summary);
    return summary;
  } finally {
    sweepInProgress = false;
  }
}

/**
 * Organize ALL current unsorted open tabs on demand (regardless of age),
 * skipping active, protected, and optionally pinned/audible tabs.
 */
async function runOrganizeAll(trigger = "manual") {
  if (sweepInProgress) {
    return { skipped: true, reason: "Organize already running" };
  }
  sweepInProgress = true;

  try {
    const [settings, tabs, maps] = await Promise.all([
      getSettings(),
      chrome.tabs.query({}),
      getTimestampMaps(),
    ]);

    const now = Date.now();
    // Never closes tabs — file every unpinned http(s) tab older than 1 hour
    // (ignoring tabs opened/used in the last hour).
    const archivable = filterArchivableTabs(tabs, {
      skipPinned: settings.skipPinned,
      skipAudible: false,
      includeActive: false,
      protectedDomains: [],
      minAgeMs: 60 * 60 * 1000,
      now,
      tabTimestamps: maps.tabTimestamps,
      urlTimestamps: maps.urlTimestamps,
    });

    let result = {
      bookmarkedCount: 0,
      duplicateCount: 0,
      closedCount: 0,
      totalProcessed: 0,
      categoryBreakdown: {},
      canUndo: false,
    };

    if (archivable.length > 0) {
      result = await archiveTabs(archivable, settings, {
        tabTimestamps: maps.tabTimestamps,
        urlTimestamps: maps.urlTimestamps,
      });
    }

    const summary = {
      ...result,
      mode: "all",
      trigger,
      thresholdDays: settings.idleDays,
      timestamp: now,
    };

    await saveLastSweepSummary(summary);
    return summary;
  } finally {
    sweepInProgress = false;
  }
}

async function archiveSingleTab(tabId) {
  const [settings, tab, maps] = await Promise.all([
    getSettings(),
    chrome.tabs.get(tabId),
    getTimestampMaps(),
  ]);
  if (!tab || !isArchivableUrl(tab.url)) {
    return { error: "Tab cannot be bookmarked (internal Chrome page)." };
  }
  const category = categorizeTab(tab, settings.customRules);
  const res = await archiveTabs([tab], settings, {
    tabTimestamps: maps.tabTimestamps,
    urlTimestamps: maps.urlTimestamps,
  });
  return { ...res, category };
}

async function saveExternalUrl(url, title) {
  const settings = await getSettings();
  if (!isArchivableUrl(url)) {
    return { error: "URL cannot be bookmarked." };
  }
  const category = categorizeTab({ url, title }, settings.customRules);
  const res = await archiveTabs([{ url, title }], settings, { closeTabs: false });
  return { ...res, category };
}

async function closeDuplicateOpenTabs() {
  const [tabs, maps] = await Promise.all([
    chrome.tabs.query({}),
    getTimestampMaps(),
  ]);
  const duplicates = findDuplicateOpenTabs(tabs, maps.tabTimestamps, maps.urlTimestamps, Date.now());
  if (duplicates.length === 0) {
    return { closedCount: 0 };
  }

  const ids = duplicates.map((t) => t.id).filter((id) => id !== undefined);
  const snapshots = duplicates.map((t) => ({ url: t.url, title: t.title || t.url }));

  let closedCount = 0;
  try {
    await chrome.tabs.remove(ids);
    closedCount = ids.length;
  } catch {
    for (const id of ids) {
      try {
        await chrome.tabs.remove(id);
        closedCount += 1;
      } catch {
        // Ignore already-closed tab
      }
    }
  }

  await saveLastUndoBatch({
    timestamp: Date.now(),
    closedTabs: snapshots,
    createdBookmarkIds: [],
  });

  return { closedCount, canUndo: closedCount > 0 };
}

async function undoLastAction() {
  const batch = await getLastUndoBatch();
  if (!batch) return { restoredTabs: 0, removedBookmarks: 0 };

  let restoredTabs = 0;
  for (const tab of batch.closedTabs || []) {
    if (tab.url) {
      await chrome.tabs.create({ url: tab.url, active: false });
      restoredTabs += 1;
    }
  }

  let removedBookmarks = 0;
  for (const bmId of batch.createdBookmarkIds || []) {
    try {
      await chrome.bookmarks.remove(bmId);
      removedBookmarks += 1;
    } catch {
      // Bookmark may already have been deleted
    }
  }

  await saveLastUndoBatch(null);
  return { restoredTabs, removedBookmarks };
}

async function resolveTargetWindowId(windowId) {
  if (typeof windowId === "number") return windowId;
  try {
    const win = await chrome.windows.getLastFocused({ windowTypes: ["normal"] });
    if (typeof win?.id === "number") return win.id;
  } catch {
    // Fallback below
  }
  const wins = await chrome.windows.getAll({ windowTypes: ["normal"] }).catch(() => []);
  return typeof wins[0]?.id === "number" ? wins[0].id : undefined;
}

/**
 * Tidy Chrome's top tab bar into collapsed Tab Groups ("space" or "stash" mode).
 */
const tidyingTopBarWindows = new Set();

async function tidyTopBarGroups({ windowId, mode } = {}) {
  if (!chrome.tabs?.group || !chrome.tabGroups?.update) {
    return { ok: false, error: "Chrome Tab Groups API unavailable." };
  }
  const targetWindowId = await resolveTargetWindowId(windowId);
  if (targetWindowId === undefined) {
    return { ok: false, error: "No browser window found." };
  }
  if (tidyingTopBarWindows.has(targetWindowId)) {
    return { ok: true, skipped: true, windowId: targetWindowId };
  }
  tidyingTopBarWindows.add(targetWindowId);

  try {
    const [tabs, settings, existingGroups] = await Promise.all([
      chrome.tabs.query({ windowId: targetWindowId }),
      getSettings(),
      chrome.tabGroups?.query
        ? chrome.tabGroups.query({ windowId: targetWindowId }).catch(() => [])
        : Promise.resolve([]),
    ]);

    const activeTab = tabs.find((t) => t.active);
    const activeTabId = typeof activeTab?.id === "number" ? activeTab.id : null;
    const effectiveMode =
      mode === "stash" || mode === "space" ? mode : settings.topBarGroupMode || "stash";

    if (
      effectiveMode === "stash" &&
      activeTabId !== null &&
      typeof activeTab?.groupId === "number" &&
      activeTab.groupId >= 0 &&
      chrome.tabs?.ungroup
    ) {
      await chrome.tabs.ungroup(activeTabId).catch(() => {});
    }

    const plan = planTopBarTabGroups({
      tabs,
      activeTabId,
      mode: effectiveMode,
      spaces: DEFAULT_SPACES,
      settings,
    });

    const existingByTitle = new Map();
    for (const grp of existingGroups || []) {
      const key = String(grp.title || "").trim().toLowerCase();
      if (key && !existingByTitle.has(key)) {
        existingByTitle.set(key, grp);
      }
    }
    const usedGroupIds = new Set();

    for (const planned of plan.groups) {
      if (!planned.tabIds.length) continue;
      const titleKey = String(planned.title || "").trim().toLowerCase();
      const reusable = existingByTitle.get(titleKey);
      let groupId = null;
      if (reusable && !usedGroupIds.has(reusable.id)) {
        groupId = await chrome.tabs
          .group({
            tabIds: planned.tabIds,
            groupId: reusable.id,
          })
          .catch(() => null);
        if (typeof groupId === "number") {
          usedGroupIds.add(reusable.id);
        }
      }
      if (typeof groupId !== "number") {
        groupId = await chrome.tabs
          .group({
            tabIds: planned.tabIds,
            createProperties: { windowId: targetWindowId },
          })
          .catch(() => null);
      }
      if (typeof groupId !== "number") continue;
      usedGroupIds.add(groupId);
      await chrome.tabGroups
        .update(groupId, {
          title: planned.title,
          color: planned.color,
          collapsed: planned.collapsed,
        })
        .catch(() => {});
    }

    return {
      ok: true,
      mode: effectiveMode,
      groupCount: plan.groups.length,
      totalGroupedTabs: plan.totalGroupedTabs,
      collapsedGroups: plan.collapsedGroups,
    };
  } finally {
    tidyingTopBarWindows.delete(targetWindowId);
  }
}

/**
 * Ungroup all grouped tabs in the target window.
 */
async function ungroupTopBar({ windowId } = {}) {
  const targetWindowId = await resolveTargetWindowId(windowId);
  if (targetWindowId === undefined) {
    return { ok: false, error: "No browser window found." };
  }
  const tabs = await chrome.tabs.query({ windowId: targetWindowId });
  const groupedIds = tabs
    .filter((t) => typeof t.id === "number" && typeof t.groupId === "number" && t.groupId >= 0)
    .map((t) => t.id);

  if (groupedIds.length > 0 && chrome.tabs?.ungroup) {
    await chrome.tabs.ungroup(groupedIds).catch(() => {});
  }
  return { ok: true, ungroupedCount: groupedIds.length };
}

/**
 * When autoCollapseTopBarGroups is enabled, collapse every Chrome Tab Group in windowId
 * except the active tab's group (and expand the active tab's group if collapsed).
 */
async function autoCollapseInactiveGroups(windowId, activeTab, settings = null) {
  if (!chrome.tabGroups?.query || !chrome.tabGroups?.update) return;
  const s = settings || (await getSettings());
  if (!s.autoCollapseTopBarGroups) return;
  if ((s.topBarGroupMode || "stash") === "stash") {
    await tidyTopBarGroups({ windowId, mode: "stash" });
    return;
  }
  const groups = await chrome.tabGroups.query({ windowId }).catch(() => []);
  if (!groups.length) return;
  const activeGroupId = typeof activeTab?.groupId === "number" ? activeTab.groupId : -1;
  for (const group of groups) {
    if (group.id === activeGroupId) {
      if (group.collapsed) {
        await chrome.tabGroups.update(group.id, { collapsed: false }).catch(() => {});
      }
    } else if (!group.collapsed) {
      await chrome.tabGroups.update(group.id, { collapsed: true }).catch(() => {});
    }
  }
}

async function askGemini({ prompt, pageContext }) {
  const [settings, secrets] = await Promise.all([getSettings(), getLocalSecrets()]);
  const fullPrompt = pageContext?.url
    ? `${prompt}\n\nActive Chrome Tab Context:\nTitle: ${pageContext.title || ""}\nURL: ${pageContext.url}`
    : prompt;

  if (!secrets?.geminiApiKey) {
    return {
      ok: false,
      needsSetup: true,
      error: "Add a free Gemini API key in Rainbow Sidebar Settings to use Ask Gemini.",
    };
  }

  const model = encodeURIComponent(settings.geminiModel || "gemini-flash-lite-latest");
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(secrets.geminiApiKey)}`;
  const resp = await fetch(endpoint, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      contents: [{ parts: [{ text: fullPrompt }] }],
    }),
  });
  const data = await resp.json().catch(() => ({}));
  if (!resp.ok) {
    return {
      ok: false,
      error: data?.error?.message || `Gemini API error (${resp.status})`,
    };
  }
  const text =
    data?.candidates?.[0]?.content?.parts
      ?.map((p) => p.text || "")
      .join("")
      .trim() || "(Empty response)";
  return { ok: true, reply: text, via: "gemini-api-key" };
}

async function rememberGoogleLoginHint(accessToken) {
  if (!accessToken) return;
  try {
    const resp = await fetch("https://www.googleapis.com/calendar/v3/calendars/primary", {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    if (!resp.ok) return;
    const data = await resp.json().catch(() => ({}));
    if (typeof data?.id === "string" && data.id.includes("@")) {
      await saveLocalSecrets({ googleLoginHint: data.id });
    }
  } catch {
    // Best-effort only
  }
}

async function obtainGoogleCalendarToken({ interactive = false, forceRefresh = false } = {}) {
  const secrets = await getLocalSecrets();
  const now = Date.now();
  if (!forceRefresh && secrets.googleAccessToken && secrets.googleTokenExpiry > now + 60_000) {
    return { ok: true, token: secrets.googleAccessToken };
  }

  const clientId = (secrets.googleClientId || "").trim();
  if (!clientId) {
    return {
      ok: false,
      needsClientId: true,
      redirectUri: chrome.identity?.getRedirectURL
        ? chrome.identity.getRedirectURL("oauth2")
        : "",
      error: "Add your Google OAuth Client ID in Settings to connect Google Calendar.",
    };
  }

  if (!chrome.identity?.launchWebAuthFlow) {
    return { ok: false, error: "chrome.identity API unavailable." };
  }

  const redirectUri = chrome.identity.getRedirectURL("oauth2");
  const authUrl = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  authUrl.searchParams.set("client_id", clientId);
  authUrl.searchParams.set("redirect_uri", redirectUri);
  authUrl.searchParams.set("response_type", "token");
  authUrl.searchParams.set("scope", CALENDAR_SCOPE);
  if (secrets.googleLoginHint) {
    authUrl.searchParams.set("login_hint", secrets.googleLoginHint);
  }
  if (!interactive) {
    authUrl.searchParams.set("prompt", "none");
  }

  try {
    const flowOpts = {
      url: authUrl.toString(),
      interactive,
    };
    if (!interactive) {
      flowOpts.abortOnLoadForNonInteractive = false;
      flowOpts.timeoutMsForNonInteractive = 8000;
    }
    const responseUrl = await chrome.identity.launchWebAuthFlow(flowOpts);
    if (!responseUrl) {
      return { ok: false, needsAuth: true, error: "Sign-in cancelled." };
    }
    const hash = new URL(responseUrl).hash.replace(/^#/, "");
    const params = new URLSearchParams(hash);
    const accessToken = params.get("access_token");
    const expiresIn = Number(params.get("expires_in")) || 3600;
    if (!accessToken) {
      return { ok: false, needsAuth: true, error: "No access token returned by Google." };
    }
    await saveLocalSecrets({
      googleAccessToken: accessToken,
      googleTokenExpiry: Date.now() + expiresIn * 1000,
    });
    if (!secrets.googleLoginHint) {
      rememberGoogleLoginHint(accessToken).catch(() => {});
    }
    return { ok: true, token: accessToken };
  } catch (err) {
    return {
      ok: false,
      needsAuth: true,
      error: err?.message || "Google Calendar authorization required.",
    };
  }
}

async function fetchCalendarWindowEvents(dayOffset = 0, _retried = false) {
  const settings = await getSettings();
  const windowHours = settings.calendarWindowHours || 12;
  const auth = await obtainGoogleCalendarToken({ interactive: false, forceRefresh: _retried });
  if (!auth.ok) {
    return {
      ok: false,
      connected: false,
      needsClientId: Boolean(auth.needsClientId),
      needsAuth: Boolean(auth.needsAuth),
      redirectUri: auth.redirectUri || "",
      error: auth.error,
      events: [],
    };
  }

  const now = Date.now();
  const range = getCalendarQueryRange(now, windowHours, dayOffset);
  const timeMin = new Date(range.startMs).toISOString();
  const timeMax = new Date(range.endMs).toISOString();

  const url = new URL("https://www.googleapis.com/calendar/v3/calendars/primary/events");
  url.searchParams.set("timeMin", timeMin);
  url.searchParams.set("timeMax", timeMax);
  url.searchParams.set("singleEvents", "true");
  url.searchParams.set("orderBy", "startTime");
  url.searchParams.set("maxResults", "40");

  const resp = await fetch(url.toString(), {
    headers: { Authorization: `Bearer ${auth.token}` },
  });

  if (resp.status === 401) {
    await saveLocalSecrets({ googleAccessToken: "", googleTokenExpiry: 0 });
    if (!_retried) {
      return fetchCalendarWindowEvents(dayOffset, true);
    }
    return { ok: false, connected: false, needsAuth: true, error: "Session expired — reconnect Calendar.", events: [] };
  }

  const data = await resp.json().catch(() => ({}));
  if (!resp.ok) {
    return {
      ok: false,
      connected: true,
      error: data?.error?.message || `Calendar API error (${resp.status})`,
      events: [],
    };
  }

  const events = filterEventsWithinRange(data.items || [], range.startMs, range.endMs, now);
  return { ok: true, connected: true, windowHours, dayOffset: Math.trunc(Number(dayOffset) || 0), events };
}

async function pushCalendarEventNextDay(event, days = 1) {
  const auth = await obtainGoogleCalendarToken({ interactive: true });
  if (!auth.ok) return { ok: false, error: auth.error };

  const shiftDays = Math.max(1, Math.trunc(Number(days) || 1));
  const shifted = shiftEventByDays(event, shiftDays);
  const url = `https://www.googleapis.com/calendar/v3/calendars/primary/events/${encodeURIComponent(event.id)}`;
  const resp = await fetch(url, {
    method: "PATCH",
    headers: {
      Authorization: `Bearer ${auth.token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(shifted),
  });
  const data = await resp.json().catch(() => ({}));
  if (!resp.ok) {
    return { ok: false, error: data?.error?.message || `Could not update event (${resp.status})` };
  }

  lastCalendarUndo = {
    eventId: event.id,
    summary: event.summary || "Event",
    start: event.start,
    end: event.end,
  };

  return { ok: true, canUndo: true, updated: data };
}

async function undoCalendarPush() {
  if (!lastCalendarUndo) return { ok: false, error: "Nothing to undo." };
  const auth = await obtainGoogleCalendarToken({ interactive: false });
  if (!auth.ok) return { ok: false, error: auth.error };

  const target = lastCalendarUndo;
  const url = `https://www.googleapis.com/calendar/v3/calendars/primary/events/${encodeURIComponent(target.eventId)}`;
  const resp = await fetch(url, {
    method: "PATCH",
    headers: {
      Authorization: `Bearer ${auth.token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ start: target.start, end: target.end }),
  });
  if (!resp.ok) {
    return { ok: false, error: `Could not restore event (${resp.status})` };
  }
  lastCalendarUndo = null;
  return { ok: true, summary: target.summary };
}

const BOOKMARK_REORG_VERSION = "1.0.0";
const BOOKMARK_REORG_STORAGE_KEY = "bookmarkReorgState";
let bookmarkReorgInProgress = false;

/**
 * Walk every bookmark under Other Bookmarks (including Saved Folders and subfolders),
 * unwrap Tab Suspender URLs, globally deduplicate, re-categorize into one unified
 * <RootFolder>/<Category> tree, and prune empty folders.
 */
async function reorganizeAllBookmarks({ force = false } = {}) {
  if (bookmarkReorgInProgress) {
    return { skipped: true, reason: "Reorganization already running" };
  }
  const stored = await chrome.storage.local.get(BOOKMARK_REORG_STORAGE_KEY);
  const prev = stored?.[BOOKMARK_REORG_STORAGE_KEY];
  if (!force && prev?.completed && prev?.version === BOOKMARK_REORG_VERSION) {
    return { skipped: true, alreadyDone: true, ...prev };
  }

  bookmarkReorgInProgress = true;
  try {
    const settings = await getSettings();
    const rootFolder = await findOrCreateRootFolder(settings.rootFolderName);
    const tree = await chrome.bookmarks.getTree();
    const top = tree[0];
    const otherBookmarks =
      top?.children?.find((c) => c.id === "2") ||
      top?.children?.[top.children.length - 1];
    if (!otherBookmarks) {
      return { ok: false, error: "Could not locate Other Bookmarks" };
    }

    // Collect every bookmark node and subfolder under Other Bookmarks
    const allBookmarks = [];
    const subFolders = [];
    function walk(node, depth) {
      if (!node) return;
      const lowerTitle = (node.title || "").trim().toLowerCase();
      if (
        !node.url &&
        (lowerTitle === PINNED_BOOKMARK_FOLDER_NAME.trim().toLowerCase() ||
          lowerTitle === TODO_BOOKMARK_FOLDER_NAME.trim().toLowerCase())
      ) {
        return;
      }
      if (node.url) {
        allBookmarks.push(node);
        return;
      }
      if (depth > 0 && node.id !== rootFolder.id) {
        subFolders.push({ node, depth });
      }
      for (const child of node.children || []) {
        walk(child, depth + 1);
      }
    }
    walk(otherBookmarks, 0);

    // Sort newest first so we keep the freshest copy when deduplicating
    allBookmarks.sort((a, b) => (b.dateAdded || 0) - (a.dateAdded || 0));

    const keptByNorm = new Map();
    const duplicateIds = [];
    for (const bm of allBookmarks) {
      const realUrl = unwrapTabUrl(bm.url);
      if (!isArchivableUrl(realUrl)) continue;
      const norm = normalizeUrlForDedup(realUrl);
      if (keptByNorm.has(norm)) {
        duplicateIds.push(bm.id);
      } else {
        keptByNorm.set(norm, { bm, realUrl });
      }
    }

    // Remove duplicates first
    let removedDuplicates = 0;
    for (const dupId of duplicateIds) {
      try {
        await chrome.bookmarks.remove(dupId);
        removedDuplicates += 1;
      } catch {
        // Already removed
      }
    }

    // Move/re-categorize every unique bookmark into unified <RootFolder>/<Category>
    const folderCache = new Map();
    async function getCategoryFolder(cat) {
      if (folderCache.has(cat)) return folderCache.get(cat);
      const f = await findOrCreateCategoryFolder(rootFolder.id, cat);
      folderCache.set(cat, f);
      return f;
    }

    let movedCount = 0;
    let totalOrganized = 0;
    const categoryCounts = {};

    // Iterate oldest -> newest when inserting at index 0 so newest ends up on top
    const uniqueList = [...keptByNorm.values()].reverse();
    for (const { bm, realUrl } of uniqueList) {
      try {
        const cat = categorizeTab({ url: realUrl, title: bm.title || "" }, settings.customRules);
        const targetFolder = await getCategoryFolder(cat);
        categoryCounts[cat] = (categoryCounts[cat] || 0) + 1;
        totalOrganized += 1;

        if (realUrl !== bm.url) {
          await chrome.bookmarks.update(bm.id, { url: realUrl });
        }
        if (bm.parentId !== targetFolder.id) {
          await chrome.bookmarks.move(bm.id, { parentId: targetFolder.id, index: 0 });
          movedCount += 1;
        }
      } catch {
        // Bookmark or folder may have been modified concurrently
      }
    }

    // Prune now-empty leftover folders deepest-first (including empty Arc Organized)
    let removedEmptyFolders = 0;
    subFolders.sort((a, b) => b.depth - a.depth);
    for (const { node } of subFolders) {
      if (node.id === rootFolder.id) continue;
      try {
        const children = await chrome.bookmarks.getChildren(node.id);
        if (children.length === 0) {
          await chrome.bookmarks.remove(node.id);
          removedEmptyFolders += 1;
        }
      } catch {
        // Already removed
      }
    }

    const stateObj = {
      completed: true,
      version: BOOKMARK_REORG_VERSION,
      timestamp: Date.now(),
      totalOrganized,
      movedCount,
      removedDuplicates,
      removedEmptyFolders,
      folderCount: Object.keys(categoryCounts).length,
    };
    await chrome.storage.local.set({ [BOOKMARK_REORG_STORAGE_KEY]: stateObj });
    return { ok: true, ...stateObj };
  } finally {
    bookmarkReorgInProgress = false;
  }
}

// --- Chrome Event Listeners ---

chrome.runtime.onInstalled.addListener(() => {
  initExtension();
});

chrome.runtime.onStartup.addListener(() => {
  initExtension();
  // Re-check after session restore finishes so newly restored pinned tabs or local backups aren't missed
  setTimeout(() => {
    bootstrapPinnedFavoritesIfEmpty().catch(() => {});
  }, 4000);
});

chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === ALARM_NAME) {
    runStaleSweep("alarm");
    getLocalSecrets()
      .then((s) => {
        if (s.googleClientId && (s.googleLoginHint || s.googleAccessToken) && s.googleTokenExpiry < Date.now() + 20 * 60_000) {
          return obtainGoogleCalendarToken({ interactive: false, forceRefresh: true });
        }
      })
      .catch(() => {});
  }
});

chrome.storage.onChanged.addListener((changes) => {
  const next = changes[STORAGE_KEYS.SETTINGS]?.newValue;
  if (next?.sweepIntervalMinutes) {
    syncAlarmSchedule(next.sweepIntervalMinutes);
  }
  if (next?.tabPromoteDelaySeconds !== undefined && Number(next.tabPromoteDelaySeconds) < 0) {
    for (const entry of activeDwellByWindow.values()) {
      if (entry.timer) clearTimeout(entry.timer);
    }
    activeDwellByWindow.clear();
  }
});

// --- Tab Hover Preview Thumbnail Cache (LRU + chrome.storage.session) ---
const PREVIEW_SESSION_KEY = "arcTabPreviews";
const PREVIEW_MAX_ENTRIES = 35;
const tabPreviewById = new Map();
const tabPreviewByUrl = new Map();
let previewSessionHydrated = false;
const previewCaptureTimers = new Map();

async function hydratePreviewCache() {
  if (previewSessionHydrated) return;
  previewSessionHydrated = true;
  try {
    if (!chrome.storage?.session) return;
    const res = await chrome.storage.session.get(PREVIEW_SESSION_KEY);
    const saved = res?.[PREVIEW_SESSION_KEY];
    if (Array.isArray(saved)) {
      for (const entry of saved) {
        if (entry?.tabId && entry?.dataUrl) {
          tabPreviewById.set(entry.tabId, entry);
          if (entry.normUrl) tabPreviewByUrl.set(entry.normUrl, entry);
        }
      }
    }
  } catch {
    // Session storage unavailable
  }
}

async function persistPreviewCache() {
  try {
    if (!chrome.storage?.session) return;
    const entries = [...tabPreviewById.values()]
      .sort((a, b) => (b.capturedAt || 0) - (a.capturedAt || 0))
      .slice(0, PREVIEW_MAX_ENTRIES);
    await chrome.storage.session.set({ [PREVIEW_SESSION_KEY]: entries });
  } catch {
    // Quota or session unavailable — in-memory cache still works
  }
}

function storePreviewEntry(tabId, url, dataUrl) {
  const normUrl = url ? normalizeUrlForDedup(url) : "";
  const entry = { tabId, url: url || "", normUrl, dataUrl, capturedAt: Date.now() };
  tabPreviewById.delete(tabId);
  tabPreviewById.set(tabId, entry);
  if (normUrl) {
    tabPreviewByUrl.delete(normUrl);
    tabPreviewByUrl.set(normUrl, entry);
  }
  while (tabPreviewById.size > PREVIEW_MAX_ENTRIES) {
    const oldestKey = tabPreviewById.keys().next().value;
    tabPreviewById.delete(oldestKey);
  }
  while (tabPreviewByUrl.size > PREVIEW_MAX_ENTRIES) {
    const oldestKey = tabPreviewByUrl.keys().next().value;
    tabPreviewByUrl.delete(oldestKey);
  }
  persistPreviewCache();
  return entry;
}

async function captureActiveTabPreview(tab) {
  if (!tab || tab.id === undefined || tab.windowId === undefined) return null;
  if (!tab.url || !isArchivableUrl(tab.url)) return null;
  try {
    const dataUrl = await chrome.tabs.captureVisibleTab(tab.windowId, {
      format: "jpeg",
      quality: 40,
    });
    if (dataUrl && dataUrl.startsWith("data:image/")) {
      return storePreviewEntry(tab.id, tab.url, dataUrl);
    }
  } catch {
    // Tab may be restricted, minimized, or mid-navigation
  }
  return null;
}

function scheduleCaptureTabPreview(tab, delayMs = 380) {
  if (!tab || tab.id === undefined || !tab.url || !isArchivableUrl(tab.url)) return;
  const existing = previewCaptureTimers.get(tab.id);
  if (existing) clearTimeout(existing);
  const timer = setTimeout(async () => {
    previewCaptureTimers.delete(tab.id);
    try {
      const fresh = await chrome.tabs.get(tab.id);
      if (fresh?.active) {
        await captureActiveTabPreview(fresh);
      }
    } catch {
      // Tab closed before timer fired
    }
  }, delayMs);
  previewCaptureTimers.set(tab.id, timer);
}

async function maybeRememberTabTitle(tab) {
  if (!tab?.url || !tab?.title) return;
  // Only cache real http(s) tabs (not parked chrome-extension:// suspender pages)
  if (!/^https?:\/\//i.test(tab.url)) return;
  const cleaned = cleanSuspendedTitle(tab.title);
  if (!cleaned || cleaned === tab.url || cleaned === tab.url.replace(/^https?:\/\//i, "")) return;
  await saveOriginalTitle(normalizeUrlForDedup(tab.url), cleaned);
}

// Per-window dwell tracking so open tabs only move to top after continuous viewing >= tabPromoteDelaySeconds
const activeDwellByWindow = new Map(); // windowId -> { tabId, timer }

function clearWindowDwellTimer(windowId) {
  const existing = activeDwellByWindow.get(windowId);
  if (existing) {
    if (existing.timer) clearTimeout(existing.timer);
    activeDwellByWindow.delete(windowId);
  }
}

function clearTabDwellTimers(tabId) {
  for (const [winId, entry] of activeDwellByWindow.entries()) {
    if (entry.tabId === tabId) {
      if (entry.timer) clearTimeout(entry.timer);
      activeDwellByWindow.delete(winId);
    }
  }
}

chrome.tabs.onActivated.addListener(async ({ tabId, windowId }) => {
  clearWindowDwellTimer(windowId);
  const pendingEntry = { tabId, timer: null };
  activeDwellByWindow.set(windowId, pendingEntry);

  const tab = await chrome.tabs.get(tabId).catch(() => null);
  if (tab) {
    await maybeRememberTabTitle(tab);
    scheduleCaptureTabPreview(tab, 350);
  }

  const settings = await getSettings();
  if (activeDwellByWindow.get(windowId) !== pendingEntry) return;

  if (tab) {
    autoCollapseInactiveGroups(windowId, tab, settings).catch(() => {});
  }

  const delaySec = settings.tabPromoteDelaySeconds ?? 15;
  if (delaySec < 0) {
    activeDwellByWindow.delete(windowId);
    return;
  }

  if (delaySec === 0) {
    activeDwellByWindow.delete(windowId);
    await touchTab(tabId, tab?.url, Date.now());
    if (tab?.url && isArchivableUrl(tab.url)) {
      await incrementVisitCount(normalizeUrlForDedup(tab.url));
    }
    chrome.runtime.sendMessage({ type: "TAB_PROMOTED", tabId }).catch(() => {});
    return;
  }

  pendingEntry.timer = setTimeout(async () => {
    if (activeDwellByWindow.get(windowId) !== pendingEntry) return;
    activeDwellByWindow.delete(windowId);
    const currentSettings = await getSettings();
    if ((currentSettings.tabPromoteDelaySeconds ?? 15) < 0) return;
    const liveTab = await chrome.tabs.get(tabId).catch(() => null);
    if (!liveTab || !liveTab.active) return;
    await touchTab(tabId, liveTab.url, Date.now());
    if (liveTab.url && isArchivableUrl(liveTab.url)) {
      await incrementVisitCount(normalizeUrlForDedup(liveTab.url));
    }
    chrome.runtime.sendMessage({ type: "TAB_PROMOTED", tabId }).catch(() => {});
  }, delaySec * 1000);
});

chrome.tabs.onCreated.addListener((tab) => {
  if (tab.id !== undefined) {
    const ts =
      typeof tab.lastAccessed === "number" && tab.lastAccessed > 0
        ? tab.lastAccessed
        : Date.now();
    touchTab(tab.id, tab.url || tab.pendingUrl, ts);
  }
});

chrome.tabs.onUpdated.addListener((_tabId, changeInfo, tab) => {
  if (changeInfo.title || changeInfo.status === "complete") {
    maybeRememberTabTitle(tab);
  }
  if (changeInfo.pinned === true) {
    const cleanUrl = unwrapTabUrl(tab.url || tab.pendingUrl || "");
    if (isArchivableUrl(cleanUrl)) {
      enqueuePinnedSync(() => upsertSyncedPinnedBookmark(cleanUrl, tab.title || cleanUrl));
    }
  } else if (changeInfo.pinned === false) {
    const cleanUrl = unwrapTabUrl(tab.url || tab.pendingUrl || "");
    if (isArchivableUrl(cleanUrl)) {
      enqueuePinnedSync(() => removeSyncedPinnedBookmark(cleanUrl));
    }
  }
  if (tab.active && changeInfo.status === "complete") {
    scheduleCaptureTabPreview(tab, 450);
  }
});

chrome.tabs.onRemoved.addListener(async (tabId, removeInfo) => {
  clearTabDwellTimers(tabId);
  tabPreviewById.delete(tabId);
  const t = previewCaptureTimers.get(tabId);
  if (t) {
    clearTimeout(t);
    previewCaptureTimers.delete(tabId);
  }
  const maps = await getTimestampMaps();
  if (String(tabId) in maps.tabTimestamps) {
    delete maps.tabTimestamps[String(tabId)];
    await setTimestampMaps(maps.tabTimestamps, maps.urlTimestamps);
  }
  if (removeInfo?.isWindowClosing) {
    scheduleLastWindowHomeGuard();
  }
});

let lastWindowGuardTimer = null;
let reopeningHomeWindow = false;
function scheduleLastWindowHomeGuard() {
  if (lastWindowGuardTimer) clearTimeout(lastWindowGuardTimer);
  lastWindowGuardTimer = setTimeout(async () => {
    lastWindowGuardTimer = null;
    if (reopeningHomeWindow) return;
    reopeningHomeWindow = true;
    try {
      const wins = await chrome.windows.getAll({ windowTypes: ["normal"] });
      if (wins.length === 0) {
        await chrome.windows.create({
          url: chrome.runtime.getURL("home.html"),
          focused: true,
        });
      }
    } catch {
      // Chrome is quitting
    } finally {
      reopeningHomeWindow = false;
    }
  }, 150);
}

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  (async () => {
    try {
      switch (message?.type) {
        case "ORGANIZE_ALL_NOW": {
          const summary = await runOrganizeAll("manual");
          sendResponse({ ok: true, summary });
          break;
        }
        case "ORGANIZE_NOW": {
          const summary = await runStaleSweep("manual");
          sendResponse({ ok: true, summary });
          break;
        }
        case "REORGANIZE_ALL_BOOKMARKS": {
          const res = await reorganizeAllBookmarks({ force: true });
          sendResponse({ ok: !res.error, ...res });
          break;
        }
        case "SYNC_PINNED_FAVORITE": {
          const res = await handleSyncPinnedFavoriteMessage(message);
          sendResponse({ ok: true, ...res });
          break;
        }
        case "SYNC_TODO_TAB": {
          const res = await handleSyncTodoTabMessage(message);
          sendResponse({ ok: true, ...res });
          break;
        }
        case "REMOTE_CLOSE_TAB": {
          const res = await enqueueRemoteCloseTab(message.url, message.deviceName);
          sendResponse({ ok: true, ...res });
          break;
        }
        case "ASK_GEMINI": {
          const res = await askGemini(message);
          sendResponse(res);
          break;
        }
        case "CALENDAR_CONNECT": {
          const res = await obtainGoogleCalendarToken({ interactive: true });
          sendResponse(res);
          break;
        }
        case "CALENDAR_DISCONNECT": {
          await saveLocalSecrets({ googleAccessToken: "", googleTokenExpiry: 0 });
          sendResponse({ ok: true });
          break;
        }
        case "CALENDAR_LIST": {
          const res = await fetchCalendarWindowEvents(message.dayOffset || 0);
          sendResponse(res);
          break;
        }
        case "CALENDAR_PUSH_NEXT_DAY": {
          const res = await pushCalendarEventNextDay(message.event, message.days || 1);
          sendResponse(res);
          break;
        }
        case "CALENDAR_UNDO_PUSH": {
          const res = await undoCalendarPush();
          sendResponse(res);
          break;
        }
        case "ARCHIVE_TAB": {
          const res = await archiveSingleTab(message.tabId);
          sendResponse({ ok: !res.error, ...res });
          break;
        }
        case "SAVE_EXTERNAL_URL": {
          const res = await saveExternalUrl(message.url, message.title);
          sendResponse({ ok: !res.error, ...res });
          break;
        }
        case "CLOSE_DUPLICATES": {
          const res = await closeDuplicateOpenTabs();
          sendResponse({ ok: true, ...res });
          break;
        }
        case "UNDO_LAST": {
          const res = await undoLastAction();
          sendResponse({ ok: true, ...res });
          break;
        }
        case "TIDY_TOP_BAR": {
          const res = await tidyTopBarGroups({
            windowId: message.windowId,
            mode: message.mode,
          });
          sendResponse(res);
          break;
        }
        case "UNGROUP_TOP_BAR": {
          const res = await ungroupTopBar({ windowId: message.windowId });
          sendResponse(res);
          break;
        }
        case "GET_TAB_PREVIEW": {
          await hydratePreviewCache();
          const tabId = message.tabId;
          let entry = tabId !== undefined ? tabPreviewById.get(tabId) : null;
          if (!entry && message.url) {
            entry = tabPreviewByUrl.get(normalizeUrlForDedup(message.url)) || null;
          }
          // If this tab is currently active and preview is missing or >10s old, capture fresh!
          if (tabId !== undefined && (!entry || Date.now() - (entry.capturedAt || 0) > 10000)) {
            try {
              const liveTab = await chrome.tabs.get(tabId);
              if (liveTab?.active) {
                const fresh = await captureActiveTabPreview(liveTab);
                if (fresh) entry = fresh;
              }
            } catch {
              // Ignore
            }
          }
          sendResponse({
            ok: true,
            dataUrl: entry?.dataUrl || null,
            capturedAt: entry?.capturedAt || null,
          });
          break;
        }
        case "SHOW_TAB_PREVIEW": {
          await hydratePreviewCache();
          const tabId = message.tabId;
          let entry = tabId !== undefined ? tabPreviewById.get(tabId) : null;
          if (!entry && message.url) {
            entry = tabPreviewByUrl.get(normalizeUrlForDedup(message.url)) || null;
          }
          if (tabId !== undefined && (!entry || Date.now() - (entry.capturedAt || 0) > 10000)) {
            try {
              const liveTab = await chrome.tabs.get(tabId);
              if (liveTab?.active) {
                const fresh = await captureActiveTabPreview(liveTab);
                if (fresh) entry = fresh;
              }
            } catch {
              // Ignore
            }
          }
          let shownInPage = false;
          try {
            const query =
              typeof message.windowId === "number"
                ? { active: true, windowId: message.windowId }
                : { active: true, lastFocusedWindow: true };
            const [activeTab] = await chrome.tabs.query(query);
            const isWebPage =
              activeTab?.id !== undefined &&
              typeof activeTab.url === "string" &&
              /^https?:\/\//i.test(activeTab.url);
            if (isWebPage) {
              const ageMs = entry?.capturedAt ? Math.max(0, Date.now() - entry.capturedAt) : null;
              const ageLabel =
                ageMs === null
                  ? ""
                  : ageMs < 60_000
                    ? "Live preview"
                    : ageMs < 3_600_000
                      ? `Preview · ${Math.floor(ageMs / 60_000)}m ago`
                      : `Preview · ${Math.floor(ageMs / 3_600_000)}h ago`;
              const payload = {
                title: message.title || "",
                url: message.url || "",
                favIconUrl: message.favIconUrl || "",
                topPx: message.topPx ?? 80,
                theme: message.theme || "dark",
                dataUrl: entry?.dataUrl || null,
                ageLabel,
              };
              try {
                await chrome.tabs.sendMessage(activeTab.id, {
                  type: "ARC_SHOW_TAB_PREVIEW",
                  payload,
                });
                shownInPage = true;
              } catch {
                // Tab was open before reload — inject overlay script on-demand and retry once
                if (chrome.scripting?.executeScript) {
                  await chrome.scripting.executeScript({
                    target: { tabId: activeTab.id },
                    files: ["content/tab-preview-overlay.js"],
                  });
                  await chrome.tabs.sendMessage(activeTab.id, {
                    type: "ARC_SHOW_TAB_PREVIEW",
                    payload,
                  });
                  shownInPage = true;
                }
              }
            }
          } catch {
            shownInPage = false;
          }
          sendResponse({
            ok: true,
            shownInPage,
            dataUrl: entry?.dataUrl || null,
            capturedAt: entry?.capturedAt || null,
          });
          break;
        }
        case "HIDE_TAB_PREVIEW": {
          try {
            const query =
              typeof message.windowId === "number"
                ? { active: true, windowId: message.windowId }
                : { active: true, lastFocusedWindow: true };
            const [activeTab] = await chrome.tabs.query(query);
            if (
              activeTab?.id !== undefined &&
              typeof activeTab.url === "string" &&
              /^https?:\/\//i.test(activeTab.url)
            ) {
              await chrome.tabs.sendMessage(activeTab.id, { type: "ARC_HIDE_TAB_PREVIEW" });
            }
          } catch {
            // Restricted or closed tab
          }
          sendResponse({ ok: true });
          break;
        }
        case "GET_STATUS": {
          const [settings, lastSweep, maps, visitCounts, originalTitles] = await Promise.all([
            getSettings(),
            getLastSweepSummary(),
            getTimestampMaps(),
            getVisitCounts(),
            getOriginalTitles(),
          ]);
          sendResponse({
            ok: true,
            settings,
            lastSweep,
            tabTimestamps: maps.tabTimestamps,
            urlTimestamps: maps.urlTimestamps,
            urlVisitCounts: visitCounts,
            urlOriginalTitles: originalTitles,
          });
          break;
        }
        case "UPDATE_SETTINGS": {
          const updated = await saveSettings(message.settings || {});
          await syncAlarmSchedule(updated.sweepIntervalMinutes);
          sendResponse({ ok: true, settings: updated });
          break;
        }
        default:
          sendResponse({ ok: false, error: "Unknown message type" });
      }
    } catch (err) {
      sendResponse({ ok: false, error: err?.message || String(err) });
    }
  })();
  return true;
});

// --- Cross-Device Remote Tab Close (Desktop <-> Laptop via chrome.storage.sync) ---
const REMOTE_CLOSE_SYNC_KEY = "arcRemoteTabCloseQueue";
const LOCAL_DEVICE_ID_KEY = "arcLocalDeviceId";
const PROCESSED_REMOTE_CLOSES_KEY = "arcProcessedRemoteCloseIds";
const REMOTE_CLOSE_TTL_MS = 24 * 60 * 60 * 1000;

async function getLocalDeviceId() {
  const res = await chrome.storage.local.get(LOCAL_DEVICE_ID_KEY).catch(() => ({}));
  if (res?.[LOCAL_DEVICE_ID_KEY]) return res[LOCAL_DEVICE_ID_KEY];
  const id = `dev-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
  await chrome.storage.local.set({ [LOCAL_DEVICE_ID_KEY]: id }).catch(() => {});
  return id;
}

async function enqueueRemoteCloseTab(rawUrl, targetDeviceName = "") {
  const cleanUrl = unwrapTabUrl(rawUrl || "");
  if (!cleanUrl) return { skipped: true };
  const senderDeviceId = await getLocalDeviceId();
  const normUrl = normalizeUrlForDedup(cleanUrl);
  const now = Date.now();

  const existingRes = await chrome.storage.sync.get(REMOTE_CLOSE_SYNC_KEY).catch(() => ({}));
  const prevQueue = Array.isArray(existingRes?.[REMOTE_CLOSE_SYNC_KEY])
    ? existingRes[REMOTE_CLOSE_SYNC_KEY]
    : [];

  const freshQueue = prevQueue
    .filter((cmd) => cmd && now - (cmd.createdAt || 0) < REMOTE_CLOSE_TTL_MS)
    .slice(-24);

  const cmd = {
    id: `${now.toString(36)}-${Math.random().toString(36).slice(2, 8)}`,
    senderDeviceId,
    targetDeviceName: String(targetDeviceName || "").slice(0, 64),
    url: cleanUrl.slice(0, 300),
    normUrl: normUrl.slice(0, 300),
    createdAt: now,
  };
  freshQueue.push(cmd);
  await chrome.storage.sync.set({ [REMOTE_CLOSE_SYNC_KEY]: freshQueue });
  return { queued: true, id: cmd.id };
}

let remoteCloseProcessQueue = Promise.resolve();

function processRemoteTabCloseQueue(overrideQueue = null) {
  remoteCloseProcessQueue = remoteCloseProcessQueue
    .then(() => runProcessRemoteTabCloseQueue(overrideQueue))
    .catch(() => ({ closed: 0 }));
  return remoteCloseProcessQueue;
}

async function runProcessRemoteTabCloseQueue(overrideQueue = null) {
  const myDeviceId = await getLocalDeviceId();
  let queue = overrideQueue;
  if (!Array.isArray(queue)) {
    const res = await chrome.storage.sync.get(REMOTE_CLOSE_SYNC_KEY).catch(() => ({}));
    queue = Array.isArray(res?.[REMOTE_CLOSE_SYNC_KEY]) ? res[REMOTE_CLOSE_SYNC_KEY] : [];
  }
  if (queue.length === 0) return { closed: 0 };

  const procRes = await chrome.storage.local.get(PROCESSED_REMOTE_CLOSES_KEY).catch(() => ({}));
  const processedList = Array.isArray(procRes?.[PROCESSED_REMOTE_CLOSES_KEY])
    ? procRes[PROCESSED_REMOTE_CLOSES_KEY]
    : [];
  const processedSet = new Set(processedList);

  const now = Date.now();
  const actionable = queue.filter(
    (cmd) =>
      cmd?.id &&
      cmd.senderDeviceId !== myDeviceId &&
      !processedSet.has(cmd.id) &&
      now - (cmd.createdAt || 0) < REMOTE_CLOSE_TTL_MS
  );
  if (actionable.length === 0) return { closed: 0 };

  const openTabs = await chrome.tabs.query({}).catch(() => []);
  const remainingByWindow = new Map();
  for (const t of openTabs) {
    remainingByWindow.set(t.windowId, (remainingByWindow.get(t.windowId) || 0) + 1);
  }

  let closed = 0;
  const closedIds = new Set();
  for (const cmd of actionable) {
    processedSet.add(cmd.id);
    const matching = openTabs.filter((t) => {
      if (t.id === undefined || closedIds.has(t.id)) return false;
      const real = unwrapTabUrl(t.url || t.pendingUrl || "");
      const norm = normalizeUrlForDedup(real);
      return (
        real.slice(0, 300) === cmd.url ||
        (cmd.normUrl && norm.slice(0, 300) === cmd.normUrl)
      );
    });
    for (const t of matching) {
      const rem = remainingByWindow.get(t.windowId) || 1;
      if (rem <= 1) {
        await chrome.tabs
          .create({ windowId: t.windowId, url: chrome.runtime.getURL("home.html"), active: true })
          .catch(() => {});
        remainingByWindow.set(t.windowId, rem + 1);
      }
      await chrome.tabs.remove(t.id).catch(() => {});
      closedIds.add(t.id);
      remainingByWindow.set(t.windowId, Math.max(0, (remainingByWindow.get(t.windowId) || 1) - 1));
      closed += 1;
    }
  }

  const nextProcessed = [...processedSet].slice(-100);
  await chrome.storage.local.set({ [PROCESSED_REMOTE_CLOSES_KEY]: nextProcessed }).catch(() => {});
  return { closed };
}

chrome.storage.onChanged.addListener((changes, areaName) => {
  if (areaName === "sync" && changes[REMOTE_CLOSE_SYNC_KEY]?.newValue) {
    processRemoteTabCloseQueue(changes[REMOTE_CLOSE_SYNC_KEY].newValue).catch(() => {});
  }
});
