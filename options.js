import { CATEGORIES, DEFAULT_SETTINGS, DEFAULT_SPACES, PROMOTE_DELAY_PRESETS } from "./lib/constants.js";
import {
  categorizeTab,
  isUrlProtected,
  sanitizeProtectedDomains,
} from "./lib/categorizer.js";
import {
  getLocalSecrets,
  getSettings,
  normalizeSettings,
  saveLocalSecrets,
  saveSettings,
} from "./lib/storage.js";

const els = {
  idleDays: document.getElementById("idle-days"),
  autoClose: document.getElementById("auto-close"),
  skipPinned: document.getElementById("skip-pinned"),
  skipAudible: document.getElementById("skip-audible"),
  focusExisting: document.getElementById("focus-existing"),
  aiCategorize: document.getElementById("ai-categorize"),
  autoCollapseTopBarGroups: document.getElementById("auto-collapse-top-bar-groups"),
  rootFolderName: document.getElementById("root-folder-name"),
  sidebarFontSize: document.getElementById("sidebar-font-size"),
  fontSizeReadout: document.getElementById("font-size-readout"),
  fontPreview: document.getElementById("font-preview"),
  promoteDelayCustomRow: document.getElementById("promote-delay-custom-row"),
  promoteDelayCustomVal: document.getElementById("promote-delay-custom-val"),
  promoteDelayCustomUnit: document.getElementById("promote-delay-custom-unit"),
  addProtectedForm: document.getElementById("add-protected-form"),
  protectedDomainInput: document.getElementById("protected-domain-input"),
  protectedList: document.getElementById("protected-list"),
  addRuleForm: document.getElementById("add-rule-form"),
  rulePattern: document.getElementById("rule-pattern"),
  ruleCategory: document.getElementById("rule-category"),
  categorySuggestions: document.getElementById("category-suggestions"),
  rulesList: document.getElementById("rules-list"),
  testUrl: document.getElementById("test-url"),
  testResult: document.getElementById("test-result"),
  saveBtn: document.getElementById("save-btn"),
  resetBtn: document.getElementById("reset-btn"),
  exportBtn: document.getElementById("export-btn"),
  importBtn: document.getElementById("import-btn"),
  importFile: document.getElementById("import-file"),
  geminiApiKey: document.getElementById("gemini-api-key"),
  geminiModel: document.getElementById("gemini-model"),
  displayName: document.getElementById("display-name"),
  weatherCity: document.getElementById("weather-city"),
  workspacesConfigList: document.getElementById("workspaces-config-list"),
  resetWorkspacesBtn: document.getElementById("reset-workspaces-btn"),
  googleClientId: document.getElementById("google-client-id"),
  googleRedirectUri: document.getElementById("google-redirect-uri"),
  copyRedirectBtn: document.getElementById("copy-redirect-btn"),
  calWindowHours: document.getElementById("cal-window-hours"),
  calConnectBtn: document.getElementById("cal-connect-btn"),
  calDisconnectBtn: document.getElementById("cal-disconnect-btn"),
  calStatusReadout: document.getElementById("cal-status-readout"),
  toast: document.getElementById("toast"),
};

let draft = {
  ...DEFAULT_SETTINGS,
  customRules: [],
  protectedDomains: [],
  hiddenSpaces: [],
  spaceNames: {},
  spaceDashboards: {},
};
let promoteCustomActive = false;

function readCustomPromoteSeconds() {
  const val = Math.max(1, Math.min(1440, Math.round(Number(els.promoteDelayCustomVal?.value) || 1)));
  const unit = Number(els.promoteDelayCustomUnit?.value) === 60 ? 60 : 1;
  return Math.min(86400, val * unit);
}

function syncPromoteCustomInputsFromSeconds(sec) {
  if (!els.promoteDelayCustomVal || !els.promoteDelayCustomUnit) return;
  if (sec >= 60 && sec % 60 === 0) {
    els.promoteDelayCustomVal.value = String(Math.max(1, Math.min(1440, Math.round(sec / 60))));
    els.promoteDelayCustomUnit.value = "60";
  } else {
    els.promoteDelayCustomVal.value = String(Math.max(1, Math.min(1440, Math.round(sec))));
    els.promoteDelayCustomUnit.value = "1";
  }
}

for (const cat of CATEGORIES) {
  const opt = document.createElement("option");
  opt.value = cat;
  els.categorySuggestions.appendChild(opt);
}

let toastTimer = null;
function showToast(msg, isError = false) {
  clearTimeout(toastTimer);
  els.toast.textContent = msg;
  els.toast.classList.toggle("error", isError);
  els.toast.classList.remove("hidden");
  toastTimer = setTimeout(() => els.toast.classList.add("hidden"), 4000);
}

function updatePresetHighlights() {
  const val = Number(els.idleDays.value);
  document.querySelectorAll(".preset-chip").forEach((btn) => {
    btn.classList.toggle("active", Number(btn.dataset.days) === val);
  });
}

const systemLightMedia = window.matchMedia("(prefers-color-scheme: light)");

function applyOptionsTheme(mode) {
  const effective =
    !mode || mode === "auto"
      ? systemLightMedia.matches
        ? "light"
        : "dark"
      : mode;
  document.documentElement.dataset.theme = effective;
}

function updateSegmentedControls() {
  document.querySelectorAll("#sweep-interval-group .seg-btn").forEach((btn) => {
    btn.classList.toggle("active", Number(btn.dataset.minutes) === draft.sweepIntervalMinutes);
  });
  document.querySelectorAll("#layout-group .seg-btn").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.layout === (draft.sidebarLayout || "rail"));
  });
  document.querySelectorAll("#density-group .seg-btn").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.density === draft.density);
  });
  const delaySec = draft.tabPromoteDelaySeconds ?? DEFAULT_SETTINGS.tabPromoteDelaySeconds;
  document.querySelectorAll("#promote-delay-group .seg-btn").forEach((btn) => {
    if (btn.dataset.delay === "custom") {
      btn.classList.toggle("active", promoteCustomActive);
    } else {
      btn.classList.toggle("active", !promoteCustomActive && Number(btn.dataset.delay) === delaySec);
    }
  });
  els.promoteDelayCustomRow?.classList.toggle("hidden", !promoteCustomActive);
  document.querySelectorAll("#theme-group .seg-btn").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.theme === (draft.themeMode || "auto"));
  });
  document.querySelectorAll("#glow-group .seg-btn").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.glow === draft.glowMode);
  });
  document.querySelectorAll("#top-bar-group-mode-group .seg-btn").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.topBarMode === (draft.topBarGroupMode || "space"));
  });
  document.documentElement.dataset.glow = draft.glowMode;
  applyOptionsTheme(draft.themeMode || "auto");
  els.fontPreview.dataset.density = draft.density;
}

function updateFontPreview(sizePx) {
  els.fontSizeReadout.textContent = `${sizePx}px`;
  els.fontPreview.style.fontSize = `${sizePx}px`;
}

function renderWorkspacesConfig() {
  if (!els.workspacesConfigList) return;
  els.workspacesConfigList.innerHTML = "";
  const hiddenSet = new Set(Array.isArray(draft.hiddenSpaces) ? draft.hiddenSpaces : []);
  const namesMap = draft.spaceNames || {};
  const dashboardsMap = draft.spaceDashboards || {};

  for (const space of DEFAULT_SPACES) {
    if (space.id === "all") continue;
    const isVisible = !hiddenSet.has(space.id);
    const customName = namesMap[space.id] || "";
    const dashUrl = dashboardsMap[space.id]?.url || "";

    const row = document.createElement("div");
    row.className = `workspace-config-row${isVisible ? "" : " ws-hidden"}`;

    const meta = document.createElement("div");
    meta.className = "ws-meta";

    const badge = document.createElement("span");
    badge.className = "ws-badge";
    badge.style.setProperty("--ws-accent", space.accent);
    badge.textContent = `${space.icon} ${space.name}`;

    const foldersHint = document.createElement("span");
    foldersHint.className = "ws-folders-hint";
    foldersHint.textContent = `Default folders: ${(space.folders || []).join(", ")}`;
    meta.append(badge, foldersHint);

    const inputs = document.createElement("div");
    inputs.className = "ws-inputs";

    const nameInput = document.createElement("input");
    nameInput.type = "text";
    nameInput.maxLength = 28;
    nameInput.placeholder = `Custom name (${space.name})`;
    nameInput.value = customName;
    nameInput.ariaLabel = `Custom name for ${space.name} workspace`;
    nameInput.addEventListener("input", () => {
      const val = nameInput.value.trim();
      const nextNames = { ...(draft.spaceNames || {}) };
      if (!val || val === space.name) delete nextNames[space.id];
      else nextNames[space.id] = val;
      draft.spaceNames = nextNames;
    });

    const dashInput = document.createElement("input");
    dashInput.type = "text";
    dashInput.placeholder = "Optional dashboard URL (https://…)";
    dashInput.value = dashUrl;
    dashInput.ariaLabel = `Dashboard URL for ${space.name} workspace`;
    dashInput.addEventListener("input", () => {
      const val = dashInput.value.trim();
      const nextDash = { ...(draft.spaceDashboards || {}) };
      if (!val) {
        delete nextDash[space.id];
      } else {
        nextDash[space.id] = {
          label: `${draft.spaceNames?.[space.id] || space.name} Dash`,
          url: val,
        };
      }
      draft.spaceDashboards = nextDash;
    });

    inputs.append(nameInput, dashInput);

    const toggleWrap = document.createElement("div");
    toggleWrap.className = "ws-toggle-wrap";
    const statusLbl = document.createElement("span");
    statusLbl.className = "ws-toggle-label";
    statusLbl.textContent = isVisible ? "Shown" : "Hidden";

    const sw = document.createElement("label");
    sw.className = "switch";
    sw.title = `Show or hide ${space.name} workspace`;
    const cb = document.createElement("input");
    cb.type = "checkbox";
    cb.checked = isVisible;
    const slider = document.createElement("span");
    slider.className = "slider";
    sw.append(cb, slider);

    cb.addEventListener("change", () => {
      const set = new Set(Array.isArray(draft.hiddenSpaces) ? draft.hiddenSpaces : []);
      if (cb.checked) set.delete(space.id);
      else set.add(space.id);
      draft.hiddenSpaces = [...set];
      row.classList.toggle("ws-hidden", !cb.checked);
      statusLbl.textContent = cb.checked ? "Shown" : "Hidden";
    });

    toggleWrap.append(statusLbl, sw);
    row.append(meta, inputs, toggleWrap);
    els.workspacesConfigList.appendChild(row);
  }
}

function renderProtectedDomains() {
  els.protectedList.innerHTML = "";
  if (draft.protectedDomains.length === 0) {
    const empty = document.createElement("div");
    empty.className = "rules-empty";
    empty.style.width = "100%";
    empty.textContent = "No protected domains yet. Add work/email domains you never want auto-archived.";
    els.protectedList.appendChild(empty);
    updateTestPreview();
    return;
  }

  draft.protectedDomains.forEach((domain, idx) => {
    const chip = document.createElement("span");
    chip.className = "domain-chip";

    const label = document.createElement("span");
    label.textContent = domain;

    const del = document.createElement("button");
    del.type = "button";
    del.textContent = "×";
    del.title = `Remove ${domain}`;
    del.addEventListener("click", () => {
      draft.protectedDomains.splice(idx, 1);
      renderProtectedDomains();
    });

    chip.append(label, del);
    els.protectedList.appendChild(chip);
  });

  updateTestPreview();
}

function renderRules() {
  els.rulesList.innerHTML = "";
  if (draft.customRules.length === 0) {
    const empty = document.createElement("div");
    empty.className = "rules-empty";
    empty.textContent =
      "No custom rules yet. Built-in smart rules cover Dev & Code, Music & Audio, AI & Research, Business & Ops, Video & Media, Docs & Reading, Shopping, Social, and Other.";
    els.rulesList.appendChild(empty);
    updateTestPreview();
    return;
  }

  const root = els.rootFolderName.value.trim() || DEFAULT_SETTINGS.rootFolderName;

  draft.customRules.forEach((rule, index) => {
    const row = document.createElement("div");
    row.className = "rule-row";

    const info = document.createElement("div");
    info.className = "rule-info";

    const patternEl = document.createElement("code");
    patternEl.textContent = rule.pattern;

    const arrow = document.createElement("span");
    arrow.className = "rule-arrow";
    arrow.textContent = "→";

    const catEl = document.createElement("span");
    catEl.className = "rule-cat";
    catEl.textContent = `${root}/${rule.category}`;

    info.append(patternEl, arrow, catEl);

    const controls = document.createElement("div");
    controls.className = "rule-controls";

    const upBtn = document.createElement("button");
    upBtn.className = "rule-mini-btn";
    upBtn.type = "button";
    upBtn.textContent = "↑";
    upBtn.title = "Move higher priority";
    upBtn.disabled = index === 0;
    upBtn.addEventListener("click", () => {
      [draft.customRules[index - 1], draft.customRules[index]] = [
        draft.customRules[index],
        draft.customRules[index - 1],
      ];
      renderRules();
    });

    const downBtn = document.createElement("button");
    downBtn.className = "rule-mini-btn";
    downBtn.type = "button";
    downBtn.textContent = "↓";
    downBtn.title = "Move lower priority";
    downBtn.disabled = index === draft.customRules.length - 1;
    downBtn.addEventListener("click", () => {
      [draft.customRules[index], draft.customRules[index + 1]] = [
        draft.customRules[index + 1],
        draft.customRules[index],
      ];
      renderRules();
    });

    const delBtn = document.createElement("button");
    delBtn.className = "rule-mini-btn danger";
    delBtn.type = "button";
    delBtn.textContent = "Remove";
    delBtn.addEventListener("click", () => {
      draft.customRules.splice(index, 1);
      renderRules();
    });

    controls.append(upBtn, downBtn, delBtn);
    row.append(info, controls);
    els.rulesList.appendChild(row);
  });

  updateTestPreview();
}

function updateTestPreview() {
  const raw = els.testUrl.value.trim();
  if (!raw) {
    els.testResult.textContent = "Enter a URL to preview destination";
    return;
  }
  const normalized = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
  const category = categorizeTab({ url: normalized, title: "" }, draft.customRules);
  const root = els.rootFolderName.value.trim() || DEFAULT_SETTINGS.rootFolderName;
  const protectedFlag = isUrlProtected(normalized, draft.protectedDomains);
  els.testResult.textContent = protectedFlag
    ? `Protected (never auto-archived) · manual save → ${root}/${category}`
    : `→ ${root}/${category}`;
}

function applyDraftToForm() {
  els.idleDays.value = String(draft.idleDays);
  els.autoClose.checked = Boolean(draft.autoClose);
  els.skipPinned.checked = Boolean(draft.skipPinned);
  els.skipAudible.checked = Boolean(draft.skipAudible);
  els.focusExisting.checked = Boolean(draft.focusExistingTab);
  els.aiCategorize.checked = Boolean(draft.aiCategorizeEnabled);
  if (els.autoCollapseTopBarGroups) {
    els.autoCollapseTopBarGroups.checked = Boolean(draft.autoCollapseTopBarGroups);
  }
  els.rootFolderName.value = draft.rootFolderName;
  els.sidebarFontSize.value = String(draft.sidebarFontSize);
  const delaySec = draft.tabPromoteDelaySeconds ?? DEFAULT_SETTINGS.tabPromoteDelaySeconds;
  promoteCustomActive = !PROMOTE_DELAY_PRESETS.includes(delaySec);
  if (promoteCustomActive) {
    syncPromoteCustomInputsFromSeconds(delaySec);
  }
  els.geminiModel.value = draft.geminiModel || "gemini-flash-lite-latest";
  if (els.displayName) els.displayName.value = draft.displayName || "";
  if (els.weatherCity) els.weatherCity.value = draft.weatherCity || "";
  els.calWindowHours.value = String(draft.calendarWindowHours || 12);
  updatePresetHighlights();
  updateSegmentedControls();
  updateFontPreview(draft.sidebarFontSize);
  renderWorkspacesConfig();
  renderProtectedDomains();
  renderRules();
}

async function loadIntoForm() {
  const [settings, secrets] = await Promise.all([
    getSettings(),
    getLocalSecrets(),
  ]);
  draft = {
    ...settings,
    protectedDomains: [...settings.protectedDomains],
    customRules: settings.customRules.map((r) => ({ ...r })),
    hiddenSpaces: [...(settings.hiddenSpaces || [])],
    spaceNames: { ...(settings.spaceNames || {}) },
    spaceDashboards: { ...(settings.spaceDashboards || {}) },
  };
  els.geminiApiKey.value = secrets.geminiApiKey || "";
  els.googleClientId.value = secrets.googleClientId || "";
  els.googleRedirectUri.value = chrome.identity?.getRedirectURL
    ? chrome.identity.getRedirectURL("oauth2")
    : "https://<extension-id>.chromiumapp.org/oauth2";
  els.calStatusReadout.textContent =
    secrets.googleAccessToken && secrets.googleTokenExpiry > Date.now()
      ? "Connected"
      : "Not connected";
  applyDraftToForm();
}

async function persistForm() {
  const nextWeatherCity = els.weatherCity?.value.trim() || "";
  const tabPromoteDelaySeconds = promoteCustomActive
    ? readCustomPromoteSeconds()
    : draft.tabPromoteDelaySeconds;
  const [saved] = await Promise.all([
    saveSettings({
      idleDays: Number(els.idleDays.value),
      sweepIntervalMinutes: draft.sweepIntervalMinutes,
      autoClose: els.autoClose.checked,
      skipPinned: els.skipPinned.checked,
      skipAudible: els.skipAudible.checked,
      focusExistingTab: els.focusExisting.checked,
      tabPromoteDelaySeconds,
      aiCategorizeEnabled: els.aiCategorize.checked,
      rootFolderName: els.rootFolderName.value.trim() || DEFAULT_SETTINGS.rootFolderName,
      sidebarFontSize: Number(els.sidebarFontSize.value),
      density: draft.density,
      glowMode: draft.glowMode,
      themeMode: draft.themeMode || "auto",
      sidebarLayout: draft.sidebarLayout || "rail",
      topBarGroupMode: draft.topBarGroupMode || "space",
      autoCollapseTopBarGroups: Boolean(els.autoCollapseTopBarGroups?.checked),
      protectedDomains: draft.protectedDomains,
      customRules: draft.customRules,
      hiddenSpaces: draft.hiddenSpaces,
      spaceNames: draft.spaceNames,
      spaceDashboards: draft.spaceDashboards,
      geminiModel: els.geminiModel.value.trim() || "gemini-flash-lite-latest",
      displayName: els.displayName?.value.trim() || "",
      weatherCity: nextWeatherCity,
      calendarWindowHours: Number(els.calWindowHours.value) || 12,
    }),
    saveLocalSecrets({
      geminiApiKey: els.geminiApiKey.value.trim(),
      googleClientId: els.googleClientId.value.trim(),
    }),
    chrome.storage.local.remove(["rainbowWeatherCityCache", "rainbowWeatherCoords"]).catch(() => {}),
  ]);

  draft = {
    ...saved,
    protectedDomains: [...saved.protectedDomains],
    customRules: saved.customRules.map((r) => ({ ...r })),
    hiddenSpaces: [...(saved.hiddenSpaces || [])],
    spaceNames: { ...(saved.spaceNames || {}) },
    spaceDashboards: { ...(saved.spaceDashboards || {}) },
  };
  applyDraftToForm();
  showToast("Settings saved and synced across Chrome.");
}

// --- Event Wiring ---

document.querySelectorAll(".preset-chip").forEach((btn) => {
  btn.addEventListener("click", () => {
    els.idleDays.value = btn.dataset.days;
    updatePresetHighlights();
  });
});

els.idleDays.addEventListener("input", updatePresetHighlights);

document.querySelectorAll("#sweep-interval-group .seg-btn").forEach((btn) => {
  btn.addEventListener("click", () => {
    draft.sweepIntervalMinutes = Number(btn.dataset.minutes);
    updateSegmentedControls();
  });
});

document.querySelectorAll("#layout-group .seg-btn").forEach((btn) => {
  btn.addEventListener("click", () => {
    draft.sidebarLayout = btn.dataset.layout;
    updateSegmentedControls();
  });
});

document.querySelectorAll("#density-group .seg-btn").forEach((btn) => {
  btn.addEventListener("click", () => {
    draft.density = btn.dataset.density;
    updateSegmentedControls();
  });
});

document.querySelectorAll("#promote-delay-group .seg-btn").forEach((btn) => {
  btn.addEventListener("click", () => {
    if (btn.dataset.delay === "custom") {
      promoteCustomActive = true;
      draft.tabPromoteDelaySeconds = readCustomPromoteSeconds();
      updateSegmentedControls();
      els.promoteDelayCustomVal?.focus();
      els.promoteDelayCustomVal?.select();
    } else {
      promoteCustomActive = false;
      draft.tabPromoteDelaySeconds = Number(btn.dataset.delay);
      updateSegmentedControls();
    }
  });
});

els.promoteDelayCustomVal?.addEventListener("input", () => {
  promoteCustomActive = true;
  draft.tabPromoteDelaySeconds = readCustomPromoteSeconds();
});

els.promoteDelayCustomUnit?.addEventListener("change", () => {
  promoteCustomActive = true;
  draft.tabPromoteDelaySeconds = readCustomPromoteSeconds();
});

document.querySelectorAll("#theme-group .seg-btn").forEach((btn) => {
  btn.addEventListener("click", () => {
    draft.themeMode = btn.dataset.theme;
    updateSegmentedControls();
  });
});

systemLightMedia.addEventListener("change", () => {
  if ((draft.themeMode || "auto") === "auto") {
    applyOptionsTheme("auto");
  }
});

document.querySelectorAll("#glow-group .seg-btn").forEach((btn) => {
  btn.addEventListener("click", () => {
    draft.glowMode = btn.dataset.glow;
    updateSegmentedControls();
  });
});

document.querySelectorAll("#top-bar-group-mode-group .seg-btn").forEach((btn) => {
  btn.addEventListener("click", () => {
    draft.topBarGroupMode = btn.dataset.topBarMode;
    updateSegmentedControls();
  });
});

els.sidebarFontSize.addEventListener("input", () => {
  draft.sidebarFontSize = Number(els.sidebarFontSize.value);
  updateFontPreview(draft.sidebarFontSize);
});

els.rootFolderName.addEventListener("input", renderRules);
els.testUrl.addEventListener("input", updateTestPreview);

els.addProtectedForm.addEventListener("submit", (e) => {
  e.preventDefault();
  const next = sanitizeProtectedDomains([
    ...draft.protectedDomains,
    els.protectedDomainInput.value,
  ]);
  draft.protectedDomains = next;
  els.protectedDomainInput.value = "";
  renderProtectedDomains();
});

els.addRuleForm.addEventListener("submit", (e) => {
  e.preventDefault();
  const pattern = els.rulePattern.value.trim();
  const category = els.ruleCategory.value.trim();
  if (!pattern || !category) return;
  draft.customRules.unshift({ pattern, category });
  els.rulePattern.value = "";
  els.ruleCategory.value = "";
  renderRules();
  els.rulePattern.focus();
});

els.resetWorkspacesBtn?.addEventListener("click", () => {
  draft.hiddenSpaces = [];
  draft.spaceNames = {};
  renderWorkspacesConfig();
  showToast("Workspace names and visibility reset — click Save Settings to apply.");
});

els.saveBtn.addEventListener("click", persistForm);

els.resetBtn.addEventListener("click", async () => {
  const saved = await saveSettings({
    ...DEFAULT_SETTINGS,
    protectedDomains: [],
    customRules: [],
    hiddenSpaces: [],
    spaceNames: {},
  });
  draft = {
    ...saved,
    protectedDomains: [],
    customRules: [],
    hiddenSpaces: [],
    spaceNames: {},
    spaceDashboards: { ...(saved.spaceDashboards || {}) },
  };
  applyDraftToForm();
  showToast("Defaults restored.");
});

els.exportBtn.addEventListener("click", () => {
  const payload = normalizeSettings({
    ...draft,
    idleDays: Number(els.idleDays.value),
    autoClose: els.autoClose.checked,
    skipPinned: els.skipPinned.checked,
    skipAudible: els.skipAudible.checked,
    focusExistingTab: els.focusExisting.checked,
    topBarGroupMode: draft.topBarGroupMode || "space",
    autoCollapseTopBarGroups: Boolean(els.autoCollapseTopBarGroups?.checked),
    tabPromoteDelaySeconds: promoteCustomActive
      ? readCustomPromoteSeconds()
      : draft.tabPromoteDelaySeconds,
    rootFolderName: els.rootFolderName.value.trim() || DEFAULT_SETTINGS.rootFolderName,
    sidebarFontSize: Number(els.sidebarFontSize.value),
    displayName: els.displayName?.value.trim() || "",
    weatherCity: els.weatherCity?.value.trim() || "",
  });
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = "rainbow-sidebar-settings.json";
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  showToast("Exported rainbow-sidebar-settings.json");
});

els.importBtn.addEventListener("click", () => els.importFile.click());

els.importFile.addEventListener("change", async () => {
  const file = els.importFile.files?.[0];
  if (!file) return;
  try {
    const parsed = JSON.parse(await file.text());
    const saved = await saveSettings(parsed);
    draft = {
      ...saved,
      protectedDomains: [...saved.protectedDomains],
      customRules: saved.customRules.map((r) => ({ ...r })),
      hiddenSpaces: [...(saved.hiddenSpaces || [])],
      spaceNames: { ...(saved.spaceNames || {}) },
      spaceDashboards: { ...(saved.spaceDashboards || {}) },
    };
    applyDraftToForm();
    showToast("Imported and saved settings.");
  } catch {
    showToast("Invalid settings JSON file.", true);
  } finally {
    els.importFile.value = "";
  }
});

els.copyRedirectBtn.addEventListener("click", async () => {
  try {
    await navigator.clipboard.writeText(els.googleRedirectUri.value);
    showToast("Copied OAuth Redirect URI.");
  } catch {
    showToast("Could not copy Redirect URI.", true);
  }
});

els.calConnectBtn.addEventListener("click", async () => {
  await saveLocalSecrets({ googleClientId: els.googleClientId.value.trim() });
  els.calConnectBtn.disabled = true;
  try {
    const res = await chrome.runtime.sendMessage({ type: "CALENDAR_CONNECT" });
    if (res?.ok) {
      els.calStatusReadout.textContent = "Connected";
      showToast("Google Calendar connected!");
    } else {
      els.calStatusReadout.textContent = "Not connected";
      showToast(res?.error || "Calendar sign-in failed.", true);
    }
  } finally {
    els.calConnectBtn.disabled = false;
  }
});

els.calDisconnectBtn.addEventListener("click", async () => {
  await chrome.runtime.sendMessage({ type: "CALENDAR_DISCONNECT" });
  els.calStatusReadout.textContent = "Disconnected";
  showToast("Disconnected Google Calendar.");
});

loadIntoForm();
