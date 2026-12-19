# Privacy Policy

Codex Powertools is designed to be **local-first and read-only**.

## Data Accessed Locally
- Reads local Codex metadata and rollout logs under `~/.codex/` (`sessions/`, `archived_sessions/`, `state_5.sqlite`, `thread_history_1.sqlite`, and `session_index.jsonl`) strictly in read-only mode.
- **Never reads** `~/.codex/auth.json` or any OAuth/API credentials stored by Codex.
- **Never modifies** `/Applications/ChatGPT.app` or any Codex application binaries.

## Telemetry & Network Activity
- Codex Powertools sends **no analytics, crash reports, or usage telemetry** to any developer-owned server.
- All HTTP APIs, SSE streams, and the Web Dashboard bind exclusively to loopback (`127.0.0.1`) with strict `Host`, `Origin`, and `Sec-Fetch-Site` validation.
- Optional outbound requests occur **only when you explicitly enable or invoke them**:
  - Public exchange rate refresh (for currency display conversion).
  - Update checks against GitHub Releases or a user-configured HTTPS manifest URL (with mandatory SHA-256 verification for remote archives).
  - WebDAV configuration sync (secrets/API keys are stripped via `exportPortableSettings`, and stored passwords are never sent to a mismatched origin).
  - Opt-in Beta features: reasoning translation, prompt enhancement, or external AI provider calls (sensitive keys and tokens are redacted before leaving your machine).

## Hooks Metadata
When live telemetry hooks are enabled, `hook-reporter.mjs` forwards only minimal local event metadata (`hook_event_name`, `session_id`, `agent_id`, `tool_name`, `cwd`) to the local loopback daemon. Chat contents and tool outputs are never transmitted through hooks.

## Export & Redaction
- Markdown session exports and full-text search results apply secret redaction by default.
- The local Security Radar scans transcripts strictly on-device and masks all detected credentials before rendering.
- Multi-device folder sync writes only aggregated numeric usage statistics (`pt-usage-<device>.json`), never chat content.

## Uninstall & Removal
Run `sh ./uninstall.sh` to remove the plugin, cleanly strip only Powertools-owned hook entries from `~/.codex/hooks.json` (preserving all other user hooks), and stop/remove the optional macOS LaunchAgent.
