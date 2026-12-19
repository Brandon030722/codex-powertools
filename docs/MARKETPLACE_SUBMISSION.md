# Codex Plugin Marketplace Guide

Codex Powertools supports two distribution channels:

## 1. Independent GitHub Marketplace (Available Immediately)

Because this repository ships with standard `.agents/plugins/marketplace.json` and `plugins/codex-powertools/.codex-plugin/plugin.json` manifests, anyone can install it directly through Codex CLI:

```sh
codex plugin marketplace add Brandon030722/codex-powertools
codex plugin add codex-powertools@codex-powertools
```

Or pin a specific release tag:

```sh
codex plugin marketplace add Brandon030722/codex-powertools --ref v0.4.0
codex plugin add codex-powertools@codex-powertools
```

To enable the full native desktop CDP overlay, background daemon, and live hooks HUD, clone and run the local installer:

```sh
git clone https://github.com/Brandon030722/codex-powertools.git
cd codex-powertools
sh ./install.sh
```

## 2. Submitting to the Official OpenAI Curated Directory (`openai/plugins`)

`openai/plugins` supports external plugins via `git-subdir` entries pointing directly to this repository (no source duplication required), following merged external PRs such as `aws-core` (#410) and `qodo`.

1. **Fork** `https://github.com/openai/plugins` and create a branch:
   ```sh
   gh repo fork openai/plugins --clone=true
   cd plugins
   git checkout -b add-codex-powertools
   ```
2. **Register `git-subdir` entry** in both `.agents/plugins/marketplace.json` and `.agents/plugins/api_marketplace.json`:
   ```json
   {
     "name": "codex-powertools",
     "source": {
       "source": "git-subdir",
       "url": "https://github.com/Brandon030722/codex-powertools.git",
       "path": "plugins/codex-powertools"
     },
     "policy": {
       "installation": "AVAILABLE",
       "authentication": "ON_INSTALL"
     },
     "category": "Developer Tools",
     "interface": {
       "displayName": "Codex Powertools"
     }
   }
   ```
3. **Validate locally** with Codex CLI in an isolated `CODEX_HOME`:
   ```sh
   TMP_HOME=$(mktemp -d)
   CODEX_HOME="$TMP_HOME" codex plugin marketplace add . --json
   CODEX_HOME="$TMP_HOME" codex plugin add codex-powertools@openai-curated --json
   rm -rf "$TMP_HOME"
   ```
4. **Pre-submission checklist** (completed in this repository):
   - [x] `.codex-plugin/plugin.json` includes `name`, `version`, `description`, `author`, `homepage`, `repository`, `license`, `skills`, `mcpServers`.
   - [x] `interface` includes `displayName`, `shortDescription`, `longDescription`, `developerName`, `category` (`Developer Tools`), `capabilities`, `websiteURL`, `supportURL`, `privacyPolicyURL`, `termsOfServiceURL`, `defaultPrompt`, `brandColor`, `composerIcon` (SVG), `logo` (512×512 PNG), and 4 privacy-sanitized `screenshots`.
   - [x] Zero hardcoded local user paths, tokens, or personal chat data.
   - [x] Automated test suite green on macOS and Linux (Node 22).
   - [x] Ready to submit via Pull Request against `openai/plugins` summarizing read-only local telemetry, MCP approval mode (`prompt` on `powertools_external_worker`), and optional CDP overlay behavior.
