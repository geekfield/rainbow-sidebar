import test from "node:test";
import assert from "node:assert/strict";
import { reorderPinnedList } from "../lib/categorizer.js";
import {
  buildPinnedDockPlan,
  computeCanonicalPinnedSlots,
  findPreferredSyncedRootFolder,
  matchBookmarksForReorder,
  pickPreferredOtherBookmarksParent,
} from "../lib/pinned.js";

const REAL_SYNCED_BOOKMARKS = [
  { id: "b0", title: "Gmail", url: "https://mail.google.com/mail/u/0/#inbox" },
  { id: "b1", title: "Drive", url: "https://drive.google.com/drive/search?q=work" },
  { id: "b2", title: "X", url: "https://x.com/home" },
  { id: "b3", title: "Square", url: "https://app.squareup.com/login?return_to=%2Fdashboard" },
  { id: "b4", title: "Team Portal", url: "https://team.example.org/" },
  { id: "b5", title: "Inbox Portal", url: "https://inbox.example.org/inbox" },
  { id: "b6", title: "Amazon Cart", url: "https://www.amazon.com/cart" },
  { id: "b7", title: "CRM", url: "https://crm.example.org/objects/opportunities?viewId=123" },
  { id: "b8", title: "Owner Portal", url: "https://owner.example.org/" },
  { id: "b9", title: "Dispatch", url: "https://app.dispatch.example.com/Security/Login" },
  { id: "b10", title: "Facebook", url: "https://www.facebook.com/" },
  { id: "b11", title: "Netflix", url: "https://www.netflix.com/browse" },
];

const DIRTY_SAVED_ORDER = [
  "https://mail.google.com/mail/u/0#inbox/FMfcgzMsg123",
  "https://drive.google.com/drive/search?q=work",
  "https://x.com/someuser/status/9999999/photo/1",
  "https://facebook.com/some.profile",
  "https://app.squareup.com/dashboard/sales",
  "https://app.dispatch.example.com/calls/active",
  "https://amazon.com/s?k=mini+fridge",
  "https://team.example.org/",
  "https://owner.example.org/#growth",
  "https://inbox.example.org/inbox/thread/42",
  "https://crm.example.org/objects/opportunities?viewId=123",
  "https://netflix.com/watch/81234567",
];

test("reconciling dirty savedOrder never creates duplicate host slots and marks orderWasDirty", () => {
  const { slots, orderWasDirty } = computeCanonicalPinnedSlots(REAL_SYNCED_BOOKMARKS, DIRTY_SAVED_ORDER);
  assert.equal(orderWasDirty, true);
  assert.equal(slots.length, REAL_SYNCED_BOOKMARKS.length);

  assert.equal(slots[0].bm.id, "b0");
  assert.equal(slots[1].bm.id, "b1");
  assert.equal(slots[2].bm.id, "b2");
  assert.equal(slots[3].bm.id, "b10");
  assert.equal(slots[4].bm.id, "b3");
  assert.equal(slots[5].bm.id, "b9");
  assert.equal(slots[6].bm.id, "b6");
  assert.equal(slots[7].bm.id, "b4");
  assert.equal(slots[8].bm.id, "b8");
  assert.equal(slots[9].bm.id, "b5");
  assert.equal(slots[10].bm.id, "b7");
  assert.equal(slots[11].bm.id, "b11");

  assert.equal(slots[2].norm, "https://x.com/home");
  assert.equal(slots[3].norm, "https://facebook.com/");
  assert.equal(slots[8].norm, "https://owner.example.org/");
});

test("opening and closing ANY synced pinned tile never shifts ANY tile position", () => {
  const map = new Map();
  const initialPlan = buildPinnedDockPlan({
    livePinnedTabs: [],
    syncedBookmarks: REAL_SYNCED_BOOKMARKS,
    savedOrder: DIRTY_SAVED_ORDER,
    tabToBookmarkMap: map,
  });
  const expectedOrder = initialPlan.canonicalOrder.slice();
  assert.equal(expectedOrder.length, 12);

  const liveTabs = [];
  for (let i = 11; i >= 0; i -= 1) {
    const bm = REAL_SYNCED_BOOKMARKS[i];
    liveTabs.push({
      id: 100 + i,
      windowId: 1,
      index: 11 - i,
      pinned: true,
      title: bm.title,
      url: bm.url,
    });
    const plan = buildPinnedDockPlan({
      livePinnedTabs: liveTabs,
      syncedBookmarks: REAL_SYNCED_BOOKMARKS,
      savedOrder: expectedOrder,
      tabToBookmarkMap: map,
    });
    assert.deepEqual(plan.canonicalOrder, expectedOrder);
    assert.deepEqual(
      plan.dockItems.map((it) => it.norm),
      expectedOrder
    );
  }

  for (const closeIdx of [3, 0, 10, 5, 1, 8, 2, 11, 4, 9, 6, 7]) {
    const pos = liveTabs.findIndex((t) => t.id === 100 + closeIdx);
    if (pos >= 0) liveTabs.splice(pos, 1);
    const plan = buildPinnedDockPlan({
      livePinnedTabs: liveTabs,
      syncedBookmarks: REAL_SYNCED_BOOKMARKS,
      savedOrder: expectedOrder,
      tabToBookmarkMap: map,
    });
    assert.deepEqual(plan.canonicalOrder, expectedOrder);
  }
});

test("navigating to deep subpages or cross-domain OAuth redirects never moves a pinned tab (even after sidebar reload)", () => {
  const map = new Map();
  const baseOrder = buildPinnedDockPlan({
    livePinnedTabs: [],
    syncedBookmarks: REAL_SYNCED_BOOKMARKS,
    savedOrder: [],
    tabToBookmarkMap: map,
  }).canonicalOrder;

  const liveTabs = REAL_SYNCED_BOOKMARKS.map((bm, i) => ({
    id: 200 + i,
    windowId: i % 2 === 0 ? 1 : 2,
    index: 20 - i,
    pinned: true,
    title: bm.title,
    url: bm.url,
  }));

  let plan = buildPinnedDockPlan({
    livePinnedTabs: liveTabs,
    syncedBookmarks: REAL_SYNCED_BOOKMARKS,
    savedOrder: baseOrder,
    tabToBookmarkMap: map,
  });
  assert.deepEqual(plan.canonicalOrder, baseOrder);

  liveTabs[0].url = "https://mail.google.com/mail/u/0/#sent/KtbxLwG";
  liveTabs[2].url = "https://x.com/explore/tabs/for-you";
  liveTabs[3].url = "https://accounts.google.com/o/oauth2/auth?client=square";
  liveTabs[6].url = "https://www.amazon.com/dp/B09XYZ1234";
  liveTabs[10].url = "https://www.facebook.com/messages/t/987654";

  plan = buildPinnedDockPlan({
    livePinnedTabs: liveTabs,
    syncedBookmarks: REAL_SYNCED_BOOKMARKS,
    savedOrder: baseOrder,
    tabToBookmarkMap: map,
  });
  assert.deepEqual(plan.canonicalOrder, baseOrder);

  liveTabs[3].url = "https://app.squareup.com/dashboard/items/library";
  const freshMap = new Map();
  plan = buildPinnedDockPlan({
    livePinnedTabs: liveTabs,
    syncedBookmarks: REAL_SYNCED_BOOKMARKS,
    savedOrder: baseOrder,
    tabToBookmarkMap: freshMap,
  });
  assert.deepEqual(plan.canonicalOrder, baseOrder);
  assert.equal(plan.dockItems.every((it) => it.kind === "live"), true);
});

test("multi-path bookmarks on the same hostname match their own slot via shared path prefix", () => {
  const sameHostBookmarks = [
    { id: "g1", title: "Docs", url: "https://docs.google.com/document/u/0/" },
    { id: "g2", title: "Sheets", url: "https://docs.google.com/spreadsheets/u/0/" },
    { id: "g3", title: "Slides", url: "https://docs.google.com/presentation/u/0/" },
  ];
  const liveTabs = [
    { id: 1, windowId: 1, index: 2, pinned: true, title: "Budget", url: "https://docs.google.com/spreadsheets/d/abc123/edit" },
    { id: 2, windowId: 1, index: 0, pinned: true, title: "Deck", url: "https://docs.google.com/presentation/d/xyz999/edit" },
    { id: 3, windowId: 1, index: 1, pinned: true, title: "Spec", url: "https://docs.google.com/document/d/doc777/edit" },
  ];
  const plan = buildPinnedDockPlan({
    livePinnedTabs: liveTabs,
    syncedBookmarks: sameHostBookmarks,
    savedOrder: [],
    tabToBookmarkMap: new Map(),
  });
  assert.deepEqual(
    plan.dockItems.map((it) => it.tab.id),
    [3, 1, 2]
  );
});

test("cross-device sync parity: Device A (live navigated) and Device B (fresh synced) produce identical order", () => {
  const startOrder = buildPinnedDockPlan({
    livePinnedTabs: [],
    syncedBookmarks: REAL_SYNCED_BOOKMARKS,
    savedOrder: [],
    tabToBookmarkMap: new Map(),
  }).canonicalOrder;

  const reordered = reorderPinnedList(startOrder, "https://facebook.com/", startOrder[1]);

  const orderedIds = matchBookmarksForReorder(REAL_SYNCED_BOOKMARKS, reordered);
  const byId = new Map(REAL_SYNCED_BOOKMARKS.map((b) => [b.id, b]));
  const syncedBookmarksAfterReorder = orderedIds.map((id) => byId.get(id));

  const deviceALive = syncedBookmarksAfterReorder.map((bm, i) => ({
    id: 300 + i,
    windowId: 1,
    index: 11 - i,
    pinned: true,
    title: bm.title,
    url: bm.url.includes("facebook") ? "https://www.facebook.com/marketplace" : bm.url,
  }));
  const deviceAPlan = buildPinnedDockPlan({
    livePinnedTabs: deviceALive,
    syncedBookmarks: syncedBookmarksAfterReorder,
    savedOrder: reordered,
    tabToBookmarkMap: new Map(),
  });

  const deviceBPlan = buildPinnedDockPlan({
    livePinnedTabs: [],
    syncedBookmarks: syncedBookmarksAfterReorder,
    savedOrder: [],
    tabToBookmarkMap: new Map(),
  });

  assert.deepEqual(deviceAPlan.canonicalOrder, deviceBPlan.canonicalOrder);
  assert.equal(deviceBPlan.canonicalOrder[1], "https://facebook.com/");
});

test("Account Bookmarks (syncing: true) are always preferred over Local Bookmarks for cross-device sync", () => {
  const chromeTreeWithLocalAndAccount = [
    {
      id: "0",
      title: "",
      children: [
        {
          id: "2",
          title: "Other Bookmarks",
          syncing: false,
          folderType: "other",
          children: [
            {
              id: "local-root",
              title: "Auto-Tabs",
              syncing: false,
              children: [{ id: "local-pin", title: "★ Pinned Favorites", children: [] }],
            },
          ],
        },
        {
          id: "account-2",
          title: "Other Bookmarks",
          syncing: true,
          folderType: "other",
          children: [
            {
              id: "account-root",
              title: "Auto-Tabs",
              syncing: true,
              children: [
                {
                  id: "account-pin",
                  title: "★ Pinned Favorites",
                  children: [{ id: "bm1", title: "Gmail", url: "https://mail.google.com/" }],
                },
              ],
            },
          ],
        },
      ],
    },
  ];

  const preferredRoot = findPreferredSyncedRootFolder(
    chromeTreeWithLocalAndAccount,
    "Auto-Tabs",
    "★ Pinned Favorites"
  );
  assert.equal(preferredRoot?.id, "account-root");

  const preferredParent = pickPreferredOtherBookmarksParent(chromeTreeWithLocalAndAccount);
  assert.equal(preferredParent?.id, "account-2");
});

test("500-step randomized fuzz test: open/close/navigate/reload/scramble never shifts pinned order", () => {
  let seed = 424242;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 0x100000000;
  };
  const randInt = (n) => Math.floor(rand() * n);

  const tabMap = new Map();
  let savedOrder = DIRTY_SAVED_ORDER.slice();

  const firstPlan = buildPinnedDockPlan({
    livePinnedTabs: [],
    syncedBookmarks: REAL_SYNCED_BOOKMARKS,
    savedOrder,
    tabToBookmarkMap: tabMap,
  });
  savedOrder = firstPlan.canonicalOrder.slice();
  const lockedOrder = savedOrder.slice();

  const liveTabs = [];
  let nextTabId = 1000;

  const subpagesByHost = {
    "mail.google.com": ["https://mail.google.com/mail/u/0/#inbox", "https://mail.google.com/mail/u/0/#sent/abc", "https://mail.google.com/mail/u/0/#drafts"],
    "drive.google.com": ["https://drive.google.com/drive/my-drive", "https://drive.google.com/drive/search?q=work"],
    "x.com": ["https://x.com/home", "https://x.com/notifications", "https://x.com/user/status/12345"],
    "app.squareup.com": ["https://app.squareup.com/dashboard", "https://app.squareup.com/login?return_to=%2Fdashboard"],
    "team.example.org": ["https://team.example.org/", "https://team.example.org/schedule"],
    "inbox.example.org": ["https://inbox.example.org/inbox", "https://inbox.example.org/inbox/99"],
    "amazon.com": ["https://www.amazon.com/cart", "https://www.amazon.com/dp/B000123", "https://www.amazon.com/gp/css/order-history"],
    "crm.example.org": ["https://crm.example.org/objects/opportunities?viewId=123", "https://crm.example.org/objects/people"],
    "owner.example.org": ["https://owner.example.org/", "https://owner.example.org/#growth"],
    "app.dispatch.example.com": ["https://app.dispatch.example.com/Security/Login", "https://app.dispatch.example.com/calls"],
    "facebook.com": ["https://www.facebook.com/", "https://www.facebook.com/messages/t/1", "https://www.facebook.com/marketplace"],
    "netflix.com": ["https://www.netflix.com/browse", "https://www.netflix.com/watch/999"],
  };

  for (let step = 0; step < 500; step += 1) {
    const action = randInt(5);
    if (action === 0 && liveTabs.length < REAL_SYNCED_BOOKMARKS.length) {
      const openHosts = new Set(liveTabs.map((t) => new URL(t.url).hostname.replace(/^www\./, "")));
      const closed = REAL_SYNCED_BOOKMARKS.filter(
        (bm) => !openHosts.has(new URL(bm.url).hostname.replace(/^www\./, ""))
      );
      if (closed.length > 0) {
        const bm = closed[randInt(closed.length)];
        liveTabs.push({
          id: nextTabId++,
          windowId: 1 + randInt(2),
          index: randInt(20),
          pinned: true,
          title: bm.title,
          url: bm.url,
        });
      }
    } else if (action === 1 && liveTabs.length > 0) {
      liveTabs.splice(randInt(liveTabs.length), 1);
    } else if (action === 2 && liveTabs.length > 0) {
      const t = liveTabs[randInt(liveTabs.length)];
      const host = new URL(t.url).hostname.replace(/^www\./, "");
      const choices = subpagesByHost[host];
      if (choices) t.url = choices[randInt(choices.length)];
    } else if (action === 3) {
      for (const t of liveTabs) {
        t.index = randInt(50);
        t.windowId = 1 + randInt(3);
      }
    } else if (action === 4) {
      tabMap.clear();
    }

    const plan = buildPinnedDockPlan({
      livePinnedTabs: liveTabs,
      syncedBookmarks: REAL_SYNCED_BOOKMARKS,
      savedOrder,
      tabToBookmarkMap: tabMap,
    });

    assert.deepEqual(
      plan.canonicalOrder,
      lockedOrder,
      `Pinned order shifted at fuzz step ${step} (action=${action})`
    );
    assert.deepEqual(
      plan.dockItems.map((it) => it.norm),
      lockedOrder,
      `Visible dock order shifted at fuzz step ${step}`
    );
  }
});
