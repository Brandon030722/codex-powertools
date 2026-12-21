<p align="center">
  <img src="../../plugins/codex-powertools/assets/logo.svg" width="84" height="84" alt="Codex Powertools ロゴ" />
</p>

<h1 align="center">Codex Powertools</h1>

<p align="center">
  <strong>OpenAI Codex</strong> 向けのローカルファーストなテレメトリ、5h/週間クォータ予測、セッションリプレイ、コンテキスト DNA、セキュリティレーダー、Git Worktree 管理、MCP ツール、非侵襲デスクトップ拡張プラグイン。
</p>

<p align="center">
  <a href="../../README.md">English</a> ·
  <a href="README.zh-CN.md">简体中文</a> ·
  <a href="README.zh-TW.md">繁體中文</a> ·
  <a href="README.fr.md">Français</a> ·
  <strong>日本語</strong> ·
  <a href="README.de.md">Deutsch</a> ·
  <a href="README.pt.md">Português</a> ·
  <a href="README.es.md">Español</a>
</p>

<p align="center">
  <img alt="Version" src="https://img.shields.io/badge/version-0.4.4-6D5EF8" />
  <a href="../../LICENSE"><img alt="License MITNC-1.0" src="https://img.shields.io/badge/license-MITNC--1.0-14B8A6" /></a>
  <img alt="Node" src="https://img.shields.io/badge/node-%3E%3D22-3B82F6" />
  <img alt="Privacy" src="https://img.shields.io/badge/privacy-local--first-22C55E" />
</p>

---

> **読み取り専用・非侵襲設計。** `~/.codex/` を読み取り専用で解析し、**`/Applications/ChatGPT.app` を変更せず**、**`~/.codex/auth.json` を読まず**、外部サーバーへテレメトリを一切送信しません。

## スクリーンショット

<table>
  <tr>
    <td width="50%">
      <img src="../../plugins/codex-powertools/assets/screenshots/01-overview-dark.png" alt="概要ダッシュボード（ダーク）" />
      <p align="center"><sub><b>概要ダッシュボード（ダーク）</b> — KPI トレンド、5h/7d クォータペース、90日ヒートマップ、モデル・プロジェクト別内訳</sub></p>
    </td>
    <td width="50%">
      <img src="../../plugins/codex-powertools/assets/screenshots/02-sessions-replay-light.png" alt="セッションリプレイ（ライト）" />
      <p align="center"><sub><b>セッション &amp; リプレイ（ライト）</b> — セッション一覧、コンテキスト消費、圧縮フラグ、ターン毎の再生</sub></p>
    </td>
  </tr>
  <tr>
    <td width="50%">
      <img src="../../plugins/codex-powertools/assets/screenshots/03-insights-whatif-dark.png" alt="What-If 料金シミュレーター（ダーク）" />
      <p align="center"><sub><b>What-If 料金シミュレーター（ダーク）</b> — OpenAI / Anthropic / Google / DeepSeek モデル間でコスト比較</sub></p>
    </td>
    <td width="50%">
      <img src="../../plugins/codex-powertools/assets/screenshots/04-quota-forecast-light.png" alt="クォータ推移と枯渇予測（ライト）" />
      <p align="center"><sub><b>クォータ履歴 &amp; 予測（ライト）</b> — 5h/7d の実績波形と消費予測ライン</sub></p>
    </td>
  </tr>
</table>

<sub>*すべてのスクリーンショットは 100% 合成デモデータを使用して実際の UI コンポーネントから生成されています。*</sub>

## 主な機能

- **ネイティブデスクトップ統合（非侵襲 CDP オーバーレイ）**：サイドバーの `Powertools` 項目、入力欄テレメトリバー（コンテキスト円グラフ、速度/キャッシュ曲線、5h/7d クォータ、Git ブランチ切替）、右側タスクドロワー、カスタム CSS テーマ、コマンドパレット（`⌘⇧K`）、Zen モード（`⌘⇧Z`）、アウトラインレール。
- **高精度テレメトリと分析**：キャッシュ入力を分離したトークン集計、16 通貨リアルタイム換算、90日ヒートマップ、What-If シミュレーター、コンテキスト DNA 解剖、キャッシュ診断、Wrapped SVG、日報生成。
- **検索・セキュリティ・Worktree**：全文検索、マスク済み Markdown エクスポート、サブエージェント Swarm グラフ、ローカルセキュリティレーダー（API キーや危険コマンドを厳格にマスク）、Git Worktree 一覧。
- **運用・同期・Beta AI（既定オフ）**：`compat-guard` サーキットブレーカー、SHA-256 検証付き GitHub Release 更新、macOS LaunchAgent 自動起動、直接ランチャー、プロキシ設定、認証情報除外 WebDAV 同期。

## インストール

### 方法 1：Codex プラグインマーケットプレイス（推奨）

```sh
codex plugin marketplace add Brandon030722/codex-powertools
codex plugin add codex-powertools@codex-powertools
```

### 方法 2：デスクトップオーバーレイ込みのローカルインストール

```sh
git clone https://github.com/Brandon030722/codex-powertools.git
cd codex-powertools
sh ./install.sh
```

アンインストール（他プラグインのフックを保持）：`sh ./uninstall.sh`

### 必要環境
- Node.js `>= 22.0.0`
- OpenAI Codex CLI または ChatGPT Desktop

## プライバシー・テスト・関連ドキュメント

```sh
npm test
npm run probe:cdp
```

- [プライバシーポリシー](../../PRIVACY.md) · [セキュリティ](../../SECURITY.md) · [変更履歴](../../CHANGELOG.md) · [マーケットプレイス掲載ガイド](../MARKETPLACE_SUBMISSION.md) · [MITNC-1.0 ライセンス](../../LICENSE)
