<p align="center">
  <img src="../../plugins/codex-powertools/assets/logo.svg" width="84" height="84" alt="Logo Codex Powertools" />
</p>

<h1 align="center">Codex Powertools</h1>

<p align="center">
  Télémétrie locale, suivi des quotas 5h/7j et prévisions, replay de sessions, ADN du contexte, radar de sécurité, gestion Git worktree, outils MCP et interface bureau native non invasive pour <strong>OpenAI Codex</strong>.
</p>

<p align="center">
  <a href="../../README.md">English</a> ·
  <a href="README.zh-CN.md">简体中文</a> ·
  <a href="README.zh-TW.md">繁體中文</a> ·
  <strong>Français</strong> ·
  <a href="README.ja.md">日本語</a> ·
  <a href="README.de.md">Deutsch</a> ·
  <a href="README.pt.md">Português</a> ·
  <a href="README.es.md">Español</a>
</p>

<p align="center">
  <img alt="Version" src="https://img.shields.io/badge/version-0.4.5-6D5EF8" />
  <a href="../../LICENSE"><img alt="Licence MITNC-1.0" src="https://img.shields.io/badge/license-MITNC--1.0-14B8A6" /></a>
  <img alt="Node" src="https://img.shields.io/badge/node-%3E%3D22-3B82F6" />
  <img alt="Confidentialité" src="https://img.shields.io/badge/privacy-local--first-22C55E" />
</p>

---

> **Lecture seule et non invasif.** Codex Powertools lit `~/.codex/` uniquement en lecture seule, **ne modifie jamais `/Applications/ChatGPT.app`**, **ne lit jamais `~/.codex/auth.json`** et n'envoie **aucune télémétrie** à des serveurs externes.

## Aperçu

<table>
  <tr>
    <td width="50%">
      <img src="../../plugins/codex-powertools/assets/screenshots/01-overview-dark.png" alt="Tableau de bord (Sombre)" />
      <p align="center"><sub><b>Vue d'ensemble (Sombre)</b> — Tendances KPI, quotas 5h/7j, carte thermique 90 jours, modèles et projets</sub></p>
    </td>
    <td width="50%">
      <img src="../../plugins/codex-powertools/assets/screenshots/02-sessions-replay-light.png" alt="Replay de sessions (Clair)" />
      <p align="center"><sub><b>Sessions &amp; Replay (Clair)</b> — Historique principal, contexte, alertes de compaction et lecture pas à pas</sub></p>
    </td>
  </tr>
  <tr>
    <td width="50%">
      <img src="../../plugins/codex-powertools/assets/screenshots/03-insights-whatif-dark.png" alt="Simulateur What-If (Sombre)" />
      <p align="center"><sub><b>Simulateur de coûts What-If (Sombre)</b> — Comparaison sur OpenAI, Anthropic, Google et DeepSeek</sub></p>
    </td>
    <td width="50%">
      <img src="../../plugins/codex-powertools/assets/screenshots/04-quota-forecast-light.png" alt="Prévision des quotas (Clair)" />
      <p align="center"><sub><b>Quotas &amp; Prévisions (Clair)</b> — Courbes historiques 5h/7j et projection d'épuisement</sub></p>
    </td>
  </tr>
</table>

<sub>*Toutes les captures sont générées à partir des vrais composants UI avec des données de démonstration 100 % synthétiques.*</sub>

## Fonctionnalités clés

- **Intégration bureau native (CDP non invasif)** : entrée `Powertools` dans la barre latérale, barre de télémétrie dans le compositeur (contexte, débit/cache, quota 5h/7j, changement de branche Git), tiroir de tâche latéral, thèmes CSS personnalisés, palette `⌘⇧K`, mode Zen `⌘⇧Z` et rail de navigation.
- **Télémétrie et analytique** : comptage précis avec séparation du cache, 16 devises, carte thermique 90 jours, simulateur What-If, ADN du contexte, diagnostic de cache, Wrapped SVG et rapport quotidien.
- **Recherche, sécurité et Worktrees** : recherche plein texte, export Markdown masqué, graphe Swarm des sous-agents, radar de sécurité 100 % local (masquage strict des clés/commandes risquées) et tableau de bord Git worktree.
- **Cycle de vie, synchronisation et fonctions Beta (désactivées par défaut)** : garde-fou `compat-guard`, mises à jour GitHub Releases vérifiées par SHA-256, LaunchAgent macOS, lanceur direct, proxy dédié, sync WebDAV sans secrets, traduction de résumés, amélioration de prompt `Alt+Shift+E` et délégation externe opt-in.

## Installation

### Option 1 : Marketplace Codex Plugin (Recommandé)

```sh
codex plugin marketplace add Brandon030722/codex-powertools
codex plugin add codex-powertools@codex-powertools
```

### Option 2 : Installation complète (overlay bureau + démon local)

```sh
git clone https://github.com/Brandon030722/codex-powertools.git
cd codex-powertools
sh ./install.sh
```

Désinstallation propre (préserve tous les hooks tiers) : `sh ./uninstall.sh`

### Prérequis
- Node.js `>= 22.0.0`
- OpenAI Codex CLI ou ChatGPT Desktop

## Confidentialité, tests et ressources

```sh
npm test
npm run probe:cdp
```

- [Politique de confidentialité](../../PRIVACY.md) · [Sécurité](../../SECURITY.md) · [Changelog](../../CHANGELOG.md) · [Guide Marketplace](../MARKETPLACE_SUBMISSION.md) · [Licence MITNC-1.0](../../LICENSE)
