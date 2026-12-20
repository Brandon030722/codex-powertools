<p align="center">
  <img src="plugins/codex-powertools/assets/logo.svg" width="84" height="84" alt="Codex Powertools logo" />
</p>

<h1 align="center">Codex Powertools</h1>

<p align="center">
  Local-first telemetry, 5h &amp; weekly quota pace forecast, session replay, Context DNA, Security Radar, Git worktree hub, 13 MCP tools, and a non-invasive native desktop overlay for <strong>OpenAI Codex</strong>.
</p>

<p align="center">
  <strong>English</strong> ·
  <a href="docs/i18n/README.zh-CN.md">简体中文</a> ·
  <a href="docs/i18n/README.zh-TW.md">繁體中文</a> ·
  <a href="docs/i18n/README.fr.md">Français</a> ·
  <a href="docs/i18n/README.ja.md">日本語</a> ·
  <a href="docs/i18n/README.de.md">Deutsch</a> ·
  <a href="docs/i18n/README.pt.md">Português</a> ·
  <a href="docs/i18n/README.es.md">Español</a>
</p>

<p align="center">
  <img alt="Version" src="https://img.shields.io/badge/version-0.4.2-6D5EF8" />
  <a href="LICENSE"><img alt="MIT + NO CLAUDE (MITNC-1.0)" src="https://img.shields.io/badge/license-MITNC--1.0-14B8A6" /></a>
  <img alt="Node" src="https://img.shields.io/badge/node-%3E%3D22-3B82F6" />
  <img alt="Privacy" src="https://img.shields.io/badge/privacy-local--first-22C55E" />
</p>

---

> **Read-only & non-invasive by design.** Codex Powertools reads `~/.codex/` SQLite databases and rollout logs in read-only mode, **never touches `/Applications/ChatGPT.app`**, **never reads `~/.codex/auth.json`**, and sends **zero telemetry** to external servers.

## Showcase

<table>
  <tr>
    <td width="50%">
      <img src="plugins/codex-powertools/assets/screenshots/01-overview-dark.png" alt="Overview Dashboard (Dark)" />
      <p align="center"><sub><b>Overview Dashboard (Dark)</b> — KPI sparklines, 5h &amp; 7d quota pace, 90-day heatmap, model &amp; project breakdown</sub></p>
    </td>
    <td width="50%">
      <img src="plugins/codex-powertools/assets/screenshots/02-sessions-replay-light.png" alt="Sessions & Turn-by-Turn Replay (Light)" />
      <p align="center"><sub><b>Sessions &amp; Turn Replay (Light)</b> — Primary session list, context telemetry, compaction flags &amp; replay scrubber</sub></p>
    </td>
  </tr>
  <tr>
    <td width="50%">
      <img src="plugins/codex-powertools/assets/screenshots/03-insights-whatif-dark.png" alt="What-If 12-Model Billing Simulator (Dark)" />
      <p align="center"><sub><b>What-If Cost Simulator (Dark)</b> — Re-price your traffic across OpenAI, Anthropic, Google &amp; DeepSeek models</sub></p>
    </td>
    <td width="50%">
      <img src="plugins/codex-powertools/assets/screenshots/04-quota-forecast-light.png" alt="Quota Wave & Exhaustion Forecast (Light)" />
      <p align="center"><sub><b>Quota History &amp; Forecast (Light)</b> — Historical 5h/7d wave curves &amp; dual-track exhaustion trajectory</sub></p>
    </td>
  </tr>
</table>

<sub>*All screenshots are rendered directly from the real UI components using 100% synthetic demo data.*</sub>

## Core Features

- **8-Language In-App UI (`auto` + live switching)**: Desktop overlay, popovers, right drawer, command palette, web dashboard, HUD, and settings support `auto` (system detection) plus `English`, `简体中文`, `繁體中文`, `Français`, `日本語`, `Deutsch`, `Português`, and `Español`.

- **Native Desktop Integration (Non-Invasive CDP Overlay)**:
  - Sidebar `Powertools` entry, active-run monitor badge, optional `MM-DD` date prefixes, and running-session glow.
  - Composer telemetry bar: context usage ring, speed & cache-hit curve popover, dual 5h/7d quota ring, searchable local Git branch switcher (worktree-aware), and Prompt Vault quick-insert.
  - Titlebar-aligned right task overview drawer showing live phase, recent tool calls, active subagents, and quota status.
  - Built-in presets + custom CSS theme studio, compact layout, user bubble tint, composer working beam & quota halo, Command Palette (`⌘⇧K`), Zen Mode (`⌘⇧Z`), and conversation outline rail.
- **Deep Telemetry & Analytics**:
  - Accurate cache-separated token accounting, 16 live currency conversions, `K/M/B` or `万/亿` units, 90-day activity heatmap, and anomaly detection (`cacheDrop`, `compacted`, `modelChanged`).
  - **What-If Cost Simulator**: Replay your real request profile against alternative models and hypothetical cache-hit ratios.
  - **Context DNA Anatomy**: Calibrated breakdown of system instructions, tool calls/outputs, assistant replies, user prompts, and reasoning summaries.
  - **Cache Health Doctor, AI Coding Wrapped (SVG export), Daily Standup Worklog & Tool Telemetry**.
- **Session Explorer, Security & Worktrees**:
  - Full-text search across messages, reasoning summaries, and tool outputs; redacted Markdown export; Fork/Resume command copy; Swarm Graph for subagent hierarchies.
  - **Local Security Radar**: On-device detection and strict masking of accidentally exposed API keys, tokens, PEM blocks, and risky shell commands.
  - **Git Worktree Command Center**: Unified view of branches, dirty status, and linked Codex sessions across repos.
- **Lifecycle, Sync & Opt-In Beta AI**:
  - Client version detection with `compat-guard` circuit breaker, SHA-256 verified GitHub Release updates (`stable`/`beta`), macOS LaunchAgent auto-start, direct launcher (`~/Applications/Codex (Powertools).app`), and independent proxy configuration.
  - Shared-folder aggregated usage sync & WebDAV portable settings sync (API keys stripped).
  - Opt-in Beta features (disabled by default): reasoning translation, `Alt+Shift+E` prompt enhancement with one-click revert, and external subagent delegation (`claude`, `agy`, or custom OpenAI/Anthropic/Gemini providers).

## Installation

### Option 1: Codex Plugin Marketplace (Recommended)

Install directly via Codex CLI using the built-in GitHub Marketplace manifest:

```sh
codex plugin marketplace add Brandon030722/codex-powertools
codex plugin add codex-powertools@codex-powertools
```

Pin a specific release tag if desired:

```sh
codex plugin marketplace add Brandon030722/codex-powertools --ref v0.4.2
codex plugin add codex-powertools@codex-powertools
```

### Option 2: Full Desktop Overlay & Daemon

For the native CDP desktop overlay, loopback Web Dashboard (`http://127.0.0.1:18421`), compact HUD (`/hud`), and live hooks:

```sh
git clone https://github.com/Brandon030722/codex-powertools.git
cd codex-powertools
sh ./install.sh
```

Useful installer flags:

```sh
# Install with macOS LaunchAgent auto-start + direct launcher app
node plugins/codex-powertools/scripts/install.mjs --autostart --launcher

# Install plugin & MCP server without modifying ~/.codex/hooks.json
sh ./install.sh --no-hooks

# Uninstall cleanly (preserves all third-party hooks in ~/.codex/hooks.json)
sh ./uninstall.sh
```

### Requirements
- Node.js `>= 22.0.0`
- OpenAI Codex CLI or ChatGPT Desktop (macOS recommended for the native CDP overlay & LaunchAgent; MCP tools, Web Dashboard, and analytics run cross-platform)

## MCP Tools (13) & Skills (3)

The bundled stdio MCP server exposes 13 tools:
`powertools_dashboard_info`, `powertools_quota_status`, `powertools_usage_overview`, `powertools_session_inspect`, `powertools_search_history`, `powertools_export_markdown`, `powertools_external_worker` (`approval_mode: "prompt"`), `powertools_daily_standup`, `powertools_cache_doctor`, `powertools_wrapped`, `powertools_whatif_simulator`, `powertools_security_radar`, and `powertools_worktrees`.

Built-in Skills: `powertools-overview`, `branch-session`, `external-subagent`.

> Exact tool registration list is verified by `npm test` (see `plugins/codex-powertools/scripts/mcp-server.mjs`).

## Privacy & Security

- Read-only local parsing; `~/.codex/auth.json` is never accessed.
- Loopback-only (`127.0.0.1`) HTTP/SSE API with exact-port `Origin`/`Host`/`Sec-Fetch-Site` enforcement.
- Secret redaction enabled by default across exports, search snippets, Security Radar, and opt-in AI calls.
- See [PRIVACY.md](PRIVACY.md) and [SECURITY.md](SECURITY.md) for full details.

## Development & Marketplace Submission

```sh
npm test            # Run full unit, security & regression test suite
npm run probe:cdp   # Check if Codex Desktop exposes a live CDP port
```

- [Changelog](CHANGELOG.md)
- [Marketplace Submission Guide](docs/MARKETPLACE_SUBMISSION.md) (standalone GitHub Marketplace + `openai/plugins` curated PR checklist)
- [MIT + NO CLAUDE License (MITNC-1.0)](LICENSE) for original project material. Section 2 excludes Anthropic and related parties. Third-party materials retain their own terms.
