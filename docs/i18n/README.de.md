<p align="center">
  <img src="../../plugins/codex-powertools/assets/logo.svg" width="84" height="84" alt="Codex Powertools Logo" />
</p>

<h1 align="center">Codex Powertools</h1>

<p align="center">
  Lokale Telemetrie, 5h-/7d-Kontingentprognose, Session-Replay, Context-DNA, Sicherheitsradar, Git-Worktree-Zentrale, MCP-Tools und ein nicht-invasives Desktop-Overlay für <strong>OpenAI Codex</strong>.
</p>

<p align="center">
  <a href="../../README.md">English</a> ·
  <a href="README.zh-CN.md">简体中文</a> ·
  <a href="README.zh-TW.md">繁體中文</a> ·
  <a href="README.fr.md">Français</a> ·
  <a href="README.ja.md">日本語</a> ·
  <strong>Deutsch</strong> ·
  <a href="README.pt.md">Português</a> ·
  <a href="README.es.md">Español</a>
</p>

<p align="center">
  <img alt="Version" src="https://img.shields.io/badge/version-0.4.3-6D5EF8" />
  <a href="../../LICENSE"><img alt="Lizenz MITNC-1.0" src="https://img.shields.io/badge/license-MITNC--1.0-14B8A6" /></a>
  <img alt="Node" src="https://img.shields.io/badge/node-%3E%3D22-3B82F6" />
  <img alt="Datenschutz" src="https://img.shields.io/badge/privacy-local--first-22C55E" />
</p>

---

> **Schreibgeschützt &amp; nicht-invasiv.** Liest `~/.codex/` ausschließlich schreibgeschützt, **verändert niemals `/Applications/ChatGPT.app`**, **greift niemals auf `~/.codex/auth.json` zu** und sendet **keinerlei Telemetrie** an externe Server.

## Vorschau

<table>
  <tr>
    <td width="50%">
      <img src="../../plugins/codex-powertools/assets/screenshots/01-overview-dark.png" alt="Übersichts-Dashboard (Dunkel)" />
      <p align="center"><sub><b>Übersicht (Dunkel)</b> — KPI-Verläufe, 5h-/7d-Kontingenttempo, 90-Tage-Heatmap, Modelle &amp; Projekte</sub></p>
    </td>
    <td width="50%">
      <img src="../../plugins/codex-powertools/assets/screenshots/02-sessions-replay-light.png" alt="Session-Replay (Hell)" />
      <p align="center"><sub><b>Sessions &amp; Replay (Hell)</b> — Sitzungsliste, Kontextverbrauch, Komprimierungsmarker &amp; Wiedergabe</sub></p>
    </td>
  </tr>
  <tr>
    <td width="50%">
      <img src="../../plugins/codex-powertools/assets/screenshots/03-insights-whatif-dark.png" alt="What-If-Kostenrechner (Dunkel)" />
      <p align="center"><sub><b>What-If-Simulator (Dunkel)</b> — Vergleich über OpenAI-, Anthropic-, Google- und DeepSeek-Modelle</sub></p>
    </td>
    <td width="50%">
      <img src="../../plugins/codex-powertools/assets/screenshots/04-quota-forecast-light.png" alt="Kontingentprognose (Hell)" />
      <p align="center"><sub><b>Kontingente &amp; Prognose (Hell)</b> — Historische 5h-/7d-Kurven und Verbrauchsprojektion</sub></p>
    </td>
  </tr>
</table>

<sub>*Alle Screenshots wurden direkt aus den echten UI-Komponenten mit 100 % synthetischen Beispieldaten erzeugt.*</sub>

## Hauptfunktionen

- **Native Desktop-Integration (nicht-invasives CDP-Overlay)**: `Powertools`-Seitenleisteneintrag, Eingabefeld-Telemetrieleiste (Kontextring, Tempo/Cache, 5h-/7d-Kontingent, Git-Branch-Wechsel), rechter Aufgaben-Drawer, eigene CSS-Themes, Befehlspalette (`⌘⇧K`), Zen-Modus (`⌘⇧Z`) und Navigationsleiste.
- **Präzise Telemetrie &amp; Analysen**: Cache-getrennte Token-Abrechnung, 16 Währungen, 90-Tage-Heatmap, What-If-Kostenrechner, Context-DNA, Cache-Diagnose, Wrapped-SVG-Export und tägliches Worklog.
- **Suche, Sicherheit &amp; Worktrees**: Volltextsuche, redigierter Markdown-Export, Subagent-Swarm-Graph, lokales Sicherheitsradar (strikte Maskierung von Schlüsseln und riskanten Befehlen) sowie Git-Worktree-Übersicht.
- **Lebenszyklus, Sync &amp; Opt-in-Beta-KI (standardmäßig aus)**: `compat-guard`-Schutzschalter, SHA-256-verifizierte GitHub-Release-Updates, macOS LaunchAgent, Direktstarter, Proxy-Konfiguration und geheimnisfreier WebDAV-Sync.

## Installation

### Option 1: Codex Plugin Marketplace (Empfohlen)

```sh
codex plugin marketplace add Brandon030722/codex-powertools
codex plugin add codex-powertools@codex-powertools
```

### Option 2: Vollständiges Desktop-Overlay + Daemon

```sh
git clone https://github.com/Brandon030722/codex-powertools.git
cd codex-powertools
sh ./install.sh
```

Saubere Deinstallation (bewahrt Drittanbieter-Hooks): `sh ./uninstall.sh`

### Voraussetzungen
- Node.js `>= 22.0.0`
- OpenAI Codex CLI oder ChatGPT Desktop

## Datenschutz, Tests &amp; Links

```sh
npm test
npm run probe:cdp
```

- [Datenschutz](../../PRIVACY.md) · [Sicherheit](../../SECURITY.md) · [Changelog](../../CHANGELOG.md) · [Marketplace-Leitfaden](../MARKETPLACE_SUBMISSION.md) · [MITNC-1.0-Lizenz](../../LICENSE)
