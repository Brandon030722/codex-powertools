<p align="center">
  <img src="../../plugins/codex-powertools/assets/logo.svg" width="84" height="84" alt="Logotipo Codex Powertools" />
</p>

<h1 align="center">Codex Powertools</h1>

<p align="center">
  Telemetria local, previsão de cota 5h/7d, replay de sessões, DNA de contexto, radar de segurança, central Git worktree, ferramentas MCP e overlay nativo não invasivo para <strong>OpenAI Codex</strong>.
</p>

<p align="center">
  <a href="../../README.md">English</a> ·
  <a href="README.zh-CN.md">简体中文</a> ·
  <a href="README.zh-TW.md">繁體中文</a> ·
  <a href="README.fr.md">Français</a> ·
  <a href="README.ja.md">日本語</a> ·
  <a href="README.de.md">Deutsch</a> ·
  <strong>Português</strong> ·
  <a href="README.es.md">Español</a>
</p>

<p align="center">
  <img alt="Versão" src="https://img.shields.io/badge/version-0.4.4-6D5EF8" />
  <a href="../../LICENSE"><img alt="Licença MITNC-1.0" src="https://img.shields.io/badge/license-MITNC--1.0-14B8A6" /></a>
  <img alt="Node" src="https://img.shields.io/badge/node-%3E%3D22-3B82F6" />
  <img alt="Privacidade" src="https://img.shields.io/badge/privacy-local--first-22C55E" />
</p>

---

> **Somente leitura e não invasivo.** Lê `~/.codex/` apenas em modo leitura, **nunca modifica `/Applications/ChatGPT.app`**, **nunca lê `~/.codex/auth.json`** e não envia **nenhuma telemetria** a servidores externos.

## Capturas de tela

<table>
  <tr>
    <td width="50%">
      <img src="../../plugins/codex-powertools/assets/screenshots/01-overview-dark.png" alt="Painel geral (Escuro)" />
      <p align="center"><sub><b>Visão geral (Escuro)</b> — Indicadores KPI, ritmo de cota 5h/7d, mapa de calor de 90 dias, modelos e projetos</sub></p>
    </td>
    <td width="50%">
      <img src="../../plugins/codex-powertools/assets/screenshots/02-sessions-replay-light.png" alt="Replay de sessões (Claro)" />
      <p align="center"><sub><b>Sessões e Replay (Claro)</b> — Lista principal, contexto, compactações e reprodução turno a turno</sub></p>
    </td>
  </tr>
  <tr>
    <td width="50%">
      <img src="../../plugins/codex-powertools/assets/screenshots/03-insights-whatif-dark.png" alt="Simulador What-If (Escuro)" />
      <p align="center"><sub><b>Simulador What-If (Escuro)</b> — Comparação entre OpenAI, Anthropic, Google e DeepSeek</sub></p>
    </td>
    <td width="50%">
      <img src="../../plugins/codex-powertools/assets/screenshots/04-quota-forecast-light.png" alt="Previsão de cota (Claro)" />
      <p align="center"><sub><b>Cotas e Previsão (Claro)</b> — Curvas históricas 5h/7d e projeção de consumo</sub></p>
    </td>
  </tr>
</table>

<sub>*Todas as capturas foram renderizadas a partir dos componentes reais usando dados de demonstração 100% sintéticos.*</sub>

## Recursos principais

- **Integração nativa no desktop (CDP não invasivo)**: entrada `Powertools` na barra lateral, barra de telemetria no editor (contexto, velocidade/cache, cota 5h/7d, troca de branch Git), painel lateral de tarefas, temas CSS personalizados, paleta `⌘⇧K`, modo Zen `⌘⇧Z` e trilha de navegação.
- **Telemetria e análises precisas**: contabilização separada de cache, 16 moedas, mapa de calor de 90 dias, simulador What-If, DNA de contexto, diagnóstico de cache, Wrapped SVG e relatório diário.
- **Busca, segurança e Worktrees**: busca em texto completo, exportação Markdown mascarada, grafo Swarm de subagentes, radar de segurança 100% local (mascaramento estrito de segredos e comandos de risco) e central Git worktree.
- **Ciclo de vida, sincronização e IA Beta (desativada por padrão)**: proteção `compat-guard`, atualizações do GitHub Releases validadas com SHA-256, LaunchAgent macOS, atalho direto, proxy dedicado e sincronização WebDAV sem segredos.

## Instalação

### Opção 1: Codex Plugin Marketplace (Recomendado)

```sh
codex plugin marketplace add Brandon030722/codex-powertools
codex plugin add codex-powertools@codex-powertools
```

### Opção 2: Overlay desktop completo + daemon local

```sh
git clone https://github.com/Brandon030722/codex-powertools.git
cd codex-powertools
sh ./install.sh
```

Desinstalação limpa (preserva hooks de terceiros): `sh ./uninstall.sh`

### Requisitos
- Node.js `>= 22.0.0`
- OpenAI Codex CLI ou ChatGPT Desktop

## Privacidade, testes e links

```sh
npm test
npm run probe:cdp
```

- [Privacidade](../../PRIVACY.md) · [Segurança](../../SECURITY.md) · [Changelog](../../CHANGELOG.md) · [Guia Marketplace](../MARKETPLACE_SUBMISSION.md) · [Licença MITNC-1.0](../../LICENSE)
