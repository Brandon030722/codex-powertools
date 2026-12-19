---
name: external-subagent
description: Delegate coding, review, or research subtasks to an external local CLI (claude, agy) or custom AI provider configured in Codex Powertools (opt-in only).
---

# External Subagent Delegation (Opt-in)

`powertools_external_worker` lets Codex delegate a bounded subtask to an external local agent (`claude` CLI, `agy` CLI) or custom configured provider (`openai`, `openai-responses`, `anthropic`, `gemini`).

## Rules
- Only invoke `powertools_external_worker` when the user explicitly requests delegating to Claude, Gemini/Antigravity (`agy`), or a configured Powertools external provider.
- If the tool reports that `externalWorkerEnabled` is `false`, do not try to bypass it — explain that external workers are opt-in and can be enabled in the Powertools Dashboard Settings tab.
- Provide a self-contained prompt, explicit workspace `cwd`, and `readOnly: true` unless file edits are explicitly requested.
