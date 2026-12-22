# Changelog

All notable changes to **Codex Powertools** are documented in this file.

## [0.4.6] - 2026-12-22

### Security
- **Isolated Code-Fix Sandbox Worker**: Moved `p6` code execution out of the main daemon V8 isolate into a disposable child worker (`lib/code-sandbox-worker.mjs`) with `--disallow-code-generation-from-strings`, `--max-old-space-size=64`, primitive JSON-string IPC, and hard `SIGKILL` timeout — closing host-realm escape, untimed `toJSON()` event-loop freeze, and daemon OOM vectors.
- **Updater Supply-Chain & SSRF Hardening**:
  - Stripped untrusted client-supplied `downloadUrl`, `expectedSha256`, and `manifestUrlOverride` fields on `/api/update/*` and CDP RPC handlers.
  - Restricted remote download URLs to trusted GitHub Release or configured manifest origins; hardened `isSafeHttpsUpdateUrl` against IPv6/mapped-IPv4/trailing-dot/CGNAT/userinfo bypasses; enforced bounded metadata/checksum reads; switched `tar -tvzf` check to strict `^[-d]` allowlist with `--no-same-permissions` and 5,000-entry cap.
- **Credential Hygiene & XSS Sanitization**:
  - Fixed `cdp-host.mjs` `getOverview` returning raw `settings` instead of `sanitizeSettingsForClient(settings)` (and added missing `sharpness`).
  - Added strict hex-color and numeric sanitization plus HTML attribute escaping across Desktop Composer, Popover, Right Drawer, Overview, Diagnostics, and Web Dashboard (heatmap, context DNA, sharpness cards, cache names).

### Fixed
- **Deep 3× Mode Accuracy & Timeout Cleanup**:
  - Fixed `...rep` overwriting summed `usage` across trials (eliminating false-positive `effort-throttled` verdicts in Deep 3× mode).
  - Merged `knowledge`, `tierResults`, `trapItems`, and `usedTools` across all completed Deep trials, switched variance/CI to sample variance + Student-t 95% critical values, and fixed `execCodexProbe` clearing its own `SIGKILL` timeout timer.
  - Fixed `gradeKnowledgeResponse` empty-output calibration, `UNKNOWN` prefix priority over alias matching, monotonic cutoff scoring (preventing lone Tier-5 guesses from inflating cutoff), TOML section parsing, P75 drift baseline, and `monthDrop: null` when current cutoff is empty.
- **Daemon, Installer & Server Reliability**:
  - Shortened periodic background update check interval from **4h to 2h**.
  - Fixed `POST /api/launch-agent/toggle` self-kill deadlock by passing `{ deferred: true }` to `removeLaunchAgent()`.
  - Fixed `acquireDaemonLock` TOCTOU race with atomic temp+link, added `shuttingDown` guard and `sharpnessProbe.dispose()`.
  - Fixed `install.mjs` writing `update-state.json` after relaunch and restoring daemon on install failure; `updater.getUpdateStatus()` now clears stale `updateAvailable` automatically once upgraded.
- **Desktop & Web UI Parity**:
  - Extracted `renderSharpnessCard()` with singleton polling/tick timers in `web/app.js` (no more 500ms full Overview DOM rebuilds or stuck server-initiated probes), fixed undefined CSS variables, added `effort-throttled`/`invalid` verdict styling, partial `code_fix` credit display, and `sessionDetailSeq` race guard.
  - Fixed Update Pill recovery after stale/failed relaunches, Right Drawer progress timer resume, Deep 3× RPC timeout (`300s`), saved AI provider/proxy test secret hydration, Settings message persistence after re-render, and stale V1 copy across all 8 locales.

### Testing
- Added adversarial regression tests covering sandbox escape, runaway `toJSON()`, input mutation, trailing comments, Deep 3× usage/tool merging, empty/lucky cutoff, untrusted update origins, and stale `updateAvailable` cleanup (**76/76 tests passing**).

## [0.4.5] - 2026-12-22

### Added
- **V2 Scientific Sharpness Probe Suite (~680 input tokens)**:
  - Upgraded to a stratified 6-check reasoning and execution suite (100 pts): GSM-NoOp distractor logic (`p1`, 12), JS closure trace (`p2`, 18), 6-step bitwise state machine (`p3`, 15), IFEval multi-constraint formatting (`p4`, 15), 14-line log override needle (`p5`, 15), and live code bug-fix (`p6`, 25) executed in a zero-privilege `node:vm` sandbox against 8 hidden edge-case tests (`mergeIntervals`, `isBalanced`, `evalRpn`).
  - Expanded `data/knowledge-cutoff-bank.json` to `2026.12.22.v2` with 22 web-verified facts across 5 generational tiers (dual-anchor cross-check on Tiers 2–3 separating `GPT-5.2–5.4` from `GPT-6.0–6.3 Astra`) and 5 future anti-hallucination traps (2 sampled per run) with SimpleQA calibration scoring.
  - Added model generation inference (`matched`, `effort-throttled`, `routed-weak`, `routed-legacy`, `invalid`), same-model CUSUM score drift and `reasoningTokens` effort-throttling detection, plus Fast (`1×`) vs Deep (`3×` median, `±95% CI`, stability %) probe modes.
- **3-State Live Sharpness Card**:
  - Redesigned Overview and Web sharpness cards with pre-audit, live 3-stage progress bar + elapsed timer, and post-audit 2-column layout, 5-tier cutoff timeline legend, expandable details tables, and recent audit comparison.

### Fixed
- Cleared `inFlight`/`runState` before returning summary in `runProbe()`, eliminating the stuck "Grading & drift check" UI state.
- Added sharpness-signature push refresh in `desktop-ui.js` so live probe progress updates open Overview workspaces immediately.
- Fixed `#pt-sharp-run` click handler `ReferenceError: sharpMode is not defined` in `desktop-panels.js`.

### Localization & Testing
- Expanded `lib/i18n-data.mjs` to **706 keys** across all 8 locales with 100% key and `{placeholder}` parity.
- All **75/75** unit, security, and regression tests pass.

## [0.4.4] - 2026-12-22

### Added
- **Knowledge Cutoff Ladder, Anti-Hallucination Trap & Rollback Drift Detector**:
  - Added standalone auditable fact bank `data/knowledge-cutoff-bank.json` (`version: 2026.12.22`, `refreshRecommendedDays: 60`) containing 5 chronological web-verified tiers (`2024-Q4`–`2026-Q4`) and 3 future anti-hallucination trap questions.
  - Extended `lib/sharpness-probe.mjs` to include offline-enforced `k1`–`k5` + `kTrap` checks in the same `--ephemeral` request, `gradeKnowledgeResponse()` (`known` / `unknown` / `wrong`), `usedTools` JSONL detection, `evaluateModelDrift()` same-model cutoff regression detection (`≥ 3` months drop), and `bankMeta` staleness tracking.
  - Surfaced Knowledge Cutoff badge, per-era status chips, anti-hallucination status, rollback drift warning, and fact bank verification date across Overview Hero Card, Composer `IQ`/`Lv.X` pill & popover, Right Drawer, and Web Dashboard.

### Localization & Testing
- Expanded `lib/i18n-data.mjs` to **661 keys** across all 8 locales with 100% key and `{placeholder}` parity.
- Added 4 test suites in `tests/sharpness-probe.test.mjs` covering bank integrity, offline ladder generation, anti-hallucination grading, rollback drift, and `usedTools` filtering (76/76 tests passing).

## [0.4.3] - 2026-12-22

### Added
- **GPT Degradation Level Probe (`Lv.0–Lv.4`)**:
  - Added `lib/sharpness-probe.mjs` running 5 randomized deterministic checks (`logic`, `code_trace`, `state_math`, `constraint`, `needle`) through a single `codex exec --ephemeral` read-only call with strict JSON scoring (`-5` penalty if non-strict), single-flight deduplication, 60-run history, 7-day average/delta tracking, and temp file cleanup.
  - Added prominent UI entry points: Overview hero card, Composer `IQ`/`Lv.X` pill (with adaptive narrow-width overflow handling) and detail popover, Right Drawer card, Command Palette (`⌘⇧K`) action, Web Dashboard card, Settings toggles, and `GET /api/sharpness` / `POST /api/sharpness/probe` endpoints.
- **Auto-Update Detection & One-Click Top-Right Update Pill**:
  - Upgraded `lib/updater.mjs` with `fetchSafeHttps` manual redirect validation (fixing GitHub Release 302 downloads to `objects.githubusercontent.com`), `validateTarEntries` safe archive extraction into `releases/<ver>-<ts>` (rejecting traversal, absolute/backslash paths, null bytes, and links), mandatory 64-hex SHA-256 verification, and `onChange` real-time push notifications.
  - Enhanced `scripts/install.mjs` with `--replace-marketplace` and `--relaunch-codex` flags to install extracted releases cleanly, reset update state, and automatically relaunch Codex Desktop with CDP on macOS.
  - Shortened daemon auto-check schedule (`8s` initial delay, `4h` interval) and mounted a blue rounded update pill in the top-right titlebar (localized across all 8 UI languages, hidden when up to date, click to update and restart Codex).

### Changed
- Adopted [MIT + NO CLAUDE (MITNC-1.0)](LICENSE) for original project material and included the license in the plugin directory. Earlier MIT releases and third-party terms are unchanged.

### Localization & Testing
- Expanded `lib/i18n-data.mjs` to **651 keys** across all 8 locales with 100% key and `{placeholder}` parity.
- Fixed 4 `tr('sharpnessRunning')` key typos in `lib/desktop-ui.js` to `tr('sharpRunning')`.
- Added `tests/sharpness-probe.test.mjs` and expanded `tests/updater-compat.test.mjs` (72/72 tests passing).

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
