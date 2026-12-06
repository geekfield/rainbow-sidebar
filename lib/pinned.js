/**
 * Deterministic, cross-device Pinned Favorites dock planner.
 *
 * Single source of truth:
 * - Synced Chrome Bookmarks (`★ Pinned Favorites`) define the canonical pinned
 *   items and their cross-device synced order.
 * - `pinnedTabOrder` (in extension settings) is reconciled 1-to-1 against the
 *   canonical bookmark URLs so stale/navigated URLs in `pinnedTabOrder` NEVER
 *   create duplicate slots or cause tiles to jump when opened, closed, or navigated.
 */

import { normalizeUrlForDedup, safeParseUrl, unwrapTabUrl } from "./categorizer.js";

export function getNormalizedPinnedHost(rawUrl) {
  const clean = unwrapTabUrl(rawUrl || "");
  const parsed = safeParseUrl(clean);
  if (!parsed || !parsed.hostname) return "";
  return parsed.hostname.toLowerCase().replace(/^www\./, "");
}

export function getSharedPathPrefixScore(urlA, urlB) {
  const a = safeParseUrl(unwrapTabUrl(urlA || ""));
  const b = safeParseUrl(unwrapTabUrl(urlB || ""));
  if (!a || !b) return 0;
  const segsA = (a.pathname || "/").toLowerCase().split("/").filter(Boolean);
  const segsB = (b.pathname || "/").toLowerCase().split("/").filter(Boolean);
  let matched = 0;
  const len = Math.min(segsA.length, segsB.length);
  for (let i = 0; i < len; i += 1) {
    if (segsA[i] === segsB[i]) matched += 1;
    else break;
  }
  return matched;
}

/**
 * Find the best matching root folder in Chrome's bookmark tree.
 * Prefers Account Synced Bookmarks (`syncing === true`) so pinned tabs sync
 * across every Chrome device signed into the same Google account.
 */
export function findPreferredSyncedRootFolder(tree, rootFolderName, pinnedFolderName = "") {
  const needle = (rootFolderName || "").trim().toLowerCase();
  const pinnedNeedle = (pinnedFolderName || "").trim().toLowerCase();
  if (!needle) return null;

  const matches = [];
  function walk(nodes, ancestorSyncing = false) {
    for (const node of nodes || []) {
      const nodeSyncing = typeof node.syncing === "boolean" ? node.syncing : ancestorSyncing;
      if (!node.url && (node.title || "").trim().toLowerCase() === needle) {
        let pinnedCount = 0;
        if (pinnedNeedle && Array.isArray(node.children)) {
          const pf = node.children.find(
            (c) => !c.url && (c.title || "").trim().toLowerCase() === pinnedNeedle
          );
          if (pf && Array.isArray(pf.children)) {
            pinnedCount = pf.children.filter((c) => Boolean(c.url)).length;
          }
        }
        matches.push({
          node,
          syncing: Boolean(nodeSyncing),
          pinnedCount,
          childCount: Array.isArray(node.children) ? node.children.length : 0,
        });
      }
      if (node.children?.length) {
        walk(node.children, nodeSyncing);
      }
    }
  }
  walk(tree, false);
  if (!matches.length) return null;

  matches.sort((a, b) => {
    if (a.syncing !== b.syncing) return a.syncing ? -1 : 1;
    if (a.pinnedCount !== b.pinnedCount) return b.pinnedCount - a.pinnedCount;
    return b.childCount - a.childCount;
  });
  return matches[0].node;
}

/**
 * Pick the best "Other Bookmarks" parent folder when creating the root folder,
 * preferring Account Synced `Other Bookmarks` (`syncing === true`) over local-only.
 */
export function pickPreferredOtherBookmarksParent(tree) {
  const rootChildren = tree?.[0]?.children || [];
  if (!rootChildren.length) return null;

  const isOther = (n) =>
    n.folderType === "other" || /other/i.test(n.title || "") || n.id === "2";

  return (
    rootChildren.find((n) => n.syncing === true && isOther(n)) ||
    rootChildren.find((n) => n.syncing === true) ||
    rootChildren.find((n) => n.id === "2") ||
    rootChildren.find((n) => /other/i.test(n.title || "")) ||
    rootChildren[1] ||
    rootChildren[0]
  );
}

/**
 * Reconcile `savedOrder` (which may contain stale/navigated URLs) with the
 * canonical `syncedBookmarks` list from `★ Pinned Favorites`.
 *
 * Guarantees:
 * - Every synced bookmark appears AT MOST ONCE, using its canonical normalized URL.
 * - Stale navigated URLs in `savedOrder` inherit their slot index for their matching
 *   bookmark (1-to-1 by host + shared path prefix) and are canonicalized — NEVER
 *   creating a second duplicate slot.
 * - When `savedOrder` is empty (e.g. fresh synced Chrome device), returns the exact
 *   synced bookmark folder order.
 */
export function computeCanonicalPinnedSlots(syncedBookmarks = [], savedOrder = []) {
  const dedupedBookmarks = [];
  const seenBmNorm = new Set();
  for (const bm of syncedBookmarks || []) {
    const cleanUrl = unwrapTabUrl(bm?.url || "");
    if (!cleanUrl) continue;
    const norm = normalizeUrlForDedup(cleanUrl);
    if (!norm || seenBmNorm.has(norm)) continue;
    seenBmNorm.add(norm);
    dedupedBookmarks.push({
      bm,
      cleanUrl,
      norm,
      host: getNormalizedPinnedHost(cleanUrl),
      bmIndex: dedupedBookmarks.length,
    });
  }

  const normalizedSaved = [];
  const seenSaved = new Set();
  for (const raw of Array.isArray(savedOrder) ? savedOrder : []) {
    const clean = unwrapTabUrl(raw || "");
    const norm = clean ? normalizeUrlForDedup(clean) : "";
    if (!norm || seenSaved.has(norm)) continue;
    seenSaved.add(norm);
    normalizedSaved.push({
      norm,
      cleanUrl: clean,
      host: getNormalizedPinnedHost(clean),
      idx: normalizedSaved.length,
    });
  }

  if (normalizedSaved.length === 0) {
    return {
      slots: dedupedBookmarks.map((entry, idx) => ({
        ...entry,
        orderPos: idx,
      })),
      orderWasDirty: false,
    };
  }

  const claimedSavedIdx = new Set();
  const bmToSavedRank = new Map();

  // Pass 1: Exact normalized URL match between synced bookmark and savedOrder
  const savedByNorm = new Map(normalizedSaved.map((s) => [s.norm, s]));
  for (const entry of dedupedBookmarks) {
    const exact = savedByNorm.get(entry.norm);
    if (exact && !claimedSavedIdx.has(exact.idx)) {
      claimedSavedIdx.add(exact.idx);
      bmToSavedRank.set(entry.norm, exact.idx);
    }
  }

  // Pass 2: 1-to-1 hostname + path prefix match for bookmarks whose savedOrder entry
  // was previously stored as a navigated/redirected URL (e.g. facebook.com/user -> facebook.com/)
  let orderWasDirty = false;
  for (const entry of dedupedBookmarks) {
    if (bmToSavedRank.has(entry.norm) || !entry.host) continue;
    let best = null;
    let bestScore = -1;
    for (const s of normalizedSaved) {
      if (claimedSavedIdx.has(s.idx) || s.host !== entry.host) continue;
      const score = getSharedPathPrefixScore(entry.cleanUrl, s.cleanUrl);
      if (score > bestScore) {
        bestScore = score;
        best = s;
      }
    }
    if (best) {
      claimedSavedIdx.add(best.idx);
      bmToSavedRank.set(entry.norm, best.idx);
      orderWasDirty = true;
    }
  }

  // Sort synced bookmarks: those with a savedOrder rank keep their exact relative rank;
  // newly synced bookmarks not yet in savedOrder follow in their synced bookmark folder order.
  const ranked = dedupedBookmarks.map((entry) => ({
    ...entry,
    savedRank: bmToSavedRank.has(entry.norm) ? bmToSavedRank.get(entry.norm) : null,
  }));

  ranked.sort((a, b) => {
    const aHas = a.savedRank !== null;
    const bHas = b.savedRank !== null;
    if (aHas && bHas) return a.savedRank - b.savedRank;
    if (aHas) return -1;
    if (bHas) return 1;
    return a.bmIndex - b.bmIndex;
  });

  const canonicalNorms = ranked.map((r) => r.norm);
  if (
    !orderWasDirty &&
    (canonicalNorms.length !== normalizedSaved.length ||
      canonicalNorms.some((n, i) => n !== normalizedSaved[i]?.norm))
  ) {
    orderWasDirty = true;
  }

  return {
    slots: ranked.map((entry, idx) => ({
      bm: entry.bm,
      cleanUrl: entry.cleanUrl,
      norm: entry.norm,
      host: entry.host,
      orderPos: idx,
    })),
    orderWasDirty,
  };
}

/**
 * Build the complete deterministic Pinned Dock plan.
 *
 * @param {object} params
 * @param {Array} params.livePinnedTabs - All currently open pinned Chrome tabs
 * @param {Array} params.syncedBookmarks - Bookmarks from `★ Pinned Favorites`
 * @param {Array<string>} params.savedOrder - `state.settings.pinnedTabOrder`
 * @param {Map<number, string>} params.tabToBookmarkMap - Mutable tabId -> canonical bookmark norm map
 * @param {(title: string, url: string) => boolean} [params.matchesSearch] - Optional search filter
 */
export function buildPinnedDockPlan({
  livePinnedTabs = [],
  syncedBookmarks = [],
  savedOrder = [],
  tabToBookmarkMap = new Map(),
  matchesSearch = () => true,
} = {}) {
  const sortedLive = [...(livePinnedTabs || [])].sort(
    (a, b) => (a.windowId ?? 0) - (b.windowId ?? 0) || (a.index ?? 0) - (b.index ?? 0)
  );

  // Prune closed tabs from tabToBookmarkMap
  const liveIdSet = new Set(sortedLive.map((t) => t.id));
  for (const tid of tabToBookmarkMap.keys()) {
    if (!liveIdSet.has(tid)) tabToBookmarkMap.delete(tid);
  }

  const { slots, orderWasDirty } = computeCanonicalPinnedSlots(syncedBookmarks, savedOrder);

  const slotByNorm = new Map(slots.map((s) => [s.norm, s]));
  const claimedSlotNorms = new Set();
  const matchedLiveTabIds = new Set();
  const slotToLiveTab = new Map();

  const preparedLive = sortedLive.map((tab) => {
    const cleanUrl = unwrapTabUrl(tab.url || tab.pendingUrl || "");
    const currentNorm = cleanUrl ? normalizeUrlForDedup(cleanUrl) : "";
    const host = getNormalizedPinnedHost(cleanUrl);
    const trackedNorm = tabToBookmarkMap.get(tab.id) || "";
    return { tab, cleanUrl, currentNorm, host, trackedNorm };
  });

  // Pass 1: Exact normalized URL match (highest confidence)
  for (const lt of preparedLive) {
    if (!lt.currentNorm) continue;
    const slot = slotByNorm.get(lt.currentNorm);
    if (slot && !claimedSlotNorms.has(slot.norm)) {
      claimedSlotNorms.add(slot.norm);
      matchedLiveTabIds.add(lt.tab.id);
      slotToLiveTab.set(slot.norm, lt);
      if (lt.tab.id !== undefined) tabToBookmarkMap.set(lt.tab.id, slot.norm);
    }
  }

  // Pass 2: Tracked tabId -> canonical bookmark norm (survives cross-domain OAuth/SSO redirects!)
  for (const lt of preparedLive) {
    if (matchedLiveTabIds.has(lt.tab.id) || !lt.trackedNorm) continue;
    const slot = slotByNorm.get(lt.trackedNorm);
    if (slot && !claimedSlotNorms.has(slot.norm)) {
      claimedSlotNorms.add(slot.norm);
      matchedLiveTabIds.add(lt.tab.id);
      slotToLiveTab.set(slot.norm, lt);
    }
  }

  // Pass 3: 1-to-1 hostname + longest shared path prefix match (survives subpage navigation
  // even after sidebar reload / browser restart when tabToBookmarkMap is empty!)
  for (const lt of preparedLive) {
    if (matchedLiveTabIds.has(lt.tab.id) || !lt.host) continue;
    let bestSlot = null;
    let bestScore = -1;
    for (const slot of slots) {
      if (claimedSlotNorms.has(slot.norm) || slot.host !== lt.host) continue;
      const score = getSharedPathPrefixScore(lt.cleanUrl, slot.cleanUrl);
      if (score > bestScore) {
        bestScore = score;
        bestSlot = slot;
      }
    }
    if (bestSlot) {
      claimedSlotNorms.add(bestSlot.norm);
      matchedLiveTabIds.add(lt.tab.id);
      slotToLiveTab.set(bestSlot.norm, lt);
      if (lt.tab.id !== undefined) tabToBookmarkMap.set(lt.tab.id, bestSlot.norm);
    }
  }

  // Assemble all canonical slots in exact 0..N-1 order — each slot is either live or synced-only,
  // and ALWAYS keeps its exact slot position and canonical bookmark norm!
  const fullDockItems = [];
  for (const slot of slots) {
    const liveMatch = slotToLiveTab.get(slot.norm);
    if (liveMatch) {
      fullDockItems.push({
        kind: "live",
        tab: liveMatch.tab,
        bm: slot.bm,
        cleanUrl: liveMatch.cleanUrl || slot.cleanUrl,
        norm: slot.norm,
        orderPos: slot.orderPos,
      });
    } else {
      fullDockItems.push({
        kind: "synced",
        bm: slot.bm,
        cleanUrl: slot.cleanUrl,
        norm: slot.norm,
        orderPos: slot.orderPos,
      });
    }
  }

  // Append any live pinned tabs that don't yet have a synced bookmark (e.g. brand-new pin
  // in-flight or non-archivable chrome:// pinned tab)
  const unsyncedLiveTabs = [];
  let extraIdx = slots.length;
  for (const lt of preparedLive) {
    if (matchedLiveTabIds.has(lt.tab.id)) continue;
    unsyncedLiveTabs.push(lt.tab);
    fullDockItems.push({
      kind: "live",
      tab: lt.tab,
      bm: null,
      cleanUrl: lt.cleanUrl,
      norm: lt.currentNorm || String(lt.tab.id),
      orderPos: extraIdx++,
    });
  }

  const canonicalOrder = fullDockItems.map((it) => it.norm);
  const visibleDockItems = fullDockItems.filter((it) =>
    it.kind === "live"
      ? matchesSearch(it.tab.title, it.tab.url)
      : matchesSearch(it.bm.title, it.cleanUrl)
  );

  return {
    dockItems: visibleDockItems,
    allDockItems: fullDockItems,
    canonicalOrder,
    orderWasDirty,
    unsyncedLiveTabs,
  };
}

/**
 * Match `orderedUrls` against bookmark children in `★ Pinned Favorites` for reordering.
 * Uses exact normalized URL first, then 1-to-1 hostname + path prefix fallback so
 * reordering never silently fails if a navigated URL was passed.
 */
export function matchBookmarksForReorder(children = [], orderedUrls = []) {
  const validChildren = (children || []).filter((c) => Boolean(c?.url));
  const prepared = validChildren.map((bm) => {
    const cleanUrl = unwrapTabUrl(bm.url || "");
    return {
      bm,
      cleanUrl,
      norm: normalizeUrlForDedup(cleanUrl),
      host: getNormalizedPinnedHost(cleanUrl),
    };
  });

  const usedIds = new Set();
  const orderedIds = [];

  for (const rawUrl of orderedUrls || []) {
    const clean = unwrapTabUrl(rawUrl || "");
    const norm = clean ? normalizeUrlForDedup(clean) : "";
    if (!norm) continue;

    let match = prepared.find((p) => !usedIds.has(p.bm.id) && p.norm === norm);
    if (!match) {
      const host = getNormalizedPinnedHost(clean);
      if (host) {
        let best = null;
        let bestScore = -1;
        for (const p of prepared) {
          if (usedIds.has(p.bm.id) || p.host !== host) continue;
          const score = getSharedPathPrefixScore(clean, p.cleanUrl);
          if (score > bestScore) {
            bestScore = score;
            best = p;
          }
        }
        match = best;
      }
    }
    if (match) {
      usedIds.add(match.bm.id);
      orderedIds.push(match.bm.id);
    }
  }

  return orderedIds;
}
