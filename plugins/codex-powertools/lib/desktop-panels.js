(() => {
  const HASH = typeof globalThis.__codexPowertoolsHash === 'string' ? globalThis.__codexPowertoolsHash : '';
  if (globalThis.__codexPowertoolsState?.active && HASH && globalThis.__codexPowertoolsState.hash === HASH) {
    return;
  }
  try { globalThis.__codexPowertoolsDispose?.(); } catch {}
  const CURRENCY_META = {
    USD: { symbol: '$', decimals: 2 },
    CNY: { symbol: '¥', decimals: 2 },
    HKD: { symbol: 'HK$', decimals: 2 },
    TWD: { symbol: 'NT$', decimals: 0 },
    EUR: { symbol: '€', decimals: 2 },
    GBP: { symbol: '£', decimals: 2 },
    JPY: { symbol: '¥', decimals: 0 },
    KRW: { symbol: '₩', decimals: 0 },
    THB: { symbol: '฿', decimals: 2 },
    SGD: { symbol: 'S$', decimals: 2 },
    CAD: { symbol: 'C$', decimals: 2 },
    AUD: { symbol: 'A$', decimals: 2 },
    BRL: { symbol: 'R$', decimals: 2 },
    TRY: { symbol: '₺', decimals: 2 },
    VND: { symbol: '₫', decimals: 0 },
    RUB: { symbol: '₽', decimals: 2 }
  };

  function getI18n() {
    return globalThis.__codexPowertoolsI18n || null;
  }

  function resolveLang(setting) {
    const i18n = getI18n();
    const nav = typeof navigator !== 'undefined' ? (navigator.language || '') : '';
    return i18n ? i18n.resolveLanguage(setting, nav) : (setting && setting !== 'auto' ? setting : 'en');
  }

  function tr(lang, key, vars) {
    const i18n = getI18n();
    if (i18n) return i18n.t(lang, key, vars);
    return key;
  }

  function getLangOptions(lang, includeAuto = true) {
    const i18n = getI18n();
    const order = i18n?.UI_LANGUAGES || ['en', 'zh-CN', 'zh-TW', 'fr', 'ja', 'de', 'pt', 'es'];
    const meta = i18n?.LANGUAGE_META || {};
    const list = order.map(code => [code, meta[code]?.label || code]);
    return includeAuto ? [['auto', tr(lang, 'langAuto')], ...list] : list;
  }

  const esc = s => String(s ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
  const safeColor = (c, fb = '#64748b') => {
    const s = String(c ?? '').trim();
    return /^#[0-9a-fA-F]{3,8}$/.test(s) ? s : fb;
  };

  function fmtTokens(n, unit = 'compact', lang = 'en') {
    const v = Number(n) || 0;
    if (unit === 'zh') {
      const wan = lang === 'zh-TW' ? '萬' : '万';
      const yi = lang === 'zh-TW' ? '億' : '亿';
      if (v >= 1e8) return `${(v / 1e8).toFixed(2).replace(/\.0+$/, '')}${yi}`;
      if (v >= 1e4) return `${(v / 1e4).toFixed(v >= 1e6 ? 1 : 2).replace(/\.0+$/, '')}${wan}`;
      return String(Math.round(v));
    }
    if (v >= 1e9) return `${(v / 1e9).toFixed(2)}B`;
    if (v >= 1e6) return `${(v / 1e6).toFixed(2)}M`;
    if (v >= 1e3) return `${(v / 1e3).toFixed(1)}K`;
    return String(Math.round(v));
  }

  function fmtMoney(usd, state) {
    const cur = state?.settings?.currency || 'USD';
    const rate = state?.fxRates?.[cur] ?? 1;
    const meta = CURRENCY_META[cur] || CURRENCY_META.USD;
    const amt = (Number(usd) || 0) * rate;
    if (meta.decimals === 0) return `${meta.symbol}${Math.round(amt).toLocaleString('en-US')}`;
    return `${meta.symbol}${amt.toFixed(amt !== 0 && amt < 0.01 ? 4 : meta.decimals)}`;
  }

  function fmtCountdown(unixSec) {
    if (!unixSec) return '--';
    const diff = Math.max(0, unixSec * 1000 - Date.now());
    const mins = Math.floor(diff / 60000);
    const d = Math.floor(mins / 1440);
    const h = Math.floor((mins % 1440) / 60);
    const m = mins % 60;
    if (d > 0) return `${d}d ${h}h`;
    if (h > 0) return `${h}h ${m}m`;
    return `${m}m`;
  }

  function sparkPath(values, w = 220, h = 34, p = 3) {
    if (!values.length) return '';
    const max = Math.max(1, ...values);
    const min = Math.min(0, ...values);
    const span = Math.max(1e-6, max - min);
    const step = values.length > 1 ? (w - p * 2) / (values.length - 1) : 0;
    return values.map((v, i) => {
      const x = p + i * step;
      const y = h - p - ((v - min) / span) * (h - p * 2);
      return `${i === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`;
    }).join(' ');
  }

  function buildPanelCss(dark, surfaceBg) {
    const bg = surfaceBg || (dark ? '#111318' : '#ffffff');
    const card = dark ? '#181b22' : '#ffffff';
    const secondary = dark ? '#222631' : '#f3f4f6';
    const fg = dark ? '#eef2f8' : '#1a1c1f';
    const muted = dark ? '#98a2b3' : '#667085';
    const border = dark ? 'rgba(255,255,255,0.1)' : 'rgba(26,28,31,0.09)';
    const primary = dark ? '#7c6ff9' : '#5b5bd6';
    const success = dark ? '#34d399' : '#10b981';
    const warn = dark ? '#fbbf24' : '#d97706';
    const err = dark ? '#f87171' : '#dc2626';
    const chevStroke = dark ? '%2398a2b3' : '%23667085';
    const chevSvg = `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='12' height='12' viewBox='0 0 16 16' fill='none' stroke='${chevStroke}' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M4 6l4 4 4-4'/%3E%3C/svg%3E")`;

    return `
      :host {
        all: initial;
        --bg: ${bg}; --card: ${card}; --sec: ${secondary}; --fg: ${fg}; --muted: ${muted};
        --border: ${border}; --primary: ${primary}; --success: ${success}; --warn: ${warn}; --err: ${err};
        color-scheme: ${dark ? 'dark' : 'light'};
        color: var(--fg);
        display: block !important;
        font-family: -apple-system, BlinkMacSystemFont, "SF Pro Text", "Segoe UI", Roboto, sans-serif;
        -webkit-font-smoothing: antialiased;
      }
      * { box-sizing: border-box; }
      .pt-page {
        --pt-page-width: 900px;
        width: 100%; height: 100%; display: grid; grid-template-rows: auto minmax(0, 1fr);
        background: var(--bg); color: var(--fg); overflow: hidden;
      }
      .pt-page[data-tab="requests"] { --pt-page-width: 1060px; }
      .pt-header-wrap {
        padding: 14px 28px 12px; border-bottom: 1px solid var(--border); background: var(--bg);
      }
      .pt-header {
        max-width: var(--pt-page-width); width: 100%; margin: 0 auto; display: flex; align-items: center;
        justify-content: space-between; gap: 12px; flex-wrap: wrap;
      }
      .pt-title-box { display: flex; align-items: center; gap: 10px; }
      .pt-heading-icon {
        width: 32px; height: 32px; border-radius: 9px; display: grid; place-items: center;
        background: color-mix(in srgb, var(--primary) 13%, var(--card)); color: var(--primary);
        flex: none;
      }
      .pt-title-box h1 { margin: 0; font-size: 18px; font-weight: 600; letter-spacing: -0.02em; }
      .pt-tabs {
        display: inline-flex; align-items: center; gap: 2px; padding: 2px; border-radius: 9999px;
        border: 1px solid var(--border); background: color-mix(in srgb, var(--sec) 70%, transparent);
        overflow-x: auto; max-width: 100%; scrollbar-width: none;
      }
      .pt-tabs::-webkit-scrollbar { display: none; }
      .pt-tab {
        border: 0; background: transparent; color: var(--muted); height: 26px; padding: 0 11px;
        border-radius: 9999px; font-size: 12.5px; cursor: pointer; white-space: nowrap;
        display: inline-flex; align-items: center; justify-content: center;
        transition: background-color 120ms ease, color 120ms ease;
      }
      .pt-tab:hover { color: var(--fg); background: color-mix(in srgb, var(--fg) 5%, transparent); }
      .pt-tab[aria-current="page"], .pt-tab.act {
        background: var(--card); color: var(--fg); font-weight: 600;
        box-shadow: 0 1px 3px rgba(0,0,0,0.08), 0 0 0 1px color-mix(in srgb, var(--border) 60%, transparent);
      }
      .pt-toolbar { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
      .pt-content { width: 100%; overflow: auto; padding: 18px 28px 34px; background: var(--bg); }
      .pt-body { width: 100%; max-width: var(--pt-page-width); margin: 0 auto; display: flex; flex-direction: column; gap: 14px; }

      .pt-field, .pt-inp, .pt-ta {
        border: 1px solid var(--border); border-radius: 8px; background: var(--card);
        color: var(--fg); font: inherit; font-size: 12.5px; outline: none;
        transition: border-color 120ms ease, background-color 120ms ease, box-shadow 120ms ease;
      }
      .pt-field {
        -webkit-appearance: none; appearance: none;
        height: 32px; padding: 0 28px 0 10px; cursor: pointer;
        background-image: ${chevSvg}; background-repeat: no-repeat; background-position: right 9px center;
      }
      .pt-field:hover { background-color: color-mix(in srgb, var(--sec) 55%, var(--card)); border-color: color-mix(in srgb, var(--fg) 18%, var(--border)); }
      .pt-inp { height: 32px; padding: 0 10px; flex: 1; min-width: 160px; }
      .pt-inp:focus, .pt-field:focus-visible, .pt-ta:focus {
        border-color: var(--primary);
        box-shadow: 0 0 0 2px color-mix(in srgb, var(--primary) 16%, transparent);
      }
      .pt-ta { width: 100%; min-height: 116px; padding: 10px 12px; font-family: ui-monospace, Menlo, monospace; font-size: 12px; line-height: 1.5; }
      .pt-btn {
        border: 1px solid var(--border); background: var(--card); color: var(--fg);
        border-radius: 8px; height: 32px; padding: 0 11px; font: inherit; font-size: 12.5px; cursor: pointer;
        display: inline-flex; align-items: center; justify-content: center; gap: 6px; white-space: nowrap;
        transition: background-color 120ms ease, border-color 120ms ease;
      }
      .pt-btn:hover { background: var(--sec); }
      .pt-btn.primary { background: var(--primary); color: #fff; border-color: transparent; }
      .pt-btn.primary:hover { filter: brightness(1.06); }
      .pt-btn.danger { color: var(--err); border-color: color-mix(in srgb, var(--err) 35%, var(--border)); }
      .pt-btn.icon { width: 32px; height: 32px; padding: 0; border-radius: 9999px; }

      .pt-switch {
        position: relative; width: 36px; height: 20px; padding: 2px; border: 0; border-radius: 9999px;
        background: color-mix(in srgb, var(--fg) 18%, transparent); cursor: pointer; flex: none;
        display: inline-flex; align-items: center; transition: background-color 150ms ease;
      }
      .pt-switch[aria-checked="true"] { background: var(--primary); }
      .pt-switch:focus-visible { outline: 2px solid var(--primary); outline-offset: 2px; }
      .pt-switch-thumb {
        width: 16px; height: 16px; border-radius: 50%; background: #ffffff;
        box-shadow: 0 1px 2px rgba(0,0,0,0.22);
        transition: transform 150ms cubic-bezier(.22,1,.36,1); transform: translateX(0);
      }
      .pt-switch[aria-checked="true"] .pt-switch-thumb { transform: translateX(16px); }

      .pt-search {
        display: flex; align-items: center; gap: 7px; height: 32px; min-width: 210px; max-width: 280px;
        flex: 0 1 250px; padding: 0 10px 0 11px; border-radius: 9999px;
        border: 1px solid color-mix(in srgb, var(--border) 85%, transparent);
        background: color-mix(in srgb, var(--sec) 72%, var(--card)); color: var(--muted);
        transition: border-color 120ms ease, background-color 120ms ease, box-shadow 120ms ease;
      }
      .pt-search:focus-within {
        border-color: var(--primary); background: var(--card);
        box-shadow: 0 0 0 2px color-mix(in srgb, var(--primary) 16%, transparent);
      }
      .pt-search input {
        width: 100%; min-width: 0; height: 100%; border: 0; outline: none; background: transparent;
        color: var(--fg); font: inherit; font-size: 12.5px; padding: 0;
      }
      .pt-search input::placeholder { color: var(--muted); opacity: 0.85; }
      .pt-search-clr {
        width: 18px; height: 18px; border: 0; border-radius: 9999px; background: transparent;
        color: var(--muted); cursor: pointer; display: none; place-items: center; flex: none; padding: 0; font-size: 13px;
      }
      .pt-search-clr.vis { display: inline-grid; }
      .pt-search-clr:hover { background: color-mix(in srgb, var(--fg) 10%, transparent); color: var(--fg); }

      .pt-metrics { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 14px; }
      .pt-grid2 { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 14px; }
      .pt-grid-sess { display: grid; grid-template-columns: 300px minmax(0, 1fr); gap: 14px; }
      @media (max-width: 820px) {
        .pt-metrics, .pt-grid2, .pt-grid-sess { grid-template-columns: 1fr; }
      }
      .pt-card {
        border: 1px solid var(--border); border-radius: 12px; background: var(--card);
        padding: 15px 17px; min-width: 0;
        box-shadow: ${dark ? 'none' : '0 1px 2px rgba(15,23,42,0.03)'};
      }
      .pt-card.pt-metric {
        background: linear-gradient(155deg, color-mix(in srgb, var(--primary) 5%, var(--card)), var(--card) 72%);
        display: flex; flex-direction: column; gap: 6px;
      }
      .pt-metric-label { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
      .pt-metric-icon {
        width: 28px; height: 28px; border-radius: 8px; display: grid; place-items: center; flex: none;
        background: color-mix(in srgb, var(--primary) 12%, var(--card)); color: var(--primary);
      }
      .pt-card-head {
        display: flex; align-items: center; justify-content: space-between; gap: 8px; flex-wrap: wrap;
        margin-bottom: 10px; font-size: 13.5px; font-weight: 600;
      }
      .pt-value { font-size: 25px; font-weight: 600; letter-spacing: -0.02em; font-variant-numeric: tabular-nums; }
      .pt-muted { color: var(--muted); font-size: 12px; }
      .pt-spark { width: 100%; height: 34px; display: block; color: var(--primary); margin-top: auto; }

      .pt-chips { display: flex; gap: 6px; flex-wrap: wrap; align-items: center; }
      .pt-chip {
        display: inline-flex; align-items: center; gap: 5px; height: 24px; padding: 0 8px;
        border-radius: 9999px; font-size: 11.5px; border: 1px solid color-mix(in srgb, var(--primary) 34%, var(--border));
        background: color-mix(in srgb, var(--primary) 10%, var(--card));
      }
      .pt-chip button { border: 0; background: transparent; color: var(--muted); cursor: pointer; padding: 0; font-size: 13px; }

      .pt-track { position: relative; height: 8px; border-radius: 9999px; background: var(--sec); overflow: hidden; margin-top: 5px; }
      .pt-fill { height: 100%; border-radius: 9999px; background: linear-gradient(90deg, var(--primary), #14b8a6); }
      .pt-pace { position: absolute; top: 0; bottom: 0; width: 2px; background: var(--warn); }

      .pt-heat { display: grid; grid-template-columns: repeat(18, minmax(0, 1fr)); gap: 4px; }
      .pt-heat-cell { aspect-ratio: 1; border-radius: 3px; border: 1px solid rgba(127,127,127,0.06); }

      .pt-table-wrap { overflow-x: auto; }
      table { width: 100%; border-collapse: collapse; font-size: 12.5px; font-variant-numeric: tabular-nums; }
      th, td { padding: 9px 10px; border-bottom: 1px solid var(--border); text-align: left; }
      tr:last-child td { border-bottom: 0; }
      th { color: var(--muted); font-weight: 500; font-size: 12px; white-space: nowrap; }
      .pt-td-title { max-width: 340px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
      td.num, th.num { text-align: right; }
      tr.pt-row-click { cursor: pointer; }
      tr.pt-row-click:hover { background: color-mix(in srgb, var(--sec) 55%, transparent); }
      tr.pt-row-click[data-sel="true"] { background: color-mix(in srgb, var(--primary) 12%, transparent); box-shadow: inset 3px 0 0 var(--primary); }
      tr.pt-drop-row { background: color-mix(in srgb, var(--err) 8%, transparent); box-shadow: inset 3px 0 0 var(--err); }

      .pt-tag {
        display: inline-flex; align-items: center; height: 20px; padding: 0 7px; border-radius: 9999px; font-size: 11px;
        border: 1px solid var(--border); background: var(--sec); color: var(--muted);
      }
      .pt-tag.err { background: color-mix(in srgb, var(--err) 15%, transparent); color: var(--err); border-color: transparent; }
      .pt-tag.warn { background: color-mix(in srgb, var(--warn) 15%, transparent); color: var(--warn); border-color: transparent; }
      .pt-tag.pri { background: color-mix(in srgb, var(--primary) 14%, transparent); color: var(--primary); border-color: transparent; }

      .pt-sess-list { display: flex; flex-direction: column; gap: 6px; max-height: 520px; overflow-y: auto; }
      .pt-sess-item {
        padding: 9px 11px; border-radius: 8px; border: 1px solid var(--border);
        background: color-mix(in srgb, var(--sec) 35%, var(--card)); cursor: pointer;
      }
      .pt-sess-item.act { border-color: var(--primary); background: color-mix(in srgb, var(--primary) 10%, var(--card)); }
      .pt-sess-title { font-weight: 600; font-size: 12.5px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }

      /* Horizontal Settings Navigation + Clean Rows */
      .pt-settings-nav {
        display: flex; align-items: center; justify-content: space-between; gap: 10px; flex-wrap: wrap;
      }
      .pt-s-stack { display: flex; flex-direction: column; gap: 14px; }
      .pt-s-group-pane[data-hidden="true"] { display: none; }
      .pt-s-row {
        display: flex; align-items: center; justify-content: space-between; gap: 16px;
        padding: 12px 0; border-bottom: 1px solid var(--border);
      }
      .pt-s-row[data-hidden="true"] { display: none; }
      .pt-s-row:last-child { border-bottom: 0; padding-bottom: 2px; }
      .pt-s-info { min-width: 0; flex: 1; }
      .pt-s-title { font-size: 13px; font-weight: 500; line-height: 1.4; }
      .pt-s-desc { font-size: 12px; color: var(--muted); margin-top: 2px; line-height: 1.4; }

      .pt-modal-bg {
        position: fixed; inset: 0; background: rgba(0,0,0,0.42); display: grid; place-items: center; z-index: 50;
        backdrop-filter: blur(2px);
      }
      .pt-modal {
        width: min(400px, calc(100vw - 32px)); background: var(--card); color: var(--fg); border: 1px solid var(--border);
        border-radius: 12px; padding: 18px; display: flex; flex-direction: column; gap: 14px;
        box-shadow: 0 18px 44px rgba(0,0,0,0.28);
      }
      pre.pt-code {
        background: var(--sec); border: 1px solid var(--border); padding: 9px 11px; border-radius: 8px;
        overflow-x: auto; font-size: 11.5px; margin: 6px 0 0;
      }
      .pt-badge-grid { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 10px; }
      @media (max-width: 780px) { .pt-badge-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
      .pt-badge-card {
        border: 1px solid var(--border); border-radius: 10px; padding: 11px 13px;
        background: color-mix(in srgb, var(--sec) 42%, var(--card));
        display: flex; flex-direction: column; gap: 6px; opacity: 0.58;
      }
      .pt-badge-card.on {
        opacity: 1; border-color: color-mix(in srgb, var(--primary) 42%, var(--border));
        background: linear-gradient(145deg, color-mix(in srgb, var(--primary) 8%, var(--card)), var(--card));
      }
      .pt-bar-row { display: grid; grid-template-columns: 140px minmax(0, 1fr) 74px; gap: 10px; align-items: center; font-size: 12.5px; padding: 4px 0; }
      .pt-bar-track { height: 7px; border-radius: 9999px; background: var(--sec); overflow: hidden; }
      @keyframes ptSharpShimmer {
        0% { background-position: 200% 0; }
        100% { background-position: -200% 0; }
      }
      @keyframes ptSharpPulse {
        0%, 100% { opacity: 1; }
        50% { opacity: 0.62; }
      }
      .pt-sharp-card {
        display: flex; flex-direction: column; gap: 12px;
        padding: 15px 17px; border-radius: 12px; border: 1px solid var(--border);
        background: var(--card);
        box-shadow: 0 2px 10px rgba(0,0,0,0.03);
      }
      .pt-sharp-top {
        display: flex; align-items: center; justify-content: space-between; gap: 12px; flex-wrap: wrap;
      }
      .pt-sharp-left { display: flex; align-items: center; gap: 13px; min-width: 240px; flex: 1 1 320px; }
      .pt-sharp-badge {
        min-width: 66px; height: 52px; padding: 0 10px; border-radius: 11px;
        display: flex; flex-direction: column; align-items: center; justify-content: center;
        font-weight: 700; font-variant-numeric: tabular-nums; flex: none;
        border: 1px solid currentColor;
      }
      .pt-sharp-badge.busy { animation: ptSharpPulse 1.2s ease-in-out infinite; }
      .pt-sharp-lv { font-size: 12px; line-height: 1.1; opacity: 0.9; }
      .pt-sharp-sc { font-size: 18px; line-height: 1.15; margin-top: 2px; }
      .pt-sharp-right { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; flex: none; }
      .pt-sharp-mode {
        display: inline-flex; align-items: center; padding: 2px; border-radius: 8px;
        border: 1px solid var(--border); background: var(--sec); gap: 2px;
      }
      .pt-sharp-mode button {
        border: 0; background: transparent; color: var(--muted); height: 26px; padding: 0 8px;
        border-radius: 6px; font: inherit; font-size: 11px; font-weight: 500; cursor: pointer;
        white-space: nowrap; transition: background-color 120ms ease, color 120ms ease;
      }
      .pt-sharp-mode button[aria-pressed="true"] {
        background: var(--card); color: var(--fg); font-weight: 600;
        box-shadow: 0 1px 2px rgba(0,0,0,0.08);
      }
      .pt-sharp-mode button:disabled { opacity: 0.55; cursor: not-allowed; }
      .pt-sharp-gen-banner.effort-throttled {
        border-color: ${dark ? 'rgba(251,191,36,0.48)' : 'rgba(217,119,6,0.4)'};
        background: ${dark ? 'rgba(245,158,11,0.14)' : 'rgba(245,158,11,0.1)'};
        color: ${dark ? '#fde68a' : '#92400e'};
      }
      .pt-sharp-meta-bar {
        display: flex; align-items: center; justify-content: space-between; gap: 8px; flex-wrap: wrap;
        font-size: 10.5px; color: ${dark ? '#94a3b8' : '#64748b'}; font-variant-numeric: tabular-nums;
      }
      .pt-sharp-progress-box {
        padding: 11px 13px; border-radius: 10px; border: 1px solid color-mix(in srgb, var(--primary) 30%, var(--border));
        background: color-mix(in srgb, var(--primary) 6%, var(--card));
        display: flex; flex-direction: column; gap: 8px;
      }
      .pt-sharp-prog-head {
        display: flex; align-items: center; justify-content: space-between; gap: 10px; font-size: 12px;
      }
      .pt-sharp-prog-track {
        height: 6px; border-radius: 9999px; background: color-mix(in srgb, var(--fg) 10%, transparent); overflow: hidden;
      }
      .pt-sharp-prog-fill {
        height: 100%; border-radius: inherit;
        background: linear-gradient(90deg, #635bff 0%, #3b82f6 50%, #635bff 100%);
        background-size: 200% 100%;
        animation: ptSharpShimmer 1.6s linear infinite;
        transition: width 260ms ease;
      }
      .pt-sharp-steps { display: flex; align-items: center; gap: 14px; flex-wrap: wrap; font-size: 11.5px; }
      .pt-sharp-step { display: inline-flex; align-items: center; gap: 5px; color: var(--muted); }
      .pt-sharp-step.done { color: var(--success); font-weight: 500; }
      .pt-sharp-step.active { color: var(--primary); font-weight: 600; }
      .pt-sharp-step-dot { width: 7px; height: 7px; border-radius: 50%; background: currentColor; opacity: 0.7; }
      .pt-sharp-grid {
        display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px;
      }
      @media (max-width: 860px) {
        .pt-sharp-grid { grid-template-columns: 1fr; }
      }
      .pt-sharp-subcard {
        padding: 11px 13px; border-radius: 10px; border: 1px solid var(--border);
        background: color-mix(in srgb, var(--sec) 42%, var(--card));
        display: flex; flex-direction: column; gap: 8px; min-width: 0;
      }
      .pt-sharp-subcard.alert {
        border-color: color-mix(in srgb, var(--err) 45%, var(--border));
        background: color-mix(in srgb, var(--err) 6%, var(--card));
      }
      .pt-sharp-subhead {
        display: flex; align-items: center; justify-content: space-between; gap: 8px; flex-wrap: wrap;
        font-size: 12px; font-weight: 600;
      }
      .pt-sharp-trend {
        display: inline-flex; align-items: center; gap: 6px; font-size: 11px; font-weight: 500; color: var(--muted);
      }
      .pt-sharp-score-track {
        height: 5px; border-radius: 9999px; background: color-mix(in srgb, var(--fg) 10%, transparent); overflow: hidden;
      }
      .pt-sharp-score-fill { height: 100%; border-radius: inherit; transition: width 220ms ease; }
      .pt-sharp-pills { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; }
      .pt-sharp-pill {
        display: inline-flex; align-items: center; gap: 3.5px; height: 22px; padding: 0 7px;
        border-radius: 9999px; font-size: 11px; font-weight: 500; border: 1px solid var(--border);
        background: var(--sec); color: var(--fg); font-variant-numeric: tabular-nums;
      }
      .pt-sharp-pill.pass {
        color: ${dark ? '#34d399' : '#047857'};
        border-color: ${dark ? 'rgba(52,211,153,0.45)' : 'rgba(5,150,105,0.4)'};
        background: ${dark ? 'rgba(16,185,129,0.14)' : 'rgba(16,185,129,0.1)'};
      }
      .pt-sharp-pill.fail {
        color: ${dark ? '#f87171' : '#b91c1c'}; font-weight: 600;
        border-color: ${dark ? 'rgba(248,113,113,0.5)' : 'rgba(220,38,38,0.45)'};
        background: ${dark ? 'rgba(239,68,68,0.16)' : 'rgba(239,68,68,0.1)'};
      }
      .pt-sharp-ladder {
        display: grid; grid-template-columns: repeat(5, minmax(0, 1fr)); gap: 6px; align-items: start;
      }
      .pt-sharp-era {
        display: flex; flex-direction: column; align-items: center; gap: 4px; min-width: 0; text-align: center;
      }
      .pt-sharp-era-bar {
        width: 100%; height: 8px; border-radius: 9999px; box-sizing: border-box;
        background: ${dark ? 'rgba(148,163,184,0.18)' : 'rgba(100,116,139,0.14)'};
        border: 1px dashed ${dark ? 'rgba(148,163,184,0.38)' : 'rgba(100,116,139,0.35)'};
      }
      .pt-sharp-era.known .pt-sharp-era-bar {
        background: linear-gradient(90deg, #4f46e5 0%, #6366f1 100%);
        border: 1px solid #4f46e5;
      }
      .pt-sharp-era.wrong .pt-sharp-era-bar {
        background: #dc2626;
        border: 1px solid #b91c1c;
      }
      .pt-sharp-era-lbl {
        font-size: 11px; font-variant-numeric: tabular-nums; white-space: nowrap;
        color: ${dark ? '#94a3b8' : '#64748b'};
      }
      .pt-sharp-era.known .pt-sharp-era-lbl { color: ${dark ? '#e2e8f0' : '#1e293b'}; font-weight: 600; }
      .pt-sharp-era.wrong .pt-sharp-era-lbl { color: ${dark ? '#f87171' : '#b91c1c'}; font-weight: 600; }
      .pt-sharp-legend {
        display: flex; align-items: center; justify-content: space-between; gap: 8px; flex-wrap: wrap;
        font-size: 10.5px; color: ${dark ? '#94a3b8' : '#64748b'};
      }
      .pt-sharp-leg-items { display: inline-flex; align-items: center; gap: 10px; flex-wrap: wrap; }
      .pt-sharp-leg-dot {
        display: inline-block; width: 8px; height: 8px; border-radius: 2px; vertical-align: middle; margin-right: 4px;
      }
      .pt-sharp-gen-banner {
        display: flex; flex-direction: column; gap: 2px; padding: 7px 10px; border-radius: 8px;
        font-size: 11.5px; line-height: 1.35; border: 1px solid var(--border);
      }
      .pt-sharp-gen-banner.matched {
        border-color: ${dark ? 'rgba(52,211,153,0.38)' : 'rgba(5,150,105,0.32)'};
        background: ${dark ? 'rgba(16,185,129,0.12)' : 'rgba(16,185,129,0.08)'};
        color: ${dark ? '#a7f3d0' : '#065f46'};
      }
      .pt-sharp-gen-banner.routed-weak {
        border-color: ${dark ? 'rgba(251,191,36,0.45)' : 'rgba(217,119,6,0.38)'};
        background: ${dark ? 'rgba(245,158,11,0.14)' : 'rgba(245,158,11,0.1)'};
        color: ${dark ? '#fde68a' : '#92400e'};
      }
      .pt-sharp-gen-banner.routed-legacy {
        border-color: ${dark ? 'rgba(248,113,113,0.5)' : 'rgba(220,38,38,0.42)'};
        background: ${dark ? 'rgba(239,68,68,0.16)' : 'rgba(239,68,68,0.09)'};
        color: ${dark ? '#fecaca' : '#991b1b'};
      }
      .pt-sharp-gen-banner.invalid {
        border-color: var(--border); background: var(--sec); color: var(--muted);
      }
      .pt-sharp-gen-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; flex-wrap: wrap; font-weight: 600; }
      .pt-sharp-idle {
        display: flex; align-items: center; justify-content: space-between; gap: 10px; flex-wrap: wrap;
        padding: 10px 12px; border-radius: 9px; border: 1px dashed var(--border);
        background: color-mix(in srgb, var(--sec) 35%, transparent); font-size: 12px;
      }
      .pt-sharp-details {
        border-top: 1px solid var(--border); padding-top: 12px;
        display: flex; flex-direction: column; gap: 12px;
      }
      .pt-sharp-hist-row {
        display: flex; align-items: center; gap: 8px; flex-wrap: wrap;
      }
      .pt-sharp-hist-chip {
        display: inline-flex; align-items: center; gap: 6px; padding: 5px 9px;
        border-radius: 8px; border: 1px solid var(--border);
        background: color-mix(in srgb, var(--sec) 42%, var(--card));
        font-size: 11px; font-variant-numeric: tabular-nums;
      }
      .pt-sharp-prev-wrap { opacity: 0.92; }
      .pt-sharp-prev-wrap .pt-sharp-subcard { border-style: dashed; }
      .pt-bar-fill { height: 100%; border-radius: inherit; background: var(--primary); }
      .pt-grade {
        width: 54px; height: 54px; border-radius: 14px; display: grid; place-items: center;
        font-size: 24px; font-weight: 700; flex: none;
        background: color-mix(in srgb, var(--primary) 14%, var(--card)); color: var(--primary);
        border: 1px solid color-mix(in srgb, var(--primary) 30%, var(--border));
      }
      .pt-grade.ok { background: color-mix(in srgb, var(--success) 15%, var(--card)); color: var(--success); border-color: color-mix(in srgb, var(--success) 32%, var(--border)); }
      .pt-grade.warn { background: color-mix(in srgb, var(--warn) 15%, var(--card)); color: var(--warn); border-color: color-mix(in srgb, var(--warn) 32%, var(--border)); }
      .pt-grade.err { background: color-mix(in srgb, var(--err) 15%, var(--card)); color: var(--err); border-color: color-mix(in srgb, var(--err) 32%, var(--border)); }
      .pt-prompt-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px; }
      @media (max-width: 780px) { .pt-prompt-grid { grid-template-columns: 1fr; } }
      .pt-prompt-card { border: 1px solid var(--border); border-radius: 11px; padding: 13px 15px; background: var(--card); display: flex; flex-direction: column; gap: 8px; }
      .pt-prompt-body { font-size: 12px; color: var(--muted); line-height: 1.5; white-space: pre-wrap; display: -webkit-box; -webkit-line-clamp: 4; -webkit-box-orient: vertical; overflow: hidden; }
      .pt-kbd { font-family: ui-monospace, Menlo, monospace; font-size: 11px; padding: 2px 6px; border-radius: 5px; border: 1px solid var(--border); background: var(--sec); color: var(--muted); }
      .pt-dna-bar { display: flex; height: 10px; border-radius: 9999px; overflow: hidden; background: var(--sec); border: 1px solid var(--border); }
      .pt-dna-seg { height: 100%; transition: width 160ms ease; }
      .pt-replay-box { border: 1px solid var(--border); border-radius: 10px; padding: 12px; background: color-mix(in srgb, var(--sec) 36%, var(--card)); display: flex; flex-direction: column; gap: 10px; }
      .pt-wt-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px; }
      @media (max-width: 780px) { .pt-wt-grid { grid-template-columns: 1fr; } }
      .pt-wt-card { border: 1px solid var(--border); border-radius: 11px; padding: 13px 15px; background: var(--card); display: flex; flex-direction: column; gap: 8px; }
      .pt-kpi4 { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 10px; }
      @media (max-width: 820px) { .pt-kpi4 { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
      .pt-kpi-mini { border: 1px solid var(--border); border-radius: 10px; padding: 10px 12px; background: color-mix(in srgb, var(--sec) 36%, var(--card)); display: flex; flex-direction: column; gap: 3px; min-width: 0; }
      .pt-kpi-mini strong { font-size: 16px; font-weight: 600; font-variant-numeric: tabular-nums; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
      .pt-seg-pills { display: flex; gap: 6px; flex-wrap: wrap; align-items: center; }
      .pt-turn-pill { border: 1px solid var(--border); background: var(--sec); color: var(--muted); border-radius: 9999px; height: 26px; padding: 0 11px; font-size: 12px; cursor: pointer; display: inline-flex; align-items: center; gap: 5px; }
      .pt-turn-pill.act { background: var(--primary); color: #fff; border-color: transparent; font-weight: 600; }
      .pt-chat-q { border-left: 3px solid var(--primary); background: color-mix(in srgb, var(--primary) 7%, var(--card)); padding: 9px 12px; border-radius: 0 8px 8px 0; font-size: 12.5px; line-height: 1.5; }
      .pt-chat-a { border-left: 3px solid var(--success); background: color-mix(in srgb, var(--success) 6%, var(--card)); padding: 9px 12px; border-radius: 0 8px 8px 0; font-size: 12.5px; line-height: 1.55; }
    `;
  }

  const ICONS = {
    bolt: `<svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M9 1.5L3.5 9h4l-1 5.5L12.5 7h-4l.5-5.5Z"/></svg>`,
    refresh: `<svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M13.5 8a5.5 5.5 0 1 1-1.35-3.6"/><path d="M13.5 2.5v2.75H10.75"/></svg>`,
    back: `<svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M10 3.5L5.5 8 10 12.5"/></svg>`,
    search: `<svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"><circle cx="7" cy="7" r="4.5"/><path d="M10.5 10.5L14 14"/></svg>`,
    activity: `<svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M1.5 8h2.6l1.7-4.5 3.4 9 1.7-4.5h3.6"/></svg>`,
    layers: `<svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M8 2L14 5.2 8 8.4 2 5.2 8 2Z"/><path d="M2 8.2l6 3.2 6-3.2"/><path d="M2 11.2l6 3.2 6-3.2"/></svg>`,
    coins: `<svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><ellipse cx="8" cy="4.5" rx="5" ry="2.2"/><path d="M3 4.5v3.5c0 1.2 2.2 2.2 5 2.2s5-1 5-2.2V4.5"/><path d="M3 8v3.5c0 1.2 2.2 2.2 5 2.2s5-1 5-2.2V8"/></svg>`
  };

  function applySettingsFilterInPlace(shadow, rawQuery, activeGroup) {
    const q = String(rawQuery || '').trim().toLowerCase();
    const clrBtn = shadow.getElementById('pt-settings-search-clr');
    if (clrBtn) clrBtn.classList.toggle('vis', q.length > 0);
    for (const btn of shadow.querySelectorAll('[data-s-group]')) {
      btn.classList.toggle('act', !q && btn.getAttribute('data-s-group') === activeGroup);
      btn.setAttribute('aria-current', !q && btn.getAttribute('data-s-group') === activeGroup ? 'page' : 'false');
    }
    let totalMatches = 0;
    for (const pane of shadow.querySelectorAll('.pt-s-group-pane')) {
      const gid = pane.getAttribute('data-s-pane');
      if (!q) {
        pane.setAttribute('data-hidden', gid === activeGroup ? 'false' : 'true');
        pane.querySelectorAll('.pt-s-row').forEach(r => r.setAttribute('data-hidden', 'false'));
        pane.querySelectorAll('.pt-card').forEach(c => { c.style.display = ''; });
      } else {
        let paneMatches = 0;
        for (const card of pane.querySelectorAll('.pt-card')) {
          const rows = [...card.querySelectorAll('.pt-s-row')];
          if (!rows.length) { card.style.display = 'none'; continue; }
          let cardMatches = 0;
          for (const r of rows) {
            const hay = (r.getAttribute('data-s-hay') || r.textContent || '').toLowerCase();
            const hit = hay.includes(q);
            r.setAttribute('data-hidden', hit ? 'false' : 'true');
            if (hit) cardMatches += 1;
          }
          card.style.display = cardMatches > 0 ? '' : 'none';
          paneMatches += cardMatches;
        }
        pane.setAttribute('data-hidden', paneMatches > 0 ? 'false' : 'true');
        totalMatches += paneMatches;
      }
    }
    const emptyEl = shadow.getElementById('pt-settings-empty');
    if (emptyEl) emptyEl.style.display = (q && totalMatches === 0) ? 'block' : 'none';
  }

  function renderSettingsSection(ctx) {
    const { state, settingsGroup, settingsSearch } = ctx;
    const s = state?.settings || {};
    const lang = resolveLang(s.language);
    const L = (k, v) => tr(lang, k, v);
    const enDict = getI18n()?.TRANSLATIONS?.en || {};

    const groups = [
      { id: 'general', label: L('setGroupGeneral') },
      { id: 'motion', label: L('setGroupMotion') },
      { id: 'telemetry', label: L('setGroupTelemetry') },
      { id: 'network', label: L('setGroupNetwork') },
      { id: 'system', label: L('setGroupSystem') },
      { id: 'beta', label: L('setGroupBeta') }
    ];

    const row = (id, title, desc, controlHtml, enHay = '') => {
      const hay = `${title} ${desc} ${enHay}`.toLowerCase();
      return `<div class="pt-s-row" data-s-row="${id}" data-s-hay="${esc(hay)}" data-hidden="false">
        <div class="pt-s-info"><div class="pt-s-title">${title}</div><div class="pt-s-desc">${desc}</div></div>
        <div style="flex:none;display:flex;align-items:center;gap:8px;">${controlHtml}</div>
      </div>`;
    };
    const chk = (key, checked) => `<button type="button" role="switch" class="pt-switch" aria-checked="${checked ? 'true' : 'false'}" data-set-bool="${key}"><span class="pt-switch-thumb"></span></button>`;
    const sel = (key, opts, cur) => `<select class="pt-field" data-set-val="${key}">${opts.map(([v, l]) => `<option value="${esc(v)}" ${String(cur) === String(v) ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select>`;
    const themeLabel = t => {
      if (!t?.builtin) return t?.name || t?.id || '';
      const key = `theme_${t.id}`;
      const loc = L(key);
      return loc !== key ? loc : (t.name || t.id);
    };

    const sections = {
      general: `
        <div class="pt-card">
          <div class="pt-card-head">${L('setGroupGeneral')}</div>
          ${row('enabled', L('setEnabledTitle'), L('setEnabledDesc'), chk('enabled', s.enabled !== false), enDict.setEnabledTitle)}
          ${row('lang', L('setLangTitle'), L('setLangDesc'), sel('language', getLangOptions(lang, true), s.language || 'auto'), 'language interface locale')}
          ${row('theme', L('setThemeTitle'), L('setThemeDesc'), sel('theme', [['auto', L('setThemeAuto')], ['light', L('setThemeLight')], ['dark', L('setThemeDark')]], s.theme), 'theme dark light appearance')}
          ${row('font', L('setFontTitle'), L('setFontDesc'), `<input class="pt-inp" style="width:146px;" data-set-text="customFont" value="${esc(s.customFont || '')}" placeholder="${esc(L('setFontPh'))}"/>${sel('customFontWeight', [[0, L('setFontWeightDefault')],[300,'300'],[400,'400'],[500,'500'],[600,'600'],[700,'700']], s.customFontWeight)}`, 'font weight')}
          ${row('compact', L('setCompactTitle'), L('setCompactDesc'), chk('compactLayout', s.compactLayout), 'compact layout')}
          ${row('bubble', L('setBubbleTitle'), L('setBubbleDesc'), `${sel('userBubblePreset', [['accent', L('bubbleAccent')],['slate', L('bubbleSlate')],['ocean', L('bubbleOcean')],['sage', L('bubbleSage')],['sand', L('bubbleSand')],['plum', L('bubblePlum')],['custom', L('bubbleCustom')]], s.userBubblePreset)}${chk('userBubbleTint', s.userBubbleTint)}`, 'user bubble tint color')}
        </div>
        <div class="pt-card">
          <div class="pt-card-head"><span>${L('setCssCardTitle')}</span>
            <div style="display:flex;gap:8px;align-items:center;">
              ${sel('activeThemeId', (state?.themes || []).map(t => [t.id, themeLabel(t)]), s.activeThemeId)}
              <span class="pt-muted" style="display:inline-flex;align-items:center;gap:6px;">${chk('customCssEnabled', s.customCssEnabled)} ${L('setCssAttach')}</span>
            </div>
          </div>
          ${row('css-editor-block', L('setCssEditorTitle'), L('setCssEditorDesc'), '<span class="pt-tag">Live CSS</span>', 'custom css stylesheet theme')}
          <textarea class="pt-ta" id="pt-css-editor" style="margin-top:8px;" placeholder="/* Custom CSS variables or selectors */">${esc(s.customCss || '')}</textarea>
          <div style="display:flex;gap:8px;margin-top:10px;flex-wrap:wrap;">
            <button class="pt-btn primary" id="pt-css-apply">${L('setCssSaveApply')}</button>
            <input class="pt-inp" style="max-width:170px;" id="pt-new-theme-id" placeholder="${esc(L('setCssNewThemePh'))}"/>
            <button class="pt-btn" id="pt-save-new-theme">${L('setCssSaveTheme')}</button>
            <button class="pt-btn" id="pt-reset-theme">${L('setCssResetTheme')}</button>
          </div>
        </div>
      `,
      motion: `
        <div class="pt-card">
          <div class="pt-card-head">${L('setGroupMotion')}</div>
          ${row('beam', L('setBeamTitle'), L('setBeamDesc'), `${sel('workingBeamPalette', [['indigo', L('beamIndigo')],['aurora', L('beamAurora')],['colorful', L('beamColorful')],['neon', L('beamNeon')],['accent', L('beamAccent')],['quota', L('beamQuota')]], s.workingBeamPalette)}${chk('workingComposerBeam', s.workingComposerBeam)}`, 'composer working beam')}
          ${row('halo', L('setHaloTitle'), L('setHaloDesc'), `${sel('composerQuotaHaloTone', [['semantic', L('toneSemantic')],['monochrome', L('toneMono')]], s.composerQuotaHaloTone)}${chk('composerQuotaHalo', s.composerQuotaHalo)}`, 'composer quota halo')}
          ${row('sglow', L('setSidebarGlowTitle'), L('setSidebarGlowDesc'), `${sel('sidebarBeamStyle', [['sweep', L('glowSweep')],['pulse-inner', L('glowPulseInner')],['pulse-outside', L('glowPulseOutside')]], s.sidebarBeamStyle)}${chk('sidebarRunningGlow', s.sidebarRunningGlow)}`, 'sidebar running glow')}
          ${row('smon', L('setSidebarMonTitle'), L('setSidebarMonDesc'), chk('sidebarMonitorGroup', s.sidebarMonitorGroup !== false), 'sidebar monitor')}
          ${row('sdate', L('setSidebarDateTitle'), L('setSidebarDateDesc'), chk('sidebarDatePrefix', s.sidebarDatePrefix), 'sidebar date prefix')}
          ${row('unread', L('setUnreadTitle'), L('setUnreadDesc'), chk('hooksUnreadBadge', s.hooksUnreadBadge !== false), 'unread badge')}
          ${row('rov', L('setRightDrawerTitle'), L('setRightDrawerDesc'), chk('rightOverviewPanel', s.rightOverviewPanel !== false), 'right drawer task overview')}
          ${row('outline', L('setOutlineTitle'), L('setOutlineDesc'), chk('conversationOutline', s.conversationOutline !== false), 'outline rail')}
          ${row('zen', L('setZenTitle'), L('setZenDesc'), chk('zenMode', Boolean(s.zenMode)), 'zen mode focus')}
          ${row('sound', L('setSoundTitle'), L('setSoundDesc'), `${sel('soundPreset', [['chime', L('soundChime')],['warm', L('soundWarm')],['retro', L('soundRetro')],['subtle', L('soundSubtle')]], s.soundPreset)}${chk('soundAlerts', s.soundAlerts !== false)}<button type="button" class="pt-btn" id="pt-sound-preview">${L('setSoundPreview')}</button>`, 'sound alert chime')}
          ${row('notify', L('setNotifyTitle'), L('setNotifyDesc'), `${sel('notifyMinDurationSec', [[0, L('notifyNow')],[10,'≥10s'],[15,'≥15s'],[30,'≥30s'],[60,'≥60s']], s.notifyMinDurationSec ?? 15)}${chk('desktopNotifications', Boolean(s.desktopNotifications))}<button type="button" class="pt-btn" id="pt-notify-test">${L('setNotifyTest')}</button>`, 'notification macos')}
        </div>
      `,
      telemetry: `
        <div class="pt-card">
          <div class="pt-card-head">${L('setGroupTelemetry')}</div>
          ${row('cur', L('setCurrencyTitle'), L('setCurrencyDesc'), sel('currency', Object.keys(CURRENCY_META).map(c => [c, `${c} (${CURRENCY_META[c].symbol})`]), s.currency), 'currency fx')}
          ${row('unit', L('setUnitTitle'), L('setUnitDesc'), sel('tokenUnit', [['compact', 'K / M / B'], ['zh', L('unitZh')]], s.tokenUnit), 'token unit')}
          ${row('comp', L('setComposerBarTitle'), L('setComposerBarDesc'), chk('composerTelemetry', s.composerTelemetry !== false), 'composer telemetry bar')}
          ${row('tone', L('setToneTitle'), L('setToneDesc'), sel('composerIndicatorTone', [['semantic', L('toneSemantic')], ['muted', L('toneMuted')]], s.composerIndicatorTone), 'indicator tone')}
          ${row('qmode', L('setQuotaModeTitle'), L('setQuotaModeDesc'), sel('composerQuotaMode', [['dual', L('qmodeDual')], ['weekly', L('qmodeWeekly')], ['5h', L('qmode5h')], ['auto', L('qmodeAuto')]], s.composerQuotaMode), 'quota mode')}
          ${row('git', L('setGitPillTitle'), L('setGitPillDesc'), chk('composerGitPill', s.composerGitPill !== false), 'git branch pill')}
          ${row('sharp-card', L('setSharpCardTitle'), L('setSharpCardDesc'), chk('overviewSharpnessCard', s.overviewSharpnessCard !== false), 'sharpness degradation overview card')}
          ${row('sharp-pill', L('setSharpPillTitle'), L('setSharpPillDesc'), chk('composerSharpnessPill', s.composerSharpnessPill !== false), 'sharpness degradation composer pill')}
          ${row('cfg-io', L('setCfgIoTitle'), L('setCfgIoDesc'), `<button class="pt-btn" id="pt-export-cfg">${L('setExportCfg')}</button><button class="pt-btn danger" id="pt-reset-cfg">${L('setResetCfg')}</button>`, 'export reset config')}
        </div>
      `,
      network: `
        <div class="pt-card">
          <div class="pt-card-head">${L('setProxyCardTitle')}</div>
          ${row('px-en', L('setProxyEnableTitle'), L('setProxyEnableDesc'), chk('proxyEnabled', s.proxyEnabled), 'proxy enable')}
          ${row('px-url', L('setProxyUrlTitle'), L('setProxyUrlDesc'), `<input class="pt-inp" style="width:210px;" id="pt-proxy-url" data-set-text="proxyUrl" value="${esc(s.proxyUrl || '')}" placeholder="http://127.0.0.1:7890"/><button class="pt-btn" id="pt-proxy-detect">${L('setProxyDetect')}</button><button class="pt-btn" id="pt-proxy-test">${L('setProxyTest')}</button>`, 'proxy url detect test')}
          ${row('px-by', L('setProxyBypassTitle'), L('setProxyBypassDesc'), `<input class="pt-inp" style="width:230px;" data-set-text="proxyBypass" value="${esc(s.proxyBypass || '127.0.0.1,localhost,::1')}"/>`, 'no_proxy bypass')}
          ${row('px-h1', L('setProxyH1Title'), L('setProxyH1Desc'), chk('proxyForceHttp1', s.proxyForceHttp1), 'http1')}
          <div id="pt-proxy-result" class="pt-muted" style="margin-top:8px;"></div>
        </div>
      `,
      system: `
        <div class="pt-card">
          <div class="pt-card-head">${L('setSysCardTitle')}</div>
          ${row('ver', L('setVerTitle'), `Desktop v${esc(state?.clientVersions?.desktopVersion || '--')} (Build ${esc(state?.clientVersions?.desktopBuild || '--')}) · CLI ${esc(state?.clientVersions?.cliVersion || '--')} · ${state?.compat?.circuitOpen ? esc(L('setCompatTripped', { err: state.compat.compatibilityError })) : esc(L('setCompatOk'))}`, `<button class="pt-btn" id="pt-retry-compat">${L('setRetryCompat')}</button>`, 'version compatibility cdp')}
          ${row('agent', L('setAgentTitle'), `${state?.launchAgent?.installed ? L('setAgentStatusOn') : L('setAgentStatusOff')} (${esc(state?.launchAgent?.label || '')})`, `<button class="pt-btn" id="pt-toggle-agent">${state?.launchAgent?.installed ? L('setAgentToggleOff') : L('setAgentToggleOn')}</button>`, 'launchagent autostart')}
          ${row('relaunch', L('setRelaunchTitle'), L('setRelaunchDesc'), chk('macAutoRelaunch', s.macAutoRelaunch), 'relaunch cdp')}
          ${row('launcher', L('setLauncherTitle'), esc(state?.macLauncher?.appPath || '~/Applications/Codex (Powertools).app'), `<button class="pt-btn" id="pt-launcher-btn">${state?.macLauncher?.installed ? L('setLauncherRemove') : L('setLauncherCreate')}</button><button class="pt-btn primary" id="pt-relaunch-btn">${L('setRelaunchNow')}</button>`, 'launcher app')}
        </div>
        <div class="pt-card">
          <div class="pt-card-head">${L('setUpCardTitle')}</div>
          ${row('up-ch', L('setUpChannelTitle'), L('setUpChannelDesc'), sel('updateChannel', [['stable', L('chStable')], ['beta', L('chBeta')]], s.updateChannel), 'update channel')}
          ${row('up-auto', L('setUpAutoTitle'), L('setUpAutoDesc'), chk('autoCheckUpdates', s.autoCheckUpdates !== false), 'auto update')}
          ${row('up-act', L('setUpActTitle'), esc(L('setUpActDesc', { ver: state?.version || '0.4.5', status: state?.updateStatus?.status || 'idle' })), `<button class="pt-btn" id="pt-check-update">${L('setCheckUpdate')}</button><button class="pt-btn primary" id="pt-apply-update">${L('setApplyUpdate')}</button>`, 'check update sync')}
          <div id="pt-update-msg" class="pt-muted" style="margin-top:6px;"></div>
        </div>
        <div class="pt-card">
          <div class="pt-card-head">${L('setSyncCardTitle')}</div>
          ${row('sync-dir', L('setSyncDirTitle'), L('setSyncDirDesc'), `<input class="pt-inp" style="width:190px;" id="pt-sync-dir" data-set-text="syncDir" value="${esc(s.syncDir || '')}" placeholder="${esc(L('setSyncDirPh'))}"/><button class="pt-btn" id="pt-sync-now">${L('setSyncNow')}</button>`, 'sync folder usage')}
          ${row('wd-url', L('setWdTitle'), L('setWdDesc'), `<input class="pt-inp" style="width:165px;" id="pt-wd-url" data-set-text="webdavUrl" value="${esc(s.webdavUrl || '')}" placeholder="https://dav.example.com/dav"/><input class="pt-inp" style="width:100px;" id="pt-wd-user" data-set-text="webdavUsername" value="${esc(s.webdavUsername || '')}" placeholder="${esc(L('setWdUserPh'))}"/><input class="pt-inp" style="width:100px;" type="password" id="pt-wd-pass" placeholder="${esc(state?.webdavHasPassword ? L('setWdPassSaved') : L('setWdPassPh'))}"/>`, 'webdav')}
          <div style="display:flex;gap:8px;margin-top:10px;flex-wrap:wrap;">
            <button class="pt-btn" id="pt-wd-test">${L('setWdTest')}</button>
            <button class="pt-btn" id="pt-wd-push">${L('setWdPush')}</button>
            <button class="pt-btn" id="pt-wd-pull">${L('setWdPull')}</button>
            <span id="pt-sync-msg" class="pt-muted" style="align-self:center;"></span>
          </div>
        </div>
      `,
      beta: `
        <div class="pt-card">
          <div class="pt-card-head">${L('setBetaCardTitle')}</div>
          ${row('b-tr', L('setBetaTrTitle'), L('setBetaTrDesc'), `${sel('betaTranslateEngine', [['free', L('trEngineFree')], ['ai', L('trEngineAi')]], s.betaTranslateEngine)}${sel('betaTranslateMode', [['bilingual', L('trModeBilingual')], ['replace', L('trModeReplace')]], s.betaTranslateMode)}${sel('betaTranslateTargetLang', getLangOptions(lang, false), s.betaTranslateTargetLang || 'en')}${chk('betaThinkingTranslate', s.betaThinkingTranslate)}`, 'translate reasoning')}
          ${row('b-pe', L('setBetaPeTitle'), esc(L('setBetaPeDesc', { hotkey: s.betaPromptEnhanceHotkey || 'Alt+Shift+E' })), `<input class="pt-inp" style="width:116px;" data-set-text="betaPromptEnhanceHotkey" value="${esc(s.betaPromptEnhanceHotkey || 'Alt+Shift+E')}"/>${chk('betaPromptEnhance', s.betaPromptEnhance)}`, 'prompt enhance')}
          ${row('b-ext', L('setBetaExtTitle'), L('setBetaExtDesc'), chk('externalWorkerEnabled', s.externalWorkerEnabled), 'external subagent mcp')}
        </div>
        <div class="pt-card">
          <div class="pt-card-head"><span>${L('setProvCardTitle')}</span><button class="pt-btn" id="pt-add-prov">${L('setProvAdd')}</button></div>
          <div id="pt-providers-list">
            ${(s.externalProviders || []).length ? (s.externalProviders || []).map((p, idx) => `
              <div class="pt-s-row" data-s-row="prov-${idx}" data-s-hay="${esc(`${p.name} ${p.protocol} ${p.baseUrl}`).toLowerCase()}">
                <div class="pt-s-info">
                  <div class="pt-s-title">${esc(p.name)} <span class="pt-tag pri">${esc(p.protocol)}</span></div>
                  <div class="pt-s-desc">${esc(p.baseUrl)} · ${L('setProvModelLabel')}: ${esc(p.defaultModel || '--')}</div>
                </div>
                <div style="display:flex;gap:6px;">
                  <button class="pt-btn" data-test-prov="${idx}">${L('setProvTest')}</button>
                  <button class="pt-btn danger" data-del-prov="${idx}">${L('btnDelete')}</button>
                </div>
              </div>
            `).join('') : `<div class="pt-muted" style="padding:6px 0;">${L('setProvEmpty')}</div>`}
          </div>
          <div id="pt-prov-form" style="display:none;margin-top:10px;padding-top:10px;border-top:1px solid var(--border);gap:8px;flex-wrap:wrap;">
            <input class="pt-inp" id="pf-name" placeholder="${esc(L('setProvNamePh'))}" style="max-width:140px;"/>
            <select class="pt-field" id="pf-proto"><option value="openai">OpenAI Chat</option><option value="openai-responses">OpenAI Responses</option><option value="anthropic">Anthropic</option><option value="gemini">Gemini</option></select>
            <input class="pt-inp" id="pf-url" placeholder="Base URL (e.g. https://api.openai.com/v1)"/>
            <input class="pt-inp" id="pf-key" type="password" placeholder="API Key"/>
            <input class="pt-inp" id="pf-model" placeholder="${esc(L('setProvModelPh'))}" style="max-width:150px;"/>
            <button class="pt-btn primary" id="pf-save">${L('setProvSave')}</button>
          </div>
          <div id="pt-prov-msg" class="pt-muted" style="margin-top:6px;"></div>
        </div>
      `
    };

    return `
      <div class="pt-settings-nav">
        <div class="pt-tabs">
          ${groups.map(g => `<button type="button" class="pt-tab ${settingsGroup === g.id ? 'act' : ''}" aria-current="${settingsGroup === g.id ? 'page' : 'false'}" data-s-group="${g.id}">${g.label}</button>`).join('')}
        </div>
        <div class="pt-search">
          ${ICONS.search}
          <input id="pt-settings-search" value="${esc(settingsSearch || '')}" placeholder="${esc(L('setSearchPh'))}"/>
          <button type="button" class="pt-search-clr ${settingsSearch ? 'vis' : ''}" id="pt-settings-search-clr" title="${esc(L('btnClear'))}">×</button>
        </div>
      </div>
      <div class="pt-s-stack" id="pt-settings-sections">
        ${groups.map(g => `<div class="pt-s-group-pane" data-s-pane="${g.id}" data-hidden="${settingsGroup === g.id ? 'false' : 'true'}"><div class="pt-s-stack">${sections[g.id]}</div></div>`).join('')}
        <div id="pt-settings-empty" class="pt-card pt-muted" style="display:none;text-align:center;padding:28px;">${L('setEmptySearch')}</div>
      </div>
    `;
  }

  function renderSwarmSvg(swarm, unit, lang) {
    const nodes = swarm?.nodes || [];
    if (!nodes.length) return '';
    const byDepth = new Map();
    for (const n of nodes) {
      if (!byDepth.has(n.depth)) byDepth.set(n.depth, []);
      byDepth.get(n.depth).push(n);
    }
    const maxCols = Math.max(1, ...[...byDepth.values()].map(a => a.length));
    const maxDepth = Math.max(0, ...byDepth.keys());
    const W = Math.max(540, maxCols * 102 + 40);
    const H = Math.max(176, 72 + maxDepth * 68 + 26);
    const pos = new Map();
    for (const [d, arr] of byDepth) {
      const y = 34 + d * 68;
      const span = W - 100;
      arr.forEach((n, idx) => {
        const x = arr.length === 1 ? W / 2 : 50 + (span / (arr.length - 1)) * idx;
        pos.set(n.id, { x, y, idx, rowLen: arr.length });
      });
    }
    const lines = (swarm.edges || []).map(e => {
      const p1 = pos.get(e.from), p2 = pos.get(e.to);
      if (!p1 || !p2) return '';
      return `<path d="M${p1.x},${p1.y} C${p1.x},${(p1.y + p2.y) / 2} ${p2.x},${(p1.y + p2.y) / 2} ${p2.x},${p2.y}" fill="none" stroke="var(--border)" stroke-width="1.5"/>`;
    }).join('');
    const circles = nodes.map(n => {
      const p = pos.get(n.id);
      if (!p) return '';
      const r = n.depth === 0 ? 15 : Math.max(9, Math.min(16, 8 + Math.sqrt(n.sharePercent || 0) * 0.9));
      const fill = n.depth === 0 ? 'var(--primary)' : (n.status === 'completed' ? 'var(--success)' : 'var(--warn)');
      const stagger = p.rowLen > 5 && p.idx % 2 === 1 ? 24 : 13;
      const shortLabel = (n.label || '').length > 10 ? `${n.label.slice(0, 9)}…` : (n.label || '');
      return `<g class="pt-swarm-node" data-swarm-tid="${esc(n.id)}" style="cursor:pointer;">
        <title>${esc(n.label)} · ${n.sharePercent}% (${fmtTokens(n.tokens, unit, lang)})</title>
        <circle cx="${p.x}" cy="${p.y}" r="${r}" fill="${fill}" fill-opacity="0.22" stroke="${fill}" stroke-width="1.8"/>
        <text x="${p.x}" y="${p.y + r + stagger}" text-anchor="middle" font-size="10" fill="var(--fg)">${esc(shortLabel)}</text>
        <text x="${p.x}" y="${p.y + 3}" text-anchor="middle" font-size="9.5" font-weight="600" fill="var(--fg)">${n.sharePercent}%</text>
      </g>`;
    }).join('');
    return `<div id="pt-swarm-scroll" style="overflow-x:auto;padding-bottom:4px;"><svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" style="display:block;min-width:100%;">${lines}${circles}</svg></div>`;
  }

  function renderXraySvg(xray, L) {
    const pts = xray?.points || [];
    if (!pts.length) return `<div class="pt-muted">${L('sessXrayEmpty')}</div>`;
    const W = 680, H = 176, PL = 38, PR = 16, PT = 14, PB = 26;
    const plotW = W - PL - PR, plotH = H - PT - PB;
    const step = pts.length > 1 ? plotW / (pts.length - 1) : 0;
    const xOf = i => PL + (pts.length > 1 ? i * step : plotW / 2);
    const yOf = pct => H - PB - (Math.max(0, Math.min(100, Number(pct) || 0)) / 100) * plotH;
    const coords = pts.map((p, i) => ({ x: xOf(i), y: yOf(p.contextPercent), p }));
    const lineD = coords.map((c, i) => `${i === 0 ? 'M' : 'L'}${c.x.toFixed(1)},${c.y.toFixed(1)}`).join(' ');
    const areaD = `${lineD} L${coords[coords.length - 1].x.toFixed(1)},${(H - PB).toFixed(1)} L${coords[0].x.toFixed(1)},${(H - PB).toFixed(1)} Z`;

    const grid = [0, 50, 80, 100].map(pct => {
      const y = yOf(pct).toFixed(1);
      const isWarn = pct === 80;
      return `<line x1="${PL}" y1="${y}" x2="${W - PR}" y2="${y}" stroke="${isWarn ? 'var(--warn)' : 'var(--border)'}" stroke-opacity="${isWarn ? '0.45' : '1'}" stroke-dasharray="3 3"/><text x="${PL - 6}" y="${Number(y) + 3}" text-anchor="end" font-size="10" fill="${isWarn ? 'var(--warn)' : 'var(--muted)'}">${pct}%</text>`;
    }).join('');
    const xTicks = pts.length >= 2 ? [
      `<text x="${PL}" y="${H - 7}" text-anchor="start" font-size="10" fill="var(--muted)">${esc(L('sessXrayTickStart'))}</text>`,
      `<text x="${PL + plotW / 2}" y="${H - 7}" text-anchor="middle" font-size="10" fill="var(--muted)">${esc(L('sessXrayTickMid', { n: Math.ceil(pts.length / 2) }))}</text>`,
      `<text x="${W - PR}" y="${H - 7}" text-anchor="end" font-size="10" fill="var(--muted)">${esc(L('sessXrayTickEnd', { n: pts.length }))}</text>`
    ].join('') : '';

    const markers = coords.map(c => {
      const items = [];
      if (c.p.compacted) {
        items.push(`<line x1="${c.x.toFixed(1)}" y1="${PT}" x2="${c.x.toFixed(1)}" y2="${H - PB}" stroke="var(--warn)" stroke-width="1.6" stroke-dasharray="4 3"><title>${esc(c.p.eventNote || L('sessFlagCompacted'))}</title></line>`);
      }
      if (c.p.cacheDrop) {
        items.push(`<circle cx="${c.x.toFixed(1)}" cy="${c.y.toFixed(1)}" r="4" fill="var(--err)" stroke="var(--card)" stroke-width="1.2"><title>${esc(c.p.eventNote || `#${c.p.idx} (${c.p.cacheHitPercent ?? '--'}%)`)}</title></circle>`);
      }
      return items.join('');
    }).join('');

    return `<svg viewBox="0 0 ${W} ${H}" width="100%" height="186" style="display:block;">
      <defs><linearGradient id="ptXrayGrad" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="var(--primary)" stop-opacity="0.22"/><stop offset="100%" stop-color="var(--primary)" stop-opacity="0.02"/></linearGradient></defs>
      ${grid}${xTicks}
      <path d="${areaD}" fill="url(#ptXrayGrad)"/>
      <path d="${lineD}" fill="none" stroke="var(--primary)" stroke-width="2.1" stroke-linejoin="round"/>
      ${markers}
    </svg>`;
  }

  globalThis.__codexPowertoolsRenderWorkspace = async function renderWorkspace(shadow, ctx) {
    const {
      state, dark, surfaceBg, activeTab, insightsSubTab, overview, sessions, searchResults,
      sessionListMode = 'primary', sessionSubTab = 'replay',
      selectedSessionId, selectedSessionDetail, xray, swarm, replay, replayIndex = 0,
      replayPlaying = false, replaySpeed = 1, anatomy, wrapped, cacheDoctor, toolStats,
      whatIf, whatIfRange = 'weeklyQuota', whatIfCacheHit = '', security, securitySeverity = 'all',
      worktrees, worktreeFilter = '', forecast, quotaRange = 'all', quotaView,
      worklog, worklogRange, worklogFormat, perf, settingsGroup, settingsSearch,
      filterModel, exportModalOpen, syncSummary, rpc, onStateChange, onNavigate
    } = ctx;

    const s = state?.settings || {};
    const unit = s.tokenUnit || 'compact';
    const lang = resolveLang(s.language);
    const L = (k, v) => tr(lang, k, v);
    const q = overview?.quota || state?.quota;
    const sum = overview?.summary;

    const tabs = [
      ['overview', L('navOverview')],
      ['insights', L('navInsights')],
      ['requests', L('navRequests')],
      ['sessions', L('navSessions')],
      ['quota', L('navQuota')],
      ['prompts', L('navPrompts')],
      ['diagnostics', L('navDiagnostics')],
      ['settings', L('navSettings')]
    ];

    const rangeOpts = [
      ['weeklyQuota', L('rangeWeeklyQuota')],
      ['today', L('rangeToday')],
      ['24h', L('range24h')],
      ['yesterday', L('rangeYesterday')],
      ['7d', L('range7d')],
      ['30d', L('range30d')],
      ['all', L('rangeAll')]
    ];

    let bodyHtml = '';

    if (activeTab === 'overview' && sum) {
      const pace = q?.sevenDayPace;
      const maxDayTok = Math.max(1, ...(overview.heatmap || []).map(d => d.tokens));
      const tpsVals = (overview.speedSeries || []).map(p => p.tps || 0);
      const hitVals = (overview.speedSeries || []).map(p => p.cacheHitPercent || 0);
      const activeChips = [];
      if (filterModel && filterModel !== 'all') {
        activeChips.push(`<span class="pt-chip">${esc(L('filterModelChip', { model: filterModel }))} <button data-clear-model="1">×</button></span>`);
      }

      const sharp = ctx.sharpness || state?.sharpness || { latest: null, history: [], running: false, avgScore7d: null, deltaFromAvg: null };
      const sharpLatest = sharp.latest || null;
      const sharpRunning = Boolean(ctx.sharpnessRunning || sharp.running);
      const sharpLvKey = sharpLatest ? `sharpLv${sharpLatest.level}` : '';
      const sharpColor = sharpLatest?.color || '#64748b';
      const sharpCheckName = key => ({
        logic: L('sharpCheckLogic'),
        code_trace: L('sharpCheckCode'),
        state_math: L('sharpCheckMath'),
        constraint: L('sharpCheckRules'),
        needle: L('sharpCheckNeedle'),
        code_fix: L('sharpCheckCodeFix')
      }[key] || key);
      const sharpSelModel = ctx.sharpnessModel || '';
      const sharpModels = [...new Set([
        sharpSelModel,
        state?.activeSession?.model || '',
        ...(overview.models || []).map(m => m.name)
      ].filter(Boolean))].slice(0, 8);
      const sharpHist = Array.isArray(sharp.history) ? sharp.history : [];
      const sharpDetailsOpen = Boolean(ctx.sharpnessDetailsOpen);
      const sharpMode = ctx.sharpnessMode === 'deep' ? 'deep' : 'fast';
      const sharpRunState = sharp.runState || null;
      const sharpStage = sharpRunState?.stage || (sharpRunning ? 'inferring' : '');
      const sharpTrial = Math.max(1, Number(sharpRunState?.trial) || 1);
      const sharpTotalTrials = Math.max(1, Number(sharpRunState?.totalTrials) || (sharpMode === 'deep' ? 3 : 1));
      const sharpStartedAt = Number(sharpRunState?.startedAt || ctx.sharpnessStartedAt || 0);
      const sharpElapsedSec = sharpRunning && sharpStartedAt > 0
        ? Math.max(0.1, (Date.now() - sharpStartedAt) / 1000)
        : 0;
      const sharpBasePct = ((sharpTrial - 1) / sharpTotalTrials) * 100;
      const sharpInnerPct = sharpStage === 'preparing'
        ? 14
        : (sharpStage === 'grading' ? 92 : Math.min(86, 20 + Math.round(sharpElapsedSec * 3.1)));
      const sharpStagePct = Math.min(96, Math.round(sharpBasePct + (sharpInnerPct / 100) * (100 / sharpTotalTrials)));
      const sharpPrevRun = sharpHist.length >= 2 ? sharpHist[sharpHist.length - 2] : null;
      const sharpPrevDelta = sharpLatest && sharpPrevRun ? sharpLatest.score - sharpPrevRun.score : null;
      const sharpSpark = sharpHist.length >= 2
        ? `<span class="pt-sharp-trend"><span>${esc(L('sharpTrendLabel', { n: sharpHist.length }))}</span><svg viewBox="0 0 72 18" width="72" height="18" style="color:${esc(sharpColor)};flex:none;"><path d="${sparkPath(sharpHist.map(h => h.score || 0), 72, 18, 3)}" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg></span>`
        : '';
      const sharpKnow = sharpLatest?.knowledge || null;
      const sharpDrift = sharpLatest?.drift || null;
      const sharpStatsDrift = sharpLatest?.statsDrift || null;
      const sharpStats = sharpLatest?.stats || null;
      const sharpGen = sharpLatest?.generation || null;
      const sharpBankMeta = sharp.bankMeta || null;
      const sharpVerdictText = v => ({
        matched: L('sharpVerdictMatched'),
        'effort-throttled': L('sharpVerdictEffort'),
        'routed-legacy': L('sharpVerdictLegacy'),
        'routed-weak': L('sharpVerdictWeak'),
        invalid: L('sharpVerdictInvalid')
      }[v] || '');
      const sharpGenBannerHtml = sharpGen ? `
        <div class="pt-sharp-gen-banner ${esc(sharpGen.verdict || 'matched')}">
          <div class="pt-sharp-gen-head">
            <span>${esc(L('sharpGenLabel'))}: ${esc(sharpGen.label || sharpGen.measuredCutoff || '--')}</span>
            <span>${sharpGen.verdict === 'matched' ? '✓ ' : (sharpGen.verdict === 'routed-legacy' ? '⚠ ' : (sharpGen.verdict === 'routed-weak' || sharpGen.verdict === 'effort-throttled' ? '⚡ ' : ''))}${esc(sharpVerdictText(sharpGen.verdict))}</span>
          </div>
          ${sharpGen.verdict === 'routed-legacy' && sharpGen.expectedMinDate ? `<div style="font-size:11px;opacity:0.92;">${esc(L('sharpVerdictLegacyDetail', { model: sharpLatest?.model || 'default', exp: sharpGen.expectedMinDate, cur: sharpGen.measuredCutoff || L('sharpKnowledgePre') }))}</div>` : ''}
        </div>
      ` : '';
      const sharpEraStatusLabel = st => st === 'known' ? L('sharpKnowKnown') : (st === 'wrong' ? L('sharpKnowWrong') : L('sharpKnowUnknown'));
      const sharpStageIdx = sharpStage === 'preparing' ? 0 : (sharpStage === 'grading' ? 2 : 1);
      const sharpProgressHtml = sharpRunning ? `
        <div class="pt-sharp-progress-box">
          <div class="pt-sharp-prog-head">
            <span><strong>${esc(L(sharpStage === 'preparing' ? 'sharpStagePrep' : (sharpStage === 'grading' ? 'sharpStageGrade' : 'sharpStageInfer')))}</strong>${sharpTotalTrials > 1 ? ` <span class="pt-tag pri" style="margin-left:6px;">${esc(L('sharpTrialProgress', { cur: sharpTrial, total: sharpTotalTrials }))}</span>` : ''}</span>
            <span class="pt-muted" id="pt-sharp-elapsed" style="font-variant-numeric:tabular-nums;">${esc(L('sharpElapsed', { sec: sharpElapsedSec.toFixed(1) }))}</span>
          </div>
          <div class="pt-sharp-prog-track"><div class="pt-sharp-prog-fill" id="pt-sharp-prog-fill" style="width:${sharpStagePct}%;"></div></div>
          <div class="pt-sharp-steps">
            ${[L('sharpStagePrep'), L('sharpStageInfer'), L('sharpStageGrade')].map((lbl, idx) => {
              const cls = idx < sharpStageIdx ? 'done' : (idx === sharpStageIdx ? 'active' : '');
              const icon = idx < sharpStageIdx ? '✓' : (idx === sharpStageIdx ? '<span class="pt-sharp-step-dot"></span>' : '○');
              return `<span class="pt-sharp-step ${cls}">${icon}<span>${esc(lbl)}</span></span>`;
            }).join('')}
          </div>
        </div>
      ` : '';
      const sharpTierNodes = Array.isArray(sharpKnow?.tierResults) && sharpKnow.tierResults.length
        ? sharpKnow.tierResults.map(tr => ({
            era: tr.era,
            status: tr.knownCount > 0 ? 'known' : (tr.wrongCount > 0 ? 'wrong' : 'unknown'),
            badge: tr.totalCount > 1 ? `${tr.knownCount}/${tr.totalCount}` : '',
            tip: `${tr.era}: ${tr.knownCount}/${tr.totalCount} (${sharpEraStatusLabel(tr.knownCount > 0 ? 'known' : (tr.wrongCount > 0 ? 'wrong' : 'unknown'))})`
          }))
        : (sharpKnow?.items || []).map(it => ({
            era: it.era,
            status: it.status,
            badge: '',
            tip: `${it.era}: ${sharpEraStatusLabel(it.status)} (${it.actual || '--'})`
          }));
      const sharpLadderHtml = sharpTierNodes.length ? `
        <div class="pt-sharp-ladder" style="grid-template-columns:repeat(${Math.max(1, sharpTierNodes.length)},minmax(0,1fr));">
          ${sharpTierNodes.map(it => {
            const cls = it.status === 'known' ? 'known' : (it.status === 'wrong' ? 'wrong' : 'unknown');
            const sym = it.status === 'known' ? '✓' : (it.status === 'wrong' ? '✕' : '–');
            return `<div class="pt-sharp-era ${cls}" title="${esc(it.tip)}"><div class="pt-sharp-era-bar"></div><span class="pt-sharp-era-lbl">${sym} ${esc(it.era)}${it.badge ? ` (${it.badge})` : ''}</span></div>`;
          }).join('')}
        </div>
      ` : '';
      const sharpTrapPassedCount = sharpKnow?.trapsPassed ?? (sharpKnow?.trapPassed ? 1 : 0);
      const sharpTrapTotalCount = sharpKnow?.trapsTotal ?? 1;
      const sharpEffortDropPct = sharpStatsDrift?.reasoningRatio != null ? Math.round((1 - sharpStatsDrift.reasoningRatio) * 100) : 0;
      const sharpResultGridHtml = sharpLatest?.checks?.length ? `
        <div class="${sharpRunning ? 'pt-sharp-prev-wrap' : ''}">
          ${sharpRunning ? `<div class="pt-muted" style="font-size:11px;margin-bottom:6px;">${esc(L('sharpPrevCompare'))}</div>` : ''}
          <div class="pt-sharp-grid">
            <div class="pt-sharp-subcard">
              <div class="pt-sharp-subhead">
                <span>${esc(L('sharpSectionReasoning'))} · ${sharpLatest.passedCount}/${sharpLatest.totalCount}</span>
                ${sharpSpark}
              </div>
              <div class="pt-sharp-score-track"><div class="pt-sharp-score-fill" style="width:${Math.max(0, Math.min(100, sharpLatest.score || 0))}%;background:${esc(sharpColor)};"></div></div>
              <div class="pt-sharp-pills">
                ${sharpLatest.checks.map(c => {
                  const label = c.key === 'code_fix' && c.hiddenTotal
                    ? `${sharpCheckName(c.key)} ${c.hiddenPassed}/${c.hiddenTotal}`
                    : sharpCheckName(c.key);
                  return `<span class="pt-sharp-pill ${c.passed ? 'pass' : 'fail'}" title="${esc(L('sharpExpectedTip', { exp: c.expected, act: c.actual }))}">${c.passed ? '✓' : '✕'} ${esc(label)}</span>`;
                }).join('')}
                ${!sharpLatest.jsonStrict ? `<span class="pt-tag warn">${esc(L('sharpStrictJsonWarn'))}</span>` : ''}
              </div>
              <div class="pt-sharp-meta-bar">
                <span>${esc(L('sharpTokenBudget', { out: sharpLatest.usage?.outputTokens ?? 0, think: sharpLatest.usage?.reasoningTokens ?? 0 }))}</span>
                <span style="display:inline-flex;gap:6px;flex-wrap:wrap;align-items:center;">
                  ${sharpStatsDrift?.effortThrottled ? `<span class="pt-tag warn" style="font-weight:600;">⚡ ${esc(L('sharpEffortDrop', { pct: sharpEffortDropPct }))}</span>` : ''}
                  ${sharpStatsDrift?.scoreDrift ? `<span class="pt-tag" style="color:var(--err);font-weight:600;">⚠ ${esc(L('sharpCusumDrift'))}</span>` : (sharpStatsDrift?.baselineRuns >= 2 ? `<span style="color:${dark ? '#34d399' : '#047857'};">✓ ${esc(L('sharpCusumStable'))}</span>` : '')}
                </span>
              </div>
              ${sharpStats?.trials > 1 ? `<div class="pt-muted" style="font-size:10.5px;">${esc(L('sharpDeepStats', { med: sharpStats.median, ci: sharpStats.ci95Half, stab: sharpStats.stabilityPercent }))}</div>` : ''}
            </div>
            <div class="pt-sharp-subcard ${sharpDrift?.detected || sharpGen?.verdict === 'routed-legacy' ? 'alert' : ''}">
              <div class="pt-sharp-subhead">
                <span>${esc(L('sharpSectionKnowledge'))}</span>
                ${sharpKnow ? `<span class="pt-tag pri">${esc(L('sharpKnowledgeCutoff', { era: sharpKnow.estimatedCutoff || L('sharpKnowledgePre') }))} · ${sharpKnow.knownCount}/${sharpKnow.totalCount}</span>` : ''}
              </div>
              ${sharpGenBannerHtml}
              ${sharpLadderHtml}
              <div class="pt-sharp-legend">
                <span class="pt-sharp-leg-items">
                  <span><i class="pt-sharp-leg-dot" style="background:#4f46e5;"></i>${esc(L('sharpLegendKnown'))}</span>
                  <span><i class="pt-sharp-leg-dot" style="background:${dark ? 'rgba(148,163,184,0.22)' : 'rgba(100,116,139,0.16)'};border:1px dashed ${dark ? 'rgba(148,163,184,0.45)' : 'rgba(100,116,139,0.4)'};"></i>${esc(L('sharpLegendCutoff'))}</span>
                  <span><i class="pt-sharp-leg-dot" style="background:#dc2626;"></i>${esc(L('sharpLegendWrong'))}</span>
                </span>
                ${sharpBankMeta?.verifiedAt ? `<span style="${sharpBankMeta.needsRefresh ? 'color:#d97706;' : ''}">${esc(sharpBankMeta.needsRefresh ? L('sharpBankStale', { days: sharpBankMeta.staleDays }) : L('sharpBankVerified', { date: sharpBankMeta.verifiedAt }))}</span>` : ''}
              </div>
              <div class="pt-sharp-pills">
                ${sharpKnow ? `<span class="pt-sharp-pill ${sharpKnow.trapPassed ? 'pass' : 'fail'}" title="${esc(sharpKnow.trapActual || '')}">${sharpKnow.trapPassed ? '✓ ' : '✕ '}${esc(L('sharpTrapsPassed', { p: sharpTrapPassedCount, t: sharpTrapTotalCount }))}</span>` : ''}
                ${sharpKnow?.calibrationScore != null ? `<span class="pt-sharp-pill ${sharpKnow.calibrationScore >= 90 ? 'pass' : (sharpKnow.calibrationScore < 75 ? 'fail' : '')}">${esc(L('sharpCalibration', { pct: sharpKnow.calibrationScore }))}</span>` : ''}
                ${sharpKnow?.usedTools ? `<span class="pt-tag warn">${esc(L('sharpUsedToolsWarn'))}</span>` : ''}
                ${sharpDrift?.detected ? `<span class="pt-tag" style="color:var(--err);border-color:color-mix(in srgb,var(--err) 45%,transparent);background:color-mix(in srgb,var(--err) 12%,var(--card));font-weight:700;">⚠ ${esc(L('sharpDriftWarn', { base: sharpDrift.baselineCutoff || '--', cur: sharpDrift.currentCutoff || '--' }))}</span>` : ''}
              </div>
            </div>
          </div>
        </div>
      ` : '';
      const sharpDetailsHtml = sharpDetailsOpen && sharpLatest ? `
        <div class="pt-sharp-details">
          <div class="pt-sharp-grid">
            <div class="pt-table-wrap">
              <table>
                <thead><tr><th>${esc(L('sharpDetailColTask'))}</th><th class="num">${esc(L('sharpDetailColExpected'))}</th><th class="num">${esc(L('sharpDetailColActual'))}</th><th class="num">${esc(L('sharpDetailColStatus'))}</th></tr></thead>
                <tbody>
                  ${(sharpLatest.checks || []).map(c => `<tr>
                    <td>${esc(sharpCheckName(c.key))}</td>
                    <td class="num"><code>${esc(c.expected)}</code></td>
                    <td class="num"><code>${esc(c.actual)}</code></td>
                    <td class="num" style="color:${c.passed ? 'var(--success)' : (c.earned > 0 ? '#d97706' : 'var(--err)')};font-weight:600;">+${c.earned ?? (c.passed ? c.weight : 0)}/${c.weight}</td>
                  </tr>`).join('')}
                </tbody>
              </table>
            </div>
            ${sharpKnow ? `
              <div class="pt-table-wrap">
                <table>
                  <thead><tr><th>Era</th><th>${esc(L('sharpDetailColActual'))}</th><th class="num">${esc(L('sharpDetailColStatus'))}</th></tr></thead>
                  <tbody>
                    ${(sharpKnow.items || []).map(it => `<tr>
                      <td>${esc(it.era)}</td>
                      <td>${esc(String(it.actual || '--').slice(0, 28))}</td>
                      <td class="num" style="color:${it.status === 'known' ? 'var(--success)' : (it.status === 'wrong' ? 'var(--err)' : 'var(--muted)')};font-weight:600;">${esc(sharpEraStatusLabel(it.status))}</td>
                    </tr>`).join('')}
                    ${(sharpKnow.trapItems?.length ? sharpKnow.trapItems : [{ id: 'Trap', passed: sharpKnow.trapPassed, actual: sharpKnow.trapActual }]).map((tp, idx) => `<tr>
                      <td>Trap ${idx + 1}</td>
                      <td>${esc(String(tp.actual || '--').slice(0, 28))}</td>
                      <td class="num" style="color:${tp.passed ? 'var(--success)' : 'var(--err)'};font-weight:600;">${esc(tp.passed ? L('sharpTrapPass') : '✕')}</td>
                    </tr>`).join('')}
                  </tbody>
                </table>
              </div>
            ` : ''}
          </div>
          ${sharpHist.length > 0 ? `
            <div>
              <div class="pt-muted" style="font-size:11px;margin-bottom:6px;">${esc(L('sharpHistoryTitle'))}</div>
              <div class="pt-sharp-hist-row">
                ${[...sharpHist].reverse().slice(0, 5).map(h => {
                  const hc = h.color || '#64748b';
                  const d = new Date(h.ts || Date.now());
                  const tsStr = `${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
                  const mBadge = h.mode === 'deep' ? '3×' : '1×';
                  return `<span class="pt-sharp-hist-chip">
                    <span class="pt-muted">${tsStr}</span>
                    <span class="pt-tag" style="padding:0 4px;font-size:10px;">${mBadge}</span>
                    <strong style="color:${esc(hc)};">Lv.${h.level} · ${h.score}</strong>
                    ${h.knowledge?.estimatedCutoff ? `<span>${esc(h.knowledge.estimatedCutoff)}</span>` : ''}
                    ${h.knowledge?.calibrationScore != null ? `<span class="pt-muted">${h.knowledge.calibrationScore}%</span>` : ''}
                    <span class="pt-muted">${((h.durationMs || 0) / 1000).toFixed(1)}s</span>
                  </span>`;
                }).join('')}
              </div>
            </div>
          ` : ''}
        </div>
      ` : '';
      const sharpCardHtml = s.overviewSharpnessCard !== false ? `
        <div class="pt-sharp-card" style="border-left: 3px solid ${esc(sharpDrift?.detected || sharpGen?.verdict === 'routed-legacy' ? '#ef4444' : (sharpRunning ? '#635bff' : sharpColor))};">
          <div class="pt-sharp-top">
            <div class="pt-sharp-left">
              <div class="pt-sharp-badge ${sharpRunning ? 'busy' : ''}" style="color:${esc(sharpRunning ? '#635bff' : sharpColor)};background:color-mix(in srgb, ${esc(sharpRunning ? '#635bff' : sharpColor)} 11%, var(--card));border-color:color-mix(in srgb, ${esc(sharpRunning ? '#635bff' : sharpColor)} 36%, transparent);">
                <span class="pt-sharp-lv">${sharpRunning ? 'RUN' : (sharpLatest ? `Lv.${sharpLatest.level}` : 'IQ')}</span>
                <span class="pt-sharp-sc">${sharpRunning ? '…' : (sharpLatest ? sharpLatest.score : '--')}</span>
              </div>
              <div style="min-width:0;">
                <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
                  <span style="font-size:14px;font-weight:600;">${esc(L('sharpTitle'))}</span>
                  <span class="pt-tag" style="color:${esc(sharpRunning ? '#635bff' : sharpColor)};border-color:color-mix(in srgb, ${esc(sharpRunning ? '#635bff' : sharpColor)} 32%, transparent);background:color-mix(in srgb, ${esc(sharpRunning ? '#635bff' : sharpColor)} 10%, var(--card));font-weight:600;">${esc(sharpRunning ? L('sharpStateRunning') : (sharpLatest ? L(sharpLvKey) : L('sharpStateIdle')))}</span>
                  ${sharpGen?.verdict === 'routed-legacy' && !sharpRunning ? `<span class="pt-tag" style="color:${dark ? '#fca5a5' : '#b91c1c'};border-color:${dark ? 'rgba(248,113,113,0.5)' : 'rgba(220,38,38,0.45)'};background:${dark ? 'rgba(239,68,68,0.16)' : 'rgba(239,68,68,0.1)'};font-weight:700;">⚠ ${esc(L('sharpVerdictLegacy'))}</span>` : ''}
                  ${sharpGen?.verdict === 'effort-throttled' && !sharpRunning ? `<span class="pt-tag" style="color:${dark ? '#fcd34d' : '#92400e'};border-color:${dark ? 'rgba(251,191,36,0.5)' : 'rgba(217,119,6,0.42)'};background:${dark ? 'rgba(245,158,11,0.16)' : 'rgba(245,158,11,0.1)'};font-weight:600;">⚡ ${esc(L('sharpVerdictEffort'))}</span>` : ''}
                  ${sharpGen?.verdict === 'routed-weak' && !sharpRunning ? `<span class="pt-tag" style="color:${dark ? '#fcd34d' : '#92400e'};border-color:${dark ? 'rgba(251,191,36,0.5)' : 'rgba(217,119,6,0.42)'};background:${dark ? 'rgba(245,158,11,0.16)' : 'rgba(245,158,11,0.1)'};font-weight:600;">⚡ ${esc(L('sharpVerdictWeak'))}</span>` : ''}
                  ${sharpDrift?.detected && !sharpRunning ? `<span class="pt-tag" style="color:var(--err);font-weight:700;">${esc(L('sharpDriftChip'))}</span>` : ''}
                  ${sharpPrevDelta !== null && !sharpRunning ? `<span class="pt-muted" style="font-size:11px;font-variant-numeric:tabular-nums;">${sharpPrevDelta >= 0 ? `+${sharpPrevDelta}` : sharpPrevDelta} vs prev</span>` : ''}
                </div>
                <div class="pt-muted" style="margin-top:3px;">${esc(sharpLatest
                  ? `${L('sharpMetaLine', { model: sharpLatest.model || 'default', passed: sharpLatest.passedCount, total: sharpLatest.totalCount, sec: ((sharpLatest.durationMs || 0) / 1000).toFixed(1) })}${sharp.avgScore7d != null ? ` · ${L('sharpAvgDelta', { avg: sharp.avgScore7d, delta: `${(sharp.deltaFromAvg ?? 0) >= 0 ? '+' : ''}${sharp.deltaFromAvg ?? 0}` })}` : ''}${sharpLatest.mode === 'deep' ? ' · 3×' : ''}`
                  : L('sharpSubtitle'))}</div>
              </div>
            </div>
            <div class="pt-sharp-right">
              <div class="pt-sharp-mode" role="group">
                <button type="button" data-sharp-mode="fast" aria-pressed="${sharpMode === 'fast'}" title="${esc(L('sharpModeFastTip'))}" ${sharpRunning ? 'disabled' : ''}>${esc(L('sharpModeFast'))}</button>
                <button type="button" data-sharp-mode="deep" aria-pressed="${sharpMode === 'deep'}" title="${esc(L('sharpModeDeepTip'))}" ${sharpRunning ? 'disabled' : ''}>${esc(L('sharpModeDeep'))}</button>
              </div>
              <select class="pt-field" id="pt-sharp-model" style="max-width:155px;" ${sharpRunning ? 'disabled' : ''}>
                <option value="" ${sharpSelModel === '' ? 'selected' : ''}>${esc(L('sharpModelAuto'))}</option>
                ${sharpModels.map(m => `<option value="${esc(m)}" ${sharpSelModel === m ? 'selected' : ''}>${esc(m)}</option>`).join('')}
              </select>
              <button type="button" class="pt-btn primary" id="pt-sharp-run" ${sharpRunning ? 'disabled' : ''}>${ICONS.bolt || ''}<span>${esc(sharpRunning ? L('sharpRunning') : L('sharpRunBtn'))}</span></button>
              ${sharpLatest ? `<button type="button" class="pt-btn" id="pt-sharp-details-btn" aria-expanded="${sharpDetailsOpen}">${esc(sharpDetailsOpen ? L('sharpDetailsHide') : L('sharpDetailsShow'))} ${sharpDetailsOpen ? '▴' : '▾'}</button>` : ''}
            </div>
          </div>
          ${sharpProgressHtml}
          ${sharpLatest ? sharpResultGridHtml : (!sharpRunning ? `<div class="pt-sharp-idle"><span class="pt-muted">${esc(L('sharpPreAuditSummary'))}</span>${sharpBankMeta?.verifiedAt ? `<span class="pt-muted" style="font-size:11px;${sharpBankMeta.needsRefresh ? 'color:#d97706;' : ''}">${esc(sharpBankMeta.needsRefresh ? L('sharpBankStale', { days: sharpBankMeta.staleDays }) : L('sharpBankVerified', { date: sharpBankMeta.verifiedAt }))}</span>` : ''}</div>` : '')}
          ${ctx.sharpnessError ? `<div style="font-size:11.5px;color:var(--err);">${esc(L('sharpErrPrefix', { err: ctx.sharpnessError }))}</div>` : ''}
          ${sharpDetailsHtml}
        </div>
      ` : '';

      bodyHtml = `
        <div class="pt-toolbar">
          <select class="pt-field" id="pt-range">
            ${rangeOpts.map(([v, l]) => `<option value="${v}" ${overview.window?.range === v ? 'selected' : ''}>${esc(l)}</option>`).join('')}
          </select>
          <select class="pt-field" id="pt-source">
            <option value="all">${esc(L('filterAllSources'))}</option>
            ${(overview.filters?.sources || []).map(v => `<option value="${esc(v)}" ${ctx.filterSource === v ? 'selected' : ''}>${esc(v)}</option>`).join('')}
          </select>
          <select class="pt-field" id="pt-project">
            <option value="all">${esc(L('filterAllProjects'))}</option>
            ${(overview.filters?.projects || []).map(v => `<option value="${esc(v)}" ${ctx.filterProject === v ? 'selected' : ''}>${esc(v)}</option>`).join('')}
          </select>
          <select class="pt-field" id="pt-currency">
            ${Object.keys(CURRENCY_META).map(c => `<option value="${c}" ${s.currency === c ? 'selected' : ''}>${c} (${CURRENCY_META[c].symbol})</option>`).join('')}
          </select>
          <button class="pt-btn" id="pt-ov-live-quota">${ICONS.refresh}<span>${esc(L('btnLiveQuota'))}</span></button>
          ${activeChips.join('')}
        </div>

        ${sharpCardHtml}

        <div class="pt-metrics">
          <div class="pt-card pt-metric">
            <div class="pt-metric-label"><span class="pt-muted">${esc(L('ovRequestsSessions'))}</span><span class="pt-metric-icon">${ICONS.activity}</span></div>
            <div class="pt-value">${(Number(sum.requestCount) || 0).toLocaleString('en-US')}</div>
            <div class="pt-muted">${esc(L('ovSessionsTtft', { count: sum.sessionCount, ttft: sum.avgTtftMs ?? '--' }))}</div>
            <svg class="pt-spark" viewBox="0 0 220 34" preserveAspectRatio="none"><path d="${sparkPath(tpsVals)}" fill="none" stroke="currentColor" stroke-width="2"/></svg>
          </div>
          <div class="pt-card pt-metric">
            <div class="pt-metric-label"><span class="pt-muted">${esc(L('ovTokensCache', { hit: sum.cacheHitPercent ?? '--' }))}</span><span class="pt-metric-icon" style="color:var(--success);background:color-mix(in srgb,var(--success) 13%,var(--card));">${ICONS.layers}</span></div>
            <div class="pt-value">${fmtTokens(sum.totalTokens, unit, lang)}</div>
            <div class="pt-muted">${esc(L('ovTokenBreakdown', { newTok: fmtTokens(sum.newInputTokens, unit, lang), cacheTok: fmtTokens(sum.cacheReadTokens, unit, lang), outTok: fmtTokens(sum.outputTokens, unit, lang) }))}</div>
            <svg class="pt-spark" style="color:var(--success);" viewBox="0 0 220 34" preserveAspectRatio="none"><path d="${sparkPath(hitVals)}" fill="none" stroke="currentColor" stroke-width="2"/></svg>
          </div>
          <div class="pt-card pt-metric">
            <div class="pt-metric-label"><span class="pt-muted">${esc(L('ovCostSpeed', { tps: sum.avgTps ?? '--' }))}</span><span class="pt-metric-icon">${ICONS.coins}</span></div>
            <div class="pt-value">${fmtMoney(sum.costUsd, state)}</div>
            <div class="pt-muted">${esc(L('ovCostSavings', { saved: fmtMoney(sum.cacheSavingsUsd, state), drops: sum.anomalies?.cacheDrop || 0 }))}</div>
          </div>
        </div>

        <div class="pt-grid2">
          <div class="pt-card">
            <div class="pt-card-head"><span>${esc(L('ovQuotaCardTitle', { plan: q?.planType || '--' }))}</span><span class="pt-muted">${esc(L('ovResetCredits', { count: q?.resetCreditsAvailable ?? 0 }))}</span></div>
            ${q?.fiveHour ? `<div style="display:flex;justify-content:space-between;font-size:12.5px;"><span>${esc(L('ovFiveHourWindow'))}</span><strong>${esc(L('ovRemainingReset', { rem: q.fiveHour.remainingPercent, in: fmtCountdown(q.fiveHour.resetsAt) }))}</strong></div><div class="pt-track"><div class="pt-fill" style="width:${q.fiveHour.usedPercent}%"></div></div>` : `<div class="pt-muted">${esc(L('ovFiveHourEmpty'))}</div>`}
            ${q?.weekly ? `<div style="display:flex;justify-content:space-between;font-size:12.5px;margin-top:10px;"><span>${esc(L('ovWeeklyWindow'))}</span><strong>${esc(L('ovRemainingReset', { rem: q.weekly.remainingPercent, in: fmtCountdown(q.weekly.resetsAt) }))}</strong></div><div class="pt-track"><div class="pt-fill" style="width:${q.weekly.usedPercent}%"></div>${pace ? `<div class="pt-pace" style="left:${pace.elapsedPercent}%" title="${esc(L('ovPaceMarkerTitle', { pct: pace.elapsedPercent }))}"></div>` : ''}</div>` : ''}
            ${pace ? `<div class="pt-muted" style="margin-top:8px;">${esc(L('ovPaceSummary', { elapsed: pace.elapsedPercent, used: pace.usedPercent, delta: `${pace.paceDelta >= 0 ? '+' : ''}${pace.paceDelta}`, status: pace.paceStatus }))}</div>` : ''}
          </div>
          <div class="pt-card">
            <div class="pt-card-head"><span>${esc(L('ovHeatmapTitle'))}</span><span class="pt-muted">${esc(L('ovActiveDays', { count: (overview.heatmap || []).filter(d => d.requests > 0).length }))}</span></div>
            <div class="pt-heat">${(overview.heatmap || []).map(d => {
              const ratio = d.tokens / maxDayTok;
              const op = d.tokens === 0 ? 0.06 : Math.max(0.22, Math.min(0.96, ratio));
              return `<div class="pt-heat-cell" style="background:rgba(91,91,214,${op.toFixed(2)})" title="${esc(d.day)}: ${fmtTokens(d.tokens, unit, lang)} (${Number(d.requests) || 0} reqs)"></div>`;
            }).join('')}</div>
          </div>
        </div>

        <div class="pt-grid2">
          <div class="pt-card">
            <div class="pt-card-head"><span>${esc(L('ovModelsTitle'))}</span></div>
            <div class="pt-table-wrap">
              <table><thead><tr><th>${esc(L('colModel'))}</th><th class="num">${esc(L('colRequests'))}</th><th class="num">${esc(L('colTokens'))}</th><th class="num">${esc(L('colCacheHit'))}</th><th class="num">${esc(L('colCost'))}</th></tr></thead>
              <tbody>${(overview.models || []).map(m => `<tr class="pt-row-click" data-pick-model="${esc(m.name)}" data-sel="${filterModel === m.name}">
                <td>${esc(m.name)}</td><td class="num">${m.requests}</td><td class="num">${fmtTokens(m.totalTokens, unit, lang)}</td>
                <td class="num">${m.cacheHitPercent ?? '--'}%</td><td class="num">${fmtMoney(m.costUsd, state)}</td>
              </tr>`).join('')}</tbody></table>
            </div>
          </div>
          <div class="pt-card">
            <div class="pt-card-head"><span>${esc(L('ovProjectsTitle'))}</span></div>
            <div class="pt-table-wrap">
              <table><thead><tr><th>${esc(L('colName'))}</th><th class="num">${esc(L('colRequests'))}</th><th class="num">${esc(L('colTokens'))}</th><th class="num">${esc(L('colCacheHit'))}</th><th class="num">${esc(L('colCost'))}</th></tr></thead>
              <tbody>${[...(overview.projects || []), ...(overview.sources || [])].slice(0, 12).map(p => `<tr>
                <td>${esc(p.name)}</td><td class="num">${p.requests}</td><td class="num">${fmtTokens(p.totalTokens, unit, lang)}</td>
                <td class="num">${p.cacheHitPercent ?? '--'}%</td><td class="num">${fmtMoney(p.costUsd, state)}</td>
              </tr>`).join('')}</tbody></table>
            </div>
          </div>
        </div>
        ${syncSummary?.ok ? `<div class="pt-card"><div class="pt-card-head">${esc(L('ovSyncBanner', { devices: syncSummary.combined.devices }))}</div><div class="pt-muted">${esc(L('ovSyncStats', { reqs: syncSummary.combined.requests, tokens: fmtTokens(syncSummary.combined.totalTokens, unit, lang), cost: fmtMoney(syncSummary.combined.costUsd, state) }))}</div></div>` : ''}
      `;
    } else if (activeTab === 'requests' && overview) {
      const list = overview.recentRequests || [];
      bodyHtml = `
        <div class="pt-toolbar">
          <select class="pt-field" id="pt-req-anom">
            ${[['all', L('anomalyAll')],['cacheDrop', L('anomalyCacheDrop')],['compacted', L('anomalyCompacted')],['modelChanged', L('anomalyModelChanged')]].map(([v, l]) => `<option value="${v}" ${ctx.filterAnomaly === v ? 'selected' : ''}>${esc(l)}</option>`).join('')}
          </select>
          <span class="pt-muted">${esc(L('reqShowing', { count: list.length }))}</span>
        </div>
        <div class="pt-card">
          <div class="pt-table-wrap">
            <table><thead><tr><th>${esc(L('colTime'))}</th><th>${esc(L('colModel'))}</th><th>${esc(L('colSource'))}</th><th class="num">${esc(L('colNewInput'))}</th><th class="num">${esc(L('colCached'))}</th><th class="num">${esc(L('colOutput'))}</th><th class="num">${esc(L('colCacheHit'))}</th><th class="num">TTFT / TPS</th><th class="num">${esc(L('colCost'))}</th><th>${esc(L('colStatus'))}</th></tr></thead>
            <tbody>${list.slice(0, 120).map(r => `<tr class="${r.cacheDrop ? 'pt-drop-row' : ''}">
              <td>${r.timestampMs ? new Date(r.timestampMs).toLocaleString() : '--'}</td>
              <td>${esc(r.model)}</td><td><span class="pt-tag">${esc(r.sourceKind)}</span></td>
              <td class="num">${fmtTokens(r.newInputTokens, unit, lang)}</td>
              <td class="num">${fmtTokens(r.cacheReadTokens, unit, lang)}</td>
              <td class="num">${fmtTokens(r.outputTokens, unit, lang)}</td>
              <td class="num">${r.cacheHitPercent ?? '--'}%</td>
              <td class="num">${r.ttftMs ?? '--'}ms / ${r.tps ?? '--'}</td>
              <td class="num">${r.costUsd != null ? fmtMoney(r.costUsd, state) : '--'}</td>
              <td>${[r.cacheDrop ? `<span class="pt-tag err">${esc(L('badgeCacheDrop'))}</span>` : '', r.compacted ? `<span class="pt-tag pri">${esc(L('badgeCompacted'))}</span>` : '', r.modelChanged ? `<span class="pt-tag warn">${esc(L('badgeModelChanged'))}</span>` : ''].filter(Boolean).join(' ') || '-'}</td>
            </tr>`).join('')}</tbody></table>
          </div>
        </div>
      `;
    } else if (activeTab === 'sessions') {
      const sourceLabels = { desktop: L('sessSourceDesktop'), cli: L('sessSourceCli'), vscode: L('sessSourceIde'), subagent: L('sessSourceSubagent') };
      const flagLabels = {
        compacted: { text: L('sessFlagCompacted'), cls: 'pri', tip: L('sessFlagCompactedTip') },
        cacheDrop: { text: L('sessFlagCacheDrop'), cls: 'err', tip: L('sessFlagCacheDropTip') },
        slowTurn: { text: L('sessFlagSlowTurn'), cls: 'warn', tip: L('sessFlagSlowTurnTip') },
        modelChanged: { text: L('sessFlagModelChanged'), cls: 'warn', tip: L('sessFlagModelChangedTip') },
        incompleteTools: { text: L('sessFlagIncompleteTools'), cls: 'err', tip: L('sessFlagIncompleteToolsTip') }
      };
      const rawList = searchResults || sessions || [];
      const primaryOnly = !searchResults && sessionListMode === 'primary';
      const filteredList = primaryOnly ? rawList.filter(it => it.sourceKind !== 'subagent') : rawList;
      const fmtShortTime = ms => {
        if (!ms) return '';
        const d = new Date(ms);
        return `${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
      };
      const detMeta = selectedSessionDetail?.meta || {};
      const detParsed = selectedSessionDetail?.parsed;
      const detCwd = detMeta.cwd || '';
      const detProject = detCwd ? detCwd.split('/').filter(Boolean).pop() : '';
      const detReqs = detParsed?.requests || [];
      const detReqCount = detParsed?.requestCount ?? xray?.count ?? detReqs.length;
      const detTurns = detParsed?.turns || [];
      const detTurnCount = detParsed?.turnCount ?? detTurns.length;
      const detToolCount = detParsed?.totalToolCalls ?? detTurns.reduce((a, t) => a + (t.toolCallCount || t.toolCalls?.length || 0), 0);
      const detSubCount = swarm?.totalSubagents || selectedSessionDetail?.subagents?.length || 0;
      const detCtx = detParsed?.latestContext;
      const detTotalTok = replay?.totalAllTokens ?? replay?.totalTokens ?? detReqs.reduce((a, r) => a + (r.totalTokens || 0), 0);
      const detTotalCost = replay?.totalAllCostUsd ?? replay?.totalCostUsd ?? null;

      let rightInner = '';
      if (!selectedSessionDetail) {
        rightInner = `
          <div style="padding:36px 20px;text-align:center;display:flex;flex-direction:column;gap:8px;align-items:center;">
            <strong style="font-size:15px;">${esc(L('sessPickTitle'))}</strong>
            <div class="pt-muted" style="max-width:440px;">${esc(L('sessPickDesc'))}</div>
          </div>
        `;
      } else {
        let subBody = '';
        if (sessionSubTab === 'context') {
          const xrayNotes = (xray?.points || []).filter(p => p.eventNote).slice(0, 6);
          subBody = `
            <div class="pt-card" style="box-shadow:none;background:color-mix(in srgb,var(--sec) 26%,var(--card));">
              <div class="pt-card-head">
                <span>${esc(L('sessXrayTitle'))}</span>
                <div style="display:flex;gap:12px;flex-wrap:wrap;font-size:11.5px;">
                  <span class="pt-muted" style="display:inline-flex;align-items:center;gap:4px;"><i style="width:10px;height:3px;background:var(--primary);display:inline-block;border-radius:2px;"></i>${esc(L('sessXrayLegendCtx'))}</span>
                  <span class="pt-muted" style="display:inline-flex;align-items:center;gap:4px;"><i style="width:10px;border-top:2px dashed var(--warn);display:inline-block;"></i>${esc(L('sessXrayLegendCompact'))}</span>
                  <span class="pt-muted" style="display:inline-flex;align-items:center;gap:4px;"><i style="width:7px;height:7px;border-radius:50%;background:var(--err);display:inline-block;"></i>${esc(L('sessXrayLegendDrop'))}</span>
                </div>
              </div>
              <div class="pt-muted" style="margin:-4px 0 8px;">${esc(xray?.summary?.headline || '')}</div>
              ${renderXraySvg(xray, L)}
              ${xrayNotes.length ? `<div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:8px;">${xrayNotes.map(n => `<span class="pt-tag ${n.compacted ? 'pri' : 'err'}">#${n.idx} · ${esc(n.eventNote)}</span>`).join('')}</div>` : ''}
            </div>
            ${anatomy?.segments?.length ? `
              <div class="pt-card" style="box-shadow:none;background:color-mix(in srgb,var(--sec) 26%,var(--card));">
                <div class="pt-card-head">
                  <span>${esc(L('sessDnaTitle'))}</span>
                  <span class="pt-muted">${esc(L('sessDnaEst', { tokens: fmtTokens(anatomy.totalEstimatedTokens, unit, lang) }))}</span>
                </div>
                <div class="pt-muted" style="margin:-4px 0 8px;">${esc(anatomy.summary || '')}</div>
                <div class="pt-dna-bar">${anatomy.segments.filter(seg => seg.sharePercent > 0).map(seg => `<span class="pt-dna-seg" style="width:${Number(seg.sharePercent) || 0}%;background:${safeColor(seg.color)};" title="${esc(seg.label)}: ${fmtTokens(seg.estTokens, unit, lang)} (${Number(seg.sharePercent) || 0}%)"></span>`).join('')}</div>
                <div style="display:flex;gap:12px;flex-wrap:wrap;margin-top:8px;font-size:11.5px;">
                  ${anatomy.segments.filter(seg => seg.sharePercent > 0 || seg.key === 'tools' || seg.key === 'user').map(seg => `<span class="pt-muted" style="display:inline-flex;align-items:center;gap:4px;"><i style="width:7px;height:7px;border-radius:50%;background:${safeColor(seg.color)};display:inline-block;"></i>${esc(seg.label)} ${Number(seg.sharePercent) || 0}%</span>`).join('')}
                </div>
                ${(anatomy.toolBreakdown || []).length ? `
                  <div style="margin-top:12px;padding-top:10px;border-top:1px solid var(--border);">
                    <div class="pt-muted" style="font-weight:600;margin-bottom:6px;">${esc(L('sessDnaToolsTitle'))}</div>
                    ${anatomy.toolBreakdown.slice(0, 5).map(tb => `
                      <div class="pt-bar-row" style="grid-template-columns: 165px minmax(0,1fr) 92px;">
                        <span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${esc(tb.label)}</span>
                        <div class="pt-bar-track"><div class="pt-bar-fill" style="width:${Math.max(4, Math.round(tb.sharePercent))}%;background:#10b981;"></div></div>
                        <span class="pt-muted" style="text-align:right;white-space:nowrap;">${esc(L('sessDnaToolRow', { count: tb.count, pct: tb.sharePercent }))}</span>
                      </div>
                    `).join('')}
                  </div>
                ` : ''}
                ${(anatomy.topCulprits || []).length ? `
                  <div style="margin-top:10px;padding-top:10px;border-top:1px solid var(--border);display:flex;flex-direction:column;gap:4px;">
                    <div class="pt-muted" style="font-weight:600;margin-bottom:2px;">${esc(L('sessDnaTopTitle', { n: Math.min(4, anatomy.topCulprits.length) }))}</div>
                    ${anatomy.topCulprits.slice(0, 4).map(c => `<div style="display:flex;justify-content:space-between;gap:8px;font-size:12px;"><span class="pt-td-title" style="max-width:420px;">${esc(L('sessDnaTopRow', { turn: c.turnIndex }))} · <strong>${esc(c.name)}</strong> <span class="pt-muted">${esc(c.preview)}</span></span><span class="pt-muted" style="flex:none;">${fmtTokens(c.estTokens, unit, lang)}</span></div>`).join('')}
                  </div>
                ` : ''}
              </div>
            ` : ''}
          `;
        } else if (sessionSubTab === 'swarm') {
          subBody = (swarm?.nodes?.length > 1) ? `
            <div class="pt-card" style="box-shadow:none;background:color-mix(in srgb,var(--sec) 26%,var(--card));">
              <div class="pt-card-head">
                <span>${esc(L('sessSwarmTitle'))}</span>
                <span class="pt-muted">${esc(L('sessSwarmMeta', { subs: swarm.totalSubagents, tokens: fmtTokens(swarm.totalTokens, unit, lang) }))}</span>
              </div>
              ${renderSwarmSvg(swarm, unit, lang)}
              <div class="pt-table-wrap" style="margin-top:10px;">
                <table>
                  <thead><tr><th>${esc(L('sessSwarmColAgent'))}</th><th>${esc(L('sessSwarmColRole'))}</th><th>${esc(L('colModel'))}</th><th class="num">${esc(L('colRequests'))}</th><th class="num">${esc(L('sessSwarmColShare'))}</th></tr></thead>
                  <tbody>${swarm.nodes.map(n => `<tr class="pt-row-click" data-swarm-tid="${esc(n.id)}" data-sel="${n.id === selectedSessionId}">
                    <td><strong>${esc(n.label)}</strong></td>
                    <td><span class="pt-tag ${n.depth === 0 ? 'pri' : ''}">${n.depth === 0 ? esc(L('sessSwarmRoleRoot')) : esc(n.role)}</span></td>
                    <td>${esc(n.model || '--')}</td>
                    <td class="num">${n.requestCount || '--'}</td>
                    <td class="num">${fmtTokens(n.tokens, unit, lang)} (${n.sharePercent}%)</td>
                  </tr>`).join('')}</tbody>
                </table>
              </div>
            </div>
          ` : `<div class="pt-card pt-muted" style="box-shadow:none;text-align:center;padding:28px;">${esc(L('sessSwarmEmpty'))}</div>`;
        } else {
          const frames = replay?.frames || [];
          if (!frames.length) {
            subBody = `<div class="pt-card pt-muted" style="box-shadow:none;text-align:center;padding:24px;">${esc(L('sessReplayEmpty'))}</div>`;
          } else {
            const safeIdx = Math.max(0, Math.min(frames.length - 1, replayIndex));
            const fr = frames[safeIdx];
            const turnPills = frames.length <= 8
              ? `<div class="pt-seg-pills">${frames.map((f, i) => `<button type="button" class="pt-turn-pill ${i === safeIdx ? 'act' : ''}" data-rp-jump="${i}">${esc(L('sessTurnPill', { n: f.index }))}</button>`).join('')}</div>`
              : `<input type="range" id="pt-rp-scrub" min="0" max="${frames.length - 1}" value="${safeIdx}" style="width:100%;accent-color:var(--primary);"/>`;

            subBody = `
              <div class="pt-replay-box">
                <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">
                  ${turnPills}
                  <div style="display:flex;gap:5px;align-items:center;">
                    <button type="button" class="pt-btn" id="pt-rp-prev" ${safeIdx <= 0 ? 'disabled' : ''}>⏮</button>
                    <button type="button" class="pt-btn primary" id="pt-rp-play">${replayPlaying ? esc(L('sessPause')) : esc(L('sessPlay'))}</button>
                    <button type="button" class="pt-btn" id="pt-rp-next" ${safeIdx >= frames.length - 1 ? 'disabled' : ''}>⏭</button>
                    <button type="button" class="pt-btn" id="pt-rp-spd">${replaySpeed}x</button>
                  </div>
                </div>
                <div style="display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap;font-size:12px;padding-top:4px;border-top:1px solid var(--border);">
                  <span><strong>${esc(L('sessReplayMeta', { i: fr.index, total: frames.length, model: fr.model, dur: fr.durationMs != null ? `${(fr.durationMs / 1000).toFixed(1)}s` : '--', reqs: fr.requestCount }))}</strong></span>
                  <span class="pt-muted">${esc(L('sessReplayCtx', { ctx: fr.contextPercent ?? '--', hit: fr.cacheHitPercent ?? '--', tok: fmtTokens(fr.cumulativeTokens, unit, lang) }))}</span>
                </div>
                ${fr.flags?.length ? `<div style="display:flex;gap:6px;flex-wrap:wrap;">${fr.flags.map(f => {
                  const meta = flagLabels[f] || { text: f, cls: 'warn', tip: '' };
                  return `<span class="pt-tag ${meta.cls}" title="${esc(meta.tip)}">${esc(meta.text)}</span>`;
                }).join('')}</div>` : ''}
                ${fr.userText ? `<div class="pt-chat-q"><div class="pt-muted" style="font-size:11px;margin-bottom:2px;">👤 ${esc(L('sessUserPrompt'))}</div><div>${esc(fr.userText)}</div></div>` : ''}
                ${fr.toolSummary?.length ? `<div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center;"><span class="pt-muted" style="font-size:11.5px;">🔧 ${esc(L('sessToolsUsed'))}</span>${fr.toolSummary.map(ts => `<span class="pt-tag pri">${esc(ts.label)} × ${ts.count}</span>`).join('')}</div>` : ''}
                ${fr.assistantText ? `<div class="pt-chat-a"><div class="pt-muted" style="font-size:11px;margin-bottom:2px;">🤖 ${esc(L('sessAssistantReply'))}</div><div>${esc(fr.assistantText)}</div></div>` : ''}
              </div>
            `;
          }
        }

        rightInner = `
          <div style="display:flex;flex-direction:column;gap:14px;">
            <div class="pt-card-head" style="margin:0;">
              <div style="min-width:0;flex:1;">
                <div style="font-size:16px;font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${esc(detMeta.agentNickname || detMeta.title || selectedSessionId)}</div>
                <div class="pt-muted" style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin-top:3px;">
                  <span>${esc(sourceLabels[detMeta.sourceKind] || detMeta.sourceKind || '')}</span>
                  ${detProject ? `<span title="${esc(detCwd)}">${esc(L('sessProjectLabel'))} <code>${esc(detProject)}</code></span>` : ''}
                  ${detMeta.createdAtMs ? `<span>${esc(fmtShortTime(detMeta.createdAtMs))}</span>` : ''}
                  <code title="Thread ID">${esc(selectedSessionId.slice(0, 8))}</code>
                </div>
              </div>
              <div style="display:flex;gap:6px;flex-wrap:wrap;flex:none;">
                <button class="pt-btn" id="pt-det-fork">${esc(L('sessCopyFork'))}</button>
                <button class="pt-btn" id="pt-det-resume">${esc(L('sessCopyResume'))}</button>
                <button class="pt-btn primary" id="pt-det-export">${esc(L('sessExportMd'))}</button>
              </div>
            </div>
            <div class="pt-kpi4">
              <div class="pt-kpi-mini"><span class="pt-muted">${esc(L('sessKpiScale'))}</span><strong>${esc(L('sessKpiTurns', { n: detTurnCount }))}</strong><span class="pt-muted">${esc(L('sessKpiReqs', { n: detReqCount }))}</span></div>
              <div class="pt-kpi-mini"><span class="pt-muted">${esc(L('sessKpiCtx'))}</span><strong>${detCtx?.usedPercent != null ? `${detCtx.usedPercent}%` : '--'}</strong><span class="pt-muted">${detCtx ? `${fmtTokens(detCtx.usedTokens, unit, lang)} / ${fmtTokens(detCtx.maxTokens || 0, unit, lang)}` : esc(L('sessKpiNoSample'))}</span></div>
              <div class="pt-kpi-mini"><span class="pt-muted">${esc(L('sessKpiTools'))}</span><strong>${esc(L('sessKpiToolCalls', { n: detToolCount }))}</strong><span class="pt-muted">${detSubCount ? esc(L('sessKpiSubCount', { n: detSubCount })) : esc(L('sessKpiSingleAgent'))}</span></div>
              <div class="pt-kpi-mini"><span class="pt-muted">${esc(L('sessKpiTotal'))}</span><strong>${fmtTokens(detTotalTok, unit, lang)}</strong><span class="pt-muted">${detTotalCost != null ? esc(L('sessKpiCostRef', { cost: fmtMoney(detTotalCost, state) })) : '--'}</span></div>
            </div>
            <div class="pt-tabs" style="align-self:flex-start;">
              <button type="button" class="pt-tab ${sessionSubTab === 'replay' ? 'act' : ''}" data-sess-sub="replay">${esc(L('sessSubReplay', { n: detTurns.length }))}</button>
              <button type="button" class="pt-tab ${sessionSubTab === 'context' ? 'act' : ''}" data-sess-sub="context">${esc(L('sessSubContext'))}</button>
              <button type="button" class="pt-tab ${sessionSubTab === 'swarm' ? 'act' : ''}" data-sess-sub="swarm">${esc(L('sessSubSwarm', { n: detSubCount }))}</button>
            </div>
            ${subBody}
          </div>
        `;
      }

      bodyHtml = `
        <div class="pt-toolbar">
          <input class="pt-inp" id="pt-search-inp" placeholder="${esc(L('sessSearchPlaceholder'))}"/>
          <button class="pt-btn primary" id="pt-search-go">${ICONS.search}<span>${esc(L('btnSearch'))}</span></button>
          <button class="pt-btn" id="pt-search-clr">${esc(L('btnClear'))}</button>
          <div class="pt-tabs" style="margin-left:auto;">
            <button type="button" class="pt-tab ${sessionListMode === 'primary' ? 'act' : ''}" data-sess-mode="primary">${esc(L('sessPrimaryOnly'))}</button>
            <button type="button" class="pt-tab ${sessionListMode === 'all' ? 'act' : ''}" data-sess-mode="all">${esc(L('sessAllInclSub'))}</button>
          </div>
        </div>
        <div class="pt-grid-sess">
          <div class="pt-card pt-sess-list">
            ${filteredList.map(item => {
              const tid = item.threadId || item.id;
              const dispTitle = item.agentNickname ? `🤖 ${item.agentNickname}` : item.title;
              const kindTxt = sourceLabels[item.sourceKind] || item.sourceKind || '';
              return `<div class="pt-sess-item ${selectedSessionId === tid ? 'act' : ''}" data-tid="${esc(tid)}">
                <div class="pt-sess-title" title="${esc(item.title)}">${esc(dispTitle)}</div>
                <div class="pt-muted">${esc(kindTxt)} · ${item.hitCount ? esc(L('sessHits', { n: item.hitCount })) : esc(item.model || '')}${item.updatedAtMs ? ` · ${esc(fmtShortTime(item.updatedAtMs))}` : ''}</div>
              </div>`;
            }).join('') || `<div class="pt-muted" style="padding:18px;text-align:center;">${esc(L('sessEmptyList'))}</div>`}
          </div>
          <div class="pt-card">${rightInner}</div>
        </div>
      `;
    } else if (activeTab === 'insights') {
      const subTabs = [
        ['wrapped', L('insWrapped')],
        ['cache-doctor', L('insCacheDoctor')],
        ['worklog', L('insWorklog')],
        ['tools', L('insTools')],
        ['what-if', L('insWhatIf')],
        ['security', L('insSecurity')],
        ['worktrees', L('insWorktrees')]
      ];
      let subHtml = '';
      if (insightsSubTab === 'wrapped' && wrapped) {
        const maxHr = Math.max(1, ...(wrapped.hourly || []).map(h => h.requests));
        subHtml = `
          <div class="pt-card" style="background:linear-gradient(145deg,color-mix(in srgb,var(--primary) 10%,var(--card)),var(--card) 75%);display:flex;justify-content:space-between;align-items:center;gap:14px;flex-wrap:wrap;">
            <div>
              <div class="pt-tag pri">AI CODING WRAPPED · ${esc(wrapped.summary?.planType || '--')}</div>
              <h2 style="margin:6px 0 4px;font-size:20px;">${esc(wrapped.persona?.name || '')}</h2>
              <div class="pt-muted">${esc(wrapped.persona?.tagline || '')} · ${esc(L('insWrappedMeta', { model: wrapped.topModel, hour: String(wrapped.peakHour).padStart(2, '0') }))}</div>
            </div>
            <button type="button" class="pt-btn primary" id="pt-dl-wrapped-svg">${esc(L('insWrappedExportSvg'))}</button>
          </div>
          <div class="pt-card">
            <div class="pt-card-head"><span>${esc(L('insWrappedClock'))}</span><span class="pt-muted">${esc(L('insWrappedDays', { days: wrapped.activeDays, tools: wrapped.toolTotal }))}</span></div>
            <div style="display:grid;grid-template-columns:repeat(24,minmax(0,1fr));gap:4px;align-items:end;height:68px;">
              ${(wrapped.hourly || []).map(h => {
                const pct = Math.max(8, Math.round((h.requests / maxHr) * 100));
                return `<div title="${String(h.hour).padStart(2, '0')}:00 · ${h.requests} reqs" style="height:${pct}%;border-radius:3px 3px 0 0;background:${h.requests ? 'var(--primary)' : 'var(--sec)'};opacity:${h.requests ? 0.85 : 0.45};"></div>`;
              }).join('')}
            </div>
          </div>
          <div class="pt-card">
            <div class="pt-card-head"><span>${esc(L('insWrappedBadges', { unlocked: wrapped.unlockedCount, total: wrapped.totalBadges }))}</span></div>
            <div class="pt-badge-grid">
              ${(wrapped.badges || []).map(b => `
                <div class="pt-badge-card ${b.unlocked ? 'on' : ''}">
                  <div style="display:flex;justify-content:space-between;align-items:center;font-weight:600;font-size:12.5px;">
                    <span>${esc(b.label)}</span>
                    <span class="pt-tag ${b.unlocked ? 'pri' : ''}">${b.unlocked ? esc(L('insBadgeUnlocked')) : `${b.pct}%`}</span>
                  </div>
                  <div class="pt-muted">${esc(b.desc)}</div>
                  <div class="pt-bar-track"><div class="pt-bar-fill" style="width:${b.pct}%;background:${b.unlocked ? 'var(--primary)' : 'var(--muted)'};"></div></div>
                </div>
              `).join('')}
            </div>
          </div>
        `;
      } else if (insightsSubTab === 'cache-doctor' && cacheDoctor) {
        const gTone = cacheDoctor.score >= 82 ? 'ok' : cacheDoctor.score >= 65 ? 'warn' : 'err';
        const maxCause = Math.max(1, ...Object.values(cacheDoctor.causes || {}));
        const causeLabels = { idleGap5m: L('insCauseIdle5m'), modelChanged: L('insCauseModelChanged'), compacted: L('insCauseCompacted'), unknown: L('insCauseUnknown') };
        subHtml = `
          <div class="pt-card" style="display:flex;align-items:center;justify-content:space-between;gap:16px;flex-wrap:wrap;">
            <div style="display:flex;align-items:center;gap:14px;">
              <div class="pt-grade ${gTone}">${esc(cacheDoctor.grade)}</div>
              <div>
                <div style="font-size:16px;font-weight:600;">${esc(L('insCacheScore', { score: cacheDoctor.score }))}</div>
                <div class="pt-muted">${esc(L('insCacheMeta', { hit: cacheDoctor.avgCacheHitPercent, drops: cacheDoctor.cacheDropCount, tokens: fmtTokens(cacheDoctor.wastedTokens, unit, lang), cost: fmtMoney(cacheDoctor.wastedUsd, state) }))}</div>
              </div>
            </div>
          </div>
          <div class="pt-grid2">
            <div class="pt-card">
              <div class="pt-card-head"><span>${esc(L('insCacheCauses'))}</span></div>
              ${Object.entries(cacheDoctor.causes || {}).map(([k, v]) => `
                <div class="pt-bar-row">
                  <span>${esc(causeLabels[k] || k)}</span>
                  <div class="pt-bar-track"><div class="pt-bar-fill" style="width:${Math.round((v / maxCause) * 100)}%"></div></div>
                  <span class="pt-muted" style="text-align:right;">${esc(L('insCountTimes', { n: v }))}</span>
                </div>
              `).join('')}
            </div>
            <div class="pt-card">
              <div class="pt-card-head"><span>${esc(L('insCacheDoctor'))}</span></div>
              ${(cacheDoctor.tips || []).map(t => `<div style="padding:5px 0;font-size:12.5px;">• ${esc(t)}</div>`).join('')}
            </div>
          </div>
          <div class="pt-card">
            <div class="pt-card-head"><span>Top ${cacheDoctor.topOffenders?.length || 0}</span></div>
            <div class="pt-table-wrap">
              <table><thead><tr><th>${esc(L('insSecColSession'))}</th><th class="num">${esc(L('badgeCacheDrop'))}</th><th class="num">${esc(L('colTokens'))}</th><th class="num">${esc(L('colCost'))}</th></tr></thead>
              <tbody>${(cacheDoctor.topOffenders || []).map(o => `<tr class="pt-row-click" data-jump-sess="${esc(o.threadId)}"><td class="pt-td-title" title="${esc(o.title)}">${esc(o.title)}</td><td class="num">${o.drops}</td><td class="num">${fmtTokens(o.wastedTokens, unit, lang)}</td><td class="num">${fmtMoney(o.wastedUsd, state)}</td></tr>`).join('') || `<tr><td colspan="4" class="pt-muted">${esc(L('sessEmptyList'))}</td></tr>`}</tbody></table>
            </div>
          </div>
        `;
      } else if (insightsSubTab === 'worklog' && worklog) {
        subHtml = `
          <div class="pt-toolbar">
            <select class="pt-field" id="pt-wl-range">
              ${[['today', L('rangeToday')],['yesterday', L('rangeYesterday')],['7d', L('range7d')]].map(([v, l]) => `<option value="${v}" ${worklogRange === v ? 'selected' : ''}>${esc(l)}</option>`).join('')}
            </select>
            <select class="pt-field" id="pt-wl-fmt">
              ${[['markdown', L('insWlFormatMd')],['slack', 'Slack'],['bullets', L('insWlFormatPlain')]].map(([v, l]) => `<option value="${v}" ${worklogFormat === v ? 'selected' : ''}>${esc(l)}</option>`).join('')}
            </select>
            <button type="button" class="pt-btn primary" id="pt-wl-copy">${esc(L('insWlCopy'))}</button>
            <button type="button" class="pt-btn" id="pt-wl-dl">${esc(L('insWlDownload'))}</button>
            <span class="pt-muted">${worklog.stats?.sessions || 0} · ${worklog.stats?.requests || 0} reqs · ${fmtTokens(worklog.stats?.totalTokens || 0, unit, lang)} Tokens</span>
          </div>
          <div class="pt-card">
            <textarea class="pt-ta" id="pt-wl-text" style="min-height:280px;">${esc(worklog.text || '')}</textarea>
          </div>
        `;
      } else if (insightsSubTab === 'tools' && toolStats) {
        const maxTool = Math.max(1, ...(toolStats.tools || []).map(t => t.count));
        subHtml = `
          <div class="pt-grid2">
            <div class="pt-card">
              <div class="pt-card-head"><span>${esc(L('insToolsTop'))}</span><span class="pt-muted">${toolStats.totalCalls} · ${toolStats.uniqueTools}</span></div>
              ${(toolStats.tools || []).slice(0, 12).map(t => `
                <div class="pt-bar-row">
                  <span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${esc(t.name)}</span>
                  <div class="pt-bar-track"><div class="pt-bar-fill" style="width:${Math.round((t.count / maxTool) * 100)}%"></div></div>
                  <span class="pt-muted" style="text-align:right;white-space:nowrap;">${t.count} · ${t.sharePercent}%</span>
                </div>
              `).join('') || `<div class="pt-muted">${esc(L('insToolsEmpty'))}</div>`}
            </div>
            <div class="pt-card">
              <div class="pt-card-head"><span>${esc(L('insToolsCmds'))}</span></div>
              <div style="display:flex;gap:8px;flex-wrap:wrap;">
                ${(toolStats.commandPrefixes || []).map(c => `<span class="pt-tag pri">${esc(c.prefix)} · ${c.count}</span>`).join('') || `<span class="pt-muted">${esc(L('insToolsNoCmds'))}</span>`}
              </div>
              <div class="pt-card-head" style="margin-top:14px;"><span>${esc(L('insToolsRecent'))}</span></div>
              <div style="max-height:200px;overflow:auto;padding-bottom:8px;">
                ${(toolStats.recent || []).slice(0, 12).map(tc => `<div style="display:flex;justify-content:space-between;gap:8px;padding:4px 0;border-bottom:1px solid var(--border);font-size:12px;"><span><strong>${esc(tc.name)}</strong> <span class="pt-muted">${esc(String(tc.preview || '').slice(0, 44))}</span></span><span class="pt-muted">${esc(tc.status)}</span></div>`).join('')}
              </div>
            </div>
          </div>
        `;
      } else if (insightsSubTab === 'what-if' && whatIf) {
        const comps = whatIf.comparisons || [];
        const maxSimCost = Math.max(0.01, ...comps.map(c => c.costUsd || 0));
        const sliderVal = whatIfCacheHit !== '' ? Number(whatIfCacheHit) : (whatIf.actualCacheHitPercent ?? 90);
        subHtml = `
          <div class="pt-toolbar">
            <select class="pt-field" id="pt-wi-range">
              ${[['weeklyQuota', L('rangeWeeklyQuota')],['today', L('rangeToday')],['7d', L('range7d')],['30d', L('range30d')],['all', L('rangeAll')]].map(([v, l]) => `<option value="${v}" ${whatIfRange === v ? 'selected' : ''}>${esc(l)}</option>`).join('')}
            </select>
            <label style="display:inline-flex;align-items:center;gap:8px;font-size:12px;color:var(--muted);">
              <span>${esc(L('insWhatIfSimHit'))} <strong style="color:var(--fg);">${sliderVal.toFixed(1)}%</strong></span>
              <input type="range" id="pt-wi-hit" min="40" max="99.5" step="0.5" value="${sliderVal}" style="width:140px;accent-color:var(--primary);"/>
            </label>
            <button type="button" class="pt-btn" id="pt-wi-reset">${esc(L('insWhatIfReset', { pct: whatIf.actualCacheHitPercent }))}</button>
          </div>
          <div class="pt-metrics">
            <div class="pt-card pt-metric"><div class="pt-muted">${esc(L('insWhatIfActualBill', { model: whatIf.primaryModel }))}</div><div class="pt-value">${fmtMoney(whatIf.actualCostUsd, state)}</div><div class="pt-muted">${esc(L('insWhatIfActualMeta', { reqs: whatIf.requestCount, hit: whatIf.actualCacheHitPercent }))}</div></div>
            <div class="pt-card pt-metric"><div class="pt-muted">${esc(L('insWhatIfCheapest'))}</div><div class="pt-value" style="color:var(--success);">${whatIf.cheapest ? fmtMoney(whatIf.cheapest.costUsd, state) : '--'}</div><div class="pt-muted">${whatIf.cheapest ? `${esc(whatIf.cheapest.model)} (${whatIf.cheapest.deltaPercent >= 0 ? '+' : ''}${whatIf.cheapest.deltaPercent}%)` : '--'}</div></div>
            <div class="pt-card pt-metric"><div class="pt-muted">${esc(L('insWhatIfThroughput'))}</div><div class="pt-value">${fmtTokens((whatIf.tokens?.totalInputTokens || 0) + (whatIf.tokens?.outputTokens || 0), unit, lang)}</div><div class="pt-muted">${esc(L('colNewInput'))} ${fmtTokens(whatIf.tokens?.newInputTokens || 0, unit, lang)} · ${esc(L('colCached'))} ${fmtTokens(whatIf.tokens?.cacheReadTokens || 0, unit, lang)}</div></div>
          </div>
          <div class="pt-card">
            <div class="pt-card-head"><span>${esc(L('insWhatIfTableTitle'))}</span><span class="pt-muted">${esc(L('insWhatIfTableMeta', { hit: whatIf.appliedCacheHitPercent }))}</span></div>
            <div class="pt-table-wrap">
              <table>
                <thead><tr><th>${esc(L('colModel'))}</th><th>${esc(L('colVendor'))}</th><th class="num">${esc(L('colPriceRates'))}</th><th>${esc(L('colCostBar'))}</th><th class="num">${esc(L('colSimCost'))}</th><th class="num">${esc(L('colDelta'))}</th></tr></thead>
                <tbody>
                  ${comps.map(c => `<tr>
                    <td><strong>${esc(c.model)}</strong></td>
                    <td><span class="pt-tag">${esc(c.vendor)}</span></td>
                    <td class="num pt-muted">${c.rates?.input ?? '--'} / ${c.rates?.cache ?? '--'} / ${c.rates?.output ?? '--'}</td>
                    <td style="min-width:130px;"><div class="pt-bar-track"><div class="pt-bar-fill" style="width:${Math.max(4, Math.round((c.costUsd / maxSimCost) * 100))}%;background:${c.deltaUsd <= 0 ? 'var(--success)' : 'var(--primary)'};"></div></div></td>
                    <td class="num"><strong>${fmtMoney(c.costUsd, state)}</strong></td>
                    <td class="num" style="color:${c.deltaUsd <= 0 ? 'var(--success)' : 'var(--err)'};">${c.deltaUsd >= 0 ? '+' : ''}${c.deltaPercent}%</td>
                  </tr>`).join('')}
                </tbody>
              </table>
            </div>
          </div>
        `;
      } else if (insightsSubTab === 'security' && security) {
        const gTone = security.score >= 85 ? 'ok' : security.score >= 70 ? 'warn' : 'err';
        const items = (security.findings || []).filter(f => securitySeverity === 'all' || f.severity === securitySeverity);
        subHtml = `
          <div class="pt-card" style="display:flex;align-items:center;justify-content:space-between;gap:14px;flex-wrap:wrap;">
            <div style="display:flex;align-items:center;gap:14px;">
              <div class="pt-grade ${gTone}">${esc(security.grade)}</div>
              <div>
                <div style="font-size:16px;font-weight:600;">${esc(L('insSecScore', { score: security.score }))}</div>
                <div class="pt-muted">${esc(L('insSecMeta', { turns: security.scannedTurns, secrets: security.secretCount, risky: security.riskyCmdCount }))}</div>
              </div>
            </div>
            <div class="pt-tabs">
              ${[['all', L('insSecAll', { n: security.totalFindings })],['critical', L('insSecCritical', { n: security.bySeverity?.critical || 0 })],['high', L('insSecHigh', { n: security.bySeverity?.high || 0 })],['medium', L('insSecMedium', { n: security.bySeverity?.medium || 0 })]].map(([v, l]) => `<button type="button" class="pt-tab ${securitySeverity === v ? 'act' : ''}" data-sec-sev="${v}">${esc(l)}</button>`).join('')}
            </div>
          </div>
          <div class="pt-card">
            <div class="pt-table-wrap">
              <table>
                <thead><tr><th>${esc(L('insSecColSeverity'))}</th><th>${esc(L('insSecColRule'))}</th><th>${esc(L('insSecColSession'))}</th><th class="num">${esc(L('insSecColTurn'))}</th><th>${esc(L('insSecColPreview'))}</th></tr></thead>
                <tbody>
                  ${items.map(f => `<tr class="pt-row-click" data-jump-sess="${esc(f.threadId)}">
                    <td><span class="pt-tag ${f.severity === 'critical' ? 'err' : (f.severity === 'high' ? 'warn' : 'pri')}">${esc(f.severity)}</span></td>
                    <td>${esc(f.ruleLabel)}</td>
                    <td class="pt-td-title" title="${esc(f.title)}">${esc(f.title)}</td>
                    <td class="num">#${f.turnIndex}</td>
                    <td><code>${esc(f.maskedPreview)}</code></td>
                  </tr>`).join('') || `<tr><td colspan="5" class="pt-muted">${esc(L('insSecEmpty'))}</td></tr>`}
                </tbody>
              </table>
            </div>
          </div>
        `;
      } else if (insightsSubTab === 'worktrees' && worktrees) {
        const qWt = String(worktreeFilter || '').trim().toLowerCase();
        subHtml = `
          <div class="pt-toolbar">
            <div class="pt-search" style="flex:1;max-width:340px;">${ICONS.search}<input id="pt-wt-filter" value="${esc(worktreeFilter)}" placeholder="${esc(L('insWtFilter'))}"/></div>
            <button type="button" class="pt-btn primary" id="pt-wt-refresh">${ICONS.refresh}<span>${esc(L('insWtRefresh'))}</span></button>
            <span class="pt-muted">${worktrees.total} · ${worktrees.codexWorktrees} Codex · <strong style="color:${worktrees.dirtyRepos ? 'var(--warn)' : 'var(--success)'};">${esc(L('insWtDirty', { n: worktrees.dirtyRepos }))}</strong></span>
          </div>
          <div class="pt-wt-grid" id="pt-wt-grid">
            ${(worktrees.items || []).map(w => {
              const hay = `${w.repoName} ${w.worktreeName} ${w.branch} ${w.path}`.toLowerCase();
              const hidden = qWt && !hay.includes(qWt) ? 'style="display:none;"' : '';
              return `<div class="pt-wt-card" data-wt-hay="${esc(hay)}" ${hidden}>
                <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;">
                  <strong style="font-size:13.5px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${esc(w.repoName)} / ${esc(w.worktreeName)}</strong>
                  <span class="pt-tag ${w.dirtyTotal ? 'warn' : 'pri'}">${w.dirtyTotal ? esc(L('insWtDirty', { n: w.dirtyTotal })) : esc(L('insWtClean'))}</span>
                </div>
                <div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center;font-size:12px;">
                  <span class="pt-tag pri">${esc(w.branch)}</span>
                  <code class="pt-muted">${esc(w.headSha)}</code>
                  ${w.isCodexWorktree ? '<span class="pt-tag">Codex Worktree</span>' : ''}
                  ${w.stagedCount ? `<span class="pt-muted">+${w.stagedCount} staged</span>` : ''}
                  ${w.modifiedCount ? `<span class="pt-muted">~${w.modifiedCount} mod</span>` : ''}
                  ${w.untrackedCount ? `<span class="pt-muted">?${w.untrackedCount} new</span>` : ''}
                </div>
                <div class="pt-muted" style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;" title="${esc(w.path)}">${esc(w.lastCommitRel ? `${w.lastCommitRel} · ${w.lastCommitSubject}` : w.path)}</div>
                <div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:auto;padding-top:4px;">
                  <button type="button" class="pt-btn" data-wt-copy-cd="${esc(w.path)}">${esc(L('insWtCopyCd'))}</button>
                  ${(w.linkedSessions || []).slice(0, 2).map((ls, idx) => `<button type="button" class="pt-btn" data-jump-sess="${esc(ls.threadId)}" title="${esc(ls.title)}">${esc(L('insWtLinkedSess', { title: `${(ls.title || `#${idx + 1}`).slice(0, 10)}${(ls.title || '').length > 10 ? '…' : ''}` }))}</button>`).join('')}
                </div>
              </div>`;
            }).join('') || `<div class="pt-card pt-muted">${esc(L('insWtEmpty'))}</div>`}
          </div>
        `;
      } else {
        subHtml = `<div class="pt-card pt-muted">${esc(L('insLoading'))}</div>`;
      }
      bodyHtml = `
        <div class="pt-toolbar">
          <div class="pt-tabs">
            ${subTabs.map(([id, label]) => `<button type="button" class="pt-tab ${insightsSubTab === id ? 'act' : ''}" data-ins-sub="${id}">${label}</button>`).join('')}
          </div>
        </div>
        ${subHtml}
      `;
    } else if (activeTab === 'quota') {
      const qData = quotaView || { quota: state?.quota, history: state?.quotaHistory || [] };
      const hist = qData.history || [];
      const fc = forecast || state?.quotaForecast;
      const W = 740, H = 216, PL = 38, PR = 18, PT = 14, PB = 28;
      const plotW = W - PL - PR, plotH = H - PT - PB;
      const weeklyPts = hist.filter(p => Number.isFinite(p?.weeklyUsed));
      const fivePts = hist.filter(p => Number.isFinite(p?.fiveHourUsed));
      const minTs = hist.length ? Math.min(...hist.map(p => p.ts || Date.now())) : Date.now();
      const maxTs = hist.length ? Math.max(...hist.map(p => p.ts || Date.now())) : minTs + 1;
      const tsSpan = Math.max(60_000, maxTs - minTs);
      const xOf = ts => PL + (hist.length > 1 ? ((ts - minTs) / tsSpan) * plotW : plotW / 2);
      const yOf = pct => H - PB - (Math.max(0, Math.min(100, Number(pct) || 0)) / 100) * plotH;
      const buildPath = (pts, key) => pts.map((pt, i) => `${i === 0 ? 'M' : 'L'}${xOf(pt.ts).toFixed(1)},${yOf(pt[key]).toFixed(1)}`).join(' ');
      const weekPath = buildPath(weeklyPts, 'weeklyUsed');
      const weekArea = weeklyPts.length >= 2
        ? `${weekPath} L${xOf(weeklyPts[weeklyPts.length - 1].ts).toFixed(1)},${(H - PB).toFixed(1)} L${xOf(weeklyPts[0].ts).toFixed(1)},${(H - PB).toFixed(1)} Z`
        : '';
      const fivePath = fivePts.length >= 2 ? buildPath(fivePts, 'fiveHourUsed') : '';

      const fmtTick = ts => {
        if (!ts) return '';
        const d = new Date(ts);
        if (tsSpan > 24 * 3600_000) {
          return `${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')} ${String(d.getHours()).padStart(2, '0')}:00`;
        }
        return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
      };

      const dotStride = Math.max(1, Math.floor(weeklyPts.length / 26));
      const weekDots = weeklyPts.filter((_, i) => i === 0 || i === weeklyPts.length - 1 || i % dotStride === 0)
        .map(pt => `<circle cx="${xOf(pt.ts).toFixed(1)}" cy="${yOf(pt.weeklyUsed).toFixed(1)}" r="2.6" fill="var(--primary)"><title>${esc(fmtTick(pt.ts))} · ${esc(L('quotaUsedTip', { pct: pt.weeklyUsed }))}</title></circle>`)
        .join('');

      const traj = fc?.trajectory || [];
      const paceTraj = fc?.paceTrajectory || [];
      const hSpan = Math.max(1, traj.length ? traj[traj.length - 1].hourOffset : 24);
      const txOf = h => PL + (h / hSpan) * plotW;
      const tPath = traj.map((pt, i) => `${i === 0 ? 'M' : 'L'}${txOf(pt.hourOffset).toFixed(1)},${yOf(pt.projectedUsedPercent).toFixed(1)}`).join(' ');
      const pacePath = paceTraj.map((pt, i) => `${i === 0 ? 'M' : 'L'}${txOf(pt.hourOffset).toFixed(1)},${yOf(pt.projectedUsedPercent).toFixed(1)}`).join(' ');
      const ex = fc?.exhaustMarker;
      const exSvg = ex ? `<line x1="${txOf(ex.hourOffset).toFixed(1)}" y1="${PT}" x2="${txOf(ex.hourOffset).toFixed(1)}" y2="${H - PB}" stroke="var(--err)" stroke-width="1.4" stroke-dasharray="3 3"/><circle cx="${txOf(ex.hourOffset).toFixed(1)}" cy="${yOf(100).toFixed(1)}" r="4" fill="var(--err)"/><text x="${Math.min(W - PR - 4, txOf(ex.hourOffset) + 5).toFixed(1)}" y="${PT + 11}" font-size="10" font-weight="600" fill="var(--err)">${esc(ex.label)}</text>` : '';

      const pctGrid = [0, 50, 100].map(pct => {
        const y = (H - PB - (pct / 100) * plotH).toFixed(1);
        return `<line x1="${PL}" y1="${y}" x2="${W - PR}" y2="${y}" stroke="var(--border)" stroke-dasharray="3 3"/><text x="${PL - 6}" y="${Number(y) + 3}" text-anchor="end" font-size="10" fill="var(--muted)">${pct}%</text>`;
      }).join('');
      const histTicks = hist.length >= 2 ? [
        `<text x="${PL}" y="${H - 7}" text-anchor="start" font-size="10" fill="var(--muted)">${esc(fmtTick(minTs))}</text>`,
        `<text x="${PL + plotW / 2}" y="${H - 7}" text-anchor="middle" font-size="10" fill="var(--muted)">${esc(fmtTick((minTs + maxTs) / 2))}</text>`,
        `<text x="${W - PR}" y="${H - 7}" text-anchor="end" font-size="10" fill="var(--muted)">${esc(fmtTick(maxTs))}</text>`
      ].join('') : '';
      const trajTicks = traj.length >= 2 ? [
        `<text x="${PL}" y="${H - 7}" text-anchor="start" font-size="10" fill="var(--muted)">${esc(L('quotaNow'))}</text>`,
        `<text x="${PL + plotW / 2}" y="${H - 7}" text-anchor="middle" font-size="10" fill="var(--muted)">+${Math.round(hSpan / 2)}h</text>`,
        `<text x="${W - PR}" y="${H - 7}" text-anchor="end" font-size="10" fill="var(--muted)">+${hSpan}h</text>`
      ].join('') : '';

      bodyHtml = `
        <div class="pt-toolbar">
          <div class="pt-tabs">
            ${[['all', L('quotaRangeAll')],['cycle', L('quotaRangeCycle')],['7d', L('quotaRange7d')]].map(([r, l]) => `<button type="button" class="pt-tab ${quotaRange === r ? 'act' : ''}" data-q-range="${r}">${esc(l)}</button>`).join('')}
          </div>
          <span class="pt-muted">${esc(L('quotaSamplesMeta', { n: hist.length }))}</span>
        </div>
        ${fc?.available ? `
          <div class="pt-metrics">
            <div class="pt-card pt-metric"><div class="pt-muted">${esc(L('quotaBurnRate'))}</div><div class="pt-value">${fc.weeklyPctPerHour ?? '--'}%/h</div><div class="pt-muted">${esc(L('quotaBurnMeta', { safe: fc.safeHourlyPct ?? '--', avg: fc.paceRatePerHour ?? '--' }))}</div></div>
            <div class="pt-card pt-metric"><div class="pt-muted">${esc(L('quotaEndurance'))}</div><div class="pt-value">${fc.projectedHoursLeft != null ? `${fc.projectedHoursLeft}h` : '--'}</div><div class="pt-muted">${esc(L('quotaEnduranceMeta', { hrs: fc.hoursUntilReset ?? '--', status: fc.status }))}</div></div>
            <div class="pt-card pt-metric"><div class="pt-muted">${esc(L('quotaThroughput'))}</div><div class="pt-value">${fmtTokens(fc.tokensPerHour || 0, unit, lang)}</div><div class="pt-muted">${esc(L('quotaThroughputMeta', { rem: fc.remainingPercent }))}</div></div>
          </div>
        ` : ''}
        <div class="pt-card">
          <div class="pt-card-head">
            <span>${esc(L('quotaCurveTitle', { n: hist.length }))}</span>
            <div style="display:flex;align-items:center;gap:12px;flex-wrap:wrap;">
              <span class="pt-muted" style="display:inline-flex;align-items:center;gap:5px;"><i style="width:10px;height:3px;background:var(--primary);display:inline-block;border-radius:2px;"></i>${esc(L('quotaLegend7d'))}</span>
              ${fivePts.length >= 2 ? `<span class="pt-muted" style="display:inline-flex;align-items:center;gap:5px;"><i style="width:10px;height:3px;background:var(--success);display:inline-block;border-radius:2px;"></i>${esc(L('quotaLegend5h'))}</span>` : `<span class="pt-muted">${esc(L('quotaWeeklyOnly', { plan: qData.quota?.planType || '' }))}</span>`}
              <button class="pt-btn" id="pt-q-ref">${ICONS.refresh}<span>${esc(L('btnLiveQuota'))}</span></button>
            </div>
          </div>
          ${weeklyPts.length || fivePts.length ? `<svg viewBox="0 0 ${W} ${H}" width="100%" height="224">
            <defs><linearGradient id="ptQGrad" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="var(--primary)" stop-opacity="0.22"/><stop offset="100%" stop-color="var(--primary)" stop-opacity="0.01"/></linearGradient></defs>
            ${pctGrid}${histTicks}
            ${weekArea ? `<path d="${weekArea}" fill="url(#ptQGrad)"/>` : ''}
            ${weekPath ? `<path d="${weekPath}" fill="none" stroke="var(--primary)" stroke-width="2.4" stroke-linejoin="round"/>` : ''}
            ${fivePath ? `<path d="${fivePath}" fill="none" stroke="var(--success)" stroke-width="2" stroke-linejoin="round"/>` : ''}
            ${weekDots}
          </svg>` : `<div class="pt-muted">${esc(L('quotaNoSamples'))}</div>`}
        </div>
        ${traj.length ? `
          <div class="pt-card">
            <div class="pt-card-head">
              <span>${esc(L('quotaForecastTitle'))}</span>
              <div style="display:flex;align-items:center;gap:12px;flex-wrap:wrap;">
                <span class="pt-muted" style="display:inline-flex;align-items:center;gap:5px;"><i style="width:12px;border-top:2px dashed var(--warn);display:inline-block;"></i>${esc(L('quotaForecastSlope', { rate: fc.weeklyPctPerHour ?? '--' }))}</span>
                <span class="pt-muted" style="display:inline-flex;align-items:center;gap:5px;"><i style="width:12px;border-top:2px dotted var(--primary);display:inline-block;"></i>${esc(L('quotaForecastPace', { rate: fc.paceRatePerHour ?? '--' }))}</span>
                <span class="pt-muted">${ex ? `${esc(ex.label)}` : esc(L('quotaForecastAt', { h: traj[traj.length - 1]?.hourOffset, pct: traj[traj.length - 1]?.projectedUsedPercent }))}</span>
              </div>
            </div>
            <svg viewBox="0 0 ${W} ${H}" width="100%" height="196">${pctGrid}${trajTicks}<path d="${pacePath}" fill="none" stroke="var(--primary)" stroke-opacity="0.65" stroke-width="1.8" stroke-dasharray="2 3"/><path d="${tPath}" fill="none" stroke="var(--warn)" stroke-width="2.3" stroke-dasharray="6 4"/>${exSvg}</svg>
          </div>
        ` : ''}
      `;
    } else if (activeTab === 'prompts') {
      const list = state?.prompts || [];
      bodyHtml = `
        <div class="pt-toolbar">
          <div class="pt-search" style="flex:1;max-width:340px;">${ICONS.search}<input id="pt-vault-filter" placeholder="${esc(L('vaultFilterPlaceholder'))}"/></div>
          <button type="button" class="pt-btn primary" id="pt-vault-new-toggle">${esc(L('vaultNewBtn'))}</button>
          <span class="pt-muted">${esc(L('vaultVarsHint'))} <code>{{branch}}</code> <code>{{project}}</code> <code>{{model}}</code> <code>{{date}}</code></span>
        </div>
        <div class="pt-card" id="pt-vault-form" style="display:none;">
          <div class="pt-card-head"><span>${esc(L('vaultFormTitle'))}</span></div>
          <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:8px;">
            <input class="pt-inp" id="pv-title" placeholder="${esc(L('vaultTitlePh'))}"/>
            <input class="pt-inp" id="pv-cat" placeholder="${esc(L('vaultCatPh'))}" style="max-width:160px;"/>
          </div>
          <textarea class="pt-ta" id="pv-content" placeholder="${esc(L('vaultContentPh'))}"></textarea>
          <div style="display:flex;gap:8px;margin-top:8px;">
            <button type="button" class="pt-btn primary" id="pv-save">${esc(L('vaultSaveBtn'))}</button>
            <span id="pv-msg" class="pt-muted" style="align-self:center;"></span>
          </div>
        </div>
        <div class="pt-prompt-grid">
          ${list.map(p => `
            <div class="pt-prompt-card" data-pv-item="${esc(p.id)}" data-pv-hay="${esc(`${p.title} ${p.category} ${p.content}`).toLowerCase()}">
              <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;">
                <strong style="font-size:13.5px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${esc(p.title)}</strong>
                <span class="pt-tag ${p.builtin ? '' : 'pri'}">${esc(p.category || 'custom')}</span>
              </div>
              <div class="pt-prompt-body">${esc(p.content)}</div>
              <div style="display:flex;gap:6px;margin-top:auto;padding-top:4px;">
                <button type="button" class="pt-btn primary" data-pv-insert="${esc(p.id)}">${esc(L('vaultInsertBtn'))}</button>
                <button type="button" class="pt-btn" data-pv-copy="${esc(p.id)}">${esc(L('btnCopy'))}</button>
                ${p.builtin ? '' : `<button type="button" class="pt-btn danger" data-pv-del="${esc(p.id)}">${esc(L('btnDelete'))}</button>`}
              </div>
            </div>
          `).join('')}
        </div>
      `;
    } else if (activeTab === 'diagnostics') {
      const live = state?.live || {};
      const p = perf?.perf;
      bodyHtml = `
        <div class="pt-toolbar">
          <button type="button" class="pt-btn primary" id="pt-diag-refresh">${ICONS.refresh}<span>${esc(L('diagRefreshBtn'))}</span></button>
          <button type="button" class="pt-btn" id="pt-live-clr">${esc(L('diagClearUnreadBtn', { n: live.unreadFinished || 0 }))}</button>
        </div>
        ${p ? `
          <div class="pt-metrics">
            <div class="pt-card pt-metric"><div class="pt-muted">${esc(L('diagDaemonMem'))}</div><div class="pt-value">${p.memory?.rssMb ?? '--'} MB</div><div class="pt-muted">${esc(L('diagDaemonMemMeta', { used: p.memory?.heapUsedMb ?? '--', total: p.memory?.heapTotalMb ?? '--', up: p.uptimeSec }))}</div></div>
            <div class="pt-card pt-metric"><div class="pt-muted">${esc(L('diagEventLoop'))}</div><div class="pt-value">${p.eventLoop?.p95Ms ?? 0} ms</div><div class="pt-muted">${esc(L('diagEventLoopMeta', { p50: p.eventLoop?.p50Ms ?? 0, max: p.eventLoop?.maxMs ?? 0 }))}</div></div>
            <div class="pt-card pt-metric"><div class="pt-muted">${esc(L('diagCdpTargets'))}</div><div class="pt-value">${perf?.cdp?.attachedTargets ?? 0}</div><div class="pt-muted">${(p.caches || []).map(c => `${esc(c.name)} ${c.hitRatePercent ?? '--'}%`).join(' · ') || esc(L('diagCacheWarming'))}</div></div>
          </div>
          <div class="pt-card">
            <div class="pt-card-head"><span>${esc(L('diagTableTitle'))}</span></div>
            <div class="pt-table-wrap">
              <table><thead><tr><th>${esc(L('diagColName'))}</th><th class="num">${esc(L('diagColCount'))}</th><th class="num">P50</th><th class="num">P95</th><th class="num">P99</th><th class="num">Max</th></tr></thead>
              <tbody>${(p.buckets || []).slice(0, 18).map(b => `<tr><td><code>${esc(b.name)}</code></td><td class="num">${b.count}</td><td class="num">${b.p50Ms}</td><td class="num">${b.p95Ms}</td><td class="num">${b.p99Ms}</td><td class="num">${b.maxMs}</td></tr>`).join('') || `<tr><td colspan="6" class="pt-muted">${esc(L('diagNoSamples'))}</td></tr>`}</tbody></table>
            </div>
          </div>
        ` : ''}
        <div class="pt-card">
          <div class="pt-card-head"><span>${esc(L('diagLiveTitle', { n: (live.activeThreads || []).length }))}</span></div>
          ${(live.activeThreads || []).length ? (live.activeThreads || []).map(t => `<div class="pt-sess-item" style="margin-bottom:6px;"><strong>${esc(t.threadId)}</strong> · <span class="pt-tag pri">${esc(t.status)}</span> · ${esc(t.currentTool || L('diagIdle'))} (${esc(L('diagToolTotal', { n: t.toolCount }))})</div>`).join('') : `<div class="pt-muted">${esc(L('diagLiveEmpty'))}</div>`}
        </div>
      `;
    } else if (activeTab === 'settings') {
      bodyHtml = renderSettingsSection(ctx);
    }

    const modalHtml = exportModalOpen ? `
      <div class="pt-modal-bg" id="pt-export-bg">
        <div class="pt-modal">
          <div class="pt-card-head" style="margin:0;">${esc(L('exportModalTitle'))}</div>
          <div style="display:flex;justify-content:space-between;align-items:center;"><span style="font-size:13px;">${esc(L('exportIncludeTools'))}</span><button type="button" role="switch" class="pt-switch" id="pt-exp-tools" aria-checked="true"><span class="pt-switch-thumb"></span></button></div>
          <div style="display:flex;justify-content:space-between;align-items:center;"><span style="font-size:13px;">${esc(L('exportIncludeThinking'))}</span><button type="button" role="switch" class="pt-switch" id="pt-exp-think" aria-checked="false"><span class="pt-switch-thumb"></span></button></div>
          <div style="display:flex;gap:8px;justify-content:flex-end;">
            <button class="pt-btn" id="pt-exp-cancel">${esc(L('btnCancel'))}</button>
            <button class="pt-btn" id="pt-exp-copy">${esc(L('exportCopyClipboard'))}</button>
            <button class="pt-btn primary" id="pt-exp-dl">${esc(L('exportDownloadMd'))}</button>
          </div>
        </div>
      </div>
    ` : '';

    const prevContentScrollTop = shadow.querySelector('.pt-content')?.scrollTop || 0;
    const prevSessScrollTop = shadow.querySelector('.pt-sess-list')?.scrollTop || 0;
    const prevActiveTab = shadow.querySelector('.pt-page')?.getAttribute('data-tab') || '';

    shadow.innerHTML = `
      <style>${buildPanelCss(dark, surfaceBg)}</style>
      <div class="pt-page" data-tab="${esc(activeTab)}">
        <div class="pt-header-wrap">
          <div class="pt-header">
            <div class="pt-title-box">
              <div class="pt-heading-icon">${ICONS.bolt}</div>
              <h1>Codex Powertools</h1>
              <span class="pt-tag">v${esc(state?.version || '0.4.5')}</span>
            </div>
            <div class="pt-toolbar">
              <div class="pt-tabs">
                ${tabs.map(([id, label]) => `<button type="button" class="pt-tab" aria-current="${activeTab === id ? 'page' : 'false'}" data-pt-tab="${id}">${label}</button>`).join('')}
              </div>
              <button type="button" class="pt-btn" id="pt-open-cmdk" title="${esc(L('btnCmdkTitle'))}"><span class="pt-kbd">⌘⇧K</span></button>
              <button type="button" class="pt-btn icon" id="pt-ws-refresh" title="${esc(L('btnRefresh'))}">${ICONS.refresh}</button>
              <button type="button" class="pt-btn" id="pt-close-ws">${ICONS.back}<span>${esc(L('btnBackToChat'))}</span></button>
            </div>
          </div>
        </div>
        <div class="pt-content">
          <div class="pt-body">${bodyHtml}</div>
        </div>
      </div>
      ${modalHtml}
    `;

    if (prevActiveTab === activeTab) {
      const nc = shadow.querySelector('.pt-content');
      if (nc && prevContentScrollTop > 0) nc.scrollTop = prevContentScrollTop;
      const ns = shadow.querySelector('.pt-sess-list');
      if (ns && prevSessScrollTop > 0) ns.scrollTop = prevSessScrollTop;
    }

    // Bind events
    shadow.getElementById('pt-close-ws')?.addEventListener('click', () => ctx.onClose());
    shadow.getElementById('pt-open-cmdk')?.addEventListener('click', () => ctx.onOpenCmdk?.());
    shadow.getElementById('pt-ws-refresh')?.addEventListener('click', () => onNavigate(activeTab, { refresh: true }));
    for (const b of shadow.querySelectorAll('[data-pt-tab]')) {
      b.addEventListener('click', () => onNavigate(b.getAttribute('data-pt-tab')));
    }

    // Overview filter bindings
    shadow.getElementById('pt-range')?.addEventListener('change', e => ctx.onFilterChange({ range: e.target.value }));
    shadow.getElementById('pt-source')?.addEventListener('change', e => ctx.onFilterChange({ source: e.target.value }));
    shadow.getElementById('pt-project')?.addEventListener('change', e => ctx.onFilterChange({ project: e.target.value }));
    shadow.getElementById('pt-req-anom')?.addEventListener('change', e => ctx.onFilterChange({ anomaly: e.target.value }));
    shadow.getElementById('pt-currency')?.addEventListener('change', async e => {
      await rpc('updateSettings', { currency: e.target.value });
      await onStateChange({ refreshOverview: true });
    });
    for (const tr of shadow.querySelectorAll('[data-pick-model]')) {
      tr.addEventListener('click', () => {
        const m = tr.getAttribute('data-pick-model');
        ctx.onFilterChange({ model: filterModel === m ? 'all' : m });
      });
    }
    shadow.querySelector('[data-clear-model]')?.addEventListener('click', () => ctx.onFilterChange({ model: 'all' }));

    const doLiveQuota = async () => {
      await rpc('refreshQuota').catch(() => {});
      await onStateChange({ refreshOverview: true });
    };
    shadow.getElementById('pt-ov-live-quota')?.addEventListener('click', doLiveQuota);
    shadow.getElementById('pt-q-ref')?.addEventListener('click', doLiveQuota);

    // Sessions & Export
    shadow.getElementById('pt-search-go')?.addEventListener('click', () => ctx.onSearch(shadow.getElementById('pt-search-inp')?.value || ''));
    shadow.getElementById('pt-search-inp')?.addEventListener('keydown', e => {
      if (e.key === 'Enter' && !e.isComposing) {
        e.preventDefault();
        ctx.onSearch(e.currentTarget.value || '');
      }
    });
    shadow.getElementById('pt-search-clr')?.addEventListener('click', () => ctx.onSearch(''));
    for (const b of shadow.querySelectorAll('[data-sess-mode]')) {
      b.addEventListener('click', () => ctx.onSessionListMode?.(b.getAttribute('data-sess-mode')));
    }
    for (const b of shadow.querySelectorAll('[data-sess-sub]')) {
      b.addEventListener('click', () => ctx.onSessionSubTab?.(b.getAttribute('data-sess-sub')));
    }
    for (const b of shadow.querySelectorAll('[data-rp-jump]')) {
      b.addEventListener('click', () => ctx.onReplayControl?.({ type: 'seek', index: Number(b.getAttribute('data-rp-jump')) }));
    }
    for (const row of shadow.querySelectorAll('.pt-sess-item[data-tid]')) {
      row.addEventListener('click', () => ctx.onSelectSession(row.getAttribute('data-tid')));
    }
    shadow.getElementById('pt-det-fork')?.addEventListener('click', async e => {
      if (!selectedSessionDetail?.forkCommand) return;
      const btn = e.currentTarget;
      try {
        await navigator.clipboard.writeText(selectedSessionDetail.forkCommand);
        if (btn?.isConnected) btn.textContent = L('btnCopied');
      } catch {
        if (btn?.isConnected) btn.textContent = L('btnCopyFailed');
      }
    });
    shadow.getElementById('pt-det-resume')?.addEventListener('click', async e => {
      if (!selectedSessionDetail?.resumeCommand) return;
      const btn = e.currentTarget;
      try {
        await navigator.clipboard.writeText(selectedSessionDetail.resumeCommand);
        if (btn?.isConnected) btn.textContent = L('btnCopied');
      } catch {
        if (btn?.isConnected) btn.textContent = L('btnCopyFailed');
      }
    });
    shadow.getElementById('pt-det-export')?.addEventListener('click', () => ctx.onToggleExportModal(true));
    shadow.getElementById('pt-exp-cancel')?.addEventListener('click', () => ctx.onToggleExportModal(false));
    shadow.getElementById('pt-export-bg')?.addEventListener('click', e => {
      if (e.target === e.currentTarget) ctx.onToggleExportModal(false);
    });
    for (const swId of ['pt-exp-tools', 'pt-exp-think']) {
      shadow.getElementById(swId)?.addEventListener('click', e => {
        const next = e.currentTarget.getAttribute('aria-checked') !== 'true';
        e.currentTarget.setAttribute('aria-checked', next ? 'true' : 'false');
      });
    }
    const runExport = async download => {
      try {
        const includeTools = shadow.getElementById('pt-exp-tools')?.getAttribute('aria-checked') !== 'false';
        const includeThinking = shadow.getElementById('pt-exp-think')?.getAttribute('aria-checked') === 'true';
        const res = await rpc('exportMarkdown', { threadId: selectedSessionId, includeTools, includeThinking }).catch(() => null);
        if (res?.markdown) {
          if (download) {
            const blob = new Blob([res.markdown], { type: 'text/markdown;charset=utf-8' });
            const u = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = u;
            a.download = `${selectedSessionId}.md`;
            a.click();
            setTimeout(() => URL.revokeObjectURL(u), 2000);
          } else {
            await navigator.clipboard.writeText(res.markdown).catch(() => {});
          }
        }
      } finally {
        ctx.onToggleExportModal(false);
      }
    };
    shadow.getElementById('pt-exp-copy')?.addEventListener('click', () => runExport(false));
    shadow.getElementById('pt-exp-dl')?.addEventListener('click', () => runExport(true));

    shadow.getElementById('pt-live-clr')?.addEventListener('click', async () => {
      await rpc('clearUnread').catch(() => {});
      await onStateChange();
    });
    shadow.getElementById('pt-diag-refresh')?.addEventListener('click', () => ctx.onRefreshPerf?.());
    shadow.getElementById('pt-sharp-model')?.addEventListener('change', e => {
      ctx.onSharpnessModelChange?.(e.target.value || '');
    });
    for (const b of shadow.querySelectorAll('[data-sharp-mode]')) {
      b.addEventListener('click', () => {
        ctx.onSharpnessModeChange?.(b.getAttribute('data-sharp-mode') || 'fast');
      });
    }
    shadow.getElementById('pt-sharp-run')?.addEventListener('click', () => {
      const m = shadow.getElementById('pt-sharp-model')?.value || '';
      void ctx.onRunSharpnessProbe?.(m, ctx.sharpnessMode === 'deep' ? 'deep' : 'fast');
    });
    shadow.getElementById('pt-sharp-details-btn')?.addEventListener('click', () => {
      ctx.onToggleSharpnessDetails?.();
    });

    // Insights, Swarm, Worklog, Prompt Vault, Sound & Notification bindings
    for (const b of shadow.querySelectorAll('[data-ins-sub]')) {
      b.addEventListener('click', () => ctx.onInsightsSubTab?.(b.getAttribute('data-ins-sub')));
    }
    shadow.getElementById('pt-dl-wrapped-svg')?.addEventListener('click', async () => {
      const res = await rpc('renderWrappedCard', { range: 'all', dark }).catch(() => null);
      if (!res?.svg) return;
      const blob = new Blob([res.svg], { type: 'image/svg+xml;charset=utf-8' });
      const u = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = u;
      a.download = 'codex-wrapped.svg';
      a.click();
      setTimeout(() => URL.revokeObjectURL(u), 2000);
    });
    for (const tr of shadow.querySelectorAll('[data-jump-sess]')) {
      tr.addEventListener('click', () => {
        const tid = tr.getAttribute('data-jump-sess');
        if (!tid) return;
        void onNavigate('sessions').then(() => ctx.onSelectSession(tid));
      });
    }
    const swarmScrollEl = shadow.getElementById('pt-swarm-scroll');
    if (swarmScrollEl && swarmScrollEl.scrollWidth > swarmScrollEl.clientWidth) {
      swarmScrollEl.scrollLeft = Math.round((swarmScrollEl.scrollWidth - swarmScrollEl.clientWidth) / 2);
    }
    for (const node of shadow.querySelectorAll('[data-swarm-tid]')) {
      node.addEventListener('click', () => {
        const tid = node.getAttribute('data-swarm-tid');
        if (tid && tid !== selectedSessionId) void ctx.onSelectSession(tid);
      });
    }
    for (const b of shadow.querySelectorAll('[data-q-range]')) {
      b.addEventListener('click', () => ctx.onQuotaRange?.(b.getAttribute('data-q-range')));
    }
    shadow.getElementById('pt-wi-range')?.addEventListener('change', e => ctx.onWhatIfChange?.({ range: e.target.value }));
    shadow.getElementById('pt-wi-hit')?.addEventListener('change', e => ctx.onWhatIfChange?.({ cacheHit: e.target.value }));
    shadow.getElementById('pt-wi-reset')?.addEventListener('click', () => ctx.onWhatIfChange?.({ cacheHit: '' }));
    for (const b of shadow.querySelectorAll('[data-sec-sev]')) {
      b.addEventListener('click', () => ctx.onSecuritySeverity?.(b.getAttribute('data-sec-sev')));
    }
    shadow.getElementById('pt-wt-refresh')?.addEventListener('click', () => ctx.onWorktreesRefresh?.());
    shadow.getElementById('pt-wt-filter')?.addEventListener('input', e => {
      const val = e.target.value || '';
      ctx.onWorktreeFilter?.(val);
      const q = val.trim().toLowerCase();
      for (const card of shadow.querySelectorAll('[data-wt-hay]')) {
        const hay = card.getAttribute('data-wt-hay') || '';
        card.style.display = (!q || hay.includes(q)) ? '' : 'none';
      }
    });
    for (const b of shadow.querySelectorAll('[data-wt-copy-cd]')) {
      b.addEventListener('click', async e => {
        const p = b.getAttribute('data-wt-copy-cd');
        const btn = e.currentTarget;
        if (!p) return;
        const sq = `'${String(p).replaceAll("'", "'\\''")}'`;
        try {
          await navigator.clipboard.writeText(`cd ${sq}`);
          if (btn?.isConnected) btn.textContent = L('btnCopied');
        } catch {
          if (btn?.isConnected) btn.textContent = L('btnCopyFailed');
        }
      });
    }
    shadow.getElementById('pt-rp-prev')?.addEventListener('click', () => ctx.onReplayControl?.({ type: 'step', delta: -1 }));
    shadow.getElementById('pt-rp-next')?.addEventListener('click', () => ctx.onReplayControl?.({ type: 'step', delta: 1 }));
    shadow.getElementById('pt-rp-play')?.addEventListener('click', () => ctx.onReplayControl?.({ type: 'toggle' }));
    shadow.getElementById('pt-rp-spd')?.addEventListener('click', () => ctx.onReplayControl?.({ type: 'speed', speed: replaySpeed >= 4 ? 1 : replaySpeed * 2 }));
    shadow.getElementById('pt-rp-scrub')?.addEventListener('change', e => ctx.onReplayControl?.({ type: 'seek', index: Number(e.target.value) }));
    shadow.getElementById('pt-wl-range')?.addEventListener('change', e => ctx.onWorklogChange?.({ range: e.target.value }));
    shadow.getElementById('pt-wl-fmt')?.addEventListener('change', e => ctx.onWorklogChange?.({ format: e.target.value }));
    shadow.getElementById('pt-wl-copy')?.addEventListener('click', async e => {
      const btn = e.currentTarget;
      const txt = shadow.getElementById('pt-wl-text')?.value || '';
      try {
        await navigator.clipboard.writeText(txt);
        if (btn?.isConnected) btn.textContent = L('btnCopied');
      } catch {
        if (btn?.isConnected) btn.textContent = L('btnCopyFailed');
      }
    });
    shadow.getElementById('pt-wl-dl')?.addEventListener('click', () => {
      const txt = shadow.getElementById('pt-wl-text')?.value || '';
      const blob = new Blob([txt], { type: 'text/markdown;charset=utf-8' });
      const u = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = u;
      a.download = `codex-standup-${worklogRange}.md`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(u), 2000);
    });

    shadow.getElementById('pt-vault-new-toggle')?.addEventListener('click', () => {
      const f = shadow.getElementById('pt-vault-form');
      if (f) f.style.display = f.style.display === 'none' ? 'block' : 'none';
    });
    shadow.getElementById('pt-vault-filter')?.addEventListener('input', e => {
      const qVal = e.target.value.trim().toLowerCase();
      for (const card of shadow.querySelectorAll('[data-pv-item]')) {
        const hay = card.getAttribute('data-pv-hay') || '';
        card.style.display = (!qVal || hay.includes(qVal)) ? '' : 'none';
      }
    });
    shadow.getElementById('pv-save')?.addEventListener('click', async () => {
      const title = shadow.getElementById('pv-title')?.value?.trim();
      const category = shadow.getElementById('pv-cat')?.value?.trim() || 'custom';
      const content = shadow.getElementById('pv-content')?.value?.trim();
      const msg = shadow.getElementById('pv-msg');
      const res = await ctx.onSavePrompt?.({ title, category, content });
      if (res && !res.ok && msg) msg.textContent = res.error || L('vaultSaveFail');
    });
    for (const b of shadow.querySelectorAll('[data-pv-insert]')) {
      b.addEventListener('click', () => {
        const p = (state?.prompts || []).find(x => x.id === b.getAttribute('data-pv-insert'));
        if (p) ctx.onInsertPrompt?.(p.content);
      });
    }
    for (const b of shadow.querySelectorAll('[data-pv-copy]')) {
      b.addEventListener('click', async e => {
        const btn = e.currentTarget;
        const p = (state?.prompts || []).find(x => x.id === b.getAttribute('data-pv-copy'));
        if (!p) return;
        try {
          await navigator.clipboard.writeText(p.content);
          if (btn?.isConnected) btn.textContent = L('btnCopied');
        } catch {
          if (btn?.isConnected) btn.textContent = L('btnCopyFailed');
        }
      });
    }
    for (const b of shadow.querySelectorAll('[data-pv-del]')) {
      b.addEventListener('click', () => void ctx.onDeletePrompt?.(b.getAttribute('data-pv-del')));
    }
    shadow.getElementById('pt-sound-preview')?.addEventListener('click', () => ctx.onPreviewSound?.(s.soundPreset));
    shadow.getElementById('pt-notify-test')?.addEventListener('click', () => void ctx.onTestNotification?.());

    // Settings handlers (in-place IME-safe search + toggle switches)
    if (activeTab === 'settings') {
      applySettingsFilterInPlace(shadow, settingsSearch, settingsGroup);
      const searchInp = shadow.getElementById('pt-settings-search');
      searchInp?.addEventListener('input', e => {
        const val = e.target.value;
        ctx.onSettingsSearch(val);
        applySettingsFilterInPlace(shadow, val, settingsGroup);
      });
      shadow.getElementById('pt-settings-search-clr')?.addEventListener('click', () => {
        if (searchInp) { searchInp.value = ''; searchInp.focus(); }
        ctx.onSettingsSearch('');
        applySettingsFilterInPlace(shadow, '', settingsGroup);
      });
    }
    for (const b of shadow.querySelectorAll('[data-s-group]')) {
      b.addEventListener('click', () => {
        const g = b.getAttribute('data-s-group');
        const searchInp = shadow.getElementById('pt-settings-search');
        if (searchInp && searchInp.value) searchInp.value = '';
        ctx.onSettingsSearch('');
        ctx.onSettingsGroup(g);
      });
    }
    for (const el of shadow.querySelectorAll('[data-set-bool]')) {
      el.addEventListener('click', async () => {
        const next = el.getAttribute('aria-checked') !== 'true';
        el.setAttribute('aria-checked', next ? 'true' : 'false');
        await rpc('updateSettings', { [el.getAttribute('data-set-bool')]: next });
        await onStateChange();
      });
    }
    for (const el of shadow.querySelectorAll('[data-set-val]')) {
      el.addEventListener('change', async () => {
        const key = el.getAttribute('data-set-val');
        const val = ['customFontWeight', 'notifyMinDurationSec'].includes(key) ? Number(el.value) : el.value;
        await rpc('updateSettings', { [key]: val });
        await onStateChange();
      });
    }
    for (const el of shadow.querySelectorAll('[data-set-text]')) {
      el.addEventListener('change', async () => {
        const key = el.getAttribute('data-set-text');
        const res = await rpc('updateSettings', { [key]: el.value }).catch(() => null);
        if (res?.settings && state) state.settings = res.settings;
      });
    }

    shadow.getElementById('pt-css-apply')?.addEventListener('click', async () => {
      await rpc('updateSettings', { customCss: shadow.getElementById('pt-css-editor')?.value || '' });
      await onStateChange();
    });
    shadow.getElementById('pt-save-new-theme')?.addEventListener('click', async () => {
      const rawId = shadow.getElementById('pt-new-theme-id')?.value?.trim() || '';
      const id = rawId.toLowerCase();
      const css = shadow.getElementById('pt-css-editor')?.value || '';
      if (!/^[a-z0-9][a-z0-9_-]{0,47}$/.test(id)) return;
      try {
        await rpc('saveCustomTheme', { id, name: rawId, css });
        await rpc('updateSettings', { activeThemeId: id });
        await onStateChange();
      } catch {}
    });
    shadow.getElementById('pt-reset-theme')?.addEventListener('click', async () => {
      const curTheme = (state?.themes || []).find(t => t.id === s.activeThemeId);
      if (curTheme && !curTheme.builtin) return;
      await rpc('resetBuiltinTheme', { id: s.activeThemeId || 'default' }).catch(() => {});
      await onStateChange();
    });

    shadow.getElementById('pt-export-cfg')?.addEventListener('click', async () => {
      const data = await rpc('exportSettings');
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
      const u = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = u;
      a.download = 'codex-powertools-settings.json';
      a.click();
      setTimeout(() => URL.revokeObjectURL(u), 2000);
    });
    shadow.getElementById('pt-reset-cfg')?.addEventListener('click', async () => {
      await rpc('resetSettings');
      await onStateChange();
    });

    shadow.getElementById('pt-proxy-detect')?.addEventListener('click', async () => {
      const res = await rpc('detectProxies').catch(err => ({ proxies: [], error: err?.message || String(err) }));
      if (res?.proxies?.length) {
        const first = res.proxies[0].url;
        await rpc('updateSettings', { proxyUrl: first }).catch(() => {});
        const text = L('msgProxyFound', { list: res.proxies.map(p => `${p.label}`).join(' / '), first });
        await onStateChange();
        const box = shadow.getElementById('pt-proxy-result');
        if (box) box.textContent = text;
      } else {
        const box = shadow.getElementById('pt-proxy-result');
        if (box) box.textContent = res?.error ? L('msgFail', { err: res.error }) : L('msgProxyNone');
      }
    });
    shadow.getElementById('pt-proxy-test')?.addEventListener('click', async () => {
      const url = shadow.getElementById('pt-proxy-url')?.value || s.proxyUrl;
      const res = await rpc('testProxy', { proxyUrl: url }).catch(err => ({ ok: false, error: err?.message || String(err) }));
      const box = shadow.getElementById('pt-proxy-result');
      if (box) box.textContent = res.ok ? L('msgProxyOk', { ms: res.latencyMs }) : L('msgFail', { err: res.error });
    });

    shadow.getElementById('pt-retry-compat')?.addEventListener('click', async () => {
      await rpc('retryCompat');
      await onStateChange();
    });
    shadow.getElementById('pt-toggle-agent')?.addEventListener('click', async () => {
      await rpc('toggleLaunchAgent');
      await onStateChange();
    });
    shadow.getElementById('pt-launcher-btn')?.addEventListener('click', async () => {
      await rpc(state?.macLauncher?.installed ? 'removeMacLauncher' : 'createMacLauncher');
      await onStateChange();
    });
    shadow.getElementById('pt-relaunch-btn')?.addEventListener('click', async () => {
      await rpc('relaunchWithCdp');
    });

    shadow.getElementById('pt-check-update')?.addEventListener('click', async () => {
      const res = await rpc('checkUpdate', {}, 30_000).catch(err => ({ ok: false, error: err?.message || String(err) }));
      const msg = shadow.getElementById('pt-update-msg');
      if (msg) msg.textContent = res.ok ? (res.updateAvailable ? L('msgUpdateAvail', { ver: res.latestVersion, mode: res.mode }) : L('msgUpdateLatest', { ver: res.currentVersion, mode: res.mode })) : L('msgFail', { err: res.error });
    });
    shadow.getElementById('pt-apply-update')?.addEventListener('click', async () => {
      const res = await rpc('applyUpdate', {}, 120_000).catch(err => ({ status: 'failed', error: err?.message || String(err) }));
      const msg = shadow.getElementById('pt-update-msg');
      if (msg) msg.textContent = `${L('msgStateStatus', { status: res.status })}${res.error ? ` (${res.error})` : ''}`;
    });

    const persistSyncInputs = async () => {
      const patch = {};
      const dirEl = shadow.getElementById('pt-sync-dir');
      const urlEl = shadow.getElementById('pt-wd-url');
      const userEl = shadow.getElementById('pt-wd-user');
      if (dirEl) patch.syncDir = dirEl.value;
      if (urlEl) patch.webdavUrl = urlEl.value;
      if (userEl) patch.webdavUsername = userEl.value;
      if (Object.keys(patch).length) {
        const up = await rpc('updateSettings', patch).catch(() => null);
        if (up?.settings && state) state.settings = up.settings;
      }
      return patch;
    };
    shadow.getElementById('pt-sync-now')?.addEventListener('click', async () => {
      const patch = await persistSyncInputs();
      const res = await rpc('syncUsageNow', { syncDir: patch.syncDir }).catch(err => ({ ok: false, error: err.message }));
      const text = res?.ok ? L('msgSyncOk', { n: res.deviceCount || 1 }) : L('msgFail', { err: res?.error || 'unknown' });
      ctx.onSyncSummary(res);
      setTimeout(() => {
        const msg = shadow.getElementById('pt-sync-msg');
        if (msg) msg.textContent = text;
      }, 0);
    });
    shadow.getElementById('pt-wd-test')?.addEventListener('click', async () => {
      const patch = await persistSyncInputs();
      const res = await rpc('webdavTest', { url: patch.webdavUrl, username: patch.webdavUsername, password: shadow.getElementById('pt-wd-pass')?.value || undefined }).catch(err => ({ ok: false, error: err.message }));
      const msg = shadow.getElementById('pt-sync-msg');
      if (msg) msg.textContent = res.ok ? L('msgWdOk', { status: res.status }) : L('msgFail', { err: res.error });
    });
    shadow.getElementById('pt-wd-push')?.addEventListener('click', async () => {
      await persistSyncInputs();
      const res = await rpc('webdavPush', { password: shadow.getElementById('pt-wd-pass')?.value || undefined }).catch(err => ({ ok: false, error: err.message }));
      const msg = shadow.getElementById('pt-sync-msg');
      if (msg) msg.textContent = res.ok ? L('msgWdPushed') : L('msgFail', { err: res.error });
    });
    shadow.getElementById('pt-wd-pull')?.addEventListener('click', async () => {
      await persistSyncInputs();
      const res = await rpc('webdavPull', { password: shadow.getElementById('pt-wd-pass')?.value || undefined }).catch(err => ({ ok: false, error: err.message }));
      const text = res.ok ? L('msgWdPulled') : L('msgFail', { err: res.error });
      if (res.ok) await onStateChange();
      const msg = shadow.getElementById('pt-sync-msg');
      if (msg) msg.textContent = text;
    });

    // Beta AI Providers
    shadow.getElementById('pt-add-prov')?.addEventListener('click', () => {
      const form = shadow.getElementById('pt-prov-form');
      if (form) form.style.display = form.style.display === 'none' ? 'flex' : 'none';
    });
    shadow.getElementById('pf-save')?.addEventListener('click', async () => {
      const name = shadow.getElementById('pf-name')?.value?.trim();
      const protocol = shadow.getElementById('pf-proto')?.value || 'openai';
      const baseUrl = shadow.getElementById('pf-url')?.value?.trim();
      const apiKey = shadow.getElementById('pf-key')?.value?.trim();
      const defaultModel = shadow.getElementById('pf-model')?.value?.trim();
      if (!name || !baseUrl) return;
      const list = [...(s.externalProviders || []), { id: `${protocol}-${Date.now()}`, name, protocol, baseUrl, apiKey, defaultModel }];
      await rpc('updateSettings', { externalProviders: list, betaAiProviderId: list[0].id });
      await onStateChange();
    });
    for (const b of shadow.querySelectorAll('[data-test-prov]')) {
      b.addEventListener('click', async () => {
        const prov = (s.externalProviders || [])[Number(b.getAttribute('data-test-prov'))];
        if (!prov) return;
        const res = await rpc('testAiProvider', prov).catch(err => ({ ok: false, error: err?.message || String(err) }));
        const msg = shadow.getElementById('pt-prov-msg');
        if (msg) msg.textContent = res.ok ? L('msgProvOk', { n: res.modelCount }) : L('msgFail', { err: res.error });
      });
    }
    for (const b of shadow.querySelectorAll('[data-del-prov]')) {
      b.addEventListener('click', async () => {
        const idx = Number(b.getAttribute('data-del-prov'));
        const list = (s.externalProviders || []).filter((_, i) => i !== idx);
        await rpc('updateSettings', { externalProviders: list });
        await onStateChange();
      });
    }
  };
})();
