# Antigravity 简体中文内置汉化插件

非破坏式内置到 Antigravity Electron 客户端的简体中文汉化插件，支持主菜单、系统托盘、侧边栏、对话画布、设置、Swarm 子面板与辅助面板汉化，并支持中英文热切换、插件开关联动与词典实时热重载。

---

## 下载与安装

### Git 克隆

```powershell
git clone https://github.com/qyy2333/antigravity-zh-cn.git "$env:USERPROFILE\.gemini\config\plugins\antigravity-zh-cn"
```

### 下载压缩包

前往 [Releases](https://github.com/qyy2333/antigravity-zh-cn/releases) 下载最新压缩包，解压后将目录放到 `%USERPROFILE%\.gemini\config\plugins\antigravity-zh-cn`（确保目录下直接可见 `plugin.json`）。

---

## 首次使用

由于 Electron 启动时会优先加载并锁定 `resources\app.asar`，首次启用汉化需要执行一次一键激活脚本：

双击运行插件目录下的 `scripts\apply-and-restart.cmd`（或在外部 PowerShell 执行）：

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File "$env:USERPROFILE\.gemini\config\plugins\antigravity-zh-cn\scripts\apply-and-restart.ps1"
```

脚本会自动完成关闭 Antigravity 释放占用、将原版 `app.asar` 备份为 `app.asar.orig.bak`、展开并注入汉化钩子到 `resources\app\`，随后自动重启生效。

激活后日常修改词典会通过 `fs.watch` 实时热重载，无需再重启或执行脚本。

---

## 界面按钮与快捷键

| 操作 | 快捷键 / 入口 | 说明 |
| :--- | :--- | :--- |
| 标题栏 / 悬浮汉化按钮 | 标题栏翻译图标（可切为悬浮球） | 点击打开选项菜单：切换中/英文、开启「选项名保留英文」、开启「时间单位保留 d/h/m」、切换按钮位置、热重载词典、导出漏翻 |
| 中英文实时切换 | `Ctrl+Alt+L`（macOS `Cmd+Option+L`） | 无需重启，原地无损恢复英文或切回中文 |
| 导出漏翻词条 | `Ctrl+Shift+U`（macOS `Cmd+Shift+U`） | 累加扫描当前界面未翻译的英文控件并写入 `%USERPROFILE%\.gemini\antigravity\i18n-zh-cn\untranslated.json` |
| 菜单 / 托盘控制 | 顶部菜单或系统托盘 **语言 / Language** | 可切换语言、选项名保留英文、重载词典、导出未翻译词条 |
| 自定义追加词典 | `%USERPROFILE%\.gemini\antigravity\i18n-zh-cn\custom.json` | 格式 `{"exact": {...}, "patterns": [...]}`，优先级高于内置词典 |

---

## 插件开关联动

在 Antigravity 的 **自定义 / Plugins** 页面关闭 `antigravity-zh-cn` 时，内置汉化会实时隐藏标题栏/悬浮按钮、取消菜单汉化并恢复英文界面；重新开启插件后立即恢复中文与按钮，无需重启。

---

## 更新与卸载

- **Antigravity 本体更新后**：若更新覆盖了安装目录，重新双击一次 `scripts\apply-and-restart.cmd` 即可。
- **卸载并恢复原版英文**：

```powershell
node "$env:USERPROFILE\.gemini\config\plugins\antigravity-zh-cn\scripts\install.mjs" --uninstall
```

（若提示 `app.asar` 被占用，先彻底退出 Antigravity 再运行，或手动删除 `resources\app` 并将 `app.asar.orig.bak` 改回 `app.asar`。）

---

## 目录结构

```text
antigravity-zh-cn/
├── plugin.json                     # Antigravity 插件清单
├── README.md                       # 使用说明
├── THIRD_PARTY_NOTICES.md          # 第三方词典与设计致谢
├── skills/zh-cn-manager/SKILL.md   # Agent 管理技能
├── src/i18n/
│   ├── dict-zh-cn.json             # 简体中文词典
│   ├── mainI18n.js                 # 主进程菜单/托盘翻译、插件开关联动、子帧注入与热重载
│   └── rendererI18n.js             # 渲染进程沙箱 DOM 翻译、按钮 UI 与漏翻收集器
└── scripts/
    ├── apply-and-restart.cmd       # 一键关闭、切换并重启
    ├── apply-and-restart.ps1       # PowerShell 激活脚本
    ├── install.mjs                 # 零依赖 ASAR 展开与钩子注入/状态/卸载脚本
    ├── install.ps1                 # PowerShell 包装脚本
    └── extract-strings.py          # 从本地语言服务端提取 UI 候选词条
```
