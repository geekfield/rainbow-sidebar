export const ALARM_NAME = "rainbow-sidebar-sweep";
export const ALARM_PERIOD_MINUTES = 30;
export const MS_PER_DAY = 24 * 60 * 60 * 1000;

export const ARC_IMPORT_ROOT_NAME = "Arc Organized";
export const PINNED_BOOKMARK_FOLDER_NAME = "★ Pinned Favorites";
export const TODO_BOOKMARK_FOLDER_NAME = "✓ To-Do";

export const STORAGE_KEYS = {
  SETTINGS: "rainbowSidebarSettings",
  LOCAL_SECRETS: "rainbowSidebarLocalSecrets",
  TAB_TIMESTAMPS: "tabLastAccessedMap",
  URL_TIMESTAMPS: "urlLastAccessedMap",
  URL_VISIT_COUNTS: "urlVisitCountsMap",
  URL_ORIGINAL_TITLES: "urlOriginalTitlesMap",
  LAST_RUN: "lastSweepSummary",
  LAST_UNDO: "lastSweepUndo",
};

export const CATEGORIES = [
  "Dev & Code",
  "AI & Research",
  "Work & Docs",
  "Design & Creative",
  "Finance & Business",
  "Video & Media",
  "Music & Audio",
  "Shopping",
  "Social",
  "Other",
];

export const CATEGORY_COLORS = {
  "Dev & Code": "#38bdf8",
  "Dev & Tools": "#38bdf8",
  "AI & Research": "#34d399",
  "Work & Docs": "#60a5fa",
  "Docs & Reading": "#60a5fa",
  "Design & Creative": "#e879f9",
  "Finance & Business": "#fbbf24",
  "Business & Ops": "#fbbf24",
  "Business & Finance": "#fbbf24",
  "Music & Audio": "#c084fc",
  "Video & Media": "#f87171",
  "Movies, TV & Video": "#f87171",
  "Shopping": "#fb923c",
  "Social": "#f472b6",
  "Personal": "#ec4899",
  "Other": "#94a3b8",
};

export const AI_CONTEXT_SUMMARY = [
  "Organize tabs into clean, high-signal folders:",
  "- Dev & Code (GitHub, docs, cloud consoles, localhost, IDEs)",
  "- AI & Research (LLMs, papers, tutorials, search)",
  "- Work & Docs (email, calendar, docs, spreadsheets, project management)",
  "- Design & Creative (Figma, Canva, photography, inspiration)",
  "- Finance & Business (banking, accounting, invoices, analytics)",
  "- Video & Media (YouTube, streaming, podcasts)",
  "- Music & Audio (Spotify, SoundCloud, DAWs, audio gear)",
  "- Shopping (retail, orders, product pages)",
  "- Social (Reddit, X, LinkedIn, Discord, Slack)",
].join("\n");

export const FONT_SIZE_BOUNDS = {
  MIN: 11,
  MAX: 24,
  DEFAULT: 13,
};

export const SWEEP_INTERVAL_OPTIONS = [15, 30, 60, 120];
export const PROMOTE_DELAY_PRESETS = [-1, 0, 15, 30, 60, 300, 900];
export const DENSITY_OPTIONS = ["slim", "compact", "comfortable"];
export const GLOW_MODES = ["subtle", "vibrant", "off"];
export const THEME_MODES = ["auto", "dark", "light", "psychedelic", "midnight", "sunset"];
export const SIDEBAR_LAYOUTS = ["rail", "classic"];
export const TOP_BAR_GROUP_MODES = ["space", "stash"];

export const THEME_META = {
  auto: { label: "Auto", icon: "◐", swatch: "linear-gradient(135deg,#1c1e22 50%,#f5f4f0 50%)" },
  dark: { label: "Dark", icon: "☾", swatch: "#1c1e22" },
  light: { label: "Light", icon: "☀", swatch: "#f5f4f0" },
  psychedelic: {
    label: "Psychedelic",
    icon: "✦",
    swatch: "conic-gradient(#ff3cac,#c084fc,#38bdf8,#2dd4bf,#fbbf24,#ff3cac)",
  },
  midnight: {
    label: "Midnight Ocean",
    icon: "◈",
    swatch: "linear-gradient(135deg,#060c18,#0ea5e9,#2dd4bf)",
  },
  sunset: {
    label: "Sunset Studio",
    icon: "☀",
    swatch: "linear-gradient(135deg,#130b0f,#fb923c,#f472b6)",
  },
};

export const DEFAULT_SPACES = [
  {
    id: "all",
    name: "All",
    icon: "✦",
    accent: "#c084fc",
    folders: [],
    pins: [],
  },
  {
    id: "work",
    name: "Work",
    icon: "💼",
    accent: "#3b82f6",
    folders: ["Work & Docs", "Docs & Reading", "Finance & Business", "Business & Ops"],
    pins: [
      { title: "Gmail", url: "https://mail.google.com" },
      { title: "Calendar", url: "https://calendar.google.com" },
    ],
  },
  {
    id: "dev",
    name: "Dev",
    icon: "⚡",
    accent: "#38bdf8",
    folders: ["Dev & Code", "Dev & Tools", "AI & Research"],
    pins: [
      { title: "GitHub", url: "https://github.com" },
    ],
  },
  {
    id: "creative",
    name: "Creative",
    icon: "🎨",
    accent: "#e879f9",
    folders: ["Design & Creative", "Music & Audio", "Video & Media"],
    pins: [],
  },
  {
    id: "personal",
    name: "Personal",
    icon: "✨",
    accent: "#ec4899",
    folders: ["Personal", "Shopping", "Social", "Other"],
    pins: [],
  },
];

export const DEFAULT_SETTINGS = {
  idleDays: 3,
  sweepIntervalMinutes: ALARM_PERIOD_MINUTES,
  autoClose: false,
  skipPinned: true,
  skipAudible: true,
  focusExistingTab: true,
  tabPromoteDelaySeconds: 15,
  rootFolderName: "Rainbow Sidebar",
  sidebarFontSize: FONT_SIZE_BOUNDS.DEFAULT,
  density: "slim",
  glowMode: "subtle",
  themeMode: "auto",
  sidebarLayout: "rail",
  railSpacesExpanded: true,
  topBarGroupMode: "space",
  autoCollapseTopBarGroups: false,
  customLaunchpadApps: [],
  protectedDomains: [],
  customRules: [],
  pinnedTabOrder: [],
  displayName: "",
  weatherCity: "",
  geminiModel: "gemini-flash-lite-latest",
  aiCategorizeEnabled: true,
  aiCategorizeModel: "gemini-flash-lite-latest",
  calendarPanelOpen: false,
  calendarWindowHours: 12,
  calendarHeightPx: 0,
  activeSpaceId: "all",
  spaceOrder: [],
  hiddenSpaces: [],
  spaceNames: {},
  spaceFolderMap: {},
  spacePins: {},
  spaceDashboards: {},
};
