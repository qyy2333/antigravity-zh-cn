"use strict";

const fs = require("fs");
const os = require("os");
const path = require("path");

const CONFIG_DIR = path.join(os.homedir(), ".gemini", "antigravity", "i18n-zh-cn");
const CONFIG_PATH = path.join(CONFIG_DIR, "config.json");
const CUSTOM_DICT_PATH = path.join(CONFIG_DIR, "custom.json");
const UNTRANSLATED_PATH = path.join(CONFIG_DIR, "untranslated.json");
const PLUGIN_DICT_PATH = path.join(
  os.homedir(),
  ".gemini",
  "config",
  "plugins",
  "antigravity-zh-cn",
  "src",
  "i18n",
  "dict-zh-cn.json"
);
const BUILTIN_DICT_PATH = path.join(__dirname, "dict-zh-cn.json");
const AGY_CONFIG_DIR = path.join(os.homedir(), ".gemini", "config");
const AGY_CONFIG_PATH = path.join(AGY_CONFIG_DIR, "config.json");
const LANG_MENU_ID = "antigravity-i18n-language";

function readJsonSafe(filePath, fallback) {
  try {
    if (!fs.existsSync(filePath)) return fallback;
    return JSON.parse(fs.readFileSync(filePath, "utf8"));
  } catch (err) {
    console.warn(`[i18n-zh-cn] Failed to read ${filePath}:`, err.message);
    return fallback;
  }
}

function isPluginEnabled() {
  const cfg = readJsonSafe(AGY_CONFIG_PATH, null);
  const entry = cfg && cfg.plugins && cfg.plugins["antigravity-zh-cn"];
  if (!entry || typeof entry !== "object") return true;
  if (entry.disabled === true || entry.enabled === false) return false;
  return true;
}

function getPrefs() {
  const cfg = readJsonSafe(CONFIG_PATH, {});
  return {
    locale: cfg && cfg.locale === "en" ? "en" : "zh-CN",
    keepEnglishOptions: Boolean(cfg && cfg.keepEnglishOptions),
    shortTimeUnits: Boolean(cfg && cfg.shortTimeUnits),
    entryMode: cfg && cfg.entryMode === "floating" ? "floating" : "titlebar",
  };
}

function savePrefs(patch) {
  const current = getPrefs();
  const next = {
    locale: patch && patch.locale !== undefined ? (patch.locale === "en" ? "en" : "zh-CN") : current.locale,
    keepEnglishOptions:
      patch && patch.keepEnglishOptions !== undefined
        ? Boolean(patch.keepEnglishOptions)
        : current.keepEnglishOptions,
    shortTimeUnits:
      patch && patch.shortTimeUnits !== undefined
        ? Boolean(patch.shortTimeUnits)
        : current.shortTimeUnits,
    entryMode:
      patch && patch.entryMode !== undefined
        ? (patch.entryMode === "floating" ? "floating" : "titlebar")
        : current.entryMode,
  };
  try {
    fs.mkdirSync(CONFIG_DIR, { recursive: true });
    const existing = readJsonSafe(CONFIG_PATH, {});
    fs.writeFileSync(CONFIG_PATH, JSON.stringify({ ...existing, ...next }, null, 2), "utf8");
  } catch (err) {
    console.error("[i18n-zh-cn] Failed to save config:", err.message);
  }
  return next;
}

function getLocale() {
  return getPrefs().locale;
}

function saveLocale(locale) {
  return savePrefs({ locale }).locale;
}

function resolveBaseDictPath() {
  if (fs.existsSync(PLUGIN_DICT_PATH)) return PLUGIN_DICT_PATH;
  return BUILTIN_DICT_PATH;
}

function loadDictionary() {
  const base = readJsonSafe(resolveBaseDictPath(), { exact: {}, patterns: [] });
  const custom = readJsonSafe(CUSTOM_DICT_PATH, { exact: {}, patterns: [] });

  const exact = Object.assign(
    {},
    base && typeof base.exact === "object" ? base.exact : {},
    custom && typeof custom.exact === "object" ? custom.exact : {}
  );

  const exactLower = Object.create(null);
  for (const [k, v] of Object.entries(exact)) {
    const lk = k.toLowerCase();
    if (!(lk in exactLower)) exactLower[lk] = v;
  }

  const patterns = [
    ...(Array.isArray(custom.patterns) ? custom.patterns : []),
    ...(Array.isArray(base.patterns) ? base.patterns : []),
  ];

  const compiledPatterns = [];
  for (const p of patterns) {
    if (!p || typeof p.regex !== "string" || typeof p.replace !== "string") continue;
    try {
      compiledPatterns.push({
        regex: new RegExp(p.regex, p.flags || ""),
        replace: p.replace,
        rawRegex: p.regex,
        flags: p.flags || "",
      });
    } catch (_) {
      // Skip invalid user regex
    }
  }

  return {
    exact,
    exactLower,
    compiledPatterns,
    rawPatterns: patterns,
  };
}

function lookupCore(trimmed, dict) {
  if (Object.prototype.hasOwnProperty.call(dict.exact, trimmed)) {
    return dict.exact[trimmed];
  }
  const lower = trimmed.toLowerCase();
  if (dict.exactLower && Object.prototype.hasOwnProperty.call(dict.exactLower, lower)) {
    return dict.exactLower[lower];
  }
  for (const p of dict.compiledPatterns) {
    if (p.regex.test(trimmed)) {
      return trimmed.replace(p.regex, p.replace);
    }
  }
  return null;
}

function translateText(text, dict, locale) {
  if (locale !== "zh-CN" || typeof text !== "string" || !text) return text;
  const trimmed = text.trim();
  if (!trimmed) return text;

  let translated = lookupCore(trimmed, dict);

  if (translated === null) {
    const suffixMatch = trimmed.match(/^(.+?)(\s*(?:\.\.\.|…|:))$/);
    if (suffixMatch) {
      const stem = suffixMatch[1].trim();
      const rawSuffix = suffixMatch[2].trim();
      const stemTranslated = lookupCore(stem, dict);
      if (stemTranslated !== null) {
        const zhSuffix = rawSuffix === ":" ? "：" : "...";
        translated = stemTranslated + zhSuffix;
      }
    }
  }

  if (translated === null || translated === undefined) return text;
  const lead = text.match(/^\s*/)[0];
  const trail = text.match(/\s*$/)[0];
  return lead + translated + trail;
}

function createLanguageSubmenu(prefs, actions) {
  const isZh = prefs.locale === "zh-CN";
  return {
    id: LANG_MENU_ID,
    label: isZh ? "语言 / Language" : "Language / 语言",
    submenu: [
      {
        label: "简体中文",
        type: "radio",
        checked: isZh,
        click: () => actions.setPrefs({ locale: "zh-CN" }),
      },
      {
        label: "English",
        type: "radio",
        checked: !isZh,
        click: () => actions.setPrefs({ locale: "en" }),
      },
      { type: "separator" },
      {
        label: isZh ? "选项名保留英文" : "Keep Option Names in English",
        type: "checkbox",
        checked: Boolean(prefs.keepEnglishOptions),
        click: (menuItem) => actions.setPrefs({ keepEnglishOptions: Boolean(menuItem.checked) }),
      },
      {
        label: isZh ? "时间单位保留 d/h/m" : "Short Time Units (d/h/m)",
        type: "checkbox",
        checked: Boolean(prefs.shortTimeUnits),
        click: (menuItem) => actions.setPrefs({ shortTimeUnits: Boolean(menuItem.checked) }),
      },
      {
        label: isZh ? "重载词典 (热更新)" : "Reload Dictionary",
        click: () => actions.reload(),
      },
      {
        label: isZh ? "导出未翻译词条 (Ctrl+Shift+U)" : "Export Untranslated (Ctrl+Shift+U)",
        click: () => actions.exportUntranslated(),
      },
    ],
  };
}

function isAppMenuTemplate(template) {
  if (!Array.isArray(template) || template.length < 2) return false;
  const labels = new Set(
    template.map((item) => (item && typeof item.label === "string" ? item.label : ""))
  );
  return (
    labels.has("File") ||
    labels.has("Edit") ||
    labels.has("View") ||
    labels.has("Help") ||
    labels.has("Window")
  );
}

function isTrayMenuTemplate(template) {
  if (!Array.isArray(template) || template.length < 2) return false;
  return template.some(
    (item) =>
      item &&
      (item.id === "running-agents" ||
        item.label === "Quit" ||
        item.label === "No agents running")
  );
}

function cloneAndTranslateTemplate(template, dict, locale) {
  if (!Array.isArray(template)) return template;
  return template.map((item) => {
    if (!item || typeof item !== "object") return item;
    const copy = { ...item };
    if (typeof copy.label === "string") {
      copy.label = translateText(copy.label, dict, locale);
    }
    if (typeof copy.toolTip === "string") {
      copy.toolTip = translateText(copy.toolTip, dict, locale);
    }
    if (Array.isArray(copy.submenu)) {
      copy.submenu = cloneAndTranslateTemplate(copy.submenu, dict, locale);
    }
    return copy;
  });
}

function isLocalPluginSubframeUrl(url) {
  return typeof url === "string" && /^https?:\/\/(127\.0\.0\.1|localhost)(:\d+)?\//i.test(url);
}

function buildSubframeScript(payload) {
  const safePayload = JSON.stringify({
    locale: payload.locale,
    keepEnglishOptions: Boolean(payload.keepEnglishOptions),
    shortTimeUnits: Boolean(payload.shortTimeUnits),
    exact: payload.exact || {},
    patterns: payload.patterns || [],
  });
  return `(function(){
    var P=${safePayload};
    if(!window.__AGY_SUBFRAME_I18N__){
      var SKIP="script,style,noscript,svg,code,pre,kbd,samp,textarea,.monaco-editor,.xterm,[contenteditable='true']";
      var ATTRS=["placeholder","data-placeholder","title","aria-label"];
      var KEEP_OPT={"turbo":1,"auto":1,"ask":1,"deny":1,"allow":1,"always ask":1,"always proceed":1,"request review":1,"require review":1,"proceed in sandbox":1,"strict":1,"planning":1,"fast":1,"execution":1,"low":1,"medium":1,"high":1,"off":1,"on":1,"default":1,"custom":1,"system":1,"light":1,"dark":1,"allow once":1,"always allow":1,"never allow":1,"queue":1,"manual":1,"safe":1,"balanced":1};
      var origT=new WeakMap(), lastT=new WeakMap(), origA=new WeakMap(), lastA=new WeakMap();
      var state={locale:"zh-CN",keepEnglishOptions:false,shortTimeUnits:false,exact:{},lower:{},pats:[]}, applying=false, dirty=new Set(), sched=false;
      function compile(b){
        state.locale=b.locale==="en"?"en":"zh-CN";
        state.keepEnglishOptions=!!b.keepEnglishOptions;
        state.shortTimeUnits=!!b.shortTimeUnits;
        state.exact=b.exact||{};
        state.lower={};
        for(var k in state.exact){
          if(Object.prototype.hasOwnProperty.call(state.exact,k)){
            var lk=k.toLowerCase();
            if(!(lk in state.lower)) state.lower[lk]=state.exact[k];
          }
        }
        state.pats=[];
        for(var i=0;i<(b.patterns||[]).length;i++){
          var p=b.patterns[i];
          try{state.pats.push({r:new RegExp(p.regex,p.flags||""),rep:p.replace});}catch(_){}
        }
      }
      function toZhDur(raw,spaced){
        var uMap={y:"年",mo:"个月",w:"周",d:"天",h:"小时",m:"分钟",s:"秒"};
        return raw.replace(/(\\d+)\\s*(mo|y|w|d|h|m|s)\\b/gi,function(_,n,u){return n+(spaced?" ":"")+(uMap[u.toLowerCase()]||u);}).replace(/\\s+/g," ").trim();
      }
      function trTime(t){
        var m=t.match(/^Worked for\\s+(\\d+(?:d|h|m|s)(?:\\s+\\d+(?:h|m|s)){0,2})$/i);
        if(m)return "已耗时 "+(state.shortTimeUnits?m[1]:toZhDur(m[1],true));
        if(/^just now$/i.test(t))return state.shortTimeUnits?"just now":"刚刚";
        if(t==="now")return state.shortTimeUnits?"now":"刚刚";
        m=t.match(/^(\\d+(?:mo|y|w|d|h|m|s))\\s+ago$/i);
        if(m)return (state.shortTimeUnits?m[1]:toZhDur(m[1],true))+(state.shortTimeUnits?" 前":"前");
        if(/^\\d+(?:mo|y|w|d|h|m|s)$/.test(t))return state.shortTimeUnits?null:toZhDur(t,false);
        return null;
      }
      function tr(raw){
        if(typeof raw!=="string"||!raw)return null;
        var t=raw.trim(); if(!t)return null;
        if(state.keepEnglishOptions&&KEEP_OPT[t.toLowerCase()])return null;
        var out=trTime(t);
        if(out===null){
          out=Object.prototype.hasOwnProperty.call(state.exact,t)?state.exact[t]:
              (Object.prototype.hasOwnProperty.call(state.lower,t.toLowerCase())?state.lower[t.toLowerCase()]:null);
        }
        if(out===null){
          for(var i=0;i<state.pats.length;i++){
            if(state.pats[i].r.test(t)){out=t.replace(state.pats[i].r,state.pats[i].rep);break;}
          }
        }
        if(out===null)return null;
        return raw.match(/^\\s*/)[0]+out+raw.match(/\\s*$/)[0];
      }
      function skip(el){return !el||el.nodeType!==1||(el.closest&&!!el.closest(SKIP));}
      function doText(n){
        if(!n||n.nodeType!==3||skip(n.parentElement))return;
        var c=n.nodeValue; if(typeof c!=="string"||!c.trim())return;
        if(!origT.has(n)||(c!==lastT.get(n)&&c!==origT.get(n))) origT.set(n,c);
        var o=origT.get(n);
        if(state.locale==="en"){if(c!==o){lastT.set(n,o);n.nodeValue=o;}return;}
        var v=tr(o);
        if(v){if(c!==v){lastT.set(n,v);n.nodeValue=v;}}else if(c!==o){lastT.set(n,o);n.nodeValue=o;}
      }
      function doAttr(el){
        if(skip(el))return;
        var os=origA.get(el), ls=lastA.get(el);
        for(var i=0;i<ATTRS.length;i++){
          var a=ATTRS[i]; if(!el.hasAttribute(a))continue;
          var c=el.getAttribute(a); if(typeof c!=="string"||!c.trim())continue;
          if(!os){os={};origA.set(el,os);} if(!ls){ls={};lastA.set(el,ls);}
          if(os[a]===undefined||(c!==ls[a]&&c!==os[a])) os[a]=c;
          var o=os[a];
          if(state.locale==="en"){if(c!==o){ls[a]=o;el.setAttribute(a,o);}continue;}
          var v=tr(o);
          if(v){if(c!==v){ls[a]=v;el.setAttribute(a,v);}}else if(c!==o){ls[a]=o;el.setAttribute(a,o);}
        }
      }
      function walk(r){
        if(!r)return;
        if(r.nodeType===3){doText(r);return;}
        if(r.nodeType!==1&&r.nodeType!==9)return;
        if(r.nodeType===1){if(skip(r))return;doAttr(r);}
        var tg=r.nodeType===9?(r.body||r.documentElement):r; if(!tg)return;
        var w=document.createTreeWalker(tg,5), cur=w.currentNode;
        while(cur){if(cur.nodeType===3)doText(cur);else if(cur.nodeType===1)doAttr(cur);cur=w.nextNode();}
      }
      function flush(){
        sched=false; if(applying)return; applying=true;
        try{dirty.forEach(walk);dirty.clear();}finally{applying=false;}
      }
      if(typeof MutationObserver!=="undefined"&&document.body){
        new MutationObserver(function(ms){
          if(applying)return;
          for(var i=0;i<ms.length;i++){
            var m=ms[i];
            if(m.type==="characterData"||m.type==="attributes")dirty.add(m.target);
            else if(m.type==="childList"&&m.addedNodes){for(var j=0;j<m.addedNodes.length;j++)dirty.add(m.addedNodes[j]);}
          }
          if(dirty.size>0&&!sched){sched=true;requestAnimationFrame(flush);}
        }).observe(document.body,{childList:true,subtree:true,characterData:true,attributes:true,attributeFilter:ATTRS});
      }
      window.__AGY_SUBFRAME_I18N__={update:function(b){compile(b);if(document.body){dirty.clear();dirty.add(document.body);flush();}}};
    }
    window.__AGY_SUBFRAME_I18N__.update(P);
  })();`;
}

function injectSubframeI18n(frame, payload) {
  try {
    if (!frame || frame.isDestroyed?.() || !isLocalPluginSubframeUrl(frame.url)) return;
    if (typeof frame.executeJavaScript !== "function") return;
    Promise.resolve(frame.executeJavaScript(buildSubframeScript(payload), false)).catch(() => {});
  } catch (_) {}
}

function installMainI18n(electronOverride) {
  if (global.__ANTIGRAVITY_I18N_INSTALLED__) return;
  global.__ANTIGRAVITY_I18N_INSTALLED__ = true;

  const electron = electronOverride || require("electron");
  const { app, Menu, Tray, ipcMain, webContents } = electron;

  let currentPrefs = getPrefs();
  let lastAppMenuTemplate = null;
  let lastTrayInstance = null;
  let lastTrayMenuTemplate = null;
  console.log(`[i18n-zh-cn] initialized (locale=${currentPrefs.locale}, dict=${resolveBaseDictPath()})`);

  if (Tray && Tray.prototype && typeof Tray.prototype.setContextMenu === "function" && !Tray.prototype.__agyI18nWrapped) {
    Tray.prototype.__agyI18nWrapped = true;
    const origSetContextMenu = Tray.prototype.setContextMenu;
    Tray.prototype.setContextMenu = function patchedSetContextMenu(menu) {
      lastTrayInstance = this;
      return origSetContextMenu.call(this, menu);
    };
  }

  function buildBundlePayload(prefs) {
    const pluginEnabled = isPluginEnabled();
    const dict = loadDictionary();
    return {
      pluginEnabled,
      locale: pluginEnabled ? prefs.locale : "en",
      keepEnglishOptions: prefs.keepEnglishOptions,
      shortTimeUnits: prefs.shortTimeUnits,
      entryMode: prefs.entryMode,
      exact: dict.exact,
      patterns: dict.rawPatterns,
    };
  }

  function broadcastState(prefs) {
    currentPrefs = prefs || getPrefs();
    const payload = buildBundlePayload(currentPrefs);

    try {
      if (webContents && typeof webContents.getAllWebContents === "function") {
        for (const wc of webContents.getAllWebContents()) {
          if (wc && !wc.isDestroyed()) {
            wc.send("i18n:locale-changed", payload);
            const frames = wc.mainFrame?.framesInSubtree;
            if (Array.isArray(frames)) {
              for (const frame of frames) {
                if (frame !== wc.mainFrame && isLocalPluginSubframeUrl(frame.url)) {
                  injectSubframeI18n(frame, payload);
                }
              }
            }
          }
        }
      }
    } catch (err) {
      console.warn("[i18n-zh-cn] Broadcast failed:", err.message);
    }

    try {
      if (lastAppMenuTemplate && Menu && typeof Menu.setApplicationMenu === "function") {
        Menu.setApplicationMenu(Menu.buildFromTemplate(lastAppMenuTemplate));
      }
    } catch (err) {
      console.warn("[i18n-zh-cn] App menu rebuild failed:", err.message);
    }

    try {
      if (
        lastTrayInstance &&
        !lastTrayInstance.isDestroyed?.() &&
        lastTrayMenuTemplate &&
        Menu &&
        typeof Menu.buildFromTemplate === "function"
      ) {
        lastTrayInstance.setContextMenu(Menu.buildFromTemplate(lastTrayMenuTemplate));
      }
    } catch (err) {
      console.warn("[i18n-zh-cn] Tray menu rebuild failed:", err.message);
    }
    return payload;
  }

  if (app && typeof app.on === "function") {
    app.on("web-contents-created", (_event, wc) => {
      if (!wc || typeof wc.on !== "function") return;
      wc.on("did-frame-finish-load", (_ev, isMainFrame) => {
        if (isMainFrame) return;
        const frames = wc.mainFrame?.framesInSubtree;
        if (!Array.isArray(frames)) return;
        const payload = buildBundlePayload(getPrefs());
        for (const frame of frames) {
          if (frame !== wc.mainFrame && isLocalPluginSubframeUrl(frame.url)) {
            injectSubframeI18n(frame, payload);
          }
        }
      });
    });
  }

  function applyPrefs(patch) {
    const saved = savePrefs(patch);
    broadcastState(saved);
    return saved;
  }

  function triggerExportUntranslated() {
    try {
      if (webContents && typeof webContents.getAllWebContents === "function") {
        const focused = webContents.getFocusedWebContents ? webContents.getFocusedWebContents() : null;
        if (focused && !focused.isDestroyed()) {
          focused.send("i18n:collect-untranslated");
          return;
        }
        for (const wc of webContents.getAllWebContents()) {
          if (wc && !wc.isDestroyed()) {
            wc.send("i18n:collect-untranslated");
            break;
          }
        }
      }
    } catch (err) {
      console.warn("[i18n-zh-cn] Export trigger failed:", err.message);
    }
  }

  const menuActions = {
    setPrefs: applyPrefs,
    reload: () => broadcastState(getPrefs()),
    exportUntranslated: triggerExportUntranslated,
  };

  let watchTimer = null;
  const scheduleHotReload = () => {
    if (watchTimer) clearTimeout(watchTimer);
    watchTimer = setTimeout(() => {
      watchTimer = null;
      broadcastState(getPrefs());
    }, 300);
  };

  try {
    fs.mkdirSync(CONFIG_DIR, { recursive: true });
    fs.watch(CONFIG_DIR, (_eventType, filename) => {
      if (!filename || filename === "custom.json" || filename === "config.json") {
        scheduleHotReload();
      }
    });
  } catch (_) {}

  try {
    const pluginDictDir = path.dirname(PLUGIN_DICT_PATH);
    if (fs.existsSync(pluginDictDir)) {
      fs.watch(pluginDictDir, (_eventType, filename) => {
        if (!filename || filename === "dict-zh-cn.json") {
          scheduleHotReload();
        }
      });
    }
  } catch (_) {}

  try {
    if (fs.existsSync(AGY_CONFIG_DIR)) {
      fs.watch(AGY_CONFIG_DIR, (_eventType, filename) => {
        if (!filename || filename === "config.json") {
          scheduleHotReload();
        }
      });
    }
  } catch (_) {}

  if (Menu && typeof Menu.buildFromTemplate === "function") {
    const origBuildFromTemplate = Menu.buildFromTemplate.bind(Menu);
    const origSetAppMenu =
      typeof Menu.setApplicationMenu === "function"
        ? Menu.setApplicationMenu.bind(Menu)
        : null;

    Menu.buildFromTemplate = function patchedBuildFromTemplate(template) {
      if (!Array.isArray(template)) {
        return origBuildFromTemplate(template);
      }

      const pluginEnabled = isPluginEnabled();
      const hasLangItem = template.some((i) => i && i.id === LANG_MENU_ID);
      const isApp = isAppMenuTemplate(template);
      const isTray = !isApp && isTrayMenuTemplate(template);

      if (isApp && !hasLangItem) {
        lastAppMenuTemplate = template;
      }
      if (isTray && !hasLangItem) {
        lastTrayMenuTemplate = template;
      }

      if (!pluginEnabled) {
        return origBuildFromTemplate(template);
      }

      const dict = loadDictionary();
      const translated = cloneAndTranslateTemplate(template, dict, currentPrefs.locale);

      if (!hasLangItem && (isApp || isTray)) {
        const langItem = createLanguageSubmenu(currentPrefs, menuActions);
        if (isTray) {
          const quitIdx = translated.findIndex(
            (i) => i && (i.label === "Quit" || i.label === "退出")
          );
          if (quitIdx > 0) {
            translated.splice(quitIdx, 0, langItem);
          } else {
            translated.push(langItem);
          }
        } else {
          translated.push(langItem);
        }
      }

      return origBuildFromTemplate(translated);
    };

    if (origSetAppMenu) {
      Menu.setApplicationMenu = function patchedSetApplicationMenu(menu) {
        return origSetAppMenu(menu);
      };
    }
  }

  if (ipcMain && typeof ipcMain.handle === "function") {
    const safeHandle = (channel, handler) => {
      try {
        ipcMain.removeHandler?.(channel);
      } catch (_) {}
      ipcMain.handle(channel, handler);
    };

    safeHandle("i18n:get-bundle", () => {
      currentPrefs = getPrefs();
      return buildBundlePayload(currentPrefs);
    });

    safeHandle("i18n:set-locale", (_event, nextLocale) => {
      return applyPrefs({ locale: nextLocale }).locale;
    });

    safeHandle("i18n:set-prefs", (_event, patch) => {
      return applyPrefs(patch);
    });

    safeHandle("i18n:reload-dict", () => {
      broadcastState(getPrefs());
      return { ok: true };
    });

    safeHandle("i18n:toggle-locale", () => {
      const next = getPrefs().locale === "zh-CN" ? "en" : "zh-CN";
      return applyPrefs({ locale: next }).locale;
    });

    safeHandle("i18n:save-untranslated", (_event, items) => {
      const list = Array.isArray(items) ? items : [];
      fs.mkdirSync(CONFIG_DIR, { recursive: true });
      const existing = readJsonSafe(UNTRANSLATED_PATH, { exact: {} });
      const dict = loadDictionary();
      const merged = Object.create(null);

      const isNoise = (s) =>
        /^[a-zA-Z]:\\/.test(s) ||
        /^\/[^\s]*$/.test(s) ||
        /^[^\s]+\.(json|js|mjs|ts|md|cmd|ps1|log|py|txt)$/i.test(s);

      if (existing && existing.exact && typeof existing.exact === "object") {
        for (const k of Object.keys(existing.exact)) {
          const t = typeof k === "string" ? k.trim() : "";
          if (t && !isNoise(t) && translateText(t, dict, "zh-CN") === t) {
            merged[t] = existing.exact[k] || "";
          }
        }
      }

      let added = 0;
      for (const s of list) {
        const t = typeof s === "string" ? s.trim() : "";
        if (!t || isNoise(t)) continue;
        if (translateText(t, dict, "zh-CN") !== t) continue;
        if (!Object.prototype.hasOwnProperty.call(merged, t)) {
          merged[t] = "";
          added++;
        }
      }

      const sorted = {};
      for (const k of Object.keys(merged).sort()) {
        sorted[k] = merged[k];
      }

      fs.writeFileSync(
        UNTRANSLATED_PATH,
        JSON.stringify({ exact: sorted }, null, 2),
        "utf8"
      );
      return { path: UNTRANSLATED_PATH, count: Object.keys(sorted).length, added };
    });
  }
}

module.exports = {
  installMainI18n,
  translateText,
  loadDictionary,
  getPrefs,
  savePrefs,
  getLocale,
  saveLocale,
};
