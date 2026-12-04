(() => {
  if (window.__arcSidebarTabPreviewLoaded) return;
  window.__arcSidebarTabPreviewLoaded = true;

  const HOST_ID = "arc-sidebar-tab-preview-host";
  let hostEl = null;
  let shadow = null;
  let cardEl = null;

  function ensureOverlay() {
    if (hostEl && hostEl.isConnected && cardEl) return cardEl;
    hostEl = document.getElementById(HOST_ID);
    if (hostEl) hostEl.remove();

    hostEl = document.createElement("div");
    hostEl.id = HOST_ID;
    hostEl.style.cssText =
      "all:initial;position:fixed;inset:0;pointer-events:none;z-index:2147483647;";

    shadow = hostEl.attachShadow({ mode: "closed" });
    const style = document.createElement("style");
    style.textContent = `
      :host { all: initial; }
      .card {
        position: fixed;
        left: 12px;
        width: 312px;
        max-width: calc(100vw - 24px);
        pointer-events: none;
        border-radius: 14px;
        overflow: hidden;
        background: rgba(15, 18, 28, 0.96);
        color: #f1f5f9;
        border: 1px solid rgba(148, 163, 184, 0.24);
        box-shadow: 0 20px 50px rgba(0, 0, 0, 0.55), 0 0 0 1px rgba(56, 189, 248, 0.14);
        backdrop-filter: blur(18px);
        font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
        opacity: 0;
        transform: translateX(-10px) scale(0.985);
        transition: opacity 0.15s ease, transform 0.15s ease;
        display: none;
      }
      .card.light {
        background: rgba(250, 251, 254, 0.97);
        color: #0f172a;
        border-color: rgba(15, 23, 42, 0.14);
        box-shadow: 0 18px 42px rgba(15, 23, 42, 0.22);
      }
      .card.visible {
        opacity: 1;
        transform: translateX(0) scale(1);
      }
      .thumb-wrap {
        position: relative;
        width: 100%;
        aspect-ratio: 16 / 10;
        background: #090c14;
        overflow: hidden;
        border-bottom: 1px solid rgba(148, 163, 184, 0.18);
      }
      .card.light .thumb-wrap {
        background: #e2e8f0;
        border-bottom-color: rgba(15, 23, 42, 0.1);
      }
      .thumb {
        width: 100%;
        height: 100%;
        object-fit: cover;
        object-position: top center;
        display: block;
      }
      .fallback {
        display: flex;
        flex-direction: column;
        align-items: center;
        justify-content: center;
        gap: 8px;
        height: 100%;
        padding: 16px;
        text-align: center;
        color: #94a3b8;
        font-size: 12px;
        box-sizing: border-box;
      }
      .card.light .fallback {
        color: #475569;
      }
      .fallback img {
        width: 28px;
        height: 28px;
        border-radius: 6px;
      }
      .chip {
        position: absolute;
        right: 8px;
        bottom: 8px;
        padding: 2px 8px;
        border-radius: 999px;
        background: rgba(8, 10, 16, 0.8);
        color: #e2e8f0;
        font-size: 10.5px;
        font-weight: 600;
        backdrop-filter: blur(8px);
      }
      .meta {
        padding: 10px 12px 11px;
        display: flex;
        flex-direction: column;
        gap: 3px;
      }
      .title {
        font-size: 13px;
        font-weight: 650;
        line-height: 1.3;
        display: -webkit-box;
        -webkit-line-clamp: 2;
        -webkit-box-orient: vertical;
        overflow: hidden;
      }
      .url {
        font-size: 11px;
        color: #94a3b8;
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }
      .card.light .url {
        color: #475569;
      }
    `;

    cardEl = document.createElement("div");
    cardEl.className = "card";
    shadow.append(style, cardEl);
    (document.documentElement || document.body).appendChild(hostEl);
    return cardEl;
  }

  function hideOverlay() {
    if (!cardEl) return;
    cardEl.classList.remove("visible");
    cardEl.style.display = "none";
  }

  function renderOverlay(payload) {
    const card = ensureOverlay();
    card.className = `card${payload.theme === "light" ? " light" : ""}`;
    card.innerHTML = "";

    const thumbWrap = document.createElement("div");
    thumbWrap.className = "thumb-wrap";
    if (payload.dataUrl) {
      const img = document.createElement("img");
      img.className = "thumb";
      img.src = payload.dataUrl;
      img.alt = "";
      thumbWrap.appendChild(img);
      if (payload.ageLabel) {
        const chip = document.createElement("span");
        chip.className = "chip";
        chip.textContent = payload.ageLabel;
        thumbWrap.appendChild(chip);
      }
    } else {
      const fb = document.createElement("div");
      fb.className = "fallback";
      if (payload.favIconUrl) {
        const icon = document.createElement("img");
        icon.src = payload.favIconUrl;
        icon.alt = "";
        fb.appendChild(icon);
      }
      const hint = document.createElement("span");
      hint.textContent = "Visit this tab once to capture a live page preview";
      fb.appendChild(hint);
      thumbWrap.appendChild(fb);
    }

    const meta = document.createElement("div");
    meta.className = "meta";

    const titleEl = document.createElement("div");
    titleEl.className = "title";
    titleEl.textContent = payload.title || payload.url || "Untitled";

    const urlEl = document.createElement("div");
    urlEl.className = "url";
    urlEl.textContent = String(payload.url || "").replace(/^https?:\/\//i, "");

    meta.append(titleEl, urlEl);
    card.append(thumbWrap, meta);

    card.style.display = "block";
    const cardHeight = card.getBoundingClientRect().height || 260;
    const rawTop = typeof payload.topPx === "number" ? payload.topPx : 80;
    const clampedTop = Math.max(10, Math.min(rawTop, window.innerHeight - cardHeight - 12));
    card.style.top = `${clampedTop}px`;

    requestAnimationFrame(() => card.classList.add("visible"));
  }

  chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
    if (msg?.type === "ARC_SHOW_TAB_PREVIEW") {
      renderOverlay(msg.payload || {});
      sendResponse({ ok: true });
      return false;
    }
    if (msg?.type === "ARC_HIDE_TAB_PREVIEW") {
      hideOverlay();
      sendResponse({ ok: true });
      return false;
    }
    return false;
  });

  // Auto-hide if user interacts with the webpage directly
  window.addEventListener("mousedown", hideOverlay, { passive: true });
  window.addEventListener("wheel", hideOverlay, { passive: true });
})();
