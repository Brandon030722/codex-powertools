<p align="center">
  <img src="../../plugins/codex-powertools/assets/logo.svg" width="84" height="84" alt="Codex Powertools Logo" />
</p>

<h1 align="center">Codex Powertools</h1>

<p align="center">
  面向 <strong>OpenAI Codex</strong> 的本地优先遥测看板、5h/周限额节奏预测、会话回放、上下文 DNA、安全雷达、Git Worktree 指挥台、MCP 工具集与无侵入原生桌面增强插件。
</p>

<p align="center">
  <a href="../../README.md">English</a> ·
  <strong>简体中文</strong> ·
  <a href="README.zh-TW.md">繁體中文</a> ·
  <a href="README.fr.md">Français</a> ·
  <a href="README.ja.md">日本語</a> ·
  <a href="README.de.md">Deutsch</a> ·
  <a href="README.pt.md">Português</a> ·
  <a href="README.es.md">Español</a>
</p>

<p align="center">
  <img alt="Version" src="https://img.shields.io/badge/version-0.4.4-6D5EF8" />
  <a href="../../LICENSE"><img alt="License MITNC-1.0" src="https://img.shields.io/badge/license-MITNC--1.0-14B8A6" /></a>
  <img alt="Node" src="https://img.shields.io/badge/node-%3E%3D22-3B82F6" />
  <img alt="Privacy" src="https://img.shields.io/badge/privacy-local--first-22C55E" />
</p>

---

> **全程只读、无侵入设计**：仅以只读模式解析 `~/.codex/` 本地数据库与 `rollout-*.jsonl`，**绝不修改 `/Applications/ChatGPT.app`**，**不读取 `~/.codex/auth.json`**，也不向任何外部服务器上传遥测数据。

## 界面预览

<table>
  <tr>
    <td width="50%">
      <img src="../../plugins/codex-powertools/assets/screenshots/01-overview-dark.png" alt="概览看板（深色）" />
      <p align="center"><sub><b>概览看板（深色）</b> — 指标趋势线、5h/7d 限额与节奏刻度、90 天活跃热力图、模型与项目分布</sub></p>
    </td>
    <td width="50%">
      <img src="../../plugins/codex-powertools/assets/screenshots/02-sessions-replay-light.png" alt="会话与逐轮回放（浅色）" />
      <p align="center"><sub><b>会话与逐轮回放（浅色）</b> — 主会话列表、上下文统计、压缩标记与逐轮回放控制条</sub></p>
    </td>
  </tr>
  <tr>
    <td width="50%">
      <img src="../../plugins/codex-powertools/assets/screenshots/03-insights-whatif-dark.png" alt="模型账单模拟（深色）" />
      <p align="center"><sub><b>模型账单平行模拟（深色）</b> — 在 OpenAI / Anthropic / Google / DeepSeek 模型间重算历史账单</sub></p>
    </td>
    <td width="50%">
      <img src="../../plugins/codex-powertools/assets/screenshots/04-quota-forecast-light.png" alt="额度曲线与续航预测（浅色）" />
      <p align="center"><sub><b>额度曲线与续航预测（浅色）</b> — 5h/7d 历史消耗波浪曲线与双轨耗尽趋势预测</sub></p>
    </td>
  </tr>
</table>

<sub>*所有展示截图均由真实插件组件配合 100% 脱敏虚构演示数据渲染生成。*</sub>

## 核心特性

- **原生 8 语言界面（自动跟随系统）**：桌面覆盖层、浮窗、右侧抽屉、命令面板、Web 看板、HUD 小窗与设置均支持 `auto` + `English` / `简体中文` / `繁體中文` / `Français` / `日本語` / `Deutsch` / `Português` / `Español` 实时切换。

- **原生桌面融合（免改客户端 CDP 注入）**：
  - 左侧栏 `Powertools` 入口、运行中任务监控徽标、可选 `MM-DD` 日期前缀与运行光效。
  - 输入框底栏遥测胶囊：上下文圆环、速率与缓存命中双曲线浮窗、5h/7d 双环额度、可搜索本地 Git 分支切换（识别 Worktree 占用）、提示词弹药库快捷插入。
  - 与标题栏齐平的右侧任务概览抽屉，展示实时阶段、最近工具调用、子智能体列表与当前额度。
  - 内置预设与自定义 CSS 主题库、紧凑排版、用户气泡着色、流光与额度光环、全局命令面板（`⌘⇧K`）、禅意专注模式（`⌘⇧Z`）与右侧消息大纲条。
- **精准遥测与洞察**：
  - 分离新输入/缓存命中避免重复计数，支持 16 种实时汇率与 `K/M/B` / `万/亿` 单位，90 天活跃热力图与异常识别。
  - **模型账单模拟（What-If）**、**上下文 DNA 解剖**、**缓存健康体检**、**AI 编码人格 Wrapped（支持导出 SVG）**、**每日站会日报**与**工具调用统计**。
- **会话检索、安全雷达与 Worktree 管理**：
  - 全文检索对话、思维摘要与工具输出；默认脱敏 Markdown 导出；一键复制 Fork/Resume 命令；Subagent 蜂群拓扑图。
  - **本地安全雷达**：纯本地扫描疑似泄露的 API Key、Token、PEM 私钥与高危 Shell 命令，严格脱敏展示。
  - **Git Worktree 指挥台**：汇总所有仓库分支状态、脏文件数与关联会话。
- **生命周期、同步与 Beta AI（默认关闭）**：
  - 客户端版本自适应与 `compat-guard` 熔断保护；支持 GitHub Releases `.sha256` 校验更新（`stable`/`beta`）；macOS `LaunchAgent` 自启、直启图标与免 TUN 独立代理。
  - 共享目录脱敏用量汇总与 WebDAV 非敏感配置同步（自动剥离 API 密钥）。
  - 可选 Beta 功能：思维摘要翻译、`Alt+Shift+E` 提示词增强（支持一键还原）、四协议自定义 AI 供应商与外部子智能体委派。

## 安装方式

### 方式一：Codex 插件市场直接安装（推荐）

```sh
codex plugin marketplace add Brandon030722/codex-powertools
codex plugin add codex-powertools@codex-powertools
```

指定版本标签：

```sh
codex plugin marketplace add Brandon030722/codex-powertools --ref v0.4.4
codex plugin add codex-powertools@codex-powertools
```

### 方式二：完整桌面覆盖层与后台守护安装

```sh
git clone https://github.com/Brandon030722/codex-powertools.git
cd codex-powertools
sh ./install.sh
```

常用参数：

```sh
# 启用 macOS 开机自启守护并生成直启图标
node plugins/codex-powertools/scripts/install.mjs --autostart --launcher

# 仅安装插件与 MCP，不修改 ~/.codex/hooks.json
sh ./install.sh --no-hooks

# 干净卸载（完整保留第三方 hooks，如 CrossPet）
sh ./uninstall.sh
```

### 环境要求
- Node.js `>= 22.0.0`
- OpenAI Codex CLI 或 ChatGPT Desktop（原生 CDP 桌面融合与 LaunchAgent 推荐 macOS）

## MCP 工具与内置 Skills

包含完整只读分析/检索/导出/洞察/Worktree MCP 工具集与 3 个内置 Skills（`powertools-overview`、`branch-session`、`external-subagent`）；外部子智能体工具默认关闭且 `approval_mode: "prompt"`。

## 隐私与安全

- 详见 [PRIVACY.md](../../PRIVACY.md) 与 [SECURITY.md](../../SECURITY.md)。
- [更新日志](../../CHANGELOG.md) · [插件市场上架指南](../MARKETPLACE_SUBMISSION.md) · [MITNC-1.0 协议](../../LICENSE)
