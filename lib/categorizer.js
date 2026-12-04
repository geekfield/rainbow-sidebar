import { AI_CONTEXT_SUMMARY, CATEGORIES, DEFAULT_SETTINGS, DEFAULT_SPACES, MS_PER_DAY } from "./constants.js";

const TRACKING_PARAMS = new Set([
  "fbclid",
  "gclid",
  "dclid",
  "msclkid",
  "mc_cid",
  "mc_eid",
  "ref_src",
  "ref_url",
  "igshid",
  "si",
  "spm",
]);

const INTERNAL_PROTOCOLS = [
  "chrome:",
  "chrome-extension:",
  "chrome-native:",
  "chrome-search:",
  "edge:",
  "about:",
  "devtools:",
  "view-source:",
  "data:",
  "javascript:",
];

/**
 * Built-in category rules ordered by specificity.
 * Each rule matches exact domain or subdomain, plus optional URL/title keywords.
 */
export const BUILTIN_CATEGORY_RULES = [
  {
    category: "AI & Research",
    domains: [
      "chatgpt.com",
      "chat.openai.com",
      "openai.com",
      "claude.ai",
      "anthropic.com",
      "gemini.google.com",
      "aistudio.google.com",
      "deepmind.google",
      "notebooklm.google.com",
      "perplexity.ai",
      "huggingface.co",
      "arxiv.org",
      "scholar.google.com",
      "paperswithcode.com",
      "replicate.com",
      "together.ai",
      "groq.com",
      "mistral.ai",
      "poe.com",
      "openrouter.ai",
      "ollama.com",
      "midjourney.com",
      "elevenlabs.io",
      "runwayml.com",
      "suno.com",
      "udio.com",
      "deepdreamgenerator.com",
      "kaiber.ai",
      "cursor.com",
      "v0.dev",
      "bolt.new",
      "lovable.dev",
      "deepseek.com",
      "x.ai",
      "grok.com",
      "klingai.com",
      "pika.art",
      "ideogram.ai",
      "leonardo.ai",
    ],
    keywords: [
      "llm",
      "machine learning",
      "neural network",
      "prompt engineering",
      "transformer model",
      "arxiv",
    ],
  },
  {
    category: "Music & Audio",
    domains: [
      "ableton.com",
      "splice.com",
      "soundcloud.com",
      "bandcamp.com",
      "spotify.com",
      "open.spotify.com",
      "music.apple.com",
      "reverb.com",
      "sweetwater.com",
      "pluginboutique.com",
      "kvraudio.com",
      "native-instruments.com",
      "waves.com",
      "fabfilter.com",
      "izotope.com",
      "valhalladsp.com",
      "xferrecords.com",
      "arturia.com",
      "uaudio.com",
      "reaper.fm",
      "ardour.org",
      "cycling74.com",
      "freesound.org",
      "discogs.com",
      "genius.com",
      "ultimate-guitar.com",
      "whosampled.com",
      "distrokid.com",
      "tunecore.com",
      "beatport.com",
      "audiotool.com",
      "vital.audio",
      "surge-synth-team.org",
      "musicgoround.com",
      "guitarcenter.com",
      "musiciansfriend.com",
      "soundonsound.com",
      "equipboard.com",
    ],
    keywords: [
      "ableton",
      "max for live",
      "vst",
      "audio unit",
      "synthesizer",
      "sample pack",
      "daw",
      "mastering",
      "lufs",
      "drum kit",
      "midi",
    ],
  },
  {
    category: "Dev & Code",
    domains: [
      "github.com",
      "gist.github.com",
      "gitlab.com",
      "bitbucket.org",
      "stackoverflow.com",
      "stackexchange.com",
      "serverfault.com",
      "superuser.com",
      "developer.mozilla.org",
      "developer.chrome.com",
      "developer.apple.com",
      "npmjs.com",
      "pypi.org",
      "crates.io",
      "pkg.go.dev",
      "rubygems.org",
      "vercel.com",
      "netlify.com",
      "cloudflare.com",
      "dash.cloudflare.com",
      "aws.amazon.com",
      "console.aws.amazon.com",
      "console.cloud.google.com",
      "portal.azure.com",
      "supabase.com",
      "firebase.google.com",
      "railway.app",
      "render.com",
      "fly.io",
      "heroku.com",
      "digitalocean.com",
      "codepen.io",
      "codesandbox.io",
      "stackblitz.com",
      "replit.com",
      "docker.com",
      "hub.docker.com",
      "kubernetes.io",
      "nodejs.org",
      "python.org",
      "rust-lang.org",
      "typescriptlang.org",
      "react.dev",
      "vitejs.dev",
      "tailwindcss.com",
      "brew.sh",
      "regex101.com",
      "caniuse.com",
      "localhost",
      "127.0.0.1",
    ],
    keywords: [
      "pull request",
      "api reference",
      "github",
      "typescript",
      "javascript",
      "webpack",
      "cmake",
      "dockerfile",
      "stack trace",
    ],
  },
  {
    category: "Video & Media",
    domains: [
      "youtube.com",
      "youtu.be",
      "vimeo.com",
      "twitch.tv",
      "netflix.com",
      "hulu.com",
      "disneyplus.com",
      "max.com",
      "primevideo.com",
      "tv.apple.com",
      "plex.tv",
      "nebula.tv",
      "rumble.com",
      "tiktok.com",
      "dailymotion.com",
      "crunchyroll.com",
      "letterboxd.com",
      "imdb.com",
    ],
    keywords: ["livestream", "podcast", "watch online", "trailer"],
  },
  {
    category: "Business & Ops",
    domains: [
      "mail.google.com",
      "calendar.google.com",
      "drive.google.com",
      "meet.google.com",
      "analytics.google.com",
      "ads.google.com",
      "search.google.com",
      "business.google.com",
      "notion.so",
      "notion.site",
      "linear.app",
      "atlassian.net",
      "trello.com",
      "asana.com",
      "monday.com",
      "clickup.com",
      "slack.com",
      "app.slack.com",
      "stripe.com",
      "dashboard.stripe.com",
      "quickbooks.intuit.com",
      "intuit.com",
      "xero.com",
      "waveapps.com",
      "hubspot.com",
      "salesforce.com",
      "airtable.com",
      "zapier.com",
      "make.com",
      "twilio.com",
      "figma.com",
      "canva.com",
      "zoom.us",
      "calendly.com",
      "docusign.com",
      "pandadoc.com",
      "mercury.com",
      "chase.com",
      "bankofamerica.com",
      "paypal.com",
      "squareup.com",
      "shopify.com",
      "admin.shopify.com",
      "mailchimp.com",
      "convertkit.com",
      "godaddy.com",
      "namecheap.com",
      "sba.gov",
      "usbank.com",
      "americanexpress.com",
      "altoira.com",
      "biltrewards.com",
      "prosper.com",
      "coinmarketcap.com",
      "justia.com",
      "cal.com",
      "irs.gov",
      "fidelity.com",
      "schwab.com",
      "vanguard.com",
      "gusto.com",
      "adp.com",
      "creditkarma.com",
      "intercom.help",
      "mycloud.com",
    ],
    keywords: [
      "invoice",
      "crm",
      "billing",
      "payroll",
      "dashboard",
      "analytics",
      "google ads",
      "spreadsheet",
      "insurance",
      "tax",
      "bank",
      "loan",
      "utility",
    ],
  },
  {
    category: "Real Estate & Property",
    domains: [
      "zillow.com",
      "realtor.com",
      "redfin.com",
      "loopnet.com",
      "crexi.com",
      "trulia.com",
      "movoto.com",
      "landsearch.com",
      "homefront.com",
      "agentsrealty.com",
      "apartments.com",
      "airbnb.com",
      "vrbo.com",
      "thumbtack.com",
      "angi.com",
    ],
    keywords: ["real estate", "property", "for sale", "commercial lease", "storage container", "mortgage"],
  },
  {
    category: "Vehicles & Equipment",
    domains: [
      "cargurus.com",
      "autotrader.com",
      "cars.com",
      "edmunds.com",
      "kbb.com",
      "bringatrailer.com",
      "hemmings.com",
      "carfax.com",
      "rockauto.com",
      "autozone.com",
      "oreillyauto.com",
      "advanceautoparts.com",
      "tirerack.com",
      "discounttire.com",
      "tractorhouse.com",
      "machinerytrader.com",
      "ironplanet.com",
      "rbauction.com",
      "harborfreight.com",
      "northerntool.com",
      "grainger.com",
      "uline.com",
    ],
    keywords: ["trailer", "forklift", "excavator", "skid steer", "auto parts", "vin check", "used truck", "car for sale"],
  },
  {
    category: "3D Printing & Maker",
    domains: [
      "xtool.com",
      "bambulab.com",
      "printables.com",
      "thingiverse.com",
      "makerworld.com",
      "prusa3d.com",
      "creality.com",
      "mcmaster.com",
      "adafruit.com",
      "sparkfun.com",
      "digikey.com",
      "mouser.com",
    ],
    keywords: ["3d print", "laser engrav", "filament", "cnc", "stl file"],
  },
  {
    category: "Shopping",
    domains: [
      "amazon.com",
      "amzn.to",
      "ebay.com",
      "etsy.com",
      "target.com",
      "walmart.com",
      "bestbuy.com",
      "bhphotovideo.com",
      "adorama.com",
      "newegg.com",
      "costco.com",
      "homedepot.com",
      "lowes.com",
      "ikea.com",
      "wayfair.com",
      "aliexpress.com",
      "mercari.com",
      "poshmark.com",
      "stockx.com",
      "craigslist.org",
      "microcenter.com",
      "zappos.com",
      "nordstrom.com",
      "nike.com",
      "thrivemarket.com",
    ],
    keywords: [
      "add to cart",
      "checkout",
      "order tracking",
      "buy online",
      "free shipping",
    ],
  },
  {
    category: "Social",
    domains: [
      "x.com",
      "twitter.com",
      "reddit.com",
      "old.reddit.com",
      "instagram.com",
      "facebook.com",
      "fb.com",
      "threads.net",
      "bsky.app",
      "linkedin.com",
      "discord.com",
      "discordapp.com",
      "mastodon.social",
      "pinterest.com",
      "snapchat.com",
      "web.whatsapp.com",
      "web.telegram.org",
      "t.me",
      "tumblr.com",
      "quora.com",
    ],
    keywords: [],
  },
  {
    category: "Docs & Reading",
    domains: [
      "docs.google.com",
      "wikipedia.org",
      "en.wikipedia.org",
      "wikihow.com",
      "medium.com",
      "substack.com",
      "readthedocs.io",
      "readthedocs.org",
      "news.ycombinator.com",
      "theverge.com",
      "arstechnica.com",
      "techcrunch.com",
      "wired.com",
      "nytimes.com",
      "wsj.com",
      "washingtonpost.com",
      "theguardian.com",
      "bbc.com",
      "bbc.co.uk",
      "reuters.com",
      "apnews.com",
      "bloomberg.com",
      "ft.com",
      "economist.com",
      "archive.org",
      "goodreads.com",
      "getpocket.com",
      "instapaper.com",
      "dev.to",
      "hashnode.com",
      "smashingmagazine.com",
    ],
    keywords: [
      "documentation",
      "manual",
      "handbook",
      "guide",
      "whitepaper",
      "tutorial",
      "wiki",
    ],
  },
];

/**
 * Safely parse a URL string. Returns null for malformed URLs.
 */
export function safeParseUrl(rawUrl) {
  if (!rawUrl || typeof rawUrl !== "string") return null;
  try {
    return new URL(rawUrl);
  } catch {
    return null;
  }
}

/**
 * Unwrap suspended/parked tab URLs from Tab Suspender / The Marvelous Suspender
 * (e.g. chrome-extension://<id>/park.html?url=https://... or suspended.html#...uri=https://...).
 * Returns { url, title } with the real underlying http(s) URL when present.
 */
export function unwrapTabUrl(rawUrl) {
  if (!rawUrl || typeof rawUrl !== "string") return "";
  const parsed = safeParseUrl(rawUrl);
  if (!parsed) return rawUrl;

  if (
    parsed.protocol === "chrome-extension:" &&
    /\/(park|suspended|suspend|discard)\.html$/i.test(parsed.pathname)
  ) {
    // Check query params: ?url=... or ?uri=...
    const qUrl = parsed.searchParams.get("url") || parsed.searchParams.get("uri");
    if (qUrl && /^https?:\/\//i.test(qUrl)) return qUrl;

    // Check hash params: #ttl=...&uri=https://...
    const hashStr = (parsed.hash || "").replace(/^#/, "");
    if (hashStr) {
      const hashParams = new URLSearchParams(hashStr);
      const hUrl = hashParams.get("url") || hashParams.get("uri");
      if (hUrl && /^https?:\/\//i.test(hUrl)) return hUrl;
    }
  }

  return rawUrl;
}

/**
 * Unwrap a Chrome tab object so parked/suspended tabs expose their real http(s) URL and title.
 */
const GENERIC_SUSPENDED_TITLES = new Set([
  "tab suspender",
  "the great suspender",
  "great suspender",
  "suspended",
  "suspended tab",
  "parked",
  "parked tab",
  "tab parked",
  "discarded",
  "discarded tab",
  "auto tab discard",
  "untitled",
  "new tab",
]);

/**
 * Strip common Tab Suspender prefixes/suffixes (e.g. "💤 ", "[Suspended] ", "Tab Suspender - ").
 * Returns empty string if the remaining title is a generic placeholder.
 */
export function cleanSuspendedTitle(rawTitle) {
  if (!rawTitle || typeof rawTitle !== "string") return "";
  let t = rawTitle.trim();
  // Strip repeated leading suspender emojis / symbols / bracketed labels
  t = t.replace(/^(?:[\u{1F4A4}\u{1F634}\u{23F8}\u{1F319}\u{26A1}\u{23F3}\uFE0F\u200D]+\s*)+/gu, "");
  t = t.replace(/^(?:\[(?:suspended|parked|discarded|sleeping)\]\s*|\((?:suspended|parked|discarded|sleeping)\)\s*)/i, "");
  t = t.replace(/^(?:tab suspender|the great suspender|auto tab discard|suspended|parked)\s*[-–—:|]\s*/i, "");
  t = t.replace(/\s*(?:\[(?:suspended|parked|discarded|sleeping)\]|\((?:suspended|parked|discarded|sleeping)\)|[-–—|]\s*(?:tab suspender|suspended|parked))$/i, "");
  t = t.trim();
  if (!t) return "";
  if (GENERIC_SUSPENDED_TITLES.has(t.toLowerCase())) return "";
  if (/^chrome-extension:\/\//i.test(t)) return "";
  return t;
}

export function isGenericSuspendedTitle(rawTitle) {
  return !cleanSuspendedTitle(rawTitle);
}

export function unwrapTab(tab, originalTitlesMap = null) {
  if (!tab) return tab;
  const realUrl = unwrapTabUrl(tab.url);
  const wasParked = realUrl !== tab.url;
  const normUrl = realUrl ? normalizeUrlForDedup(realUrl) : "";
  const cachedOriginal =
    originalTitlesMap && normUrl && originalTitlesMap[normUrl]
      ? cleanSuspendedTitle(originalTitlesMap[normUrl])
      : "";

  // Extract embedded original title from Tab Suspender park/suspended URL params if present
  let paramTitle = "";
  if (wasParked) {
    const parsed = safeParseUrl(tab.url);
    if (parsed) {
      const qTitle = parsed.searchParams.get("title") || parsed.searchParams.get("ttl");
      if (qTitle && qTitle.trim()) {
        paramTitle = cleanSuspendedTitle(qTitle);
      } else {
        const hashParams = new URLSearchParams((parsed.hash || "").replace(/^#/, ""));
        const hTitle = hashParams.get("ttl") || hashParams.get("title");
        if (hTitle && hTitle.trim()) paramTitle = cleanSuspendedTitle(hTitle);
      }
    }
  }

  const cleanedTabTitle = cleanSuspendedTitle(tab.title || "");
  const isJustRawUrl =
    cleanedTabTitle &&
    (cleanedTabTitle === realUrl ||
      cleanedTabTitle === realUrl.replace(/^https?:\/\//i, "") ||
      cleanedTabTitle === tab.url);

  let realTitle = cleanedTabTitle;
  if (wasParked) {
    // Prefer cached original title -> suspender URL title param -> cleaned tab title -> URL
    realTitle = cachedOriginal || paramTitle || (!isJustRawUrl ? cleanedTabTitle : "") || realUrl;
  } else if (!cleanedTabTitle || isJustRawUrl || cleanedTabTitle !== (tab.title || "").trim()) {
    // Also restore original title when a suspender renamed/prefixed a discarded tab in place
    realTitle = cachedOriginal || cleanedTabTitle || tab.title || realUrl;
  }

  if (!wasParked && realTitle === tab.title) return tab;

  return {
    ...tab,
    url: realUrl,
    title: realTitle || realUrl,
    _originalUrl: wasParked ? tab.url : tab._originalUrl,
    _suspended: wasParked || cleanedTabTitle !== (tab.title || "").trim(),
  };
}

/**
 * Check if a URL is archivable (http/https only, excludes Chrome internal pages,
 * while unwrapping Tab Suspender parked URLs to their real http/https URL).
 */
export function isArchivableUrl(rawUrl) {
  const effective = unwrapTabUrl(rawUrl);
  const parsed = safeParseUrl(effective);
  if (!parsed) return false;
  if (INTERNAL_PROTOCOLS.includes(parsed.protocol)) return false;
  return parsed.protocol === "http:" || parsed.protocol === "https:";
}

/**
 * Normalize a URL for deduplication:
 * - Lowercase scheme & hostname
 * - Strip default ports (:80, :443)
 * - Remove common tracking query params (utm_*, fbclid, gclid, etc.)
 * - Sort remaining query params for deterministic comparison
 * - Strip trailing slash on non-root paths
 */
export function normalizeUrlForDedup(rawUrl) {
  const effective = unwrapTabUrl(rawUrl);
  const parsed = safeParseUrl(effective);
  if (!parsed) return (effective || "").trim().toLowerCase();

  const protocol = parsed.protocol.toLowerCase();
  const hostname = parsed.hostname.toLowerCase().replace(/^www\./, "");
  let port = parsed.port;
  if ((protocol === "http:" && port === "80") || (protocol === "https:" && port === "443")) {
    port = "";
  }

  let pathname = parsed.pathname || "/";
  if (pathname.length > 1 && pathname.endsWith("/")) {
    pathname = pathname.slice(0, -1);
  }

  const keptParams = [];
  for (const [key, value] of parsed.searchParams.entries()) {
    const lowerKey = key.toLowerCase();
    if (lowerKey.startsWith("utm_") || TRACKING_PARAMS.has(lowerKey)) {
      continue;
    }
    keptParams.push([key, value]);
  }
  keptParams.sort((a, b) => a[0].localeCompare(b[0]) || a[1].localeCompare(b[1]));

  const query = keptParams.length
    ? `?${new URLSearchParams(keptParams).toString()}`
    : "";

  const hash = parsed.hash && parsed.hash !== "#" ? parsed.hash : "";
  const hostPart = port ? `${hostname}:${port}` : hostname;
  return `${protocol}//${hostPart}${pathname}${query}${hash}`;
}

/**
 * Match a hostname against a domain rule (exact match, subdomain match, or wildcard *.example.com).
 */
export function hostnameMatches(hostname, rulePattern) {
  if (!hostname || !rulePattern) return false;
  const host = hostname.toLowerCase().replace(/^www\./, "");
  const pattern = rulePattern
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, "")
    .replace(/\/.*$/, "")
    .replace(/^\*\./, "")
    .replace(/^www\./, "");

  if (!pattern) return false;
  return host === pattern || host.endsWith(`.${pattern}`);
}

/**
 * Normalize and validate protected domains list (never auto-archived).
 */
export function sanitizeProtectedDomains(domains) {
  if (!Array.isArray(domains)) return [];
  const seen = new Set();
  const out = [];
  for (const item of domains) {
    const cleaned = String(item || "")
      .trim()
      .toLowerCase()
      .replace(/^https?:\/\//, "")
      .replace(/\/.*$/, "")
      .replace(/^\*\./, "")
      .replace(/^www\./, "");
    if (!cleaned || seen.has(cleaned)) continue;
    seen.add(cleaned);
    out.push(cleaned);
  }
  return out;
}

/**
 * Check if a URL belongs to any user-protected (never auto-archive) domain.
 */
export function isUrlProtected(rawUrl, protectedDomains = []) {
  const parsed = safeParseUrl(unwrapTabUrl(rawUrl));
  if (!parsed || !Array.isArray(protectedDomains) || protectedDomains.length === 0) {
    return false;
  }
  return protectedDomains.some((domain) => hostnameMatches(parsed.hostname, domain));
}

/**
 * Normalize and validate custom rules.
 * Each rule: { pattern: string, category: string }
 */
export function sanitizeCustomRules(rules) {
  if (!Array.isArray(rules)) return [];
  const cleaned = [];
  for (const rule of rules) {
    if (!rule || typeof rule !== "object") continue;
    const pattern = String(rule.pattern || "").trim();
    const category = String(rule.category || "").trim();
    if (!pattern || !category) continue;
    cleaned.push({ pattern, category });
  }
  return cleaned;
}

/**
 * Match a tab against a single custom rule.
 * - If pattern contains a slash (e.g. "docs.google.com/spreadsheets"), matches host+path.
 * - If pattern contains a dot (e.g. "ableton.com"), matches hostname/subdomain.
 * - Otherwise matches as a case-insensitive substring against URL + title.
 */
function matchesCustomRule(parsedUrl, rawUrl, title, pattern) {
  const trimmed = pattern.trim().toLowerCase();
  if (!trimmed) return false;

  if (trimmed.includes("/")) {
    const normalizedPattern = trimmed
      .replace(/^https?:\/\//, "")
      .replace(/^www\./, "");
    const hostPath = `${parsedUrl.hostname.toLowerCase().replace(/^www\./, "")}${parsedUrl.pathname.toLowerCase()}`;
    return hostPath.includes(normalizedPattern);
  }

  if (trimmed.includes(".")) {
    return hostnameMatches(parsedUrl.hostname, trimmed);
  }

  const haystack = `${rawUrl} ${title}`.toLowerCase();
  return haystack.includes(trimmed);
}

/**
 * Categorize a tab ({ url, title }) into one of the standard categories or a custom folder.
 * Priority:
 *   1. User custom rules (in order)
 *   2. Built-in domain rules
 *   3. Built-in keyword rules (matched on URL + title)
 *   4. "Other"
 */
export function categorizeTab(tab, customRules = []) {
  const unwrapped = unwrapTab(tab);
  const url = unwrapped?.url || "";
  const title = unwrapped?.title || "";
  const parsed = safeParseUrl(url);
  if (!parsed) return "Other";

  // 1. User-defined custom rules take highest priority
  const rules = sanitizeCustomRules(customRules);
  for (const rule of rules) {
    if (matchesCustomRule(parsed, url, title, rule.pattern)) {
      return rule.category;
    }
  }

  // Special-case Google Docs spreadsheets -> Business & Ops, Google Search -> Google Searches
  const hostNoWww = parsed.hostname.toLowerCase().replace(/^www\./, "");
  if (hostNoWww === "docs.google.com" && parsed.pathname.startsWith("/spreadsheets")) {
    return "Business & Ops";
  }
  if (hostNoWww === "google.com" && parsed.pathname.startsWith("/search")) {
    return "Google Searches";
  }

  // 2. Built-in domain matching
  for (const group of BUILTIN_CATEGORY_RULES) {
    for (const domain of group.domains) {
      if (hostnameMatches(parsed.hostname, domain)) {
        return group.category;
      }
    }
  }

  // 3. Built-in keyword matching (word-boundary aware for short tokens)
  const haystack = `${parsed.hostname} ${parsed.pathname} ${title}`.toLowerCase();
  for (const group of BUILTIN_CATEGORY_RULES) {
    for (const kw of group.keywords) {
      if (kw.length <= 4) {
        const re = new RegExp(`(^|[^a-z0-9])${escapeRegExp(kw)}([^a-z0-9]|$)`, "i");
        if (re.test(haystack)) return group.category;
      } else if (haystack.includes(kw)) {
        return group.category;
      }
    }
  }

  return "Other";
}

function escapeRegExp(str) {
  return str.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * Resolve the effective last-accessed timestamp (ms since epoch) for a tab.
 * Uses tab.lastAccessed when valid, falling back to stored tabId/URL timestamps.
 */
export function resolveLastAccessed(tab, tabTimestamps = {}, urlTimestamps = {}, now = Date.now()) {
  if (typeof tab?.lastAccessed === "number" && Number.isFinite(tab.lastAccessed) && tab.lastAccessed > 0) {
    return tab.lastAccessed;
  }

  const byId = tab?.id !== undefined ? tabTimestamps[String(tab.id)] : undefined;
  if (typeof byId === "number" && Number.isFinite(byId) && byId > 0) {
    return byId;
  }

  if (tab?.url) {
    const norm = normalizeUrlForDedup(tab.url);
    const byUrl = urlTimestamps[norm];
    if (typeof byUrl === "number" && Number.isFinite(byUrl) && byUrl > 0) {
      return byUrl;
    }
  }

  return now;
}

/**
 * Determine whether a single tab is eligible for stale auto-archiving.
 * Excludes: active, non-archivable URLs, protected domains, pinned (if skipPinned),
 * audible (if skipAudible), or idle < thresholdDays.
 */
export function isTabStale(
  tab,
  {
    thresholdDays = 3,
    now = Date.now(),
    tabTimestamps = {},
    urlTimestamps = {},
    skipPinned = true,
    skipAudible = true,
    protectedDomains = [],
  } = {}
) {
  if (!tab) return false;
  if (tab.active) return false;
  if (skipPinned && tab.pinned) return false;
  if (skipAudible && tab.audible) return false;
  if (!isArchivableUrl(tab.url)) return false;
  if (isUrlProtected(tab.url, protectedDomains)) return false;

  const days = Number(thresholdDays);
  const effectiveDays = Number.isFinite(days) && days > 0 ? days : 3;
  const thresholdMs = effectiveDays * MS_PER_DAY;
  const lastAccessed = resolveLastAccessed(tab, tabTimestamps, urlTimestamps, now);
  return now - lastAccessed >= thresholdMs;
}

/**
 * Filter a list of tabs down to stale tabs eligible for archiving.
 */
export function filterStaleTabs(tabs, options = {}) {
  if (!Array.isArray(tabs)) return [];
  return tabs.filter((tab) => isTabStale(tab, options));
}

/**
 * Filter a list of tabs down to ALL current unsorted archivable tabs (regardless of age).
 * Excludes active tab, internal Chrome URLs, protected domains, and optionally pinned/audible tabs.
 */
export function filterArchivableTabs(
  tabs,
  {
    skipPinned = true,
    skipAudible = true,
    includeActive = false,
    protectedDomains = [],
    minAgeMs = 0,
    now = Date.now(),
    tabTimestamps = {},
    urlTimestamps = {},
  } = {}
) {
  if (!Array.isArray(tabs)) return [];
  return tabs.filter((tab) => {
    if (!tab) return false;
    if (!includeActive && tab.active) return false;
    if (skipPinned && tab.pinned) return false;
    if (skipAudible && tab.audible) return false;
    if (!isArchivableUrl(tab.url)) return false;
    if (isUrlProtected(tab.url, protectedDomains)) return false;
    if (minAgeMs > 0) {
      if (tab.active) return false;
      const lastAccessed = resolveLastAccessed(tab, tabTimestamps, urlTimestamps, now);
      if (now - lastAccessed < minAgeMs) return false;
    }
    return true;
  });
}

/**
 * Find duplicate open tabs on this device (keeping the active/pinned/most-recently-accessed copy).
 * Returns the duplicate tabs safe to close.
 */
export function findDuplicateOpenTabs(tabs, tabTimestamps = {}, urlTimestamps = {}, now = Date.now()) {
  if (!Array.isArray(tabs)) return [];
  const groups = new Map();

  for (const tab of tabs) {
    if (!isArchivableUrl(tab?.url)) continue;
    const norm = normalizeUrlForDedup(tab.url);
    if (!groups.has(norm)) groups.set(norm, []);
    groups.get(norm).push(tab);
  }

  const duplicates = [];
  for (const group of groups.values()) {
    if (group.length < 2) continue;
    // Sort best-to-keep first: active > pinned > audible > most recently accessed
    const sorted = [...group].sort((a, b) => {
      if (Boolean(a.active) !== Boolean(b.active)) return a.active ? -1 : 1;
      if (Boolean(a.pinned) !== Boolean(b.pinned)) return a.pinned ? -1 : 1;
      if (Boolean(a.audible) !== Boolean(b.audible)) return a.audible ? -1 : 1;
      const tsA = resolveLastAccessed(a, tabTimestamps, urlTimestamps, now);
      const tsB = resolveLastAccessed(b, tabTimestamps, urlTimestamps, now);
      return tsB - tsA;
    });

    for (const dup of sorted.slice(1)) {
      if (!dup.pinned && !dup.active) {
        duplicates.push(dup);
      }
    }
  }

  return duplicates;
}

/**
 * Deduplicate candidate tabs against an existing list of bookmark URLs (and within the candidate batch).
 * Returns { toCreate: Tab[], skippedDuplicates: Tab[] }.
 */
export function deduplicateTabsAgainstBookmarks(candidateTabs, existingBookmarkUrls = []) {
  const seen = new Set();
  for (const url of existingBookmarkUrls) {
    if (url) seen.add(normalizeUrlForDedup(url));
  }

  const toCreate = [];
  const skippedDuplicates = [];

  for (const tab of candidateTabs || []) {
    if (!tab?.url) continue;
    const norm = normalizeUrlForDedup(tab.url);
    if (seen.has(norm)) {
      skippedDuplicates.push(tab);
    } else {
      seen.add(norm);
      toCreate.push(tab);
    }
  }

  return { toCreate, skippedDuplicates };
}

/**
 * Format an idle duration (ms) into a concise human badge: "Now", "12m", "4h", "3d".
 */
export function formatIdleAge(idleMs) {
  if (!Number.isFinite(idleMs) || idleMs < 60_000) return "Now";
  const minutes = Math.floor(idleMs / 60_000);
  if (minutes < 60) return `${minutes}m`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h`;
  const days = Math.floor(hours / 24);
  return `${days}d`;
}

/**
 * Reorder an array of pinned tab URLs (or IDs) when moving sourceKey onto targetKey.
 * Returns a new array without mutating the input.
 */
export function reorderPinnedList(list, sourceKey, targetKey) {
  if (!Array.isArray(list)) return [];
  const next = [...list];
  const fromIdx = next.indexOf(sourceKey);
  const toIdx = next.indexOf(targetKey);
  if (fromIdx === -1 || toIdx === -1 || fromIdx === toIdx) return next;
  const [moved] = next.splice(fromIdx, 1);
  next.splice(toIdx, 0, moved);
  return next;
}

/**
 * Determine whether a dragend event should tear off the dragged tab/bookmark
 * into a new Chrome window (dragged outside the sidebar viewport without being
 * handled by an internal drop target).
 */
export function shouldDetachTabToNewWindow({
  clientX,
  clientY,
  viewportWidth,
  viewportHeight,
  dropEffect = "none",
  handledInside = false,
  margin = 12,
} = {}) {
  if (handledInside) return false;
  if (dropEffect && dropEffect !== "none") return false;
  if (!Number.isFinite(clientX) || !Number.isFinite(clientY)) return false;
  if (!Number.isFinite(viewportWidth) || !Number.isFinite(viewportHeight)) return false;
  if (viewportWidth <= 0 || viewportHeight <= 0) return false;
  return (
    clientX <= -margin ||
    clientX >= viewportWidth + margin ||
    clientY <= -margin ||
    clientY >= viewportHeight + margin
  );
}

/**
 * Resolve which business Space a bookmark folder belongs to.
 * Checks user overrides first, then DEFAULT_SPACES lists, then smart keyword match.
 */
export function resolveFolderSpaceId(folderTitle, spaceFolderMap = {}) {
  const name = String(folderTitle || "").trim();
  if (!name) return "personal";
  if (spaceFolderMap && spaceFolderMap[name]) {
    return spaceFolderMap[name];
  }
  const lower = name.toLowerCase();
  for (const space of DEFAULT_SPACES) {
    if (space.id === "all") continue;
    if ((space.folders || []).some((f) => f.toLowerCase() === lower)) {
      return space.id;
    }
  }
  if (/dev|code|github|tool|ai|research|cloud|api/.test(lower)) return "dev";
  if (/music|audio|ableton|daw|design|creative|video|media|figma/.test(lower)) return "creative";
  if (/work|docs|business|finance|account|office|mail|calendar/.test(lower)) return "work";
  return "personal";
}

export function folderMatchesSpace(folderTitle, activeSpaceId, spaceFolderMap = {}) {
  if (!activeSpaceId || activeSpaceId === "all") return true;
  return resolveFolderSpaceId(folderTitle, spaceFolderMap) === activeSpaceId;
}

/**
 * Resolve display name for a workspace honoring user custom renames.
 */
export function getSpaceDisplayName(space, spaceNames = {}) {
  if (!space) return "";
  const custom = spaceNames && typeof spaceNames[space.id] === "string" ? spaceNames[space.id].trim() : "";
  return custom || space.name;
}

/**
 * Return all workspace IDs ordered by settings.spaceOrder (falling back to DEFAULT_SPACES order).
 */
export function getOrderedSpaceIds(settings = {}) {
  const order = Array.isArray(settings?.spaceOrder) ? settings.spaceOrder : [];
  const orderIndex = new Map();
  order.forEach((id, idx) => {
    if (typeof id === "string" && !orderIndex.has(id)) {
      orderIndex.set(id, idx);
    }
  });
  const defaultIndex = new Map(DEFAULT_SPACES.map((s, idx) => [s.id, idx]));
  return DEFAULT_SPACES.map((s) => s.id).sort((a, b) => {
    const ia = orderIndex.has(a) ? orderIndex.get(a) : 1000 + (defaultIndex.get(a) ?? 0);
    const ib = orderIndex.has(b) ? orderIndex.get(b) : 1000 + (defaultIndex.get(b) ?? 0);
    return ia - ib;
  });
}

/**
 * Reorder workspace IDs when dragging sourceSpaceId onto targetSpaceId.
 */
export function reorderSpaceList(settings = {}, sourceSpaceId, targetSpaceId) {
  const full = getOrderedSpaceIds(settings);
  return reorderPinnedList(full, sourceSpaceId, targetSpaceId);
}

/**
 * Return visible workspaces (excluding hiddenSpaces, never hiding "all") sorted by spaceOrder with displayName attached.
 */
export function getVisibleSpaces(settings = {}) {
  const hidden = new Set(Array.isArray(settings?.hiddenSpaces) ? settings.hiddenSpaces : []);
  const names = settings?.spaceNames || {};
  const orderedIds = getOrderedSpaceIds(settings);
  const rank = new Map(orderedIds.map((id, idx) => [id, idx]));
  return DEFAULT_SPACES.filter((s) => s.id === "all" || !hidden.has(s.id))
    .sort((a, b) => (rank.get(a.id) ?? 999) - (rank.get(b.id) ?? 999))
    .map((s) => ({
      ...s,
      displayName: getSpaceDisplayName(s, names),
    }));
}

/**
 * Build a compact, low-token prompt for Gemini Flash-Lite to categorize ONLY
 * ambiguous ("Other") tabs using general folder guidelines + existing folders.
 */
export function buildAiCategorizationPrompt(tabs, existingFolders = []) {
  const folderList = existingFolders.length
    ? existingFolders.join(", ")
    : CATEGORIES.join(", ");

  const itemsText = tabs
    .map((t, i) => {
      const key = String(t.id ?? i);
      const title = String(t.title || "").slice(0, 90).replace(/\s+/g, " ");
      const url = String(t.url || "").slice(0, 140);
      return `${key} | ${title} | ${url}`;
    })
    .join("\n");

  return [
    "You are organizing Chrome browser tabs into synced bookmark folders.",
    "",
    "Folder guidelines:",
    AI_CONTEXT_SUMMARY,
    "",
    `Existing folders (REUSE exact names whenever a tab fits): ${folderList}`,
    "",
    "Rules:",
    "- Prefer an existing folder name when it fits.",
    "- For topics not matching an existing folder, use a short 1-3 word folder name (e.g. 'Personal', 'Travel', 'Health', 'Work & Docs', 'Shopping') or 'Other'.",
    "- Return ONLY valid JSON with shape: {\"assignments\":{\"<id>\":\"<Folder Name>\"}}",
    "",
    "Tabs (id | title | url):",
    itemsText,
  ].join("\n");
}

/**
 * Safely parse the JSON assignments returned by Gemini Flash-Lite.
 * Strips markdown code fences if present and sanitizes folder names.
 */
export function parseAiCategoryAssignments(rawText) {
  if (!rawText || typeof rawText !== "string") return {};
  const cleaned = rawText
    .trim()
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/i, "")
    .trim();

  let parsed = null;
  try {
    parsed = JSON.parse(cleaned);
  } catch {
    const start = cleaned.indexOf("{");
    const end = cleaned.lastIndexOf("}");
    if (start !== -1 && end > start) {
      try {
        parsed = JSON.parse(cleaned.slice(start, end + 1));
      } catch {
        return {};
      }
    }
  }

  const map = parsed?.assignments && typeof parsed.assignments === "object"
    ? parsed.assignments
    : parsed && typeof parsed === "object"
      ? parsed
      : {};

  const out = {};
  for (const [k, v] of Object.entries(map)) {
    if (typeof v !== "string") continue;
    const folder = v.trim().replace(/[/\\]+/g, " - ").slice(0, 48);
    if (folder) out[String(k)] = folder;
  }
  return out;
}

const VALID_CHROME_GROUP_COLORS = new Set([
  "grey",
  "blue",
  "red",
  "yellow",
  "green",
  "pink",
  "purple",
  "cyan",
  "orange",
]);

const SPACE_TAB_GROUP_COLORS = {
  work: "blue",
  dev: "cyan",
  creative: "pink",
  personal: "green",
};

function resolveChromeGroupColor(spaceId) {
  const mapped = SPACE_TAB_GROUP_COLORS[spaceId] || "grey";
  return VALID_CHROME_GROUP_COLORS.has(mapped) ? mapped : "grey";
}

/**
 * Plan Chrome top-bar Tab Groups for a window ("space" mode or "stash" mode).
 * Ignores pinned tabs, tabs without valid numeric IDs, and non-http(s) tabs
 * (unwrapping suspended/parked tab URLs via unwrapTabUrl / isArchivableUrl).
 */
export function planTopBarTabGroups({
  tabs = [],
  activeTabId = null,
  mode = "space",
  spaces = DEFAULT_SPACES,
  settings = DEFAULT_SETTINGS,
} = {}) {
  const eligible = (Array.isArray(tabs) ? tabs : []).filter((t) => {
    if (!t || typeof t.id !== "number") return false;
    if (t.pinned) return false;
    const rawUrl = t.url || t.pendingUrl || "";
    const effectiveUrl = unwrapTabUrl(rawUrl);
    return isArchivableUrl(effectiveUrl);
  });

  if (mode === "stash") {
    const stashIds = eligible
      .filter((t) => t.id !== activeTabId)
      .map((t) => t.id);
    if (stashIds.length === 0) {
      return { groups: [], totalGroupedTabs: 0, collapsedGroups: 0 };
    }
    return {
      groups: [
        {
          key: "stash",
          title: "Tabs",
          color: "grey",
          tabIds: stashIds,
          collapsed: true,
        },
      ],
      totalGroupedTabs: stashIds.length,
      collapsedGroups: 1,
    };
  }

  const spaceList = Array.isArray(spaces) ? spaces : DEFAULT_SPACES;
  const spaceById = new Map();
  for (const sp of spaceList) {
    if (sp && sp.id && sp.id !== "all") {
      spaceById.set(sp.id, sp);
    }
  }

  const customRules = settings?.customRules || [];
  const spaceFolderMap = settings?.spaceFolderMap || {};
  const spaceNames = settings?.spaceNames || {};
  const buckets = new Map();

  for (const tab of eligible) {
    const effectiveUrl = unwrapTabUrl(tab.url || tab.pendingUrl || "");
    const category = categorizeTab({ ...tab, url: effectiveUrl }, customRules);
    const resolvedSpaceId = resolveFolderSpaceId(category, spaceFolderMap);
    const space =
      resolvedSpaceId && resolvedSpaceId !== "all" ? spaceById.get(resolvedSpaceId) : null;

    const key = space ? space.id : "other";
    if (!buckets.has(key)) {
      buckets.set(key, {
        key,
        title: space ? getSpaceDisplayName(space, spaceNames) : "Other",
        color: space ? resolveChromeGroupColor(space.id) : "grey",
        tabIds: [],
      });
    }
    buckets.get(key).tabIds.push(tab.id);
  }

  const orderedKeys = [
    ...spaceList.filter((sp) => sp?.id && sp.id !== "all").map((sp) => sp.id),
    "other",
  ];
  const groups = [];
  for (const key of orderedKeys) {
    const bucket = buckets.get(key);
    if (!bucket || bucket.tabIds.length === 0) continue;
    groups.push({
      ...bucket,
      collapsed: !bucket.tabIds.includes(activeTabId),
    });
  }

  const totalGroupedTabs = groups.reduce((sum, g) => sum + g.tabIds.length, 0);
  const collapsedGroups = groups.filter((g) => g.collapsed).length;
  return { groups, totalGroupedTabs, collapsedGroups };
}

export { CATEGORIES };
