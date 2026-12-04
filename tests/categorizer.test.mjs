import test from "node:test";
import assert from "node:assert/strict";

import {
  buildAiCategorizationPrompt,
  categorizeTab,
  deduplicateTabsAgainstBookmarks,
  filterArchivableTabs,
  filterStaleTabs,
  findDuplicateOpenTabs,
  folderMatchesSpace,
  formatIdleAge,
  getSpaceDisplayName,
  getVisibleSpaces,
  isArchivableUrl,
  isTabStale,
  isUrlProtected,
  normalizeUrlForDedup,
  parseAiCategoryAssignments,
  planTopBarTabGroups,
  reorderPinnedList,
  reorderSpaceList,
  resolveFolderSpaceId,
  resolveLastAccessed,
  sanitizeProtectedDomains,
  shouldDetachTabToNewWindow,
  unwrapTab,
  unwrapTabUrl,
} from "../lib/categorizer.js";
import {
  extractEventJoinUrl,
  filterEventsWithinWindow,
  formatCalendarHeaderLabel,
  formatEventTime,
  getCalendarQueryRange,
  isEventWithinWindow,
  MS_PER_HOUR,
  shiftEventByDays,
} from "../lib/calendar.js";
import { renderSafeMarkdown } from "../lib/markdown.js";
import { normalizeSettings } from "../lib/storage.js";
import { MS_PER_DAY } from "../lib/constants.js";

test("categorizeTab classifies built-in domains into all expected categories", () => {
  const cases = [
    [{ url: "https://github.com/openai/codex", title: "GitHub Repo" }, "Dev & Code"],
    [{ url: "https://developer.mozilla.org/en-US/docs/Web", title: "MDN" }, "Dev & Code"],
    [{ url: "https://www.ableton.com/en/live/", title: "Ableton Live" }, "Music & Audio"],
    [{ url: "https://splice.com/sounds", title: "Splice" }, "Music & Audio"],
    [{ url: "https://claude.ai/chat/123", title: "Claude" }, "AI & Research"],
    [{ url: "https://arxiv.org/abs/2401.00001", title: "Paper" }, "AI & Research"],
    [{ url: "https://dashboard.stripe.com/payments", title: "Stripe" }, "Business & Ops"],
    [{ url: "https://docs.google.com/spreadsheets/d/abc", title: "Budget" }, "Business & Ops"],
    [{ url: "https://www.youtube.com/watch?v=dQw4w9WgXcQ", title: "Video" }, "Video & Media"],
    [{ url: "https://en.wikipedia.org/wiki/Synthesizer", title: "Wikipedia" }, "Docs & Reading"],
    [{ url: "https://www.amazon.com/dp/B000123456", title: "Amazon" }, "Shopping"],
    [{ url: "https://www.reddit.com/r/ableton/", title: "Reddit" }, "Social"],
    [{ url: "https://example.org/random-page", title: "Random Page" }, "Other"],
  ];

  for (const [tab, expected] of cases) {
    assert.equal(categorizeTab(tab), expected, `Expected ${tab.url} -> ${expected}`);
  }
});

test("categorizeTab supports keyword fallback for unrecognized domains", () => {
  assert.equal(
    categorizeTab({ url: "https://myblog.example/post", title: "Mastering LUFS targets for VST plugins" }),
    "Music & Audio"
  );
  assert.equal(
    categorizeTab({ url: "https://unknown.example/guide", title: "Complete Tutorial Handbook" }),
    "Docs & Reading"
  );
});

test("categorizeTab prioritizes custom user rules (domain, path, and keyword)", () => {
  const customRules = [
    { pattern: "acmeops.example.com", category: "Acme Ops" },
    { pattern: "docs.google.com/document/d/client", category: "Client Work" },
    { pattern: "synthlab", category: "Synth Lab" },
  ];

  assert.equal(
    categorizeTab({ url: "https://app.acmeops.example.com/dispatch", title: "Dispatch" }, customRules),
    "Acme Ops"
  );
  assert.equal(
    categorizeTab({ url: "https://docs.google.com/document/d/client-brief", title: "Brief" }, customRules),
    "Client Work"
  );
  assert.equal(
    categorizeTab({ url: "https://github.com/user/synthlab-studio", title: "SynthLab Studio" }, customRules),
    "Synth Lab"
  );
});

test("filterStaleTabs enforces 3-day threshold and excludes pinned, active, audible, protected, and internal tabs", () => {
  const now = 1_700_000_000_000;
  const fourDaysAgo = now - 4 * MS_PER_DAY;
  const exactlyThreeDaysAgo = now - 3 * MS_PER_DAY;
  const twoDaysAgo = now - 2 * MS_PER_DAY;

  const tabs = [
    { id: 1, url: "https://github.com/a", title: "Stale 4d", pinned: false, active: false, audible: false, lastAccessed: fourDaysAgo },
    { id: 2, url: "https://ableton.com", title: "Stale 3d exact", pinned: false, active: false, audible: false, lastAccessed: exactlyThreeDaysAgo },
    { id: 3, url: "https://claude.ai", title: "Fresh 2d", pinned: false, active: false, audible: false, lastAccessed: twoDaysAgo },
    { id: 4, url: "https://mail.google.com", title: "Pinned stale", pinned: true, active: false, audible: false, lastAccessed: fourDaysAgo },
    { id: 5, url: "https://youtube.com/watch?v=1", title: "Audible stale", pinned: false, active: false, audible: true, lastAccessed: fourDaysAgo },
    { id: 6, url: "https://stripe.com", title: "Active stale", pinned: false, active: true, audible: false, lastAccessed: fourDaysAgo },
    { id: 7, url: "chrome://settings", title: "Settings", pinned: false, active: false, audible: false, lastAccessed: fourDaysAgo },
    { id: 8, url: "chrome-extension://abcdef/options.html", title: "Options", pinned: false, active: false, audible: false, lastAccessed: fourDaysAgo },
    { id: 9, url: "about:blank", title: "Blank", pinned: false, active: false, audible: false, lastAccessed: fourDaysAgo },
    { id: 10, url: "https://calendar.google.com/calendar/u/0/r", title: "Protected stale", pinned: false, active: false, audible: false, lastAccessed: fourDaysAgo },
  ];

  const stale = filterStaleTabs(tabs, {
    thresholdDays: 3,
    now,
    protectedDomains: ["calendar.google.com"],
  });
  assert.deepEqual(
    stale.map((t) => t.id),
    [1, 2]
  );

  // With 5-day threshold, neither 4d nor 3d is stale
  const stale5 = filterStaleTabs(tabs, { thresholdDays: 5, now });
  assert.deepEqual(stale5, []);
});

test("resolveLastAccessed falls back to stored tabId and URL timestamps across restarts", () => {
  const now = 1_700_000_000_000;
  const fiveDaysAgo = now - 5 * MS_PER_DAY;
  const sixDaysAgo = now - 6 * MS_PER_DAY;

  const tabMissingLastAccessed = {
    id: 42,
    url: "https://www.ableton.com/en/live/?utm_source=test",
    pinned: false,
    active: false,
    audible: false,
  };

  assert.equal(
    resolveLastAccessed(tabMissingLastAccessed, { "42": fiveDaysAgo }, {}, now),
    fiveDaysAgo
  );

  const normUrl = normalizeUrlForDedup(tabMissingLastAccessed.url);
  assert.equal(
    resolveLastAccessed({ ...tabMissingLastAccessed, id: 999 }, {}, { [normUrl]: sixDaysAgo }, now),
    sixDaysAgo
  );

  assert.equal(
    isTabStale({ ...tabMissingLastAccessed, id: 999 }, {
      thresholdDays: 3,
      now,
      tabTimestamps: {},
      urlTimestamps: { [normUrl]: sixDaysAgo },
    }),
    true
  );
});

test("normalizeUrlForDedup and deduplicateTabsAgainstBookmarks strip tracking params and prevent duplicates", () => {
  assert.equal(
    normalizeUrlForDedup("https://www.GitHub.com:443/user/repo/?utm_source=x&fbclid=123&b=2&a=1"),
    "https://github.com/user/repo?a=1&b=2"
  );

  assert.notEqual(
    normalizeUrlForDedup("https://www.youtube.com/watch?v=aaa"),
    normalizeUrlForDedup("https://www.youtube.com/watch?v=bbb")
  );

  const existingBookmarks = [
    "https://github.com/user/repo",
    "https://www.ableton.com/en/live/",
  ];

  const candidates = [
    { id: 1, url: "https://www.github.com/user/repo/?utm_medium=email" },
    { id: 2, url: "https://ableton.com/en/live" },
    { id: 3, url: "https://claude.ai/chat/1" },
    { id: 4, url: "https://claude.ai/chat/1?utm_campaign=foo" },
    { id: 5, url: "https://stripe.com/docs" },
  ];

  const { toCreate, skippedDuplicates } = deduplicateTabsAgainstBookmarks(
    candidates,
    existingBookmarks
  );

  assert.deepEqual(toCreate.map((t) => t.id), [3, 5]);
  assert.deepEqual(skippedDuplicates.map((t) => t.id), [1, 2, 4]);
});

test("findDuplicateOpenTabs keeps active/pinned/newest copy and returns safe duplicates to close", () => {
  const now = 1_700_000_000_000;
  const tabs = [
    { id: 1, url: "https://github.com/a", active: false, pinned: false, lastAccessed: now - 10_000 },
    { id: 2, url: "https://www.github.com/a/?utm_source=mail", active: true, pinned: false, lastAccessed: now - 50_000 },
    { id: 3, url: "https://ableton.com/live", active: false, pinned: true, lastAccessed: now - 100_000 },
    { id: 4, url: "https://www.ableton.com/live/", active: false, pinned: false, lastAccessed: now - 1_000 },
    { id: 5, url: "https://claude.ai", active: false, pinned: false, lastAccessed: now },
  ];

  const dups = findDuplicateOpenTabs(tabs, {}, {}, now);
  assert.deepEqual(
    dups.map((t) => t.id).sort((a, b) => a - b),
    [1, 4]
  );
});

test("filterArchivableTabs organizes all unsorted open tabs regardless of age while respecting protections", () => {
  const now = Date.now();
  const tabs = [
    { id: 1, url: "https://github.com/a", pinned: false, active: false, audible: false, lastAccessed: now - 1000 },
    { id: 2, url: "https://ableton.com", pinned: false, active: false, audible: false, lastAccessed: now - 5000 },
    { id: 3, url: "https://claude.ai", pinned: false, active: true, audible: false, lastAccessed: now },
    { id: 4, url: "https://mail.google.com", pinned: true, active: false, audible: false, lastAccessed: now - 1000 },
    { id: 5, url: "https://spotify.com", pinned: false, active: false, audible: true, lastAccessed: now - 1000 },
    { id: 6, url: "https://calendar.google.com", pinned: false, active: false, audible: false, lastAccessed: now - 1000 },
    { id: 7, url: "chrome://extensions", pinned: false, active: false, audible: false, lastAccessed: now - 1000 },
  ];
  const result = filterArchivableTabs(tabs, {
    skipPinned: true,
    skipAudible: true,
    protectedDomains: ["calendar.google.com"],
  });
  assert.deepEqual(result.map((t) => t.id), [1, 2]);
});

test("reorderPinnedList moves dragged pinned tile cleanly without mutation", () => {
  const original = ["https://google.com", "https://drive.google.com", "https://github.com", "https://claude.ai"];
  const reordered = reorderPinnedList(original, "https://google.com", "https://github.com");
  assert.deepEqual(reordered, [
    "https://drive.google.com",
    "https://github.com",
    "https://google.com",
    "https://claude.ai",
  ]);
  // Original untouched
  assert.equal(original[0], "https://google.com");
});

test("calendar helpers filter ±6h window accurately and shift events by +1d preserving wall-clock time", () => {
  const now = Date.parse("2026-12-02T18:00:00-05:00");
  const events = [
    { id: "too-old", summary: "Morning", start: { dateTime: "2026-12-02T09:00:00-05:00" }, end: { dateTime: "2026-12-02T10:00:00-05:00" } }, // ended 8h ago -> excluded
    { id: "past-ok", summary: "Recent", start: { dateTime: "2026-12-02T14:00:00-05:00" }, end: { dateTime: "2026-12-02T15:00:00-05:00" } }, // ended 3h ago -> included (past)
    { id: "live", summary: "Live", start: { dateTime: "2026-12-02T17:30:00-05:00" }, end: { dateTime: "2026-12-02T18:30:00-05:00" } }, // ongoing -> included (now)
    { id: "soon", summary: "Soon", start: { dateTime: "2026-12-02T22:00:00-05:00" }, end: { dateTime: "2026-12-02T23:00:00-05:00" } }, // in 4h -> included (upcoming)
    { id: "too-far", summary: "Tomorrow", start: { dateTime: "2026-12-03T09:00:00-05:00" }, end: { dateTime: "2026-12-03T10:00:00-05:00" } }, // in 15h -> excluded
    { id: "cancelled", status: "cancelled", summary: "Cancelled", start: { dateTime: "2026-12-02T19:00:00-05:00" }, end: { dateTime: "2026-12-02T20:00:00-05:00" } },
  ];

  const filtered = filterEventsWithinWindow(events, now, 6);
  assert.deepEqual(filtered.map((e) => [e.id, e._status]), [
    ["past-ok", "past"],
    ["live", "now"],
    ["soon", "upcoming"],
  ]);

  assert.equal(isEventWithinWindow(events[0], now, 6), false);
  assert.equal(isEventWithinWindow(events[4], now, 6), false);

  // Shift timed event by +1 day preserving exact local wall-clock time & offset
  const shiftedTimed = shiftEventByDays(events[3], 1);
  assert.equal(shiftedTimed.start.dateTime, "2026-12-03T22:00:00-05:00");
  assert.equal(shiftedTimed.end.dateTime, "2026-12-03T23:00:00-05:00");

  // Shift all-day event by +1 day (including month rollover)
  const allDay = { id: "ad", start: { date: "2026-12-31" }, end: { date: "2027-01-01" } };
  const shiftedAllDay = shiftEventByDays(allDay, 1);
  assert.equal(shiftedAllDay.start.date, "2027-01-01");
  assert.equal(shiftedAllDay.end.date, "2027-01-02");
  assert.equal(formatEventTime(allDay), "All day");
  assert.equal(MS_PER_HOUR, 3600000);

  // Day navigation ranges & header labels
  const todayRange = getCalendarQueryRange(now, 6, 0);
  assert.equal(todayRange.isFullDay, false);
  assert.equal(todayRange.endMs - todayRange.startMs, 12 * MS_PER_HOUR);
  assert.equal(formatCalendarHeaderLabel(now, 6, 0), "Calendar · ±6h");

  const yestRange = getCalendarQueryRange(now, 6, -1);
  assert.equal(yestRange.isFullDay, true);
  assert.equal(formatCalendarHeaderLabel(now, 6, -1), "Yesterday");
  assert.equal(formatCalendarHeaderLabel(now, 6, 1), "Tomorrow");
});

test("buildAiCategorizationPrompt and parseAiCategoryAssignments work cleanly for Flash-Lite batches", () => {
  const prompt = buildAiCategorizationPrompt(
    [{ id: 77, title: "Weekend Camping Gear List", url: "https://mystery-vendor.example/order" }],
    ["Work & Docs", "Dev & Code", "Personal"]
  );
  assert.match(prompt, /Work & Docs/);
  assert.match(prompt, /Weekend Camping Gear List/);
  assert.match(prompt, /77 \| Weekend Camping Gear List/);

  const parsed = parseAiCategoryAssignments(
    '```json\n{"assignments":{"77":"Travel","78":"Personal / Health"}}\n```'
  );
  assert.equal(parsed["77"], "Travel");
  assert.equal(parsed["78"], "Personal  -  Health");
  assert.deepEqual(parseAiCategoryAssignments("not json at all"), {});
});

test("unwrapTab and unwrapTabUrl unwrap Tab Suspender parked tabs to their real http(s) URL & title", () => {
  const parked = {
    id: 101,
    pinned: false,
    active: false,
    audible: false,
    title: "",
    url: "chrome-extension://fiabciakcmgepblmdkmemdbbkilneeeh/park.html?tabId=123&title=Plugin%20Boutique&url=https%3A%2F%2Fwww.pluginboutique.com%2Farticles%2F2073",
  };
  assert.equal(unwrapTabUrl(parked.url), "https://www.pluginboutique.com/articles/2073");
  assert.equal(isArchivableUrl(parked.url), true);
  assert.equal(categorizeTab(parked), "Music & Audio");
  const u = unwrapTab(parked);
  assert.equal(u.url, "https://www.pluginboutique.com/articles/2073");
  assert.equal(u.title, "Plugin Boutique");

  const hashSuspended = "chrome-extension://klbibkeccnjlkjkiokjodocebajanakg/suspended.html#ttl=GitHub&uri=https%3A%2F%2Fgithub.com%2Fopenai%2Fcodex";
  assert.equal(unwrapTabUrl(hashSuspended), "https://github.com/openai/codex");
  assert.equal(categorizeTab({ url: hashSuspended, title: "" }), "Dev & Code");
  assert.equal(filterArchivableTabs([parked]).length, 1);
});

test("utility helpers: protected domains, isArchivableUrl, formatIdleAge, normalizeSettings", () => {
  assert.deepEqual(
    sanitizeProtectedDomains(["https://www.Mail.Google.com/inbox", "*.linear.app", "mail.google.com"]),
    ["mail.google.com", "linear.app"]
  );
  assert.equal(isUrlProtected("https://sub.linear.app/issue/1", ["linear.app"]), true);
  assert.equal(isUrlProtected("https://github.com/a", ["linear.app"]), false);

  assert.equal(isArchivableUrl("https://example.com"), true);
  assert.equal(isArchivableUrl("http://localhost:3000"), true);
  assert.equal(isArchivableUrl("chrome://extensions"), false);
  assert.equal(isArchivableUrl(""), false);

  assert.equal(formatIdleAge(10_000), "Now");
  assert.equal(formatIdleAge(15 * 60_000), "15m");
  assert.equal(formatIdleAge(5 * 3600_000), "5h");
  assert.equal(formatIdleAge(3.4 * MS_PER_DAY), "3d");

  const normalized = normalizeSettings({
    idleDays: -5,
    sweepIntervalMinutes: 999,
    sidebarFontSize: 99,
    density: "compact",
    glowMode: "vibrant",
    rootFolderName: "  ",
    protectedDomains: ["https://mail.google.com/mail/"],
    customRules: [{ pattern: " ableton.com ", category: " Music " }, { pattern: "", category: "X" }],
  });
  assert.equal(normalized.idleDays, 3);
  assert.equal(normalized.sweepIntervalMinutes, 30);
  assert.equal(normalized.sidebarFontSize, 24);
  assert.equal(normalized.density, "compact");
  assert.equal(normalized.glowMode, "vibrant");
  assert.equal(normalized.rootFolderName, "Rainbow Sidebar");
  assert.equal(normalized.tabPromoteDelaySeconds, 15);
  assert.equal(normalized.sidebarLayout, "rail");
  assert.equal(normalized.railSpacesExpanded, true);
  assert.deepEqual(normalized.customLaunchpadApps, []);
  assert.deepEqual(normalized.protectedDomains, ["mail.google.com"]);
  assert.deepEqual(normalized.customRules, [{ pattern: "ableton.com", category: "Music" }]);
});

test("normalizeSettings validates sidebarLayout, railSpacesExpanded, and customLaunchpadApps", () => {
  assert.equal(normalizeSettings({}).sidebarLayout, "rail");
  assert.equal(normalizeSettings({ sidebarLayout: "classic" }).sidebarLayout, "classic");
  assert.equal(normalizeSettings({ sidebarLayout: "rail" }).sidebarLayout, "rail");
  assert.equal(normalizeSettings({ sidebarLayout: "invalid" }).sidebarLayout, "rail");
  assert.equal(normalizeSettings({ railSpacesExpanded: false }).railSpacesExpanded, false);
  assert.equal(normalizeSettings({ railSpacesExpanded: "yes" }).railSpacesExpanded, true);

  const withApps = normalizeSettings({
    customLaunchpadApps: [
      { title: "  Stripe  ", url: "https://dashboard.stripe.com", category: "Billing" },
      { title: "Bad", url: "javascript:alert(1)" },
      { title: "", url: "http://example.com" },
    ],
  });
  assert.deepEqual(withApps.customLaunchpadApps, [
    { title: "Stripe", url: "https://dashboard.stripe.com", category: "Billing" },
    { title: "http://example.com", url: "http://example.com", category: "Custom" },
  ]);
});

test("normalizeSettings handles tabPromoteDelaySeconds presets, disable (-1), immediate (0), custom durations, and bounds", () => {
  assert.equal(normalizeSettings({}).tabPromoteDelaySeconds, 15);
  assert.equal(normalizeSettings({ tabPromoteDelaySeconds: -1 }).tabPromoteDelaySeconds, -1);
  assert.equal(normalizeSettings({ tabPromoteDelaySeconds: -99 }).tabPromoteDelaySeconds, -1);
  assert.equal(normalizeSettings({ tabPromoteDelaySeconds: 0 }).tabPromoteDelaySeconds, 0);
  assert.equal(normalizeSettings({ tabPromoteDelaySeconds: 15 }).tabPromoteDelaySeconds, 15);
  assert.equal(normalizeSettings({ tabPromoteDelaySeconds: 30 }).tabPromoteDelaySeconds, 30);
  assert.equal(normalizeSettings({ tabPromoteDelaySeconds: 60 }).tabPromoteDelaySeconds, 60);
  assert.equal(normalizeSettings({ tabPromoteDelaySeconds: 300 }).tabPromoteDelaySeconds, 300);
  assert.equal(normalizeSettings({ tabPromoteDelaySeconds: 900 }).tabPromoteDelaySeconds, 900);
  assert.equal(normalizeSettings({ tabPromoteDelaySeconds: 3600 }).tabPromoteDelaySeconds, 3600);
  assert.equal(normalizeSettings({ tabPromoteDelaySeconds: 100000 }).tabPromoteDelaySeconds, 86400);
  assert.equal(normalizeSettings({ tabPromoteDelaySeconds: "invalid" }).tabPromoteDelaySeconds, 15);
  assert.equal(normalizeSettings({ tabPromoteDelaySeconds: "" }).tabPromoteDelaySeconds, 15);
  assert.equal(normalizeSettings({ tabPromoteDelaySeconds: null }).tabPromoteDelaySeconds, 15);
  assert.equal(normalizeSettings({ tabPromoteDelaySeconds: false }).tabPromoteDelaySeconds, 15);
});

test("shouldDetachTabToNewWindow triggers only when dragged outside sidebar without internal drop", () => {
  // Dragged off right edge onto webpage
  assert.equal(
    shouldDetachTabToNewWindow({
      clientX: 380,
      clientY: 200,
      viewportWidth: 320,
      viewportHeight: 800,
      dropEffect: "none",
      handledInside: false,
    }),
    true
  );
  // Dragged off left edge
  assert.equal(
    shouldDetachTabToNewWindow({
      clientX: -30,
      clientY: 200,
      viewportWidth: 320,
      viewportHeight: 800,
    }),
    true
  );
  // Dropped inside sidebar -> false
  assert.equal(
    shouldDetachTabToNewWindow({
      clientX: 160,
      clientY: 200,
      viewportWidth: 320,
      viewportHeight: 800,
    }),
    false
  );
  // Handled by internal drop target (e.g. pinned dock or folder) -> false
  assert.equal(
    shouldDetachTabToNewWindow({
      clientX: 400,
      clientY: 200,
      viewportWidth: 320,
      viewportHeight: 800,
      handledInside: true,
    }),
    false
  );
  // Non-none dropEffect -> false
  assert.equal(
    shouldDetachTabToNewWindow({
      clientX: 400,
      clientY: 200,
      viewportWidth: 320,
      viewportHeight: 800,
      dropEffect: "move",
    }),
    false
  );
});

test("resolveFolderSpaceId and folderMatchesSpace map folders to Spaces and honor user overrides", () => {
  assert.equal(resolveFolderSpaceId("Dev & Code"), "dev");
  assert.equal(resolveFolderSpaceId("AI & Research"), "dev");
  assert.equal(resolveFolderSpaceId("Work & Docs"), "work");
  assert.equal(resolveFolderSpaceId("Music & Audio"), "creative");
  assert.equal(resolveFolderSpaceId("Design & Creative"), "creative");
  assert.equal(resolveFolderSpaceId("Shopping"), "personal");

  // User override wins
  assert.equal(resolveFolderSpaceId("Custom Project", { "Custom Project": "creative" }), "creative");
  assert.equal(folderMatchesSpace("Dev & Code", "all"), true);
  assert.equal(folderMatchesSpace("Dev & Code", "dev"), true);
  assert.equal(folderMatchesSpace("Dev & Code", "creative"), false);
});

test("normalizeSettings and workspace helpers handle hiddenSpaces, spaceNames, and weatherCity", () => {
  const s = normalizeSettings({
    activeSpaceId: "creative",
    hiddenSpaces: ["all", "creative", "work", "creative", "nonexistent"],
    spaceNames: {
      work: "  Client Ops  ",
      dev: "Engineering",
      personal: "Personal", // matches default -> omitted
      invalid: "Ignored",
      creative: "   ",
    },
    weatherCity: "  Seattle, WA  ",
  });

  // "all" cannot be hidden, duplicates and unknown IDs stripped
  assert.deepEqual(s.hiddenSpaces, ["creative", "work"]);
  // activeSpaceId falls back to "all" when its workspace is hidden
  assert.equal(s.activeSpaceId, "all");
  assert.deepEqual(s.spaceNames, { work: "Client Ops", dev: "Engineering" });
  assert.equal(s.weatherCity, "Seattle, WA");

  const visible = getVisibleSpaces(s);
  assert.deepEqual(
    visible.map((sp) => [sp.id, sp.displayName]),
    [
      ["all", "All"],
      ["dev", "Engineering"],
      ["personal", "Personal"],
    ]
  );
  assert.equal(getSpaceDisplayName({ id: "work", name: "Work" }, s.spaceNames), "Client Ops");
});

test("getVisibleSpaces and reorderSpaceList sort workspaces by spaceOrder and sanitize invalid/duplicate IDs", () => {
  const s = normalizeSettings({
    spaceOrder: ["dev", "creative", "dev", "nonexistent", "all"],
    hiddenSpaces: ["work"],
    spaceNames: { dev: "Engineering" },
  });

  assert.deepEqual(s.spaceOrder, ["dev", "creative", "all"]);
  const visible = getVisibleSpaces(s);
  assert.deepEqual(
    visible.map((sp) => [sp.id, sp.displayName]),
    [
      ["dev", "Engineering"],
      ["creative", "Creative"],
      ["all", "All"],
      ["personal", "Personal"],
    ]
  );

  const reordered = reorderSpaceList(s, "personal", "dev");
  assert.deepEqual(reordered, ["personal", "dev", "creative", "all", "work"]);
  assert.deepEqual(
    getVisibleSpaces({ ...s, spaceOrder: reordered }).map((sp) => sp.id),
    ["personal", "dev", "creative", "all"]
  );
});

test("extractEventJoinUrl finds Meet, conferenceData video entryPoints, and Zoom/Teams links", () => {
  assert.equal(
    extractEventJoinUrl({ hangoutLink: "https://meet.google.com/abc-defg-hij" }),
    "https://meet.google.com/abc-defg-hij"
  );
  assert.equal(
    extractEventJoinUrl({
      conferenceData: {
        entryPoints: [
          { entryPointType: "phone", uri: "tel:+123456789" },
          { entryPointType: "video", uri: "https://us06web.zoom.us/j/8889990001" },
        ],
      },
    }),
    "https://us06web.zoom.us/j/8889990001"
  );
  assert.equal(
    extractEventJoinUrl({
      description: "Join call here: https://zoom.us/j/123456789?pwd=xyz thanks!",
    }),
    "https://zoom.us/j/123456789?pwd=xyz"
  );
  assert.equal(extractEventJoinUrl({ summary: "Lunch" }), "");
});

test("renderSafeMarkdown escapes untrusted HTML while formatting code, lists, headings, and https links", () => {
  const md = [
    "## Sprint Plan",
    "<script>alert(1)</script>",
    "- Ship **Command Palette** with `Cmd+K`",
    "- Read [Docs](https://developer.chrome.com/docs/extensions)",
    "```js",
    "const x = '<unsafe>';",
    "```",
  ].join("\n");

  const html = renderSafeMarkdown(md);
  assert.doesNotMatch(html, /<script>/i);
  assert.match(html, /&lt;script&gt;alert\(1\)&lt;\/script&gt;/);
  assert.match(html, /<h3>Sprint Plan<\/h3>/);
  assert.match(html, /<strong>Command Palette<\/strong>/);
  assert.match(html, /<code>Cmd\+K<\/code>/);
  assert.match(
    html,
    /<a href="https:\/\/developer\.chrome\.com\/docs\/extensions" target="_blank" rel="noopener noreferrer">Docs<\/a>/
  );
  assert.match(html, /<pre><code>const x = &#39;&lt;unsafe&gt;&#39;;<\/code><\/pre>/);
});

test("planTopBarTabGroups groups tabs by Space in space mode, collapses inactive groups, and unwraps suspended tabs", () => {
  const tabs = [
    { id: 1, url: "https://mail.google.com/mail/u/0/#inbox", title: "Gmail", pinned: false },
    { id: 2, url: "https://github.com/openai/codex", title: "GitHub", pinned: false },
    {
      id: 3,
      url: "chrome-extension://fiabciakcmgepblmdkmemdbbkilneeeh/park.html?url=https%3A%2F%2Fclaude.ai%2Fchat%2F1",
      title: "Suspended Claude",
      pinned: false,
    },
    { id: 4, url: "https://www.ableton.com/en/live/", title: "Ableton", pinned: false },
    { id: 5, url: "https://www.amazon.com/dp/B000123456", title: "Amazon", pinned: false },
    // Ignored tabs: pinned, internal chrome://, about:blank, missing id
    { id: 6, url: "https://calendar.google.com", title: "Pinned Cal", pinned: true },
    { id: 7, url: "chrome://extensions", title: "Extensions", pinned: false },
    { id: 8, url: "about:blank", title: "Blank", pinned: false },
    { url: "https://github.com/no-id", title: "No ID", pinned: false },
  ];

  const plan = planTopBarTabGroups({
    tabs,
    activeTabId: 2,
    mode: "space",
  });

  assert.equal(plan.totalGroupedTabs, 5);
  assert.equal(plan.collapsedGroups, 3);
  assert.deepEqual(plan.groups, [
    { key: "work", title: "Work", color: "blue", tabIds: [1], collapsed: true },
    { key: "dev", title: "Dev", color: "cyan", tabIds: [2, 3], collapsed: false },
    { key: "creative", title: "Creative", color: "pink", tabIds: [4], collapsed: true },
    { key: "personal", title: "Personal", color: "green", tabIds: [5], collapsed: true },
  ]);

  // Fallback to "Other" ("grey") when a Space is not present in provided spaces list
  const fallbackPlan = planTopBarTabGroups({
    tabs: [{ id: 10, url: "https://github.com/a", title: "GH", pinned: false }],
    activeTabId: 99,
    mode: "space",
    spaces: [{ id: "all", name: "All", folders: [] }],
  });
  assert.deepEqual(fallbackPlan, {
    groups: [{ key: "other", title: "Other", color: "grey", tabIds: [10], collapsed: true }],
    totalGroupedTabs: 1,
    collapsedGroups: 1,
  });
});

test("planTopBarTabGroups groups all non-active eligible tabs into a single collapsed Tabs pill in stash mode", () => {
  const tabs = [
    { id: 1, url: "https://mail.google.com", title: "Gmail", pinned: false },
    { id: 2, url: "https://github.com/a", title: "Active Tab", pinned: false },
    { id: 3, url: "https://www.youtube.com/watch?v=1", title: "YouTube", pinned: false },
    { id: 4, url: "https://calendar.google.com", title: "Pinned", pinned: true },
    { id: 5, url: "chrome://settings", title: "Settings", pinned: false },
  ];

  const plan = planTopBarTabGroups({
    tabs,
    activeTabId: 2,
    mode: "stash",
  });

  assert.deepEqual(plan, {
    groups: [
      {
        key: "stash",
        title: "Tabs",
        color: "grey",
        tabIds: [1, 3],
        collapsed: true,
      },
    ],
    totalGroupedTabs: 2,
    collapsedGroups: 1,
  });

  // Only active/pinned/internal tabs -> empty plan
  const emptyPlan = planTopBarTabGroups({
    tabs: [tabs[1], tabs[3], tabs[4]],
    activeTabId: 2,
    mode: "stash",
  });
  assert.deepEqual(emptyPlan, { groups: [], totalGroupedTabs: 0, collapsedGroups: 0 });
});

test("normalizeSettings validates topBarGroupMode and autoCollapseTopBarGroups", () => {
  assert.equal(normalizeSettings({}).topBarGroupMode, "space");
  assert.equal(normalizeSettings({ topBarGroupMode: "stash" }).topBarGroupMode, "stash");
  assert.equal(normalizeSettings({ topBarGroupMode: "space" }).topBarGroupMode, "space");
  assert.equal(normalizeSettings({ topBarGroupMode: "invalid" }).topBarGroupMode, "space");

  assert.equal(normalizeSettings({}).autoCollapseTopBarGroups, false);
  assert.equal(normalizeSettings({ autoCollapseTopBarGroups: true }).autoCollapseTopBarGroups, true);
  assert.equal(normalizeSettings({ autoCollapseTopBarGroups: false }).autoCollapseTopBarGroups, false);
  assert.equal(normalizeSettings({ autoCollapseTopBarGroups: "yes" }).autoCollapseTopBarGroups, false);
});
