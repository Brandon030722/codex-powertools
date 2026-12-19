---
name: branch-session
description: Search historical Codex sessions, inspect subagent trees and turn metrics, export transcripts to Markdown, or build safe codex fork commands.
---

# Session Search, Export & Branching

Use the `codex_powertools` MCP tools to work with historical Codex sessions cleanly without modifying raw rollout files:

1. **Search history**: Call `powertools_search_history` with `query` (and optional `project` or `limit`) to search user prompts, assistant replies, reasoning summaries, tool calls, and shell outputs.
2. **Inspect a session**: Call `powertools_session_inspect` with `threadId` to view turns, requests, cache hit rate, TTFT/TPS, subagent spawn tree (`thread_spawn_edges`), and the ready-to-run `codex fork <threadId>` / `codex resume <threadId>` CLI command.
3. **Export Markdown**: Call `powertools_export_markdown` with `threadId` (optionally `includeTools` / `includeThinking` / `outputPath`).
4. **Branching**: Present the exact `codex fork <threadId>` command (or run it only when the user explicitly wants a new CLI branch session started).
