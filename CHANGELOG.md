# Changelog

All notable changes to **Codex Powertools** are documented in this file.

## [Unreleased]

### Changed
- Adopted [MIT + NO CLAUDE (MITNC-1.0)](LICENSE) for original project material and included the license in the plugin directory. Earlier MIT releases and third-party terms are unchanged.

## [0.4.2] - 2026-12-20

### Fixed
- **Neutral UI Defaults & Naming Cleanup**:
  - Renamed the default composer working beam palette from `gemini` to `indigo` (`Indigo` / `靛青` across all 8 UI locales).
  - Renamed the `cat-purr` sound preset to `warm` (`Warm` / `温润` / `溫潤` across all 8 UI locales) and neutralized its localized description.
  - Replaced pixel-mascot SVG hover titles `Claude` / `Gemini` with neutral `Builder` / `Spark` titles and cleaned an internal CSS comment.
  - Refreshed showcase screenshots for `v0.4.2` with live-relative countdown timestamps.

## [0.4.1] - 2026-12-20

### Added
- **Full 8-Language In-App Internationalization (`auto` + 8 UI locales)**:
  - Added single-source-of-truth module `lib/i18n-data.mjs` covering `English`, `简体中文`, `繁體中文`, `Français`, `日本語`, `Deutsch`, `Português`, and `Español` (617 keys with 100% key and `{placeholder}` parity, ≥ 91.9% localized strings per non-English locale).
  - Enabled system-language auto-detection (`auto`) by default and live language switching across the Desktop CDP Workspace, Composer popovers, Right Drawer, Command Palette (`⌘⇧K`), Zen Mode pill, Revert banner, Web Dashboard, Compact HUD, Settings, and Beta Translator.
  - Added `docs/i18n/README.zh-TW.md` and updated the 8-language switcher bar across `README.md` and all `docs/i18n/README.*.md`.
  - Regenerated all 4 privacy-sanitized showcase screenshots in English (`v0.4.1`).
  - Added `tests/i18n.test.mjs` verifying key parity, placeholder parity, locale coverage, `resolveLanguage`, `settings.mjs`, `translator.mjs`, CDP bootstrap VM execution, and `/lib/i18n-data.mjs` static serving.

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
