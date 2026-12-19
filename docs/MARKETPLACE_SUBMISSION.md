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

To submit **Codex Powertools** for inclusion in the official curated repository (`https://github.com/openai/plugins`):

1. **Fork** `https://github.com/openai/plugins` and create a branch:
   ```sh
   git checkout -b add-codex-powertools
   ```
2. **Copy plugin bundle** into `plugins/codex-powertools/` (keep only runtime files, `.codex-plugin/plugin.json`, `.mcp.json`, `assets/`, `lib/`, `scripts/`, `skills/`, `web/`, and `project.json`).
3. **Register entry** in `.agents/plugins/marketplace.json`:
   ```json
   {
     "name": "codex-powertools",
     "source": {
       "source": "local",
       "path": "./plugins/codex-powertools"
     },
     "policy": {
       "installation": "AVAILABLE",
       "authentication": "ON_INSTALL"
     },
     "category": "Productivity"
   }
   ```
4. **Pre-submission checklist** (already completed in this repository):
   - [x] `.codex-plugin/plugin.json` includes `name`, `version`, `description`, `author`, `homepage`, `repository`, `license`, `skills`, `mcpServers`.
   - [x] `interface` includes `displayName`, `shortDescription`, `longDescription`, `developerName`, `category`, `capabilities`, `websiteURL`, `privacyPolicyURL`, `termsOfServiceURL`, `defaultPrompt`, `brandColor`, `composerIcon` (SVG), `logo` (512×512 PNG), and 4 privacy-sanitized `screenshots`.
   - [x] Zero hardcoded local user paths, tokens, or personal chat data.
   - [x] Automated test suite green on macOS and Linux.
   - [ ] Open a Pull Request against `openai/plugins` summarizing read-only local telemetry, MCP approval mode (`prompt` on `powertools_external_worker`), and optional CDP overlay behavior.
   - Note: Official curated review evaluates security posture and local daemon/CDP integrations carefully; publishing via this standalone GitHub Marketplace gives users immediate installation while any curated PR is under review.
