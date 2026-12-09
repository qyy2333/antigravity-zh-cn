#!/usr/bin/env node
import fs from "fs";
import os from "os";
import path from "path";
import { fileURLToPath } from "url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PLUGIN_ROOT = path.resolve(__dirname, "..");
const SRC_I18N = path.join(PLUGIN_ROOT, "src", "i18n");

const MARKER_START = "/* ANTIGRAVITY_ZH_CN_START */";
const MARKER_END = "/* ANTIGRAVITY_ZH_CN_END */";

function parseArgs(argv) {
  const opts = { action: "install", target: null };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--uninstall" || a === "uninstall") opts.action = "uninstall";
    else if (a === "--status" || a === "status") opts.action = "status";
    else if (a === "--target" && argv[i + 1]) {
      opts.target = argv[++i];
    }
  }
  return opts;
}

function findAntigravityRoot(explicitTarget) {
  const candidates = [];
  if (explicitTarget) candidates.push(explicitTarget);

  if (process.platform === "win32") {
    const localAppData = process.env.LOCALAPPDATA || path.join(os.homedir(), "AppData", "Local");
    candidates.push(path.join(localAppData, "Programs", "antigravity"));
    candidates.push(path.join("C:\\Program Files", "Antigravity"));
  } else if (process.platform === "darwin") {
    candidates.push("/Applications/Antigravity.app/Contents");
    candidates.push(path.join(os.homedir(), "Applications", "Antigravity.app", "Contents"));
  } else {
    candidates.push("/opt/Antigravity");
    candidates.push("/usr/lib/antigravity");
  }

  for (const dir of candidates) {
    if (!dir) continue;
    const resourcesDir = path.join(dir, "resources");
    if (
      fs.existsSync(path.join(resourcesDir, "app.asar")) ||
      fs.existsSync(path.join(resourcesDir, "app.asar.orig.bak"))
    ) {
      return dir;
    }
    if (fs.existsSync(path.join(dir, "app.asar")) || fs.existsSync(path.join(dir, "app.asar.orig.bak"))) {
      return path.dirname(dir);
    }
  }
  return null;
}

function extractAsar(asarPath, destDir) {
  const fd = fs.openSync(asarPath, "r");
  try {
    const headerBuf = Buffer.alloc(16);
    fs.readSync(fd, headerBuf, 0, 16, 0);
    const sizeField = headerBuf.readUInt32LE(4);
    const strLen = headerBuf.readUInt32LE(12);
    const baseOffset = 8 + sizeField;

    const jsonBuf = Buffer.alloc(strLen);
    fs.readSync(fd, jsonBuf, 0, strLen, 16);
    const headerJson = JSON.parse(jsonBuf.toString("utf8"));

    let fileCount = 0;
    function walk(node, relDir) {
      if (!node || !node.files) return;
      const outDir = path.join(destDir, relDir);
      fs.mkdirSync(outDir, { recursive: true });
      for (const [name, entry] of Object.entries(node.files)) {
        const relPath = relDir ? path.join(relDir, name) : name;
        if (entry.files) {
          walk(entry, relPath);
        } else if (!entry.unpacked) {
          const size = Number(entry.size || 0);
          const offset = Number(entry.offset || 0);
          const outPath = path.join(destDir, relPath);
          const buf = Buffer.alloc(size);
          if (size > 0) {
            fs.readSync(fd, buf, 0, size, baseOffset + offset);
          }
          fs.writeFileSync(outPath, buf);
          fileCount++;
        }
      }
    }

    walk(headerJson, "");
    return fileCount;
  } finally {
    fs.closeSync(fd);
  }
}

function copyDirRecursive(srcDir, destDir) {
  if (!fs.existsSync(srcDir)) return 0;
  let count = 0;
  fs.mkdirSync(destDir, { recursive: true });
  for (const entry of fs.readdirSync(srcDir, { withFileTypes: true })) {
    const s = path.join(srcDir, entry.name);
    const d = path.join(destDir, entry.name);
    if (entry.isDirectory()) {
      count += copyDirRecursive(s, d);
    } else if (entry.isFile()) {
      fs.copyFileSync(s, d);
      count++;
    }
  }
  return count;
}

function stripMarkerBlock(content) {
  const escapedStart = MARKER_START.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const escapedEnd = MARKER_END.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const re = new RegExp(`\\r?\\n?${escapedStart}[\\s\\S]*?${escapedEnd}\\r?\\n?`, "g");
  return content.replace(re, "\n");
}

function patchMainJs(mainJsPath) {
  let content = stripMarkerBlock(fs.readFileSync(mainJsPath, "utf8"));
  const hook = `${MARKER_START}\ntry { require('./i18n/mainI18n').installMainI18n(); } catch (e) { console.error('[i18n-zh-cn]', e); }\n${MARKER_END}`;

  const anchor = 'const electron_1 = require("electron");';
  const altAnchor = "const electron_1 = require('electron');";
  let idx = content.indexOf(anchor);
  let anchorLen = anchor.length;
  if (idx === -1) {
    idx = content.indexOf(altAnchor);
    anchorLen = altAnchor.length;
  }

  if (idx !== -1) {
    const insertPos = idx + anchorLen;
    content = content.slice(0, insertPos) + "\n" + hook + content.slice(insertPos);
  } else {
    // Fallback: inject right after "use strict";
    const strictAnchor = '"use strict";';
    const sIdx = content.indexOf(strictAnchor);
    if (sIdx !== -1) {
      const insertPos = sIdx + strictAnchor.length;
      content = content.slice(0, insertPos) + "\n" + hook + content.slice(insertPos);
    } else {
      content = hook + "\n" + content;
    }
  }

  fs.writeFileSync(mainJsPath, content, "utf8");
}

function patchPreloadJs(preloadJsPath, rendererCode) {
  let content = stripMarkerBlock(fs.readFileSync(preloadJsPath, "utf8")).trimEnd();
  const block = `${MARKER_START}\n${rendererCode.trim()}\n${MARKER_END}\n`;
  fs.writeFileSync(preloadJsPath, content + "\n\n" + block, "utf8");
}

function readVersionInfo(rootDir) {
  const versionFile = path.join(rootDir, "version");
  let appVersion = "unknown";
  if (fs.existsSync(versionFile)) {
    appVersion = fs.readFileSync(versionFile, "utf8").trim();
  }
  const pluginJson = JSON.parse(fs.readFileSync(path.join(PLUGIN_ROOT, "plugin.json"), "utf8"));
  return { appVersion, pluginVersion: pluginJson.version || "1.0.0" };
}

function doInstall(rootDir) {
  const resourcesDir = path.join(rootDir, "resources");
  const asarPath = path.join(resourcesDir, "app.asar");
  const bakPath = path.join(resourcesDir, "app.asar.orig.bak");
  const unpackedDir = path.join(resourcesDir, "app.asar.unpacked");
  const appDir = path.join(resourcesDir, "app");

  const sourceAsar = fs.existsSync(bakPath) ? bakPath : asarPath;
  if (!fs.existsSync(sourceAsar)) {
    throw new Error(`Missing app.asar or app.asar.orig.bak in ${resourcesDir}`);
  }

  if (fs.existsSync(appDir)) {
    fs.rmSync(appDir, { recursive: true, force: true });
  }

  const extracted = extractAsar(sourceAsar, appDir);
  const copiedUnpacked = copyDirRecursive(unpackedDir, appDir);

  const i18nDest = path.join(appDir, "dist", "i18n");
  fs.mkdirSync(i18nDest, { recursive: true });
  fs.copyFileSync(path.join(SRC_I18N, "mainI18n.js"), path.join(i18nDest, "mainI18n.js"));
  fs.copyFileSync(path.join(SRC_I18N, "dict-zh-cn.json"), path.join(i18nDest, "dict-zh-cn.json"));

  const mainJsPath = path.join(appDir, "dist", "main.js");
  const preloadJsPath = path.join(appDir, "dist", "preload.js");
  if (!fs.existsSync(mainJsPath) || !fs.existsSync(preloadJsPath)) {
    throw new Error(`Missing dist/main.js or dist/preload.js in ${appDir}`);
  }

  const rendererCode = fs.readFileSync(path.join(SRC_I18N, "rendererI18n.js"), "utf8");
  patchMainJs(mainJsPath);
  patchPreloadJs(preloadJsPath, rendererCode);

  const { appVersion, pluginVersion } = readVersionInfo(rootDir);
  const meta = {
    appVersion,
    pluginVersion,
    installedAt: new Date().toISOString(),
    mode: "resources/app",
  };
  fs.writeFileSync(path.join(i18nDest, "meta.json"), JSON.stringify(meta, null, 2), "utf8");

  let asarLocked = false;
  if (fs.existsSync(asarPath)) {
    if (fs.existsSync(bakPath)) {
      // Old app.asar exists alongside backup (e.g., after an Antigravity update)
      try {
        fs.unlinkSync(asarPath);
      } catch (err) {
        if (err && (err.code === "EBUSY" || err.code === "EPERM")) {
          asarLocked = true;
        } else {
          throw err;
        }
      }
    } else {
      try {
        fs.renameSync(asarPath, bakPath);
      } catch (err) {
        if (err && (err.code === "EBUSY" || err.code === "EPERM")) {
          asarLocked = true;
        } else {
          throw err;
        }
      }
    }
  }

  const active = !fs.existsSync(asarPath);
  console.log(JSON.stringify({
    ok: true,
    action: "install",
    active,
    asarLocked,
    nextAction: asarLocked ? "run apply-and-restart.cmd" : "restart Antigravity",
    rootDir,
    appVersion,
    pluginVersion,
    extractedFiles: extracted,
    unpackedFiles: copiedUnpacked,
    appDir,
  }, null, 2));
}

function doUninstall(rootDir) {
  const resourcesDir = path.join(rootDir, "resources");
  const appDir = path.join(resourcesDir, "app");
  const asarPath = path.join(resourcesDir, "app.asar");
  const bakPath = path.join(resourcesDir, "app.asar.orig.bak");
  const existed = fs.existsSync(appDir);
  if (existed) {
    fs.rmSync(appDir, { recursive: true, force: true });
  }
  let restoredAsar = false;
  if (fs.existsSync(bakPath) && !fs.existsSync(asarPath)) {
    fs.renameSync(bakPath, asarPath);
    restoredAsar = true;
  }
  console.log(JSON.stringify({
    ok: true,
    action: "uninstall",
    rootDir,
    removedAppDir: existed,
    restoredAsar,
  }, null, 2));
}

function doStatus(rootDir) {
  const resourcesDir = path.join(rootDir, "resources");
  const appDir = path.join(resourcesDir, "app");
  const asarPath = path.join(resourcesDir, "app.asar");
  const bakPath = path.join(resourcesDir, "app.asar.orig.bak");
  const mainJsPath = path.join(appDir, "dist", "main.js");
  const preloadJsPath = path.join(appDir, "dist", "preload.js");
  const metaPath = path.join(appDir, "dist", "i18n", "meta.json");
  const dictPath = path.join(appDir, "dist", "i18n", "dict-zh-cn.json");
  const userConfigPath = path.join(os.homedir(), ".gemini", "antigravity", "i18n-zh-cn", "config.json");

  const { appVersion, pluginVersion } = readVersionInfo(rootDir);
  const mainHooked = fs.existsSync(mainJsPath) && fs.readFileSync(mainJsPath, "utf8").includes(MARKER_START);
  const preloadHooked = fs.existsSync(preloadJsPath) && fs.readFileSync(preloadJsPath, "utf8").includes(MARKER_START);
  const asarBlocked = fs.existsSync(asarPath);
  const installed = fs.existsSync(appDir) && mainHooked && preloadHooked;
  const active = installed && !asarBlocked;
  const meta = fs.existsSync(metaPath) ? JSON.parse(fs.readFileSync(metaPath, "utf8")) : null;
  const dict = fs.existsSync(dictPath) ? JSON.parse(fs.readFileSync(dictPath, "utf8")) : null;
  const userCfg = fs.existsSync(userConfigPath)
    ? JSON.parse(fs.readFileSync(userConfigPath, "utf8"))
    : { locale: "zh-CN (default)" };

  console.log(JSON.stringify({
    rootDir,
    currentAppVersion: appVersion,
    pluginVersion,
    installed,
    active,
    asarBlocked,
    hasBackupAsar: fs.existsSync(bakPath),
    needsReapply: Boolean(meta && meta.appVersion !== appVersion),
    mainHooked,
    preloadHooked,
    dictExactCount: dict ? Object.keys(dict.exact || {}).length : 0,
    dictPatternCount: dict ? (dict.patterns || []).length : 0,
    locale: userCfg.locale || "zh-CN",
    meta,
  }, null, 2));
}

const opts = parseArgs(process.argv.slice(2));
const rootDir = findAntigravityRoot(opts.target);
if (!rootDir) {
  console.error("ERROR: Could not locate Antigravity installation directory. Pass --target <dir>.");
  process.exit(1);
}

if (opts.action === "uninstall") doUninstall(rootDir);
else if (opts.action === "status") doStatus(rootDir);
else doInstall(rootDir);
