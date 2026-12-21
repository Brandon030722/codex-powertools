<p align="center">
  <img src="../../plugins/codex-powertools/assets/logo.svg" width="84" height="84" alt="Logo de Codex Powertools" />
</p>

<h1 align="center">Codex Powertools</h1>

<p align="center">
  Telemetría local, previsión de cuotas 5h/7d, reproducción de sesiones, ADN de contexto, radar de seguridad, centro Git worktree, herramientas MCP y overlay nativo no invasivo para <strong>OpenAI Codex</strong>.
</p>

<p align="center">
  <a href="../../README.md">English</a> ·
  <a href="README.zh-CN.md">简体中文</a> ·
  <a href="README.zh-TW.md">繁體中文</a> ·
  <a href="README.fr.md">Français</a> ·
  <a href="README.ja.md">日本語</a> ·
  <a href="README.de.md">Deutsch</a> ·
  <a href="README.pt.md">Português</a> ·
  <strong>Español</strong>
</p>

<p align="center">
  <img alt="Versión" src="https://img.shields.io/badge/version-0.4.3-6D5EF8" />
  <a href="../../LICENSE"><img alt="Licencia MITNC-1.0" src="https://img.shields.io/badge/license-MITNC--1.0-14B8A6" /></a>
  <img alt="Node" src="https://img.shields.io/badge/node-%3E%3D22-3B82F6" />
  <img alt="Privacidad" src="https://img.shields.io/badge/privacy-local--first-22C55E" />
</p>

---

> **Solo lectura y no invasivo.** Lee `~/.codex/` únicamente en modo lectura, **nunca modifica `/Applications/ChatGPT.app`**, **nunca lee `~/.codex/auth.json`** y no envía **ninguna telemetría** a servidores externos.

## Capturas de pantalla

<table>
  <tr>
    <td width="50%">
      <img src="../../plugins/codex-powertools/assets/screenshots/01-overview-dark.png" alt="Panel general (Oscuro)" />
      <p align="center"><sub><b>Resumen (Oscuro)</b> — Tendencias KPI, ritmo de cuotas 5h/7d, mapa de calor de 90 días, modelos y proyectos</sub></p>
    </td>
    <td width="50%">
      <img src="../../plugins/codex-powertools/assets/screenshots/02-sessions-replay-light.png" alt="Replay de sesiones (Claro)" />
      <p align="center"><sub><b>Sesiones y Replay (Claro)</b> — Lista principal, contexto, compactaciones y reproducción turno a turno</sub></p>
    </td>
  </tr>
  <tr>
    <td width="50%">
      <img src="../../plugins/codex-powertools/assets/screenshots/03-insights-whatif-dark.png" alt="Simulador What-If (Oscuro)" />
      <p align="center"><sub><b>Simulador What-If (Oscuro)</b> — Comparativa entre OpenAI, Anthropic, Google y DeepSeek</sub></p>
    </td>
    <td width="50%">
      <img src="../../plugins/codex-powertools/assets/screenshots/04-quota-forecast-light.png" alt="Previsión de cuotas (Claro)" />
      <p align="center"><sub><b>Cuotas y Previsión (Claro)</b> — Curvas históricas 5h/7d y proyección de agotamiento</sub></p>
    </td>
  </tr>
</table>

<sub>*Todas las capturas se generaron directamente desde los componentes reales con datos de demostración 100 % sintéticos.*</sub>

## Características principales

- **Integración nativa de escritorio (CDP no invasivo)**: acceso `Powertools` en la barra lateral, barra de telemetría en el compositor (contexto, velocidad/caché, cuota 5h/7d, cambio de rama Git), panel lateral derecho, temas CSS personalizados, paleta `⌘⇧K`, modo Zen `⌘⇧Z` y riel de esquema.
- **Telemetría y analítica precisa**: conteo de tokens con caché separada, 16 monedas, mapa de calor de 90 días, simulador What-If, ADN de contexto, diagnóstico de caché, Wrapped SVG e informe diario.
- **Búsqueda, seguridad y Worktrees**: búsqueda de texto completo, exportación Markdown enmascarada, grafo Swarm de subagentes, radar de seguridad 100 % local (enmascaramiento estricto de credenciales y comandos riesgosos) y panel Git worktree.
- **Ciclo de vida, sincronización e IA Beta (desactivada por defecto)**: disyuntor `compat-guard`, actualizaciones de GitHub Releases verificadas con SHA-256, LaunchAgent macOS, lanzador directo, proxy dedicado y sincronización WebDAV sin secretos.

## Instalación

### Opción 1: Codex Plugin Marketplace (Recomendado)

```sh
codex plugin marketplace add Brandon030722/codex-powertools
codex plugin add codex-powertools@codex-powertools
```

### Opción 2: Overlay de escritorio completo + daemon local

```sh
git clone https://github.com/Brandon030722/codex-powertools.git
cd codex-powertools
sh ./install.sh
```

Desinstalación limpia (conserva hooks de terceros): `sh ./uninstall.sh`

### Requisitos
- Node.js `>= 22.0.0`
- OpenAI Codex CLI o ChatGPT Desktop

## Privacidad, pruebas y enlaces

```sh
npm test
npm run probe:cdp
```

- [Privacidad](../../PRIVACY.md) · [Seguridad](../../SECURITY.md) · [Changelog](../../CHANGELOG.md) · [Guía Marketplace](../MARKETPLACE_SUBMISSION.md) · [Licencia MITNC-1.0](../../LICENSE)
