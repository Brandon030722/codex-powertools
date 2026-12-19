---
name: powertools-overview
description: Inspect Codex quota (5h & weekly + 7-day steady pace), token/cache/TTFT/TPS telemetry, and open the local Powertools Dashboard or HUD.
---

# Powertools Overview & Quota

Use the `codex_powertools` MCP tools whenever the user asks about:
- Current Codex quota (`5h` and `weekly` remaining/used percent, reset countdown, 7-day steady pace status, reset credits).
- Token usage, cache hit rate, reference cost, cache savings, TTFT, streaming TPS, or model/project breakdowns.
- Opening or inspecting the Powertools Web Dashboard or compact HUD.

## Workflow
1. For quota questions, call `powertools_quota_status` (`refresh: true` when the user asks for live/latest quota).
2. For usage, cost, speed, or model/project breakdowns, call `powertools_usage_overview` with the requested `range` (`weeklyQuota`, `today`, `24h`, `yesterday`, `7d`, `30d`, `all`).
3. To give the user the dashboard URL or open it inside Codex In-App Browser (`@browser`), call `powertools_dashboard_info` first to get `url` and `hudUrl`.
   - If the user asks to open/show the dashboard inside the Codex window and the `@browser` plugin is available, open `url` (or `hudUrl` for compact view) in the in-app browser; otherwise present the loopback URL clearly.
4. Keep numbers faithful to the tool output (never fabricate token counts, costs, or reset times).
