# Security Policy

## Supported Versions

| Version | Supported |
| --- | --- |
| `0.4.x` | Yes |
| `< 0.4.0` | No |

## Security Architecture
- **Loopback-Only Control Plane**: Local HTTP/SSE server binds strictly to `127.0.0.1` with exact-port `Origin`, `Host`, and `Sec-Fetch-Site` verification, `415` enforcement on non-JSON POST payloads, `512 KB` body caps (`413` with clean connection close), and `X-Content-Type-Options: nosniff`.
- **Safe Local Secret Handling**:
  - `~/.codex/auth.json` is never accessed.
  - Settings responses mask sensitive credentials before returning to HTTP/CDP clients.
  - `redactSensitiveText()` strips PEM private keys, API keys (`sk-*`, `AKIA`/`ASIA`, `gh[pousr]_`, `github_pat_`, `AIza`, `xox[baprs]-`), Bearer tokens, and DB/HTTP URI credentials in exports, search snippets, translator payloads, and error messages.
  - Portable settings exports exclude local and sensitive keys (including `updateManifestUrl`, proxy credentials, and provider API keys).
- **Strict CDP Target Isolation**: Desktop overlay attaches only to `type === "page"` targets with `app:` protocol, excluding sandboxed frames, webviews, and external URLs.
- **Safe Subprocess & File Handling**:
  - Git branch switching uses validated exact branch refs and never executes destructive `git checkout --`.
  - Theme management validates strict lowercase IDs and resolves paths within the themes directory.
  - Remote updates require public HTTPS URLs, a 25 MB download ceiling, and mandatory 64-hex SHA-256 verification.
  - Hook installation/uninstallation preserves co-located third-party hooks inside shared matcher groups.

## Reporting a Vulnerability
Please report security issues privately via **GitHub Security Advisories** (`https://github.com/Brandon030722/codex-powertools/security/advisories/new`) or by opening a minimal non-sensitive issue asking for a private contact channel. Please do not post secrets, credentials, or exploit details targeting live users in public issues.
