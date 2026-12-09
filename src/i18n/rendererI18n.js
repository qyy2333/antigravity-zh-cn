/* Antigravity Simplified Chinese Renderer i18n Engine (Sandbox-Safe) */
(function () {
  "use strict";

  if (typeof globalThis !== "undefined" && globalThis.__ANTIGRAVITY_RENDERER_I18N__) {
    return;
  }
  if (typeof globalThis !== "undefined") {
    globalThis.__ANTIGRAVITY_RENDERER_I18N__ = true;
  }

  let ipc = null;
  try {
    if (typeof electron_1 !== "undefined" && electron_1 && electron_1.ipcRenderer) {
      ipc = electron_1.ipcRenderer;
    } else if (typeof require === "function") {
      ipc = require("electron").ipcRenderer;
    }
  } catch (_) {
    ipc = null;
  }
  if (!ipc) return;

  const SKIP_TEXT_SELECTOR =
    "script,style,noscript,svg,code,pre,kbd,samp,textarea,.monaco-editor,.xterm,.xterm-screen,.cm-editor,.ProseMirror,[contenteditable='true'],[data-i18n-skip],.prose,.markdown-body,[data-message-content],[data-testid='message-content'],[data-testid='menu-option-label'],[data-mention-menu] [data-testid='hover-card-title'],.file-viewer-root,.code-line,.line-number,.shiki,.code-block,.diff-line,[data-testid='commentable-content'],[data-testid='markdown-code-block-preview'],[data-testid='markdown-frontmatter'],[data-testid='csv-file-viewer'],[data-testid='user-message-content'],[data-testid='file-title-name'],[data-testid='doc-row-title']";
  const SKIP_ATTR_SELECTOR =
    "script,style,noscript,svg,code,pre,kbd,samp,.monaco-editor,.xterm,.xterm-screen,.cm-editor,[data-i18n-skip],.file-viewer-root,.code-line,.shiki,.code-block,[data-testid='commentable-content'],[data-testid='markdown-code-block-preview'],[data-testid='csv-file-viewer'],[data-testid='user-message-content']";
  const UI_CHROME_SELECTOR =
    "button,[role='button'],[role='menuitem'],[role='tab'],[role='option'],[role='status'],[role='alert'],label,p,h1,h2,h3,h4,nav,aside,header,[role='dialog'],[data-testid='menu-option-description'],input[placeholder],textarea[placeholder],[data-placeholder],[aria-placeholder],[role='textbox']";
  const ATTRS = ["placeholder", "data-placeholder", "aria-placeholder", "title", "aria-label"];
  const FLOAT_POS_KEY = "antigravityI18nFloatPos";

  const KEEP_ENGLISH_OPTIONS_SET = new Set([
    "turbo", "auto", "ask", "deny", "allow", "always ask", "always proceed",
    "request review", "require review", "proceed in sandbox", "strict",
    "planning", "fast", "execution", "low", "medium", "high", "off", "on",
    "default", "custom", "system", "light", "dark", "allow once",
    "always allow", "never allow", "queue", "manual", "safe", "balanced"
  ]);

  const origTextMap = new WeakMap();
  const lastWrittenTextMap = new WeakMap();
  const origAttrMap = new WeakMap();
  const lastWrittenAttrMap = new WeakMap();

  let pluginEnabled = true;
  let currentLocale = "zh-CN";
  let keepEnglishOptions = false;
  let shortTimeUnits = false;
  let entryMode = "titlebar";
  let exactDict = Object.create(null);
  let exactLowerDict = Object.create(null);
  let compiledPatterns = [];
  let origDocTitle = null;
  let isApplying = false;

  const dirtyNodes = new Set();
  let scheduled = false;

  let titlebarButton = null;
  let floatingButton = null;
  let optionsMenu = null;
  let activeTriggerEl = null;
  let activeTooltip = null;
  let tooltipTimer = null;
  let entrySyncTimer = null;
  let themeObserverInstalled = false;

  function compileBundle(bundle) {
    if (!bundle) return;
    pluginEnabled = bundle.pluginEnabled !== false;
    currentLocale = !pluginEnabled ? "en" : (bundle.locale === "en" ? "en" : "zh-CN");
    keepEnglishOptions = Boolean(bundle.keepEnglishOptions);
    shortTimeUnits = Boolean(bundle.shortTimeUnits);
    entryMode = bundle.entryMode === "floating" ? "floating" : "titlebar";

    exactDict = Object.assign(Object.create(null), bundle.exact || {});
    exactLowerDict = Object.create(null);
    const keys = Object.keys(exactDict);
    for (let i = 0; i < keys.length; i++) {
      const k = keys[i];
      const lk = k.toLowerCase();
      if (!(lk in exactLowerDict)) {
        exactLowerDict[lk] = exactDict[k];
      }
    }

    compiledPatterns = [];
    if (Array.isArray(bundle.patterns)) {
      for (let i = 0; i < bundle.patterns.length; i++) {
        const p = bundle.patterns[i];
        if (!p || typeof p.regex !== "string" || typeof p.replace !== "string") continue;
        try {
          compiledPatterns.push({
            regex: new RegExp(p.regex, p.flags || ""),
            replace: p.replace,
          });
        } catch (_) {}
      }
    }
  }

  function toZhDuration(raw, spaced) {
    const unitMap = { y: "年", mo: "个月", w: "周", d: "天", h: "小时", m: "分钟", s: "秒" };
    return raw
      .replace(/(\d+)\s*(mo|y|w|d|h|m|s)\b/gi, (_m, n, u) => n + (spaced ? " " : "") + (unitMap[u.toLowerCase()] || u))
      .replace(/\s+/g, " ")
      .trim();
  }

  function translateTimeExpr(trimmed) {
    // 1. Resets in ...
    let m = trimmed.match(/^Resets in\s+<1m$/i);
    if (m) return shortTimeUnits ? "<1m 后重置" : "不到 1 分钟后重置";

    m = trimmed.match(/^Resets in\s+(\d+d(?:\s+\d+h)?|\d+h(?:\s+\d+m)?|\d+m)$/i);
    if (m) {
      return shortTimeUnits ? (m[1] + " 后重置") : (toZhDuration(m[1], true) + "后重置");
    }

    // 2. Time left (e.g. "2h 15m left", "30s left", "1d 2h 3m left")
    m = trimmed.match(/^(\d+(?:d|h|m|s)(?:\s+\d+(?:h|m|s)){0,2})\s+left$/i);
    if (m) {
      return "剩余 " + (shortTimeUnits ? m[1] : toZhDuration(m[1], true));
    }

    // 3. Worked for / Thought for
    m = trimmed.match(/^Worked for\s+(\d+(?:d|h|m|s)(?:\s+\d+(?:h|m|s)){0,2})$/i);
    if (m) {
      return "已耗时 " + (shortTimeUnits ? m[1] : toZhDuration(m[1], true));
    }
    m = trimmed.match(/^Thought for\s+(\d+(?:d|h|m|s)(?:\s+\d+(?:h|m|s)){0,2})$/i);
    if (m) {
      return "思考了 " + (shortTimeUnits ? m[1] : toZhDuration(m[1], true));
    }

    // 4. Relative ago / now
    if (/^just now$/i.test(trimmed)) return shortTimeUnits ? "just now" : "刚刚";
    if (trimmed === "now") return shortTimeUnits ? "now" : "刚刚";
    m = trimmed.match(/^(\d+(?:mo|y|w|d|h|m|s))\s+ago$/i);
    if (m) {
      return (shortTimeUnits ? m[1] : toZhDuration(m[1], true)) + (shortTimeUnits ? " 前" : "前");
    }

    // 5. Standalone short relative time (sidebar: 2m, 1h, 2d, 5d, 7d, 18s, 2h 15m, 1d 2h 3m)
    if (/^\d+(?:mo|y|w|d|h|m|s)$/.test(trimmed)) {
      return shortTimeUnits ? null : toZhDuration(trimmed, false);
    }
    if (/^\d+(?:d|h|m)\s+\d+(?:h|m|s)(?:\s+\d+(?:m|s))?$/.test(trimmed)) {
      return shortTimeUnits ? null : toZhDuration(trimmed, true);
    }
    return null;
  }

  function lookupCore(trimmed) {
    if (keepEnglishOptions && KEEP_ENGLISH_OPTIONS_SET.has(trimmed.toLowerCase())) {
      return null;
    }
    const timeHit = translateTimeExpr(trimmed);
    if (timeHit !== null) {
      return timeHit;
    }
    if (Object.prototype.hasOwnProperty.call(exactDict, trimmed)) {
      return exactDict[trimmed];
    }
    const lower = trimmed.toLowerCase();
    if (Object.prototype.hasOwnProperty.call(exactLowerDict, lower)) {
      return exactLowerDict[lower];
    }
    for (let i = 0; i < compiledPatterns.length; i++) {
      const p = compiledPatterns[i];
      if (p.regex.test(trimmed)) {
        return trimmed.replace(p.regex, p.replace);
      }
    }
    return null;
  }

  function translateString(raw) {
    if (typeof raw !== "string" || !raw) return null;
    const trimmed = raw.trim();
    if (!trimmed) return null;

    let out = lookupCore(trimmed);

    if (out === null) {
      const suffixMatch = trimmed.match(/^(.+?)(\s*(?:\.\.\.|…|:))$/);
      if (suffixMatch) {
        const stem = suffixMatch[1].trim();
        const rawSuffix = suffixMatch[2].trim();
        const stemOut = lookupCore(stem);
        if (stemOut !== null) {
          out = stemOut + (rawSuffix === ":" ? "：" : "...");
        }
      }
    }

    if (out === null || out === undefined) return null;

    const lead = raw.match(/^\s*/)[0];
    const trail = raw.match(/\s*$/)[0];
    return lead + out + trail;
  }

  function shouldSkipTextElement(el) {
    if (!el || el.nodeType !== 1) return true;
    try {
      if (typeof el.closest === "function" && el.closest(SKIP_TEXT_SELECTOR)) {
        return true;
      }
    } catch (_) {}
    return false;
  }

  function shouldSkipAttrElement(el) {
    if (!el || el.nodeType !== 1) return true;
    try {
      if (typeof el.closest === "function" && el.closest(SKIP_ATTR_SELECTOR)) {
        return true;
      }
    } catch (_) {}
    return false;
  }

  function processTextNode(node) {
    if (!node || node.nodeType !== 3) return;
    const parent = node.parentElement;
    if (!parent || shouldSkipTextElement(parent)) return;

    const cur = node.nodeValue;
    if (typeof cur !== "string" || !cur.trim()) return;

    if (!origTextMap.has(node) || (cur !== lastWrittenTextMap.get(node) && cur !== origTextMap.get(node))) {
      origTextMap.set(node, cur);
    }

    const orig = origTextMap.get(node);
    if (currentLocale === "en") {
      if (cur !== orig) {
        lastWrittenTextMap.set(node, orig);
        node.nodeValue = orig;
      }
      return;
    }

    const translated =
      orig.trim() === "Free" && parent.closest && parent.closest('[data-testid="context-usage-panel"]')
        ? orig.replace("Free", "空余")
        : translateString(orig);
    if (translated) {
      if (cur !== translated) {
        lastWrittenTextMap.set(node, translated);
        node.nodeValue = translated;
      }
    } else if (cur !== orig) {
      lastWrittenTextMap.set(node, orig);
      node.nodeValue = orig;
    }
  }

  function processElementAttrs(el) {
    if (!el || el.nodeType !== 1 || shouldSkipAttrElement(el)) return;
    let origStore = origAttrMap.get(el);
    let lastStore = lastWrittenAttrMap.get(el);

    for (let i = 0; i < ATTRS.length; i++) {
      const attr = ATTRS[i];
      if (!el.hasAttribute(attr)) continue;
      const cur = el.getAttribute(attr);
      if (typeof cur !== "string" || !cur.trim()) continue;

      if (!origStore) {
        origStore = Object.create(null);
        origAttrMap.set(el, origStore);
      }
      if (!lastStore) {
        lastStore = Object.create(null);
        lastWrittenAttrMap.set(el, lastStore);
      }

      if (origStore[attr] === undefined || (cur !== lastStore[attr] && cur !== origStore[attr])) {
        origStore[attr] = cur;
      }

      const orig = origStore[attr];
      if (currentLocale === "en") {
        if (cur !== orig) {
          lastStore[attr] = orig;
          el.setAttribute(attr, orig);
        }
        continue;
      }

      const translated = translateString(orig);
      if (translated) {
        if (cur !== translated) {
          lastStore[attr] = translated;
          el.setAttribute(attr, translated);
        }
      } else if (cur !== orig) {
        lastStore[attr] = orig;
        el.setAttribute(attr, orig);
      }
    }
  }

  function walkAndTranslate(root) {
    if (!root) return;
    if (root.nodeType === 3) {
      processTextNode(root);
      return;
    }
    if (root.nodeType !== 1 && root.nodeType !== 9) return;
    if (root.nodeType === 1) {
      if (shouldSkipAttrElement(root)) return;
      processElementAttrs(root);
    }

    const target = root.nodeType === 9 ? root.body || root.documentElement : root;
    if (!target || typeof document === "undefined") return;

    const walker = document.createTreeWalker(target, 5);
    let current = walker.currentNode;
    while (current) {
      if (current.nodeType === 3) {
        processTextNode(current);
      } else if (current.nodeType === 1) {
        processElementAttrs(current);
      }
      current = walker.nextNode();
    }
  }

  function updateDocumentTitle() {
    if (typeof document === "undefined") return;
    const cur = document.title;
    if (!cur) return;
    if (origDocTitle === null) origDocTitle = cur;
    if (currentLocale === "en") {
      if (document.title !== origDocTitle) document.title = origDocTitle;
    } else {
      const tr = translateString(origDocTitle);
      if (tr && document.title !== tr) document.title = tr;
    }
  }

  function flushDirty() {
    scheduled = false;
    if (isApplying) return;
    isApplying = true;
    try {
      const nodes = Array.from(dirtyNodes);
      dirtyNodes.clear();
      for (let i = 0; i < nodes.length; i++) {
        walkAndTranslate(nodes[i]);
      }
      updateDocumentTitle();
    } finally {
      isApplying = false;
    }
  }

  function scheduleFlush() {
    if (scheduled) return;
    scheduled = true;
    if (typeof requestAnimationFrame === "function") {
      requestAnimationFrame(flushDirty);
    } else {
      setTimeout(flushDirty, 16);
    }
  }

  function fullPass() {
    if (typeof document === "undefined" || !document.body) return;
    dirtyNodes.clear();
    dirtyNodes.add(document.body);
    flushDirty();
  }

  function parseRgbLuminance(colorStr) {
    if (!colorStr || typeof colorStr !== "string") return null;
    const m = colorStr.match(/rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)(?:\s*,\s*([0-9.]+))?\s*\)/i);
    if (!m) return null;
    const alpha = m[4] !== undefined ? parseFloat(m[4]) : 1;
    if (alpha <= 0.05) return null;
    const r = Number(m[1]), g = Number(m[2]), b = Number(m[3]);
    return 0.299 * r + 0.587 * g + 0.114 * b;
  }

  function detectAppDarkTheme() {
    try {
      if (typeof document !== "undefined") {
        const root = document.documentElement;
        if (root) {
          if (root.classList && root.classList.contains("dark")) return true;
          if (root.classList && root.classList.contains("light")) return false;
          const dt = root.getAttribute("data-theme");
          if (dt === "dark") return true;
          if (dt === "light") return false;
          if (typeof getComputedStyle === "function") {
            if (document.body) {
              const lumBody = parseRgbLuminance(getComputedStyle(document.body).backgroundColor);
              if (lumBody !== null) return lumBody < 140;
            }
            const lumRoot = parseRgbLuminance(getComputedStyle(root).backgroundColor);
            if (lumRoot !== null) return lumRoot < 140;
          }
        }
      }
      if (typeof window !== "undefined" && typeof window.matchMedia === "function") {
        return window.matchMedia("(prefers-color-scheme: dark)").matches;
      }
    } catch (_) {}
    return false;
  }

  function syncUiTheme() {
    const theme = detectAppDarkTheme() ? "dark" : "light";
    const targets = [
      floatingButton,
      optionsMenu,
      activeTooltip,
      typeof document !== "undefined" ? document.getElementById("antigravity-i18n-toast") : null,
    ];
    for (let i = 0; i < targets.length; i++) {
      const el = targets[i];
      if (el && el.getAttribute("data-agy-theme") !== theme) {
        el.setAttribute("data-agy-theme", theme);
      }
    }
  }

  function installThemeWatcher() {
    if (themeObserverInstalled || typeof document === "undefined" || !document.documentElement) return;
    if (typeof MutationObserver === "undefined") return;
    themeObserverInstalled = true;
    try {
      const obs = new MutationObserver(() => syncUiTheme());
      obs.observe(document.documentElement, {
        attributes: true,
        attributeFilter: ["class", "style", "data-theme"],
      });
    } catch (_) {}
  }

  function showToast(msg) {
    try {
      if (typeof document === "undefined" || !document.body) return;
      ensureStyles();
      const existing = document.getElementById("antigravity-i18n-toast");
      if (existing) existing.remove();

      const toast = document.createElement("div");
      toast.id = "antigravity-i18n-toast";
      toast.className = "agy-i18n-toast";
      toast.setAttribute("data-i18n-skip", "1");
      toast.setAttribute("data-agy-theme", detectAppDarkTheme() ? "dark" : "light");
      toast.textContent = msg;
      document.body.appendChild(toast);
      setTimeout(() => {
        toast.style.opacity = "0";
        setTimeout(() => toast.remove(), 220);
      }, 2200);
    } catch (_) {}
  }

  /* ==================== Titlebar / Floating UI & Menu ==================== */

  function ensureStyles() {
    if (typeof document === "undefined" || !document.head) return;
    if (document.getElementById("antigravity-i18n-ui-style")) return;
    const style = document.createElement("style");
    style.id = "antigravity-i18n-ui-style";
    style.setAttribute("data-i18n-skip", "1");
    style.textContent = `
      .agy-i18n-btn {
        -webkit-app-region: no-drag;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        position: relative;
        width: 28px;
        height: 28px;
        border-radius: 7px;
        border: 1px solid transparent;
        background: transparent;
        color: currentColor;
        cursor: pointer;
        opacity: 0.78;
        transition: background-color 0.14s ease, opacity 0.14s ease;
        padding: 0;
        flex-shrink: 0;
        user-select: none;
      }
      .agy-i18n-btn:hover {
        opacity: 1;
        background: rgba(128, 128, 128, 0.16);
      }
      .agy-i18n-btn[data-active="zh"]::after {
        content: "中";
        position: absolute;
        right: 1px;
        bottom: 1px;
        font-size: 9px;
        line-height: 1;
        font-weight: 700;
        padding: 1px 2px;
        border-radius: 3px;
        background: #2563eb;
        color: #ffffff;
        pointer-events: none;
      }
      .agy-i18n-float {
        -webkit-app-region: no-drag;
        position: fixed;
        z-index: 2147483645;
        width: 34px;
        height: 34px;
        border-radius: 50%;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        border: 1px solid rgba(128, 128, 128, 0.28);
        background: rgba(255, 255, 255, 0.92);
        color: #18181b;
        box-shadow: 0 4px 14px rgba(0, 0, 0, 0.16);
        cursor: grab;
        user-select: none;
        padding: 0;
      }
      .agy-i18n-float[data-agy-theme="dark"] {
        background: rgba(32, 32, 36, 0.94);
        color: #f4f4f5;
        border-color: rgba(255, 255, 255, 0.16);
      }
      .agy-i18n-menu {
        -webkit-app-region: no-drag;
        position: fixed;
        z-index: 2147483646;
        min-width: 224px;
        padding: 5px;
        border-radius: 10px;
        background: #ffffff;
        color: #18181b;
        border: 1px solid rgba(0, 0, 0, 0.12);
        box-shadow: 0 10px 30px rgba(0, 0, 0, 0.18);
        font-size: 13px;
        line-height: 1.35;
        user-select: none;
      }
      .agy-i18n-menu[data-agy-theme="dark"] {
        background: #232327;
        color: #f4f4f5;
        border-color: rgba(255, 255, 255, 0.14);
        box-shadow: 0 12px 32px rgba(0, 0, 0, 0.5);
      }
      .agy-i18n-tooltip {
        position: fixed;
        z-index: 2147483647;
        padding: 5px 10px;
        border-radius: 8px;
        font-size: 12px;
        font-weight: 500;
        line-height: 1.3;
        pointer-events: none;
        white-space: nowrap;
        background: #ffffff;
        color: #18181b;
        border: 1px solid rgba(0, 0, 0, 0.12);
        box-shadow: 0 6px 18px rgba(0, 0, 0, 0.14);
        transition: opacity 0.12s ease;
        user-select: none;
      }
      .agy-i18n-tooltip[data-agy-theme="dark"] {
        background: #232327;
        color: #f4f4f5;
        border-color: rgba(255, 255, 255, 0.14);
        box-shadow: 0 8px 22px rgba(0, 0, 0, 0.45);
      }
      .agy-i18n-toast {
        position: fixed;
        bottom: 24px;
        right: 24px;
        z-index: 2147483647;
        padding: 8px 14px;
        border-radius: 8px;
        font-size: 13px;
        font-weight: 500;
        background: #ffffff;
        color: #18181b;
        border: 1px solid rgba(0, 0, 0, 0.12);
        box-shadow: 0 6px 20px rgba(0, 0, 0, 0.16);
        pointer-events: none;
        transition: opacity 0.2s;
      }
      .agy-i18n-toast[data-agy-theme="dark"] {
        background: rgba(32, 32, 36, 0.94);
        color: #f4f4f5;
        border-color: rgba(255, 255, 255, 0.14);
        box-shadow: 0 6px 20px rgba(0, 0, 0, 0.45);
      }
      .agy-i18n-menu-item {
        display: flex;
        align-items: center;
        gap: 8px;
        width: 100%;
        padding: 6px 10px;
        border: none;
        border-radius: 6px;
        background: transparent;
        color: inherit;
        font-size: 12.5px;
        text-align: left;
        cursor: pointer;
      }
      .agy-i18n-menu-item:hover {
        background: rgba(59, 130, 246, 0.14);
      }
      .agy-i18n-menu-check {
        width: 14px;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        font-weight: 700;
        color: #3b82f6;
        flex-shrink: 0;
      }
      .agy-i18n-menu-sep {
        height: 1px;
        margin: 4px 6px;
        background: rgba(128, 128, 128, 0.22);
      }
      .agy-i18n-menu-footer {
        padding: 4px 10px 3px;
        font-size: 11px;
        opacity: 0.55;
        text-align: center;
      }
    `;
    document.head.appendChild(style);
  }

  function createTranslateSvg() {
    const ns = "http://www.w3.org/2000/svg";
    const svg = document.createElementNS(ns, "svg");
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("width", "16");
    svg.setAttribute("height", "16");
    svg.setAttribute("fill", "none");
    svg.setAttribute("stroke", "currentColor");
    svg.setAttribute("stroke-width", "1.9");
    svg.setAttribute("stroke-linecap", "round");
    svg.setAttribute("stroke-linejoin", "round");
    const paths = [
      "M5 8l6 6",
      "M4 14l6-6 2-3",
      "M2 5h12",
      "M7 2h1",
      "M22 22l-5-10-5 10",
      "M14 18h6"
    ];
    for (let i = 0; i < paths.length; i++) {
      const p = document.createElementNS(ns, "path");
      p.setAttribute("d", paths[i]);
      svg.appendChild(p);
    }
    return svg;
  }

  function hideTooltip() {
    if (tooltipTimer) {
      clearTimeout(tooltipTimer);
      tooltipTimer = null;
    }
    if (activeTooltip) {
      activeTooltip.remove();
      activeTooltip = null;
    }
  }

  function showTooltipFor(btn) {
    if (!btn || !btn.isConnected || optionsMenu || typeof document === "undefined" || !document.body) return;
    hideTooltip();
    ensureStyles();

    const tip = document.createElement("div");
    tip.className = "agy-i18n-tooltip";
    tip.setAttribute("data-i18n-skip", "1");
    tip.setAttribute("data-agy-theme", detectAppDarkTheme() ? "dark" : "light");
    tip.textContent = currentLocale === "zh-CN" ? "汉化选项（中/英切换）" : "Localization Options (zh/en)";
    document.body.appendChild(tip);

    const bRect = btn.getBoundingClientRect();
    const tRect = tip.getBoundingClientRect();
    const vw = window.innerWidth || 1280;
    const vh = window.innerHeight || 800;

    let left = bRect.left + bRect.width / 2 - tRect.width / 2;
    left = Math.min(Math.max(8, left), vw - tRect.width - 8);
    let top = bRect.bottom + 6;
    if (top + tRect.height > vh - 8) {
      top = Math.max(8, bRect.top - tRect.height - 6);
    }

    tip.style.left = Math.round(left) + "px";
    tip.style.top = Math.round(top) + "px";
    activeTooltip = tip;
  }

  function scheduleTooltip(btn) {
    hideTooltip();
    tooltipTimer = setTimeout(() => {
      tooltipTimer = null;
      showTooltipFor(btn);
    }, 280);
  }

  function bindTooltipEvents(btn) {
    btn.addEventListener("pointerenter", () => scheduleTooltip(btn));
    btn.addEventListener("pointerleave", hideTooltip);
    btn.addEventListener("pointerdown", hideTooltip);
    btn.addEventListener("blur", hideTooltip);
  }

  function closeOptionsMenu() {
    if (optionsMenu) {
      optionsMenu.remove();
      optionsMenu = null;
    }
    activeTriggerEl = null;
  }

  function openOptionsMenu(anchorBtn) {
    if (!anchorBtn || typeof document === "undefined" || !document.body) return;
    hideTooltip();
    if (optionsMenu && activeTriggerEl === anchorBtn) {
      closeOptionsMenu();
      return;
    }
    closeOptionsMenu();
    ensureStyles();

    const menu = document.createElement("div");
    menu.className = "agy-i18n-menu";
    menu.setAttribute("data-i18n-skip", "1");
    menu.setAttribute("data-agy-theme", detectAppDarkTheme() ? "dark" : "light");
    menu.setAttribute("role", "menu");

    const addItem = (label, checked, onClick) => {
      const item = document.createElement("button");
      item.type = "button";
      item.className = "agy-i18n-menu-item";
      item.setAttribute("role", "menuitem");
      const mark = document.createElement("span");
      mark.className = "agy-i18n-menu-check";
      mark.textContent = checked ? "✓" : "";
      const text = document.createElement("span");
      text.textContent = label;
      item.appendChild(mark);
      item.appendChild(text);
      item.addEventListener("click", (e) => {
        e.stopPropagation();
        closeOptionsMenu();
        onClick();
      });
      menu.appendChild(item);
    };

    const addSep = () => {
      const sep = document.createElement("div");
      sep.className = "agy-i18n-menu-sep";
      menu.appendChild(sep);
    };

    addItem("简体中文", currentLocale === "zh-CN", () => {
      ipc.invoke("i18n:set-prefs", { locale: "zh-CN" }).catch(() => {});
    });
    addItem("English", currentLocale === "en", () => {
      ipc.invoke("i18n:set-prefs", { locale: "en" }).catch(() => {});
    });
    addSep();
    addItem("选项名保留英文", keepEnglishOptions, () => {
      ipc.invoke("i18n:set-prefs", { keepEnglishOptions: !keepEnglishOptions }).catch(() => {});
    });
    addItem("时间单位保留 d/h/m", shortTimeUnits, () => {
      ipc.invoke("i18n:set-prefs", { shortTimeUnits: !shortTimeUnits }).catch(() => {});
    });
    addItem(entryMode === "floating" ? "停靠到标题栏" : "切换为悬浮按钮", false, () => {
      const nextMode = entryMode === "floating" ? "titlebar" : "floating";
      ipc.invoke("i18n:set-prefs", { entryMode: nextMode }).catch(() => {});
    });
    addSep();
    addItem("重载词典（热更新）", false, () => {
      ipc.invoke("i18n:reload-dict").then(() => showToast("词典已热重载")).catch(() => {});
    });
    addItem("导出未翻译词条 (Ctrl+Shift+U)", false, () => {
      collectAndExportUntranslated();
    });
    addSep();
    const footer = document.createElement("div");
    footer.className = "agy-i18n-menu-footer";
    footer.textContent = "antigravity-zh-cn · 简体中文";
    menu.appendChild(footer);

    document.body.appendChild(menu);
    const rect = anchorBtn.getBoundingClientRect();
    const mRect = menu.getBoundingClientRect();
    const vw = window.innerWidth || 1280;
    const vh = window.innerHeight || 800;

    let left = rect.left;
    if (left + mRect.width > vw - 8) left = Math.max(8, rect.right - mRect.width);
    let top = rect.bottom + 6;
    if (top + mRect.height > vh - 8) top = Math.max(8, rect.top - mRect.height - 6);

    menu.style.left = Math.round(left) + "px";
    menu.style.top = Math.round(top) + "px";

    optionsMenu = menu;
    activeTriggerEl = anchorBtn;
  }

  function updateButtonVisual(btn) {
    if (!btn) return;
    const nextActive = currentLocale === "zh-CN" ? "zh" : "en";
    const nextLabel = currentLocale === "zh-CN" ? "汉化选项（中/英切换）" : "Localization Options (zh/en)";
    if (btn.getAttribute("data-active") !== nextActive) {
      btn.setAttribute("data-active", nextActive);
    }
    if (btn.getAttribute("aria-label") !== nextLabel) {
      btn.setAttribute("aria-label", nextLabel);
    }
    if (btn.hasAttribute("title")) {
      btn.removeAttribute("title");
    }
  }

  function isElementVisible(el) {
    if (!el || !el.isConnected) return false;
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0;
  }

  function findTitlebarAnchor() {
    if (typeof document === "undefined" || !document.body) return null;
    try { if (window.top !== window) return null; } catch (_) { return null; }
    if ((window.innerWidth || 0) < 520) return null;

    // 1. Prefer top-left nav cluster next to Toggle Sidebar / Go Back / Go Forward
    const navLabels = [
      'button[aria-label="Go Forward"]',
      'button[aria-label="前进"]',
      'button[aria-label="Go Back"]',
      'button[aria-label="后退"]',
      'button[aria-label="Toggle Sidebar"]',
      'button[aria-label="切换侧边栏"]',
    ];
    for (let i = 0; i < navLabels.length; i++) {
      const el = document.querySelector(navLabels[i]);
      if (!isElementVisible(el)) continue;
      const r = el.getBoundingClientRect();
      if (r.top >= 0 && r.top <= 56 && el.parentElement) {
        return { container: el.parentElement, insertBefore: el.nextSibling };
      }
    }

    // 2. Fallback to @container/titlebar right action group
    const tbs = document.querySelectorAll('[class*="@container/titlebar"], [class*="titlebar"]');
    for (let i = 0; i < tbs.length; i++) {
      const tb = tbs[i];
      if (!isElementVisible(tb)) continue;
      const r = tb.getBoundingClientRect();
      if (r.top < 0 || r.top > 48 || r.height < 24 || r.height > 56 || r.width < 300) continue;
      const rightEl = tb.querySelector('[class*="justify-end"]') || tb.lastElementChild;
      if (isElementVisible(rightEl)) {
        return { container: rightEl, insertBefore: rightEl.firstElementChild || null };
      }
    }

    return null;
  }

  function unmountTitlebarButton() {
    hideTooltip();
    if (titlebarButton) {
      if (activeTriggerEl === titlebarButton) closeOptionsMenu();
      titlebarButton.remove();
      titlebarButton = null;
    }
  }

  function unmountFloatingButton() {
    hideTooltip();
    if (floatingButton) {
      if (activeTriggerEl === floatingButton) closeOptionsMenu();
      floatingButton.remove();
      floatingButton = null;
    }
  }

  function mountTitlebarButton(anchor) {
    if (titlebarButton && titlebarButton.isConnected) {
      updateButtonVisual(titlebarButton);
      return true;
    }
    unmountTitlebarButton();
    ensureStyles();

    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "agy-i18n-btn";
    btn.setAttribute("data-i18n-skip", "1");
    btn.setAttribute("aria-haspopup", "menu");
    btn.appendChild(createTranslateSvg());
    updateButtonVisual(btn);
    bindTooltipEvents(btn);

    btn.addEventListener("click", (e) => {
      e.preventDefault();
      e.stopPropagation();
      openOptionsMenu(btn);
    });

    anchor.container.insertBefore(btn, anchor.insertBefore || null);
    titlebarButton = btn;
    return true;
  }

  function mountFloatingButton() {
    if (floatingButton && floatingButton.isConnected) {
      updateButtonVisual(floatingButton);
      syncUiTheme();
      return true;
    }
    if (!document.body) return false;
    unmountFloatingButton();
    ensureStyles();

    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "agy-i18n-float";
    btn.setAttribute("data-i18n-skip", "1");
    btn.setAttribute("data-agy-theme", detectAppDarkTheme() ? "dark" : "light");
    btn.setAttribute("aria-haspopup", "menu");
    btn.appendChild(createTranslateSvg());
    updateButtonVisual(btn);
    bindTooltipEvents(btn);

    let saved = null;
    try {
      saved = JSON.parse(localStorage.getItem(FLOAT_POS_KEY) || "null");
    } catch (_) {}
    const vw = window.innerWidth || 1280;
    const vh = window.innerHeight || 800;
    const initLeft = saved && typeof saved.left === "number" ? Math.min(Math.max(8, saved.left), vw - 42) : vw - 54;
    const initTop = saved && typeof saved.top === "number" ? Math.min(Math.max(8, saved.top), vh - 42) : vh - 88;
    btn.style.left = Math.round(initLeft) + "px";
    btn.style.top = Math.round(initTop) + "px";

    let drag = null;
    btn.addEventListener("pointerdown", (e) => {
      if (e.button !== 0) return;
      const r = btn.getBoundingClientRect();
      drag = { startX: e.clientX, startY: e.clientY, origLeft: r.left, origTop: r.top, moved: false };
      btn.setPointerCapture?.(e.pointerId);
    });
    btn.addEventListener("pointermove", (e) => {
      if (!drag) return;
      const dx = e.clientX - drag.startX;
      const dy = e.clientY - drag.startY;
      if (Math.abs(dx) > 4 || Math.abs(dy) > 4) drag.moved = true;
      if (drag.moved) {
        const w = window.innerWidth || 1280;
        const h = window.innerHeight || 800;
        const nextL = Math.min(Math.max(8, drag.origLeft + dx), w - 42);
        const nextT = Math.min(Math.max(8, drag.origTop + dy), h - 42);
        btn.style.left = Math.round(nextL) + "px";
        btn.style.top = Math.round(nextT) + "px";
      }
    });
    btn.addEventListener("pointerup", (e) => {
      if (!drag) return;
      const wasMoved = drag.moved;
      drag = null;
      if (wasMoved) {
        const r = btn.getBoundingClientRect();
        try {
          localStorage.setItem(FLOAT_POS_KEY, JSON.stringify({ left: r.left, top: r.top }));
        } catch (_) {}
      } else {
        e.stopPropagation();
        openOptionsMenu(btn);
      }
    });

    document.body.appendChild(btn);
    floatingButton = btn;
    return true;
  }

  function syncEntryUI() {
    if (typeof document === "undefined" || !document.body) return;
    const prevApplying = isApplying;
    isApplying = true;
    try {
      if (!pluginEnabled) {
        unmountTitlebarButton();
        unmountFloatingButton();
        closeOptionsMenu();
        hideTooltip();
        return;
      }
      if (entryMode === "titlebar") {
        const anchor = findTitlebarAnchor();
        if (anchor) {
          unmountFloatingButton();
          mountTitlebarButton(anchor);
          return;
        }
      }
      unmountTitlebarButton();
      mountFloatingButton();
    } finally {
      isApplying = prevApplying;
    }
  }

  function scheduleEntrySync() {
    if (entrySyncTimer) return;
    entrySyncTimer = setTimeout(() => {
      entrySyncTimer = null;
      syncEntryUI();
    }, 400);
  }

  /* ==================== Untranslated Collector ==================== */

  function collectAndExportUntranslated() {
    try {
      if (typeof document === "undefined" || !document.body) return;
      const found = new Set();
      const containers = document.body.querySelectorAll(UI_CHROME_SELECTOR);
      for (let i = 0; i < containers.length; i++) {
        const container = containers[i];
        if (shouldSkipAttrElement(container)) continue;
        const walker = document.createTreeWalker(container, 5);
        let cur = walker.currentNode;
        while (cur) {
          if (cur.nodeType === 3) {
            const p = cur.parentElement;
            if (p && !shouldSkipTextElement(p)) {
              const orig = origTextMap.get(cur) || cur.nodeValue;
              const trimmed = typeof orig === "string" ? orig.trim() : "";
              if (
                trimmed.length >= 2 &&
                trimmed.length <= 240 &&
                /[A-Za-z]{2,}/.test(trimmed) &&
                !/[\u4e00-\u9fff]/.test(trimmed) &&
                translateString(trimmed) === null
              ) {
                found.add(trimmed);
              }
            }
          } else if (cur.nodeType === 1 && !shouldSkipAttrElement(cur)) {
            for (let a = 0; a < ATTRS.length; a++) {
              const attr = ATTRS[a];
              if (!cur.hasAttribute(attr)) continue;
              const origAttr = (origAttrMap.get(cur) && origAttrMap.get(cur)[attr]) || cur.getAttribute(attr);
              const trimmed = typeof origAttr === "string" ? origAttr.trim() : "";
              if (
                trimmed.length >= 2 &&
                trimmed.length <= 240 &&
                /[A-Za-z]{2,}/.test(trimmed) &&
                !/[\u4e00-\u9fff]/.test(trimmed) &&
                translateString(trimmed) === null
              ) {
                found.add(trimmed);
              }
            }
          }
          cur = walker.nextNode();
        }
      }

      const items = Array.from(found).sort();
      ipc.invoke("i18n:save-untranslated", items).then((res) => {
        const total = res && typeof res.count === "number" ? res.count : items.length;
        const addedText = res && typeof res.added === "number" ? `（本次新增 ${res.added} 条）` : "";
        showToast(`已导出 ${total} 条未翻译词条${addedText}`);
      }).catch(() => {});
    } catch (_) {}
  }

  function startObserver() {
    if (typeof MutationObserver === "undefined" || typeof document === "undefined" || !document.body) {
      return;
    }

    const observer = new MutationObserver((mutations) => {
      if (isApplying) return;
      let hasExternalMutation = false;
      for (let i = 0; i < mutations.length; i++) {
        const m = mutations[i];
        const t = m.target;
        const targetEl = t && t.nodeType === 1 ? t : t && t.parentElement ? t.parentElement : null;
        if (targetEl && typeof targetEl.closest === "function" && targetEl.closest("[data-i18n-skip]")) {
          continue;
        }
        hasExternalMutation = true;
        if (m.type === "characterData") {
          dirtyNodes.add(t);
        } else if (m.type === "attributes") {
          dirtyNodes.add(t);
        } else if (m.type === "childList" && m.addedNodes) {
          for (let j = 0; j < m.addedNodes.length; j++) {
            dirtyNodes.add(m.addedNodes[j]);
          }
        }
      }
      if (dirtyNodes.size > 0) {
        scheduleFlush();
      }
      if (
        pluginEnabled &&
        hasExternalMutation &&
        ((entryMode === "titlebar" && (!titlebarButton || !titlebarButton.isConnected)) ||
          (entryMode === "floating" && (!floatingButton || !floatingButton.isConnected)))
      ) {
        scheduleEntrySync();
      }
    });

    observer.observe(document.body, {
      childList: true,
      subtree: true,
      characterData: true,
      attributes: true,
      attributeFilter: ATTRS,
    });

    fullPass();
    syncEntryUI();
    installThemeWatcher();
    syncUiTheme();
  }

  function registerEvents() {
    if (typeof window === "undefined" || typeof document === "undefined") return;

    document.addEventListener(
      "pointerdown",
      (e) => {
        if (!optionsMenu) return;
        const inMenu = optionsMenu.contains(e.target);
        const inTrigger = activeTriggerEl && (e.target === activeTriggerEl || activeTriggerEl.contains(e.target));
        if (!inMenu && !inTrigger) closeOptionsMenu();
      },
      true
    );

    window.addEventListener("blur", () => closeOptionsMenu());

    window.addEventListener(
      "keydown",
      (e) => {
        if (e.key === "Escape" && optionsMenu) {
          closeOptionsMenu();
          return;
        }
        if (!pluginEnabled) return;
        if ((e.ctrlKey || e.metaKey) && e.altKey && !e.shiftKey && (e.key === "L" || e.key === "l")) {
          e.preventDefault();
          e.stopPropagation();
          ipc.invoke("i18n:toggle-locale").then((next) => {
            showToast(next === "zh-CN" ? "已切换为：简体中文" : "Switched to: English");
          }).catch(() => {});
          return;
        }
        if ((e.ctrlKey || e.metaKey) && e.shiftKey && !e.altKey && (e.key === "U" || e.key === "u")) {
          e.preventDefault();
          e.stopPropagation();
          collectAndExportUntranslated();
        }
      },
      true
    );
  }

  ipc.on("i18n:locale-changed", (_event, bundle) => {
    compileBundle(bundle);
    fullPass();
    syncEntryUI();
    installThemeWatcher();
    syncUiTheme();
  });

  ipc.on("i18n:collect-untranslated", () => {
    collectAndExportUntranslated();
  });

  ipc.invoke("i18n:get-bundle")
    .then((bundle) => {
      compileBundle(bundle);
      if (typeof document !== "undefined") {
        if (document.readyState === "loading") {
          document.addEventListener("DOMContentLoaded", () => {
            startObserver();
            registerEvents();
          }, { once: true });
        } else {
          startObserver();
          registerEvents();
        }
      }
    })
    .catch(() => {});
})();
