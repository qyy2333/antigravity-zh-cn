# Antigravity 简体中文内置汉化插件 (`antigravity-zh-cn`)

非破坏式内置到 Antigravity Electron 客户端的简体中文汉化插件，支持主菜单、系统托盘、侧边栏、对话画布、设置、Swarm 子面板与辅助面板汉化（6,505 条精确词条 + 73 条正则），支持中英文热切换与词典实时热重载。

---

## 下载与安装

### 方式一：Git 克隆（推荐）

```powershell
git clone https://github.com/qyy2333/antigravity-zh-cn.git "$env:USERPROFILE\.gemini\config\plugins\antigravity-zh-cn"
```

### 方式二：下载 Release 压缩包

前往 [Releases](https://github.com/qyy2333/antigravity-zh-cn/releases) 下载 `antigravity-zh-cn-v1.2.0.zip`，解压后将目录放到 `%USERPROFILE%\.gemini\config\plugins\antigravity-zh-cn`（确保目录下直接可见 `plugin.json`）。

---

## 首次使用必看（只需操作一次）

由于 Electron 启动时会优先加载并锁定 `resources\app.asar`，**第一次启用汉化需要执行一次一键切换脚本**：

1. 双击运行插件目录下的 **`scripts\apply-and-restart.cmd`**（或在外部 PowerShell 执行下面命令）：

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File "$env:USERPROFILE\.gemini\config\plugins\antigravity-zh-cn\scripts\apply-and-restart.ps1"
```

2. 该脚本会自动完成：
   - 关闭当前 Antigravity 进程（释放 `app.asar` 文件锁）
   - 将原版 `app.asar` 安全备份为 `app.asar.orig.bak`
   - 展开应用并注入主进程/渲染进程汉化钩子到 `resources\app\`
   - 自动重新启动 Antigravity，重启后即全中文界面
3. **之后无需再跑脚本**：修改插件词典或自定义词典都会通过 `fs.watch` **秒级热重载**，无需重启。

---

## 日常快捷键与界面按钮

| 操作 | 快捷键 / 入口 | 说明 |
| :--- | :--- | :--- |
| 标题栏 / 悬浮汉化按钮 | 标题栏 `文/A` 翻译图标（可切为悬浮球） | 点击打开选项菜单：切换中/英文、开启「选项名保留英文」、切换按钮位置、热重载词典、导出漏翻 |
| 中英文实时切换 | `Ctrl+Shift+L`（macOS `Cmd+Shift+L`） | 无需重启，原地无损恢复英文或切回中文 |
| 导出漏翻词条 | `Ctrl+Shift+U`（macOS `Cmd+Shift+U`） | 累加扫描当前界面未翻译的英文控件并写入 `%USERPROFILE%\.gemini\antigravity\i18n-zh-cn\untranslated.json` |
| 菜单 / 托盘控制 | 顶部菜单或系统托盘 **语言 / Language** | 可切换语言、选项名保留英文、重载词典、导出未翻译词条 |
| 自定义追加词典 | `%USERPROFILE%\.gemini\antigravity\i18n-zh-cn\custom.json` | 格式 `{"exact": {...}, "patterns": [...]}`，优先级高于内置词典 |

---

## 版本更新与卸载还原

- **Antigravity 本体更新后**：若更新覆盖了安装目录，重新双击一次 `scripts\apply-and-restart.cmd` 即可。
- **卸载并恢复原版英文**：

```powershell
node "$env:USERPROFILE\.gemini\config\plugins\antigravity-zh-cn\scripts\install.mjs" --uninstall
```

（若提示 `app.asar` 被占用，先从右下角系统托盘彻底退出 Antigravity 再运行，或手动删除 `resources\app` 并将 `app.asar.orig.bak` 改回 `app.asar`。）

---

## 目录结构一览

```text
antigravity-zh-cn/
├── plugin.json                     # Antigravity 插件清单
├── README.md                       # 使用说明（首次激活、快捷键、卸载）
├── skills/zh-cn-manager/SKILL.md   # Agent 管理技能（状态检查/补词条/更新重打补丁）
├── src/i18n/
│   ├── dict-zh-cn.json             # 简体中文词典（exact + patterns）
│   ├── mainI18n.js                 # 主进程菜单/托盘翻译、IPC 与热重载引擎
│   └── rendererI18n.js             # 渲染进程沙箱 DOM 翻译与漏翻收集器
└── scripts/
    ├── apply-and-restart.cmd       # 首次激活/更新后一键关闭、切换并重启
    ├── apply-and-restart.ps1       # 上述脚本的 PowerShell 实现
    ├── install.mjs                 # 零依赖 ASAR 展开与钩子注入/状态/卸载脚本
    ├── install.ps1                 # install.mjs 的 PowerShell 包装
    └── extract-strings.py          # 从本地语言服务端提取 UI 候选词条
```
