---
name: zh-cn-manager
description: 管理 Antigravity 简体中文内置汉化插件：检查安装与激活状态、指引首次使用执行 apply-and-restart.cmd、处理 Ctrl+Shift+U 导出的未翻译词条并热重载、在 Antigravity 更新后重新应用或卸载还原。
---

# Antigravity 简体中文内置汉化管理 (v1.1.0)

插件目录：`~/.gemini/config/plugins/antigravity-zh-cn/`

## 1. 首次使用指引

第一次使用本插件时，因为 Electron 优先加载并锁定 `resources\app.asar`，必须**执行一次**一键激活脚本（不能只靠重启）：

- 双击运行 `~/.gemini/config/plugins/antigravity-zh-cn/scripts/apply-and-restart.cmd`
- 或在外部 PowerShell 执行：

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File "$env:USERPROFILE\.gemini\config\plugins\antigravity-zh-cn\scripts\apply-and-restart.ps1"
```

激活后：`app.asar` 会备份为 `app.asar.orig.bak`，之后日常修改词典会自动热重载，**不再需要跑脚本或重启**。

## 2. 补全漏翻词条工作流（零脚本）

1. 用户在界面中按 `Ctrl+Shift+U`（或通过托盘菜单 **语言 / Language -> 导出未翻译词条**），生成 `%USERPROFILE%\.gemini\antigravity\i18n-zh-cn\untranslated.json`。
2. 读取 `untranslated.json`，过滤掉项目名、模型名、文件路径等专有名词后，将其余 UI 词条翻译并写入 `src/i18n/dict-zh-cn.json`（同时同步一份到 `resources\app\dist\i18n\dict-zh-cn.json`）。
3. `mainI18n.js` 的 `fs.watch` 会自动触发热重载，界面立即变为中文。

## 3. 状态检查、更新重打与卸载

```powershell
# 查看汉化安装与激活状态（active=true 表示已真正生效）
node "$env:USERPROFILE\.gemini\config\plugins\antigravity-zh-cn\scripts\install.mjs" --status

# Antigravity 版本更新后重打补丁（若 app.asar 未被占用可直接运行；占用时用 apply-and-restart.cmd）
node "$env:USERPROFILE\.gemini\config\plugins\antigravity-zh-cn\scripts\install.mjs"

# 卸载汉化并还原 app.asar
node "$env:USERPROFILE\.gemini\config\plugins\antigravity-zh-cn\scripts\install.mjs" --uninstall

# 从当前运行的 Antigravity 提取新版 UI 候选词条
python "$env:USERPROFILE\.gemini\config\plugins\antigravity-zh-cn\scripts\extract-strings.py" "http://$($env:ANTIGRAVITY_LS_ADDRESS)/main.js"
```
