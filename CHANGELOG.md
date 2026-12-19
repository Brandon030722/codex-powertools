# Changelog

All notable changes to **Codex Powertools** are documented in this file.

## [0.4.0] - 2026-12-19

### Added
- **Open-Source Release & Plugin Marketplace Support**:
  - Standardized metadata (`package.json`, `project.json`, `.codex-plugin/plugin.json`) with MIT license, privacy policy, security policy, and GitHub Marketplace installation.
  - Added 7-language documentation (`English`, `简体中文`, `Français`, `日本語`, `Deutsch`, `Português`, `Español`) and privacy-sanitized retina showcase screenshots + `logo.png`.
  - Added GitHub Actions CI (`ubuntu-latest` + `macos-latest`, Node 22) and automated release packaging workflow with `.tar.gz` + `.sha256` checksums.
  - Added GitHub Release `.sha256` asset extraction in `updater.mjs` for verified remote updates.
- **Power Features & Insights**:
  - What-If 12-model billing simulator, Turn-by-Turn Session Replay with scrubber, Context DNA anatomy, Security Radar (strict redaction), Git Worktree command center, 13 MCP tools, and 3 built-in skills.

### Fixed
- **Security Hardening**:
  - Enforced exact-port `Origin` checks (`403`), JSON `Content-Type` (`415`), clean `413` responses on oversized payloads, strict `app:` CDP target filtering, theme path-traversal protection, safe `syncUsageDirectory` restrictions, cross-origin WebDAV password protection, `webdavPull` snapshot unwrapping, and co-located hook preservation.
  - Expanded secret redaction across exports, search, translation, Security Radar (including assistant output & full-text redaction before slicing), and error reporting.
  - Removed destructive `git checkout --` fallback in `switchGitBranch`.
- **Analytics & Data Accuracy**:
  - Fixed `buildSessionReplay` monotonic compaction detection, `buildContextAnatomy` calibrated totals, `buildWhatIfSimulation` unpriced-request handling & cached-input cap, `buildQuotaForecast` expired/missing-remaining guards, `buildWrappedInsights` zero-request persona, `estimateCacheSavingsUsd` `NaN` prevention, and `rollout-parser` completion-time TTFT inflation.
- **Desktop UI & Stability**:
  - Eliminated idle `8.3 Hz` `MutationObserver` loop via CSS diffing and Powertools node filtering.
  - Fixed dark-mode `0..46px` titlebar surface blending, bottom-left Zen exit pill placement, Right Drawer inset & scroll restoration, `window`-phase Escape handling (IME-safe), RPC instance nonces/timeouts, async race guards, and live theme/remount recovery.

### Tested
- Full test suite passing including `tests/audit-regressions.test.mjs`, backend concurrency storms, MCP fuzzing, and live ChatGPT Desktop CDP verification.

## [0.3.0]
- Added AI Coding Wrapped, Cache Doctor, Daily Worklog generator, Tool Telemetry, Swarm Graph, Context X-Ray, Prompt Vault, Command Palette (`⌘⇧K`), Zen Mode (`⌘⇧Z`), Outline Rail, Diagnostics Profiler, and Web Dashboard live monitoring.

## [0.2.0]
- Added native CDP desktop overlay (sidebar entry, composer telemetry bar, right drawer, halo/beam effects, custom CSS themes), macOS LaunchAgent & direct launcher, proxy configuration, updater with compat-guard circuit breaker, WebDAV & shared-directory sync, and opt-in Beta AI features.

## [0.1.0]
- Initial local telemetry daemon, SQLite/rollout parser, quota & 7-day pace tracker, Markdown export, full-text search, hooks reporter, and MCP server scaffold.
