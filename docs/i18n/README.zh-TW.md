<p align="center">
  <img src="../../plugins/codex-powertools/assets/logo.svg" width="84" height="84" alt="Codex Powertools Logo" />
</p>

<h1 align="center">Codex Powertools</h1>

<p align="center">
  面向 <strong>OpenAI Codex</strong> 的本地優先遙測看板、5h/週限額節奏預測、對話回放、上下文 DNA、安全雷達、Git Worktree 指揮台、MCP 工具集與無侵入原生桌面增強外掛。
</p>

<p align="center">
  <a href="../../README.md">English</a> ·
  <a href="README.zh-CN.md">简体中文</a> ·
  <strong>繁體中文</strong> ·
  <a href="README.fr.md">Français</a> ·
  <a href="README.ja.md">日本語</a> ·
  <a href="README.de.md">Deutsch</a> ·
  <a href="README.pt.md">Português</a> ·
  <a href="README.es.md">Español</a>
</p>

<p align="center">
  <img alt="Version" src="https://img.shields.io/badge/version-0.4.6-6D5EF8" />
  <a href="../../LICENSE"><img alt="License MITNC-1.0" src="https://img.shields.io/badge/license-MITNC--1.0-14B8A6" /></a>
  <img alt="Node" src="https://img.shields.io/badge/node-%3E%3D22-3B82F6" />
  <img alt="Privacy" src="https://img.shields.io/badge/privacy-local--first-22C55E" />
</p>

---

> **全程唯讀、無侵入設計**：僅以唯讀模式解析 `~/.codex/` 本地資料庫與 `rollout-*.jsonl`，**絕不修改 `/Applications/ChatGPT.app`**，**不讀取 `~/.codex/auth.json`**，也不向任何外部伺服器上傳遙測資料。

## 介面預覽

<table>
  <tr>
    <td width="50%">
      <img src="../../plugins/codex-powertools/assets/screenshots/01-overview-dark.png" alt="概覽看板（深色）" />
      <p align="center"><sub><b>概覽看板（深色）</b> — 指標趨勢線、5h/7d 限額與節奏刻度、90 天活躍熱力圖、模型與專案分佈</sub></p>
    </td>
    <td width="50%">
      <img src="../../plugins/codex-powertools/assets/screenshots/02-sessions-replay-light.png" alt="對話與逐輪回放（淺色）" />
      <p align="center"><sub><b>對話與逐輪回放（淺色）</b> — 主對話清單、上下文統計、壓縮標記與逐輪回放控制列</sub></p>
    </td>
  </tr>
  <tr>
    <td width="50%">
      <img src="../../plugins/codex-powertools/assets/screenshots/03-insights-whatif-dark.png" alt="模型帳單模擬（深色）" />
      <p align="center"><sub><b>模型帳單平行模擬（深色）</b> — 在 OpenAI / Anthropic / Google / DeepSeek 模型間重算歷史帳單</sub></p>
    </td>
    <td width="50%">
      <img src="../../plugins/codex-powertools/assets/screenshots/04-quota-forecast-light.png" alt="額度曲線與續航預測（淺色）" />
      <p align="center"><sub><b>額度曲線與續航預測（淺色）</b> — 5h/7d 歷史消耗波浪曲線與雙軌耗盡趨勢預測</sub></p>
    </td>
  </tr>
</table>

<sub>*所有展示截圖皆由真實外掛元件搭配 100% 脫敏虛構示範資料渲染生成。*</sub>

## 核心特性

- **原生 8 語言介面（自動跟隨系統）**：桌面覆蓋層、浮窗、右側抽屜、指令面板、Web 看板、HUD 小窗與設定皆支援 `auto` + `English` / `简体中文` / `繁體中文` / `Français` / `日本語` / `Deutsch` / `Português` / `Español` 即時切換。
- **原生桌面融合（免改用戶端 CDP 注入）**：
  - 左側欄 `Powertools` 入口、執行中任務監控徽章、可選 `MM-DD` 日期前綴與執行光效。
  - 輸入框底欄遙測膠囊：上下文圓環、速率與快取命中雙曲線浮窗、5h/7d 雙環額度、可搜尋本地 Git 分支切換（辨識 Worktree 佔用）、提示詞彈藥庫快捷插入。
  - 與標題列齊平的右側任務概覽抽屜，展示即時階段、最近工具呼叫、子智能體清單與目前額度。
  - 內建預設與自訂 CSS 主題庫、緊湊排版、使用者氣泡著色、流光與額度光環、全域指令面板（`⌘⇧K`）、禪意專注模式（`⌘⇧Z`）與右側訊息大綱條。
- **精準遙測與洞察**：
  - 分離新輸入／快取命中避免重複計數，支援 16 種即時匯率與 `K/M/B` / `萬/億` 單位，90 天活躍熱力圖與異常辨識。
  - **模型帳單模擬（What-If）**、**上下文 DNA 解剖**、**快取健康體檢**、**AI 編碼人格 Wrapped（支援匯出 SVG）**、**每日站會日報**與**工具呼叫統計**。
- **對話檢索、安全雷達與 Worktree 管理**：
  - 全文檢索對話、思維摘要與工具輸出；預設脫敏 Markdown 匯出；一鍵複製 Fork/Resume 指令；Subagent 蜂群拓撲圖。
  - **本地安全雷達**：純本地掃描疑似外洩的 API Key、Token、PEM 私鑰與高危 Shell 指令，嚴格脫敏展示。
  - **Git Worktree 指揮台**：彙整所有儲存庫分支狀態、髒檔案數與關聯對話。
- **生命週期、同步與 Beta AI（預設關閉）**：
  - 用戶端版本自適應與 `compat-guard` 熔斷保護；支援 GitHub Releases `.sha256` 校驗更新（`stable`/`beta`）；macOS `LaunchAgent` 自啟、直啟圖示與免 TUN 獨立代理。
  - 共享目錄脫敏用量彙整與 WebDAV 非敏感設定同步（自動剝離 API 金鑰）。
  - 可選 Beta 功能：思維摘要翻譯、`Alt+Shift+E` 提示詞增強（支援一鍵還原）、四協定自訂 AI 供應商與外部子智能體委派。

## 安裝方式

### 方式一：Codex 外掛市場直接安裝（推薦）

```sh
codex plugin marketplace add Brandon030722/codex-powertools
codex plugin add codex-powertools@codex-powertools
```

指定版本標籤：

```sh
codex plugin marketplace add Brandon030722/codex-powertools --ref v0.4.6
codex plugin add codex-powertools@codex-powertools
```

### 方式二：完整桌面覆蓋層與背景守護安裝

```sh
git clone https://github.com/Brandon030722/codex-powertools.git
cd codex-powertools
sh ./install.sh
```

常用參數：

```sh
# 啟用 macOS 開機自啟守護並建立直啟圖示
node plugins/codex-powertools/scripts/install.mjs --autostart --launcher

# 僅安裝外掛與 MCP，不修改 ~/.codex/hooks.json
sh ./install.sh --no-hooks

# 乾淨解除安裝（完整保留第三方 hooks，如 CrossPet）
sh ./uninstall.sh
```

### 環境需求
- Node.js `>= 22.0.0`
- OpenAI Codex CLI 或 ChatGPT Desktop（原生 CDP 桌面融合與 LaunchAgent 建議使用 macOS）

## MCP 工具與內建 Skills

包含完整唯讀分析／檢索／匯出／洞察／Worktree MCP 工具集（13 個工具）與 3 個內建 Skills（`powertools-overview`、`branch-session`、`external-subagent`）；外部子智能體工具預設關閉且 `approval_mode: "prompt"`。

## 隱私與安全

- 詳見 [PRIVACY.md](../../PRIVACY.md) 與 [SECURITY.md](../../SECURITY.md)。
- [更新日誌](../../CHANGELOG.md) · [外掛市場上架指南](../MARKETPLACE_SUBMISSION.md) · [MITNC-1.0 授權](../../LICENSE)
