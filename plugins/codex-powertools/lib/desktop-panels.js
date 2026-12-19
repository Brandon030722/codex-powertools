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

  const esc = s => String(s ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');

  function fmtTokens(n, unit = 'compact', lang = 'zh-CN') {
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

      /* agy-powertools horizontal Settings Navigation + Clean Rows */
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

    const groups = [
      { id: 'general', label: '常规与外观' },
      { id: 'motion', label: '动效与侧栏' },
      { id: 'telemetry', label: '统计与增强' },
      { id: 'network', label: '网络与代理' },
      { id: 'system', label: '系统与更新' },
      { id: 'beta', label: '高级功能' }
    ];

    const row = (id, title, desc, controlHtml) => {
      const hay = `${title} ${desc}`.toLowerCase();
      return `<div class="pt-s-row" data-s-row="${id}" data-s-hay="${esc(hay)}" data-hidden="false">
        <div class="pt-s-info"><div class="pt-s-title">${title}</div><div class="pt-s-desc">${desc}</div></div>
        <div style="flex:none;display:flex;align-items:center;gap:8px;">${controlHtml}</div>
      </div>`;
    };
    const chk = (key, checked) => `<button type="button" role="switch" class="pt-switch" aria-checked="${checked ? 'true' : 'false'}" data-set-bool="${key}"><span class="pt-switch-thumb"></span></button>`;
    const sel = (key, opts, cur) => `<select class="pt-field" data-set-val="${key}">${opts.map(([v, l]) => `<option value="${esc(v)}" ${String(cur) === String(v) ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select>`;

    const sections = {
      general: `
        <div class="pt-card">
          <div class="pt-card-head">常规与外观</div>
          ${row('enabled', '启用 Codex Powertools', '总开关，关闭后暂停桌面增强并保留设置', chk('enabled', s.enabled !== false))}
          ${row('lang', '界面语言', '支持简体中文、繁體中文与 English', sel('language', [['zh-CN', '简体中文'], ['zh-TW', '繁體中文'], ['en', 'English']], s.language))}
          ${row('theme', '深浅外观', '面板与浮窗明暗主题', sel('theme', [['auto', '跟随客户端'], ['light', '浅色'], ['dark', '深色']], s.theme))}
          ${row('font', '本地字体与字重', '留空则跟随 Codex 原生字体', `<input class="pt-inp" style="width:146px;" data-set-text="customFont" value="${esc(s.customFont || '')}" placeholder="如 Inter, PingFang SC"/>${sel('customFontWeight', [[0,'默认'],[300,'300'],[400,'400'],[500,'500'],[600,'600'],[700,'700']], s.customFontWeight)}`)}
          ${row('compact', '紧凑排版', '收紧对话消息间距与行高', chk('compactLayout', s.compactLayout))}
          ${row('bubble', '用户消息气泡着色', '为用户消息添加柔和底色与边框', `${sel('userBubblePreset', [['accent','强调色'],['slate','灰蓝'],['ocean','海洋'],['sage','鼠尾草'],['sand','暖沙'],['plum','梅紫'],['custom','自定义']], s.userBubblePreset)}${chk('userBubbleTint', s.userBubbleTint)}`)}
        </div>
        <div class="pt-card">
          <div class="pt-card-head"><span>多主题自定义 CSS 管理器</span>
            <div style="display:flex;gap:8px;align-items:center;">
              ${sel('activeThemeId', (state?.themes || []).map(t => [t.id, t.name]), s.activeThemeId)}
              <span class="pt-muted" style="display:inline-flex;align-items:center;gap:6px;">${chk('customCssEnabled', s.customCssEnabled)} 附加自定义 CSS</span>
            </div>
          </div>
          ${row('css-editor-block', '自定义样式表', '实时注入 Codex Desktop 原生窗口，支持 CSS 变量与主题选择器', '<span class="pt-tag">Live CSS</span>')}
          <textarea class="pt-ta" id="pt-css-editor" style="margin-top:8px;" placeholder="/* 自定义 CSS 变量或选择器 */">${esc(s.customCss || '')}</textarea>
          <div style="display:flex;gap:8px;margin-top:10px;flex-wrap:wrap;">
            <button class="pt-btn primary" id="pt-css-apply">保存并应用 CSS</button>
            <input class="pt-inp" style="max-width:170px;" id="pt-new-theme-id" placeholder="新主题 ID (如 my-dark)"/>
            <button class="pt-btn" id="pt-save-new-theme">另存为独立主题</button>
            <button class="pt-btn" id="pt-reset-theme">还原当前预设</button>
          </div>
        </div>
      `,
      motion: `
        <div class="pt-card">
          <div class="pt-card-head">动效与侧栏</div>
          ${row('beam', '工作时输入框流光', 'Agent 执行任务时沿输入框外框显示流光', `${sel('workingBeamPalette', [['gemini','Gemini'],['aurora','极光'],['colorful','流彩'],['neon','霓虹'],['accent','主题色'],['quota','额度色']], s.workingBeamPalette)}${chk('workingComposerBeam', s.workingComposerBeam)}`)}
          ${row('halo', '输入框额度光环', '沿输入框外框显示周限额进度光环', `${sel('composerQuotaHaloTone', [['semantic','语义彩色'],['monochrome','静谧单色']], s.composerQuotaHaloTone)}${chk('composerQuotaHalo', s.composerQuotaHalo)}`)}
          ${row('sglow', '侧栏运行中会话流光', '在侧栏运行中的会话行高亮脉动', `${sel('sidebarBeamStyle', [['sweep','底部扫光'],['pulse-inner','内发光脉冲'],['pulse-outside','外光晕脉冲']], s.sidebarBeamStyle)}${chk('sidebarRunningGlow', s.sidebarRunningGlow)}`)}
          ${row('smon', '侧栏进行中监控分组', '侧栏顶部显示运行中会话与工具实时状态（空闲自动隐藏）', chk('sidebarMonitorGroup', s.sidebarMonitorGroup !== false))}
          ${row('sdate', '侧栏显示创建日期 (MM-DD)', '在侧栏会话前附加轻量创建日期，不修改原标题', chk('sidebarDatePrefix', s.sidebarDatePrefix))}
          ${row('unread', '窗口标题未读提醒', '后台对话完成时在窗口标题前显示 (N)', chk('hooksUnreadBadge', s.hooksUnreadBadge !== false))}
          ${row('rov', '右上角任务概览抽屉', '在顶部栏右侧提供可折叠的任务进度、状态球与 Subagent 面板', chk('rightOverviewPanel', s.rightOverviewPanel !== false))}
          ${row('outline', '长对话大纲导轨', '在长对话右侧边缘显示轻量用户提问刻度条，悬浮预览并点击定位', chk('conversationOutline', s.conversationOutline !== false))}
          ${row('zen', '禅意专注模式 (⌘⇧Z)', '隐藏左侧边栏，专注当前对话或全屏数据视图', chk('zenMode', Boolean(s.zenMode)))}
          ${row('sound', '后台完成提示音', '线程生成结束时合成轻柔提示音（支持猫咪呼噜 / 风铃 / 复古）', `${sel('soundPreset', [['chime','风铃'],['cat-purr','猫猫呼噜'],['retro','复古 8-bit'],['subtle','轻声']], s.soundPreset)}${chk('soundAlerts', s.soundAlerts !== false)}<button type="button" class="pt-btn" id="pt-sound-preview">试听</button>`)}
          ${row('notify', 'macOS 原生桌面通知', '长任务后台完成时推送系统通知中心（默认关闭，免打扰）', `${sel('notifyMinDurationSec', [[0,'立即'],[10,'≥10s'],[15,'≥15s'],[30,'≥30s'],[60,'≥60s']], s.notifyMinDurationSec ?? 15)}${chk('desktopNotifications', Boolean(s.desktopNotifications))}<button type="button" class="pt-btn" id="pt-notify-test">测试通知</button>`)}
        </div>
      `,
      telemetry: `
        <div class="pt-card">
          <div class="pt-card-head">统计与增强</div>
          ${row('cur', '显示币种 (16 种实时汇率)', '用于估算参考费用与缓存节省', sel('currency', Object.keys(CURRENCY_META).map(c => [c, `${c} (${CURRENCY_META[c].symbol})`]), s.currency))}
          ${row('unit', 'Token 计数单位', '支持 K/M/B 或中文 万/亿', sel('tokenUnit', [['compact', 'K / M / B'], ['zh', '万 / 亿']], s.tokenUnit))}
          ${row('comp', '输入框遥测栏', '在输入框底栏嵌入上下文圆环、速率与缓存', chk('composerTelemetry', s.composerTelemetry !== false))}
          ${row('tone', '指示器色调', '选择语义彩色或静谧单色', sel('composerIndicatorTone', [['semantic', '语义彩色'], ['muted', '静谧单色']], s.composerIndicatorTone))}
          ${row('qmode', '输入框额度指示模式', '选择 5h / 周限额 / 双环展示方式', sel('composerQuotaMode', [['dual', '5h + 周限额双环'], ['weekly', '仅周限额'], ['5h', '仅 5h 窗口'], ['auto', '自动']], s.composerQuotaMode))}
          ${row('git', '输入框 Git 分支胶囊', '显示当前分支并点击切换本地分支（识别 Worktree 占用）', chk('composerGitPill', s.composerGitPill !== false))}
          ${row('cfg-io', '配置迁移与重置', '导出/导入非敏感配置 JSON 或恢复默认', `<button class="pt-btn" id="pt-export-cfg">导出配置</button><button class="pt-btn danger" id="pt-reset-cfg">恢复默认</button>`)}
        </div>
      `,
      network: `
        <div class="pt-card">
          <div class="pt-card-head">独立代理设置（免 TUN）</div>
          ${row('px-en', '启用独立代理', '由直启图标或重启器将代理注入 Codex 启动环境', chk('proxyEnabled', s.proxyEnabled))}
          ${row('px-url', '代理地址', '支持 http:// / https:// / socks5h://', `<input class="pt-inp" style="width:210px;" id="pt-proxy-url" data-set-text="proxyUrl" value="${esc(s.proxyUrl || '')}" placeholder="http://127.0.0.1:7890"/><button class="pt-btn" id="pt-proxy-detect">自动探测</button><button class="pt-btn" id="pt-proxy-test">连通测速</button>`)}
          ${row('px-by', '绕过列表 (NO_PROXY)', '逗号分隔直连地址', `<input class="pt-inp" style="width:230px;" data-set-text="proxyBypass" value="${esc(s.proxyBypass || '127.0.0.1,localhost,::1')}"/>`)}
          ${row('px-h1', '强制 HTTP/1.1', '兼容部分仅支持 HTTP/1.1 的代理', chk('proxyForceHttp1', s.proxyForceHttp1))}
          <div id="pt-proxy-result" class="pt-muted" style="margin-top:8px;"></div>
        </div>
      `,
      system: `
        <div class="pt-card">
          <div class="pt-card-head">系统、兼容性与生命周期</div>
          ${row('ver', '客户端版本 & 兼容状态', `Desktop v${esc(state?.clientVersions?.desktopVersion || '--')} (Build ${esc(state?.clientVersions?.desktopBuild || '--')}) · CLI ${esc(state?.clientVersions?.cliVersion || '--')}${state?.compat?.circuitOpen ? ` · 熔断: ${esc(state.compat.compatibilityError)}` : ' · 挂载正常'}`, `<button class="pt-btn" id="pt-retry-compat">重新检测挂载</button>`)}
          ${row('agent', 'macOS 开机/登录自启守护 (LaunchAgent)', `状态: ${state?.launchAgent?.installed ? '已启用' : '未启用'} (${esc(state?.launchAgent?.label || '')})`, `<button class="pt-btn" id="pt-toggle-agent">${state?.launchAgent?.installed ? '关闭自启' : '启用自启'}</button>`)}
          ${row('relaunch', '冷启动自动带调试端口重启 (macOS)', '检测到无 CDP 启动且空闲时自动重启一次（含 10 分钟防循环保护）', chk('macAutoRelaunch', s.macAutoRelaunch))}
          ${row('launcher', 'macOS 直启图标', esc(state?.macLauncher?.appPath || '~/Applications/Codex (Powertools).app'), `<button class="pt-btn" id="pt-launcher-btn">${state?.macLauncher?.installed ? '删除直启图标' : '生成直启图标'}</button><button class="pt-btn primary" id="pt-relaunch-btn">立即带参重启 Codex</button>`)}
        </div>
        <div class="pt-card">
          <div class="pt-card-head">更新渠道与版本同步</div>
          ${row('up-ch', '更新渠道', 'Stable 稳健 / Beta 尝鲜（切回稳定版不强制降级）', sel('updateChannel', [['stable', '稳定版 (Stable)'], ['beta', '测试版 (Beta)']], s.updateChannel))}
          ${row('up-auto', '后台自动检查更新', '定期静默检查新版本与本地源码变更', chk('autoCheckUpdates', s.autoCheckUpdates !== false))}
          ${row('up-act', '检查与同步', `当前插件 v${esc(state?.version || '0.4.0')} · 状态: ${esc(state?.updateStatus?.status || 'idle')}`, `<button class="pt-btn" id="pt-check-update">检查更新</button><button class="pt-btn primary" id="pt-apply-update">同步/立即更新</button>`)}
          <div id="pt-update-msg" class="pt-muted" style="margin-top:6px;"></div>
        </div>
        <div class="pt-card">
          <div class="pt-card-head">多设备用量汇总 & WebDAV 非敏感配置同步</div>
          ${row('sync-dir', '多设备共享目录汇总', '仅同步脱敏每日用量统计（不同步聊天正文）', `<input class="pt-inp" style="width:190px;" id="pt-sync-dir" data-set-text="syncDir" value="${esc(s.syncDir || '')}" placeholder="iCloud / 共享目录路径"/><button class="pt-btn" id="pt-sync-now">立即汇总</button>`)}
          ${row('wd-url', 'WebDAV 地址与账号', '同步设置与自定义主题（自动剥离 API 密钥）', `<input class="pt-inp" style="width:165px;" id="pt-wd-url" data-set-text="webdavUrl" value="${esc(s.webdavUrl || '')}" placeholder="https://dav.example.com/dav"/><input class="pt-inp" style="width:100px;" id="pt-wd-user" data-set-text="webdavUsername" value="${esc(s.webdavUsername || '')}" placeholder="用户名"/><input class="pt-inp" style="width:100px;" type="password" id="pt-wd-pass" placeholder="${state?.webdavHasPassword ? '已保存密码' : '密码'}"/>`)}
          <div style="display:flex;gap:8px;margin-top:10px;flex-wrap:wrap;">
            <button class="pt-btn" id="pt-wd-test">测试连接</button>
            <button class="pt-btn" id="pt-wd-push">上传配置快照</button>
            <button class="pt-btn" id="pt-wd-pull">拉取并合并</button>
            <span id="pt-sync-msg" class="pt-muted" style="align-self:center;"></span>
          </div>
        </div>
      `,
      beta: `
        <div class="pt-card">
          <div class="pt-card-head">高级 AI 辅助与外部子智能体（Beta，默认关闭）</div>
          ${row('b-tr', '思维摘要翻译', '在推理摘要下方显示翻译（支持免费引擎或自定义 AI）', `${sel('betaTranslateEngine', [['free', '免费引擎'], ['ai', '自定义 AI']], s.betaTranslateEngine)}${sel('betaTranslateMode', [['bilingual', '双语对照'], ['replace', '仅译文']], s.betaTranslateMode)}${chk('betaThinkingTranslate', s.betaThinkingTranslate)}`)}
          ${row('b-pe', '输入框提示词增强', `快捷键 (${esc(s.betaPromptEnhanceHotkey || 'Alt+Shift+E')}) 原位改写草稿并支持一键还原`, `<input class="pt-inp" style="width:116px;" data-set-text="betaPromptEnhanceHotkey" value="${esc(s.betaPromptEnhanceHotkey || 'Alt+Shift+E')}"/>${chk('betaPromptEnhance', s.betaPromptEnhance)}`)}
          ${row('b-ext', '外部子智能体 MCP (Opt-in)', '允许 Codex 委派任务给本机 Claude Code CLI、agy CLI 或自定义模型', chk('externalWorkerEnabled', s.externalWorkerEnabled))}
        </div>
        <div class="pt-card">
          <div class="pt-card-head"><span>四协议自定义 AI 供应商（OpenAI / Responses / Anthropic / Gemini）</span><button class="pt-btn" id="pt-add-prov">+ 添加供应商</button></div>
          <div id="pt-providers-list">
            ${(s.externalProviders || []).length ? (s.externalProviders || []).map((p, idx) => `
              <div class="pt-s-row" data-s-row="prov-${idx}" data-s-hay="${esc(`${p.name} ${p.protocol} ${p.baseUrl}`).toLowerCase()}">
                <div class="pt-s-info">
                  <div class="pt-s-title">${esc(p.name)} <span class="pt-tag pri">${esc(p.protocol)}</span></div>
                  <div class="pt-s-desc">${esc(p.baseUrl)} · 模型: ${esc(p.defaultModel || '--')}</div>
                </div>
                <div style="display:flex;gap:6px;">
                  <button class="pt-btn" data-test-prov="${idx}">测试</button>
                  <button class="pt-btn danger" data-del-prov="${idx}">删除</button>
                </div>
              </div>
            `).join('') : '<div class="pt-muted" style="padding:6px 0;">尚未添加自定义供应商。</div>'}
          </div>
          <div id="pt-prov-form" style="display:none;margin-top:10px;padding-top:10px;border-top:1px solid var(--border);gap:8px;flex-wrap:wrap;">
            <input class="pt-inp" id="pf-name" placeholder="名称 (如 DeepSeek)" style="max-width:140px;"/>
            <select class="pt-field" id="pf-proto"><option value="openai">OpenAI Chat</option><option value="openai-responses">OpenAI Responses</option><option value="anthropic">Anthropic</option><option value="gemini">Gemini</option></select>
            <input class="pt-inp" id="pf-url" placeholder="Base URL (如 https://api.openai.com/v1)"/>
            <input class="pt-inp" id="pf-key" type="password" placeholder="API Key"/>
            <input class="pt-inp" id="pf-model" placeholder="默认模型" style="max-width:150px;"/>
            <button class="pt-btn primary" id="pf-save">保存供应商</button>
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
          <input id="pt-settings-search" value="${esc(settingsSearch || '')}" placeholder="搜索设置项（代理、字体、流光）…"/>
          <button type="button" class="pt-search-clr ${settingsSearch ? 'vis' : ''}" id="pt-settings-search-clr" title="清空">×</button>
        </div>
      </div>
      <div class="pt-s-stack" id="pt-settings-sections">
        ${groups.map(g => `<div class="pt-s-group-pane" data-s-pane="${g.id}" data-hidden="${settingsGroup === g.id ? 'false' : 'true'}"><div class="pt-s-stack">${sections[g.id]}</div></div>`).join('')}
        <div id="pt-settings-empty" class="pt-card pt-muted" style="display:none;text-align:center;padding:28px;">未找到匹配的设置项</div>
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

  function renderXraySvg(xray) {
    const pts = xray?.points || [];
    if (!pts.length) return '<div class="pt-muted">暂无上下文序列样本</div>';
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
      `<text x="${PL}" y="${H - 7}" text-anchor="start" font-size="10" fill="var(--muted)">第 1 次请求</text>`,
      `<text x="${PL + plotW / 2}" y="${H - 7}" text-anchor="middle" font-size="10" fill="var(--muted)">第 ${Math.ceil(pts.length / 2)} 次</text>`,
      `<text x="${W - PR}" y="${H - 7}" text-anchor="end" font-size="10" fill="var(--muted)">第 ${pts.length} 次</text>`
    ].join('') : '';

    const markers = coords.map(c => {
      const items = [];
      if (c.p.compacted) {
        items.push(`<line x1="${c.x.toFixed(1)}" y1="${PT}" x2="${c.x.toFixed(1)}" y2="${H - PB}" stroke="var(--warn)" stroke-width="1.6" stroke-dasharray="4 3"><title>${esc(c.p.eventNote || '触发记忆压缩')}</title></line>`);
      }
      if (c.p.cacheDrop) {
        items.push(`<circle cx="${c.x.toFixed(1)}" cy="${c.y.toFixed(1)}" r="4" fill="var(--err)" stroke="var(--card)" stroke-width="1.2"><title>${esc(c.p.eventNote || `第 ${c.p.idx} 次请求缓存重算 (${c.p.cacheHitPercent ?? '--'}%)`)}</title></circle>`);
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
    const lang = s.language || 'zh-CN';
    const q = overview?.quota || state?.quota;
    const sum = overview?.summary;

    const tabs = [
      ['overview', '概览'],
      ['insights', '洞察'],
      ['requests', '请求'],
      ['sessions', '会话'],
      ['quota', '额度'],
      ['prompts', '弹药库'],
      ['diagnostics', '诊断'],
      ['settings', '设置']
    ];

    let bodyHtml = '';

    if (activeTab === 'overview' && sum) {
      const pace = q?.sevenDayPace;
      const maxDayTok = Math.max(1, ...(overview.heatmap || []).map(d => d.tokens));
      const tpsVals = (overview.speedSeries || []).map(p => p.tps || 0);
      const hitVals = (overview.speedSeries || []).map(p => p.cacheHitPercent || 0);
      const activeChips = [];
      if (filterModel && filterModel !== 'all') {
        activeChips.push(`<span class="pt-chip">模型: ${esc(filterModel)} <button data-clear-model="1">×</button></span>`);
      }

      bodyHtml = `
        <div class="pt-toolbar">
          <select class="pt-field" id="pt-range">
            ${[['weeklyQuota','本轮周限额'],['today','今天'],['24h','近 24 小时'],['yesterday','昨天'],['7d','近 7 天'],['30d','近 30 天'],['all','全部']].map(([v, l]) => `<option value="${v}" ${overview.window?.range === v ? 'selected' : ''}>${l}</option>`).join('')}
          </select>
          <select class="pt-field" id="pt-source">
            <option value="all">全部来源</option>
            ${(overview.filters?.sources || []).map(v => `<option value="${esc(v)}" ${ctx.filterSource === v ? 'selected' : ''}>${esc(v)}</option>`).join('')}
          </select>
          <select class="pt-field" id="pt-project">
            <option value="all">全部项目</option>
            ${(overview.filters?.projects || []).map(v => `<option value="${esc(v)}" ${ctx.filterProject === v ? 'selected' : ''}>${esc(v)}</option>`).join('')}
          </select>
          <select class="pt-field" id="pt-currency">
            ${Object.keys(CURRENCY_META).map(c => `<option value="${c}" ${s.currency === c ? 'selected' : ''}>${c} (${CURRENCY_META[c].symbol})</option>`).join('')}
          </select>
          <button class="pt-btn" id="pt-ov-live-quota">${ICONS.refresh}<span>实时校验额度</span></button>
          ${activeChips.join('')}
        </div>

        <div class="pt-metrics">
          <div class="pt-card pt-metric">
            <div class="pt-metric-label"><span class="pt-muted">请求与会话</span><span class="pt-metric-icon">${ICONS.activity}</span></div>
            <div class="pt-value">${sum.requestCount.toLocaleString('en-US')}</div>
            <div class="pt-muted">${sum.sessionCount} 个活跃会话 · 平均首字 ${sum.avgTtftMs ?? '--'} ms</div>
            <svg class="pt-spark" viewBox="0 0 220 34" preserveAspectRatio="none"><path d="${sparkPath(tpsVals)}" fill="none" stroke="currentColor" stroke-width="2"/></svg>
          </div>
          <div class="pt-card pt-metric">
            <div class="pt-metric-label"><span class="pt-muted">总 Token · 缓存命中 ${sum.cacheHitPercent ?? '--'}%</span><span class="pt-metric-icon" style="color:var(--success);background:color-mix(in srgb,var(--success) 13%,var(--card));">${ICONS.layers}</span></div>
            <div class="pt-value">${fmtTokens(sum.totalTokens, unit, lang)}</div>
            <div class="pt-muted">新输入 ${fmtTokens(sum.newInputTokens, unit, lang)} · 缓存 ${fmtTokens(sum.cacheReadTokens, unit, lang)} · 输出 ${fmtTokens(sum.outputTokens, unit, lang)}</div>
            <svg class="pt-spark" style="color:var(--success);" viewBox="0 0 220 34" preserveAspectRatio="none"><path d="${sparkPath(hitVals)}" fill="none" stroke="currentColor" stroke-width="2"/></svg>
          </div>
          <div class="pt-card pt-metric">
            <div class="pt-metric-label"><span class="pt-muted">参考费用 · 平均速率 ${sum.avgTps ?? '--'} tok/s</span><span class="pt-metric-icon">${ICONS.coins}</span></div>
            <div class="pt-value">${fmtMoney(sum.costUsd, state)}</div>
            <div class="pt-muted">缓存节省 ${fmtMoney(sum.cacheSavingsUsd, state)} · 异常: 掉缓存 ${sum.anomalies?.cacheDrop || 0}</div>
          </div>
        </div>

        <div class="pt-grid2">
          <div class="pt-card">
            <div class="pt-card-head"><span>5 小时与周限额 (${esc(q?.planType || '--')})</span><span class="pt-muted">Reset Credits: ${q?.resetCreditsAvailable ?? 0}</span></div>
            ${q?.fiveHour ? `<div style="display:flex;justify-content:space-between;font-size:12.5px;"><span>5 小时窗口</span><strong>剩余 ${q.fiveHour.remainingPercent}% · 重置 ${fmtCountdown(q.fiveHour.resetsAt)}</strong></div><div class="pt-track"><div class="pt-fill" style="width:${q.fiveHour.usedPercent}%"></div></div>` : '<div class="pt-muted">5 小时窗口暂无样本</div>'}
            ${q?.weekly ? `<div style="display:flex;justify-content:space-between;font-size:12.5px;margin-top:10px;"><span>7 天周限额</span><strong>剩余 ${q.weekly.remainingPercent}% · 重置 ${fmtCountdown(q.weekly.resetsAt)}</strong></div><div class="pt-track"><div class="pt-fill" style="width:${q.weekly.usedPercent}%"></div>${pace ? `<div class="pt-pace" style="left:${pace.elapsedPercent}%" title="7天匀速参考线 ${pace.elapsedPercent}%"></div>` : ''}</div>` : ''}
            ${pace ? `<div class="pt-muted" style="margin-top:8px;">7 天时间进度 <strong>${pace.elapsedPercent}%</strong> vs 已用 <strong>${pace.usedPercent}%</strong>（${pace.paceDelta >= 0 ? '+' : ''}${pace.paceDelta}% · ${pace.paceStatus}）</div>` : ''}
          </div>
          <div class="pt-card">
            <div class="pt-card-head"><span>90 天活跃热力图</span><span class="pt-muted">活跃 ${(overview.heatmap || []).filter(d => d.requests > 0).length} 天</span></div>
            <div class="pt-heat">${(overview.heatmap || []).map(d => {
              const ratio = d.tokens / maxDayTok;
              const op = d.tokens === 0 ? 0.06 : Math.max(0.22, Math.min(0.96, ratio));
              return `<div class="pt-heat-cell" style="background:rgba(91,91,214,${op.toFixed(2)})" title="${d.day}: ${fmtTokens(d.tokens, unit, lang)} (${d.requests} reqs)"></div>`;
            }).join('')}</div>
          </div>
        </div>

        <div class="pt-grid2">
          <div class="pt-card">
            <div class="pt-card-head"><span>模型分布（点击行联动筛选）</span></div>
            <div class="pt-table-wrap">
              <table><thead><tr><th>模型</th><th class="num">请求</th><th class="num">Token</th><th class="num">命中</th><th class="num">费用</th></tr></thead>
              <tbody>${(overview.models || []).map(m => `<tr class="pt-row-click" data-pick-model="${esc(m.name)}" data-sel="${filterModel === m.name}">
                <td>${esc(m.name)}</td><td class="num">${m.requests}</td><td class="num">${fmtTokens(m.totalTokens, unit, lang)}</td>
                <td class="num">${m.cacheHitPercent ?? '--'}%</td><td class="num">${fmtMoney(m.costUsd, state)}</td>
              </tr>`).join('')}</tbody></table>
            </div>
          </div>
          <div class="pt-card">
            <div class="pt-card-head"><span>项目与来源分布</span></div>
            <div class="pt-table-wrap">
              <table><thead><tr><th>名称</th><th class="num">请求</th><th class="num">Token</th><th class="num">命中</th><th class="num">费用</th></tr></thead>
              <tbody>${[...(overview.projects || []), ...(overview.sources || [])].slice(0, 12).map(p => `<tr>
                <td>${esc(p.name)}</td><td class="num">${p.requests}</td><td class="num">${fmtTokens(p.totalTokens, unit, lang)}</td>
                <td class="num">${p.cacheHitPercent ?? '--'}%</td><td class="num">${fmtMoney(p.costUsd, state)}</td>
              </tr>`).join('')}</tbody></table>
            </div>
          </div>
        </div>
        ${syncSummary?.ok ? `<div class="pt-card"><div class="pt-card-head">多设备用量汇总 (${syncSummary.combined.devices} 台设备)</div><div class="pt-muted">总请求 ${syncSummary.combined.requests} · 总 Token ${fmtTokens(syncSummary.combined.totalTokens, unit, lang)} · 参考总费 ${fmtMoney(syncSummary.combined.costUsd, state)}</div></div>` : ''}
      `;
    } else if (activeTab === 'requests' && overview) {
      const list = overview.recentRequests || [];
      bodyHtml = `
        <div class="pt-toolbar">
          <select class="pt-field" id="pt-req-anom">
            ${[['all','全部请求'],['cacheDrop','短间隔掉缓存'],['compacted','触发上下文压缩'],['modelChanged','模型切换']].map(([v, l]) => `<option value="${v}" ${ctx.filterAnomaly === v ? 'selected' : ''}>${l}</option>`).join('')}
          </select>
          <span class="pt-muted">显示最近 ${list.length} 条请求</span>
        </div>
        <div class="pt-card">
          <div class="pt-table-wrap">
            <table><thead><tr><th>时间</th><th>模型</th><th>来源</th><th class="num">新输入</th><th class="num">缓存</th><th class="num">输出</th><th class="num">命中</th><th class="num">TTFT / TPS</th><th class="num">费用</th><th>状态</th></tr></thead>
            <tbody>${list.slice(0, 120).map(r => `<tr class="${r.cacheDrop ? 'pt-drop-row' : ''}">
              <td>${r.timestampMs ? new Date(r.timestampMs).toLocaleString() : '--'}</td>
              <td>${esc(r.model)}</td><td><span class="pt-tag">${esc(r.sourceKind)}</span></td>
              <td class="num">${fmtTokens(r.newInputTokens, unit, lang)}</td>
              <td class="num">${fmtTokens(r.cacheReadTokens, unit, lang)}</td>
              <td class="num">${fmtTokens(r.outputTokens, unit, lang)}</td>
              <td class="num">${r.cacheHitPercent ?? '--'}%</td>
              <td class="num">${r.ttftMs ?? '--'}ms / ${r.tps ?? '--'}</td>
              <td class="num">${r.costUsd != null ? fmtMoney(r.costUsd, state) : '--'}</td>
              <td>${[r.cacheDrop ? '<span class="pt-tag err">掉缓存</span>' : '', r.compacted ? '<span class="pt-tag pri">压缩</span>' : '', r.modelChanged ? '<span class="pt-tag warn">换模</span>' : ''].filter(Boolean).join(' ') || '-'}</td>
            </tr>`).join('')}</tbody></table>
          </div>
        </div>
      `;
    } else if (activeTab === 'sessions') {
      const sourceLabels = { desktop: '桌面端', cli: '终端 CLI', vscode: 'IDE', subagent: '子智能体' };
      const flagLabels = {
        compacted: { text: '触发记忆压缩', cls: 'pri', tip: '上下文达到高位后自动折叠历史，可能重新建立缓存前缀' },
        cacheDrop: { text: '缓存重算', cls: 'err', tip: '当前轮存在缓存前缀失效或重算' },
        slowTurn: { text: '深度长耗时', cls: 'warn', tip: '包含多步工具调用或长时间等待，单轮超 25 秒' },
        modelChanged: { text: '切换模型', cls: 'warn', tip: '会话中途切换了推理模型' },
        incompleteTools: { text: '含中断工具', cls: 'err', tip: '部分工具调用未完整回传结束态' }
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
            <strong style="font-size:15px;">从左侧选择任意历史对话</strong>
            <div class="pt-muted" style="max-width:440px;">默认已为您隐藏底层子智能体碎片、优先显示您的主对话。点击任意会话后，可清晰回放每轮对话过程、透视记忆占空比与子智能体协同关系。</div>
          </div>
        `;
      } else {
        let subBody = '';
        if (sessionSubTab === 'context') {
          const xrayNotes = (xray?.points || []).filter(p => p.eventNote).slice(0, 6);
          subBody = `
            <div class="pt-card" style="box-shadow:none;background:color-mix(in srgb,var(--sec) 26%,var(--card));">
              <div class="pt-card-head">
                <span>记忆占用走势图</span>
                <div style="display:flex;gap:12px;flex-wrap:wrap;font-size:11.5px;">
                  <span class="pt-muted" style="display:inline-flex;align-items:center;gap:4px;"><i style="width:10px;height:3px;background:var(--primary);display:inline-block;border-radius:2px;"></i>记忆占用 %</span>
                  <span class="pt-muted" style="display:inline-flex;align-items:center;gap:4px;"><i style="width:10px;border-top:2px dashed var(--warn);display:inline-block;"></i>记忆压缩</span>
                  <span class="pt-muted" style="display:inline-flex;align-items:center;gap:4px;"><i style="width:7px;height:7px;border-radius:50%;background:var(--err);display:inline-block;"></i>缓存重算</span>
                </div>
              </div>
              <div class="pt-muted" style="margin:-4px 0 8px;">${esc(xray?.summary?.headline || '展示每次请求时上下文记忆的攀升与自动压缩节点。')}</div>
              ${renderXraySvg(xray)}
              ${xrayNotes.length ? `<div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:8px;">${xrayNotes.map(n => `<span class="pt-tag ${n.compacted ? 'pri' : 'err'}">#${n.idx} · ${esc(n.eventNote)}</span>`).join('')}</div>` : ''}
            </div>
            ${anatomy?.segments?.length ? `
              <div class="pt-card" style="box-shadow:none;background:color-mix(in srgb,var(--sec) 26%,var(--card));">
                <div class="pt-card-head">
                  <span>记忆空间被谁吃掉了？</span>
                  <span class="pt-muted">估算共 ${fmtTokens(anatomy.totalEstimatedTokens, unit, lang)} Tokens</span>
                </div>
                <div class="pt-muted" style="margin:-4px 0 8px;">${esc(anatomy.summary || '')}</div>
                <div class="pt-dna-bar">${anatomy.segments.filter(seg => seg.sharePercent > 0).map(seg => `<span class="pt-dna-seg" style="width:${seg.sharePercent}%;background:${seg.color};" title="${esc(seg.label)}: ${fmtTokens(seg.estTokens, unit, lang)} (${seg.sharePercent}%)"></span>`).join('')}</div>
                <div style="display:flex;gap:12px;flex-wrap:wrap;margin-top:8px;font-size:11.5px;">
                  ${anatomy.segments.filter(seg => seg.sharePercent > 0 || seg.key === 'tools' || seg.key === 'user').map(seg => `<span class="pt-muted" style="display:inline-flex;align-items:center;gap:4px;"><i style="width:7px;height:7px;border-radius:50%;background:${seg.color};display:inline-block;"></i>${esc(seg.label)} ${seg.sharePercent}%</span>`).join('')}
                </div>
                ${(anatomy.toolBreakdown || []).length ? `
                  <div style="margin-top:12px;padding-top:10px;border-top:1px solid var(--border);">
                    <div class="pt-muted" style="font-weight:600;margin-bottom:6px;">按工具类别消耗拆解</div>
                    ${anatomy.toolBreakdown.slice(0, 5).map(tb => `
                      <div class="pt-bar-row" style="grid-template-columns: 165px minmax(0,1fr) 92px;">
                        <span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${esc(tb.label)}</span>
                        <div class="pt-bar-track"><div class="pt-bar-fill" style="width:${Math.max(4, Math.round(tb.sharePercent))}%;background:#10b981;"></div></div>
                        <span class="pt-muted" style="text-align:right;white-space:nowrap;">${tb.count} 次 · ${tb.sharePercent}%</span>
                      </div>
                    `).join('')}
                  </div>
                ` : ''}
                ${(anatomy.topCulprits || []).length ? `
                  <div style="margin-top:10px;padding-top:10px;border-top:1px solid var(--border);display:flex;flex-direction:column;gap:4px;">
                    <div class="pt-muted" style="font-weight:600;margin-bottom:2px;">单次最占记忆的操作 Top ${Math.min(4, anatomy.topCulprits.length)}</div>
                    ${anatomy.topCulprits.slice(0, 4).map(c => `<div style="display:flex;justify-content:space-between;gap:8px;font-size:12px;"><span class="pt-td-title" style="max-width:420px;">第 ${c.turnIndex} 轮 · <strong>${esc(c.name)}</strong> <span class="pt-muted">${esc(c.preview)}</span></span><span class="pt-muted" style="flex:none;">约 ${fmtTokens(c.estTokens, unit, lang)}</span></div>`).join('')}
                  </div>
                ` : ''}
              </div>
            ` : ''}
          `;
        } else if (sessionSubTab === 'swarm') {
          subBody = (swarm?.nodes?.length > 1) ? `
            <div class="pt-card" style="box-shadow:none;background:color-mix(in srgb,var(--sec) 26%,var(--card));">
              <div class="pt-card-head">
                <span>多智能体协同拓扑图（点击节点可切换查看）</span>
                <span class="pt-muted">共 ${swarm.totalSubagents} 个子智能体 · 总吞吐 ${fmtTokens(swarm.totalTokens, unit, lang)}</span>
              </div>
              ${renderSwarmSvg(swarm, unit, lang)}
              <div class="pt-table-wrap" style="margin-top:10px;">
                <table>
                  <thead><tr><th>智能体</th><th>角色</th><th>模型</th><th class="num">请求</th><th class="num">Token 占比</th></tr></thead>
                  <tbody>${swarm.nodes.map(n => `<tr class="pt-row-click" data-swarm-tid="${esc(n.id)}" data-sel="${n.id === selectedSessionId}">
                    <td><strong>${esc(n.label)}</strong></td>
                    <td><span class="pt-tag ${n.depth === 0 ? 'pri' : ''}">${n.depth === 0 ? '主会话' : esc(n.role)}</span></td>
                    <td>${esc(n.model || '--')}</td>
                    <td class="num">${n.requestCount || '--'}</td>
                    <td class="num">${fmtTokens(n.tokens, unit, lang)} (${n.sharePercent}%)</td>
                  </tr>`).join('')}</tbody>
                </table>
              </div>
            </div>
          ` : '<div class="pt-card pt-muted" style="box-shadow:none;text-align:center;padding:28px;">该会话为单智能体独立完成，未派生子智能体。</div>';
        } else {
          // Default Tab 1: 'replay' — Plain-Chinese Human-Friendly Turn-by-Turn Replay
          const frames = replay?.frames || [];
          if (!frames.length) {
            subBody = '<div class="pt-card pt-muted" style="box-shadow:none;text-align:center;padding:24px;">该会话暂无可回放轮次记录。</div>';
          } else {
            const safeIdx = Math.max(0, Math.min(frames.length - 1, replayIndex));
            const fr = frames[safeIdx];
            const turnPills = frames.length <= 8
              ? `<div class="pt-seg-pills">${frames.map((f, i) => `<button type="button" class="pt-turn-pill ${i === safeIdx ? 'act' : ''}" data-rp-jump="${i}">第 ${f.index} 轮</button>`).join('')}</div>`
              : `<input type="range" id="pt-rp-scrub" min="0" max="${frames.length - 1}" value="${safeIdx}" style="width:100%;accent-color:var(--primary);"/>`;

            subBody = `
              <div class="pt-replay-box">
                <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">
                  ${turnPills}
                  <div style="display:flex;gap:5px;align-items:center;">
                    <button type="button" class="pt-btn" id="pt-rp-prev" ${safeIdx <= 0 ? 'disabled' : ''}>⏮</button>
                    <button type="button" class="pt-btn primary" id="pt-rp-play">${replayPlaying ? '⏸ 暂停' : '▶ 自动回放'}</button>
                    <button type="button" class="pt-btn" id="pt-rp-next" ${safeIdx >= frames.length - 1 ? 'disabled' : ''}>⏭</button>
                    <button type="button" class="pt-btn" id="pt-rp-spd">${replaySpeed}x</button>
                  </div>
                </div>
                <div style="display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap;font-size:12px;padding-top:4px;border-top:1px solid var(--border);">
                  <span><strong>第 ${fr.index} / ${frames.length} 轮</strong> · ${esc(fr.model)} · 耗时 ${fr.durationMs != null ? `${(fr.durationMs / 1000).toFixed(1)}s` : '--'} · ${fr.requestCount} 次请求</span>
                  <span class="pt-muted">本轮结束记忆 ${fr.contextPercent ?? '--'}% · 缓存命中 ${fr.cacheHitPercent ?? '--'}% · 累计 ${fmtTokens(fr.cumulativeTokens, unit, lang)}</span>
                </div>
                ${fr.flags?.length ? `<div style="display:flex;gap:6px;flex-wrap:wrap;">${fr.flags.map(f => {
                  const meta = flagLabels[f] || { text: f, cls: 'warn', tip: '' };
                  return `<span class="pt-tag ${meta.cls}" title="${esc(meta.tip)}">${esc(meta.text)}</span>`;
                }).join('')}</div>` : ''}
                ${fr.userText ? `<div class="pt-chat-q"><div class="pt-muted" style="font-size:11px;margin-bottom:2px;">👤 你的提问</div><div>${esc(fr.userText)}</div></div>` : ''}
                ${fr.toolSummary?.length ? `<div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center;"><span class="pt-muted" style="font-size:11.5px;">🔧 调用工具:</span>${fr.toolSummary.map(ts => `<span class="pt-tag pri">${esc(ts.label)} × ${ts.count}</span>`).join('')}</div>` : ''}
                ${fr.assistantText ? `<div class="pt-chat-a"><div class="pt-muted" style="font-size:11px;margin-bottom:2px;">🤖 Codex 回复摘要</div><div>${esc(fr.assistantText)}</div></div>` : ''}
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
                  <span>${esc(sourceLabels[detMeta.sourceKind] || detMeta.sourceKind || '会话')}</span>
                  ${detProject ? `<span title="${esc(detCwd)}">项目 <code>${esc(detProject)}</code></span>` : ''}
                  ${detMeta.createdAtMs ? `<span>${esc(fmtShortTime(detMeta.createdAtMs))}</span>` : ''}
                  <code title="Thread ID">${esc(selectedSessionId.slice(0, 8))}</code>
                </div>
              </div>
              <div style="display:flex;gap:6px;flex-wrap:wrap;flex:none;">
                <button class="pt-btn" id="pt-det-fork">复制 Fork</button>
                <button class="pt-btn" id="pt-det-resume">复制 Resume</button>
                <button class="pt-btn primary" id="pt-det-export">导出 MD</button>
              </div>
            </div>
            <div class="pt-kpi4">
              <div class="pt-kpi-mini"><span class="pt-muted">对话规模</span><strong>${detTurnCount} 轮对话</strong><span class="pt-muted">${detReqCount} 次模型请求</span></div>
              <div class="pt-kpi-mini"><span class="pt-muted">结束记忆占用</span><strong>${detCtx?.usedPercent != null ? `${detCtx.usedPercent}%` : '--'}</strong><span class="pt-muted">${detCtx ? `${fmtTokens(detCtx.usedTokens, unit, lang)} / ${fmtTokens(detCtx.maxTokens || 0, unit, lang)}` : '暂无样本'}</span></div>
              <div class="pt-kpi-mini"><span class="pt-muted">工具与子智能体</span><strong>${detToolCount} 次工具</strong><span class="pt-muted">${detSubCount ? `${detSubCount} 个子智能体` : '单智能体独立完成'}</span></div>
              <div class="pt-kpi-mini"><span class="pt-muted">总吞吐与费用</span><strong>${fmtTokens(detTotalTok, unit, lang)}</strong><span class="pt-muted">${detTotalCost != null ? `参考 ${fmtMoney(detTotalCost, state)}` : '--'}</span></div>
            </div>
            <div class="pt-tabs" style="align-self:flex-start;">
              <button type="button" class="pt-tab ${sessionSubTab === 'replay' ? 'act' : ''}" data-sess-sub="replay">逐轮回放 (${detTurns.length})</button>
              <button type="button" class="pt-tab ${sessionSubTab === 'context' ? 'act' : ''}" data-sess-sub="context">记忆与上下文透视</button>
              <button type="button" class="pt-tab ${sessionSubTab === 'swarm' ? 'act' : ''}" data-sess-sub="swarm">蜂群协同 (${detSubCount})</button>
            </div>
            ${subBody}
          </div>
        `;
      }

      bodyHtml = `
        <div class="pt-toolbar">
          <input class="pt-inp" id="pt-search-inp" placeholder="全文检索对话正文、思维摘要、工具调用与命令输出…"/>
          <button class="pt-btn primary" id="pt-search-go">${ICONS.search}<span>全文检索</span></button>
          <button class="pt-btn" id="pt-search-clr">重置</button>
          <div class="pt-tabs" style="margin-left:auto;">
            <button type="button" class="pt-tab ${sessionListMode === 'primary' ? 'act' : ''}" data-sess-mode="primary">主对话</button>
            <button type="button" class="pt-tab ${sessionListMode === 'all' ? 'act' : ''}" data-sess-mode="all">全部 (含子体)</button>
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
                <div class="pt-muted">${esc(kindTxt)} · ${item.hitCount ? `命中 ${item.hitCount} 处` : esc(item.model || '')}${item.updatedAtMs ? ` · ${esc(fmtShortTime(item.updatedAtMs))}` : ''}</div>
              </div>`;
            }).join('') || '<div class="pt-muted" style="padding:18px;text-align:center;">暂无匹配对话</div>'}
          </div>
          <div class="pt-card">${rightInner}</div>
        </div>
      `;
    } else if (activeTab === 'insights') {
      const subTabs = [
        ['wrapped', '编码人格与成就'],
        ['cache-doctor', '缓存健康体检'],
        ['worklog', '每日站会日报'],
        ['tools', '工具调用热榜'],
        ['what-if', '模型账单模拟'],
        ['security', '安全雷达'],
        ['worktrees', '工作树指挥台']
      ];
      let subHtml = '';
      if (insightsSubTab === 'wrapped' && wrapped) {
        const maxHr = Math.max(1, ...(wrapped.hourly || []).map(h => h.requests));
        subHtml = `
          <div class="pt-card" style="background:linear-gradient(145deg,color-mix(in srgb,var(--primary) 10%,var(--card)),var(--card) 75%);display:flex;justify-content:space-between;align-items:center;gap:14px;flex-wrap:wrap;">
            <div>
              <div class="pt-tag pri">AI CODING WRAPPED · ${esc(wrapped.summary?.planType || '--')}</div>
              <h2 style="margin:6px 0 4px;font-size:20px;">${esc(wrapped.persona?.name || '')}</h2>
              <div class="pt-muted">${esc(wrapped.persona?.tagline || '')} · 主力模型 ${esc(wrapped.topModel)} · 高峰 ${String(wrapped.peakHour).padStart(2, '0')}:00</div>
            </div>
            <button type="button" class="pt-btn primary" id="pt-dl-wrapped-svg">导出分享卡片 (.svg)</button>
          </div>
          <div class="pt-card">
            <div class="pt-card-head"><span>24 小时编码生物钟</span><span class="pt-muted">活跃 ${wrapped.activeDays} 天 · 累计工具 ${wrapped.toolTotal} 次</span></div>
            <div style="display:grid;grid-template-columns:repeat(24,minmax(0,1fr));gap:4px;align-items:end;height:68px;">
              ${(wrapped.hourly || []).map(h => {
                const pct = Math.max(8, Math.round((h.requests / maxHr) * 100));
                return `<div title="${String(h.hour).padStart(2, '0')}:00 · ${h.requests} reqs" style="height:${pct}%;border-radius:3px 3px 0 0;background:${h.requests ? 'var(--primary)' : 'var(--sec)'};opacity:${h.requests ? 0.85 : 0.45};"></div>`;
              }).join('')}
            </div>
          </div>
          <div class="pt-card">
            <div class="pt-card-head"><span>成就勋章馆 (${wrapped.unlockedCount}/${wrapped.totalBadges})</span></div>
            <div class="pt-badge-grid">
              ${(wrapped.badges || []).map(b => `
                <div class="pt-badge-card ${b.unlocked ? 'on' : ''}">
                  <div style="display:flex;justify-content:space-between;align-items:center;font-weight:600;font-size:12.5px;">
                    <span>${esc(b.label)}</span>
                    <span class="pt-tag ${b.unlocked ? 'pri' : ''}">${b.unlocked ? '已解锁' : `${b.pct}%`}</span>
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
        const causeLabels = { idleGap5m: '静默超过 5 分钟过期', modelChanged: '单会话切换模型', compacted: '触发上下文压缩', unknown: '其他前缀变化' };
        subHtml = `
          <div class="pt-card" style="display:flex;align-items:center;justify-content:space-between;gap:16px;flex-wrap:wrap;">
            <div style="display:flex;align-items:center;gap:14px;">
              <div class="pt-grade ${gTone}">${esc(cacheDoctor.grade)}</div>
              <div>
                <div style="font-size:16px;font-weight:600;">缓存健康评分 ${cacheDoctor.score} / 100</div>
                <div class="pt-muted">平均命中率 ${cacheDoctor.avgCacheHitPercent}% · 掉缓存 ${cacheDoctor.cacheDropCount} 次 · 估算浪费 ${fmtTokens(cacheDoctor.wastedTokens, unit, lang)} (${fmtMoney(cacheDoctor.wastedUsd, state)})</div>
              </div>
            </div>
          </div>
          <div class="pt-grid2">
            <div class="pt-card">
              <div class="pt-card-head"><span>失效根因归类</span></div>
              ${Object.entries(cacheDoctor.causes || {}).map(([k, v]) => `
                <div class="pt-bar-row">
                  <span>${causeLabels[k] || k}</span>
                  <div class="pt-bar-track"><div class="pt-bar-fill" style="width:${Math.round((v / maxCause) * 100)}%"></div></div>
                  <span class="pt-muted" style="text-align:right;">${v} 次</span>
                </div>
              `).join('')}
            </div>
            <div class="pt-card">
              <div class="pt-card-head"><span>优化建议</span></div>
              ${(cacheDoctor.tips || []).map(t => `<div style="padding:5px 0;font-size:12.5px;">• ${esc(t)}</div>`).join('')}
            </div>
          </div>
          <div class="pt-card">
            <div class="pt-card-head"><span>掉缓存高发会话 Top ${cacheDoctor.topOffenders?.length || 0}</span></div>
            <div class="pt-table-wrap">
              <table><thead><tr><th>会话</th><th class="num">掉缓存次数</th><th class="num">估算浪费 Token</th><th class="num">估算额外费用</th></tr></thead>
              <tbody>${(cacheDoctor.topOffenders || []).map(o => `<tr class="pt-row-click" data-jump-sess="${esc(o.threadId)}"><td class="pt-td-title" title="${esc(o.title)}">${esc(o.title)}</td><td class="num">${o.drops}</td><td class="num">${fmtTokens(o.wastedTokens, unit, lang)}</td><td class="num">${fmtMoney(o.wastedUsd, state)}</td></tr>`).join('') || '<tr><td colspan="4" class="pt-muted">暂无掉缓存异常会话</td></tr>'}</tbody></table>
            </div>
          </div>
        `;
      } else if (insightsSubTab === 'worklog' && worklog) {
        subHtml = `
          <div class="pt-toolbar">
            <select class="pt-field" id="pt-wl-range">
              ${[['today','今天'],['yesterday','昨天'],['7d','近 7 天']].map(([v, l]) => `<option value="${v}" ${worklogRange === v ? 'selected' : ''}>${l}</option>`).join('')}
            </select>
            <select class="pt-field" id="pt-wl-fmt">
              ${[['markdown','Markdown'],['slack','Slack 格式'],['bullets','精简要点']].map(([v, l]) => `<option value="${v}" ${worklogFormat === v ? 'selected' : ''}>${l}</option>`).join('')}
            </select>
            <button type="button" class="pt-btn primary" id="pt-wl-copy">复制日报</button>
            <button type="button" class="pt-btn" id="pt-wl-dl">下载 .md</button>
            <span class="pt-muted">${worklog.stats?.sessions || 0} 会话 · ${worklog.stats?.requests || 0} 请求 · ${fmtTokens(worklog.stats?.totalTokens || 0, unit, lang)} Tokens</span>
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
              <div class="pt-card-head"><span>工具调用热榜</span><span class="pt-muted">总计 ${toolStats.totalCalls} 次 · ${toolStats.uniqueTools} 类</span></div>
              ${(toolStats.tools || []).slice(0, 12).map(t => `
                <div class="pt-bar-row">
                  <span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${esc(t.name)}</span>
                  <div class="pt-bar-track"><div class="pt-bar-fill" style="width:${Math.round((t.count / maxTool) * 100)}%"></div></div>
                  <span class="pt-muted" style="text-align:right;white-space:nowrap;">${t.count} · ${t.sharePercent}%${t.completionRate < 100 ? ` · 完${t.completionRate}%` : ''}</span>
                </div>
              `).join('') || '<div class="pt-muted">暂无工具调用数据</div>'}
            </div>
            <div class="pt-card">
              <div class="pt-card-head"><span>高频终端命令前缀</span></div>
              <div style="display:flex;gap:8px;flex-wrap:wrap;">
                ${(toolStats.commandPrefixes || []).map(c => `<span class="pt-tag pri">${esc(c.prefix)} · ${c.count}</span>`).join('') || '<span class="pt-muted">暂无 Shell 命令统计</span>'}
              </div>
              <div class="pt-card-head" style="margin-top:14px;"><span>最近调用明细</span></div>
              <div style="max-height:200px;overflow:auto;padding-bottom:8px;">
                ${(toolStats.recent || []).slice(0, 12).map(tc => `<div style="display:flex;justify-content:space-between;gap:8px;padding:4px 0;border-bottom:1px solid var(--border);font-size:12px;"><span><strong>${esc(tc.name)}</strong> <span class="pt-muted">${esc(tc.preview.slice(0, 44))}</span></span><span class="pt-muted">${esc(tc.status)}</span></div>`).join('')}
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
              ${[['weeklyQuota','本轮周限额'],['today','今天'],['7d','近 7 天'],['30d','近 30 天'],['all','全部']].map(([v, l]) => `<option value="${v}" ${whatIfRange === v ? 'selected' : ''}>${l}</option>`).join('')}
            </select>
            <label style="display:inline-flex;align-items:center;gap:8px;font-size:12px;color:var(--muted);">
              <span>模拟缓存命中率 <strong style="color:var(--fg);">${sliderVal.toFixed(1)}%</strong></span>
              <input type="range" id="pt-wi-hit" min="40" max="99.5" step="0.5" value="${sliderVal}" style="width:140px;accent-color:var(--primary);"/>
            </label>
            <button type="button" class="pt-btn" id="pt-wi-reset">还原真实命中 (${whatIf.actualCacheHitPercent}%)</button>
          </div>
          <div class="pt-metrics">
            <div class="pt-card pt-metric"><div class="pt-muted">真实模型账单 (${esc(whatIf.primaryModel)})</div><div class="pt-value">${fmtMoney(whatIf.actualCostUsd, state)}</div><div class="pt-muted">${whatIf.requestCount} 请求 · 实际缓存 ${whatIf.actualCacheHitPercent}%</div></div>
            <div class="pt-card pt-metric"><div class="pt-muted">最省等效方案</div><div class="pt-value" style="color:var(--success);">${whatIf.cheapest ? fmtMoney(whatIf.cheapest.costUsd, state) : '--'}</div><div class="pt-muted">${whatIf.cheapest ? `${esc(whatIf.cheapest.model)} (${whatIf.cheapest.deltaPercent >= 0 ? '+' : ''}${whatIf.cheapest.deltaPercent}%)` : '--'}</div></div>
            <div class="pt-card pt-metric"><div class="pt-muted">模拟上下文吞吐</div><div class="pt-value">${fmtTokens((whatIf.tokens?.totalInputTokens || 0) + (whatIf.tokens?.outputTokens || 0), unit, lang)}</div><div class="pt-muted">新输入 ${fmtTokens(whatIf.tokens?.newInputTokens || 0, unit, lang)} · 缓存 ${fmtTokens(whatIf.tokens?.cacheReadTokens || 0, unit, lang)}</div></div>
          </div>
          <div class="pt-card">
            <div class="pt-card-head"><span>12 模型同流量账单平行对比（按参考成本升序）</span><span class="pt-muted">按 ${whatIf.appliedCacheHitPercent}% 缓存命中重算</span></div>
            <div class="pt-table-wrap">
              <table>
                <thead><tr><th>模型</th><th>厂商</th><th class="num">价格 (入/缓/出 $/1M)</th><th>成本对比条</th><th class="num">模拟总费</th><th class="num">较真实差额</th></tr></thead>
                <tbody>
                  ${comps.map(c => `<tr>
                    <td><strong>${esc(c.model)}</strong></td>
                    <td><span class="pt-tag">${esc(c.vendor)}</span></td>
                    <td class="num pt-muted">${c.rates.input} / ${c.rates.cache} / ${c.rates.output}</td>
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
                <div style="font-size:16px;font-weight:600;">本地对话与终端安全评分 ${security.score} / 100</div>
                <div class="pt-muted">已纯本地扫描 ${security.scannedTurns} 个轮次 · 疑似泄露凭证 ${security.secretCount} 处 · 高危 Shell 命令 ${security.riskyCmdCount} 次（全部严格脱敏展示）</div>
              </div>
            </div>
            <div class="pt-tabs">
              ${[['all',`全部 (${security.totalFindings})`],['critical',`严重 (${security.bySeverity?.critical || 0})`],['high',`高危 (${security.bySeverity?.high || 0})`],['medium',`中危 (${security.bySeverity?.medium || 0})`]].map(([v, l]) => `<button type="button" class="pt-tab ${securitySeverity === v ? 'act' : ''}" data-sec-sev="${v}">${l}</button>`).join('')}
            </div>
          </div>
          <div class="pt-card">
            <div class="pt-table-wrap">
              <table>
                <thead><tr><th>级别</th><th>规则分类</th><th>会话</th><th class="num">轮次</th><th>脱敏上下文预览</th></tr></thead>
                <tbody>
                  ${items.map(f => `<tr class="pt-row-click" data-jump-sess="${esc(f.threadId)}">
                    <td><span class="pt-tag ${f.severity === 'critical' ? 'err' : (f.severity === 'high' ? 'warn' : 'pri')}">${esc(f.severity)}</span></td>
                    <td>${esc(f.ruleLabel)}</td>
                    <td class="pt-td-title" title="${esc(f.title)}">${esc(f.title)}</td>
                    <td class="num">#${f.turnIndex}</td>
                    <td><code>${esc(f.maskedPreview)}</code></td>
                  </tr>`).join('') || '<tr><td colspan="5" class="pt-muted">当前筛选级别下未检测到异常凭证或高危命令。</td></tr>'}
                </tbody>
              </table>
            </div>
          </div>
        `;
      } else if (insightsSubTab === 'worktrees' && worktrees) {
        const qWt = String(worktreeFilter || '').trim().toLowerCase();
        subHtml = `
          <div class="pt-toolbar">
            <div class="pt-search" style="flex:1;max-width:340px;">${ICONS.search}<input id="pt-wt-filter" value="${esc(worktreeFilter)}" placeholder="筛选仓库、分支名或 Worktree 路径…"/></div>
            <button type="button" class="pt-btn primary" id="pt-wt-refresh">${ICONS.refresh}<span>实时扫描 Git 仓库</span></button>
            <span class="pt-muted">共 ${worktrees.total} 个工作区 · ${worktrees.codexWorktrees} 个 Codex Worktree · <strong style="color:${worktrees.dirtyRepos ? 'var(--warn)' : 'var(--success)'};">${worktrees.dirtyRepos} 个待提交</strong></span>
          </div>
          <div class="pt-wt-grid" id="pt-wt-grid">
            ${(worktrees.items || []).map(w => {
              const hay = `${w.repoName} ${w.worktreeName} ${w.branch} ${w.path}`.toLowerCase();
              const hidden = qWt && !hay.includes(qWt) ? 'style="display:none;"' : '';
              return `<div class="pt-wt-card" data-wt-hay="${esc(hay)}" ${hidden}>
                <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;">
                  <strong style="font-size:13.5px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${esc(w.repoName)} / ${esc(w.worktreeName)}</strong>
                  <span class="pt-tag ${w.dirtyTotal ? 'warn' : 'pri'}">${w.dirtyTotal ? `${w.dirtyTotal} 处变更` : '干净'}</span>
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
                  <button type="button" class="pt-btn" data-wt-copy-cd="${esc(w.path)}">复制 cd 路径</button>
                  ${(w.linkedSessions || []).slice(0, 2).map((ls, idx) => `<button type="button" class="pt-btn" data-jump-sess="${esc(ls.threadId)}" title="${esc(ls.title)}">会话: ${esc((ls.title || `#${idx + 1}`).slice(0, 10))}${(ls.title || '').length > 10 ? '…' : ''}</button>`).join('')}
                </div>
              </div>`;
            }).join('') || '<div class="pt-card pt-muted">未发现本地活跃 Git 仓库或 Worktree。</div>'}
          </div>
        `;
      } else {
        subHtml = '<div class="pt-card pt-muted">正在汇总分析数据…</div>';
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
        .map(pt => `<circle cx="${xOf(pt.ts).toFixed(1)}" cy="${yOf(pt.weeklyUsed).toFixed(1)}" r="2.6" fill="var(--primary)"><title>${esc(fmtTick(pt.ts))} · 已用 ${pt.weeklyUsed}%</title></circle>`)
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
        `<text x="${PL}" y="${H - 7}" text-anchor="start" font-size="10" fill="var(--muted)">现在</text>`,
        `<text x="${PL + plotW / 2}" y="${H - 7}" text-anchor="middle" font-size="10" fill="var(--muted)">+${Math.round(hSpan / 2)}h</text>`,
        `<text x="${W - PR}" y="${H - 7}" text-anchor="end" font-size="10" fill="var(--muted)">+${hSpan}h</text>`
      ].join('') : '';

      bodyHtml = `
        <div class="pt-toolbar">
          <div class="pt-tabs">
            ${[['all','全部历史'],['cycle','本轮周期'],['7d','近 7 天']].map(([r, l]) => `<button type="button" class="pt-tab ${quotaRange === r ? 'act' : ''}" data-q-range="${r}">${l}</button>`).join('')}
          </div>
          <span class="pt-muted">${hist.length} 个跨会话关键转折点 · 真实时间轴</span>
        </div>
        ${fc?.available ? `
          <div class="pt-metrics">
            <div class="pt-card pt-metric"><div class="pt-muted">周限额燃烧速率</div><div class="pt-value">${fc.weeklyPctPerHour ?? '--'}%/h</div><div class="pt-muted">安全匀速预算 ${fc.safeHourlyPct ?? '--'}%/h · 周期均速 ${fc.paceRatePerHour ?? '--'}%/h</div></div>
            <div class="pt-card pt-metric"><div class="pt-muted">预计续航时间</div><div class="pt-value">${fc.projectedHoursLeft != null ? `${fc.projectedHoursLeft}h` : '--'}</div><div class="pt-muted">距离重置 ${fc.hoursUntilReset ?? '--'}h · 状态 ${esc(fc.status)}</div></div>
            <div class="pt-card pt-metric"><div class="pt-muted">小时平均吞吐</div><div class="pt-value">${fmtTokens(fc.tokensPerHour || 0, unit, lang)}</div><div class="pt-muted">当前周剩余 ${fc.remainingPercent}%</div></div>
          </div>
        ` : ''}
        <div class="pt-card">
          <div class="pt-card-head">
            <span>历史额度真实消耗波浪曲线 (${hist.length} 采样)</span>
            <div style="display:flex;align-items:center;gap:12px;flex-wrap:wrap;">
              <span class="pt-muted" style="display:inline-flex;align-items:center;gap:5px;"><i style="width:10px;height:3px;background:var(--primary);display:inline-block;border-radius:2px;"></i>7d 周限额</span>
              ${fivePts.length >= 2 ? `<span class="pt-muted" style="display:inline-flex;align-items:center;gap:5px;"><i style="width:10px;height:3px;background:var(--success);display:inline-block;border-radius:2px;"></i>5h 窗口</span>` : `<span class="pt-muted">${esc(qData.quota?.planType || '')} 套餐仅周限额</span>`}
              <button class="pt-btn" id="pt-q-ref">${ICONS.refresh}<span>实时校验</span></button>
            </div>
          </div>
          ${weeklyPts.length || fivePts.length ? `<svg viewBox="0 0 ${W} ${H}" width="100%" height="224">
            <defs><linearGradient id="ptQGrad" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="var(--primary)" stop-opacity="0.22"/><stop offset="100%" stop-color="var(--primary)" stop-opacity="0.01"/></linearGradient></defs>
            ${pctGrid}${histTicks}
            ${weekArea ? `<path d="${weekArea}" fill="url(#ptQGrad)"/>` : ''}
            ${weekPath ? `<path d="${weekPath}" fill="none" stroke="var(--primary)" stroke-width="2.4" stroke-linejoin="round"/>` : ''}
            ${fivePath ? `<path d="${fivePath}" fill="none" stroke="var(--success)" stroke-width="2" stroke-linejoin="round"/>` : ''}
            ${weekDots}
          </svg>` : '<div class="pt-muted">暂无历史采样</div>'}
        </div>
        ${traj.length ? `
          <div class="pt-card">
            <div class="pt-card-head">
              <span>周限额双轨耗尽趋势预测</span>
              <div style="display:flex;align-items:center;gap:12px;flex-wrap:wrap;">
                <span class="pt-muted" style="display:inline-flex;align-items:center;gap:5px;"><i style="width:12px;border-top:2px dashed var(--warn);display:inline-block;"></i>瞬时斜率 (${fc.weeklyPctPerHour ?? '--'}%/h)</span>
                <span class="pt-muted" style="display:inline-flex;align-items:center;gap:5px;"><i style="width:12px;border-top:2px dotted var(--primary);display:inline-block;"></i>7d 均速 (${fc.paceRatePerHour ?? '--'}%/h)</span>
                <span class="pt-muted">${ex ? `${ex.label}` : `${traj[traj.length - 1]?.hourOffset}h 后预测 ${traj[traj.length - 1]?.projectedUsedPercent}%`}</span>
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
          <div class="pt-search" style="flex:1;max-width:340px;">${ICONS.search}<input id="pt-vault-filter" placeholder="筛选模板标题、分类或正文…"/></div>
          <button type="button" class="pt-btn primary" id="pt-vault-new-toggle">+ 新建提示词</button>
          <span class="pt-muted">动态变量：<code>{{branch}}</code> <code>{{project}}</code> <code>{{model}}</code> <code>{{date}}</code></span>
        </div>
        <div class="pt-card" id="pt-vault-form" style="display:none;">
          <div class="pt-card-head"><span>新建自定义提示词模板</span></div>
          <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:8px;">
            <input class="pt-inp" id="pv-title" placeholder="模板标题（如：严格安全审计）"/>
            <input class="pt-inp" id="pv-cat" placeholder="分类（如 review / debug）" style="max-width:160px;"/>
          </div>
          <textarea class="pt-ta" id="pv-content" placeholder="输入提示词正文，支持 {{branch}}、{{project}}、{{cwd}}、{{model}}、{{date}}…"></textarea>
          <div style="display:flex;gap:8px;margin-top:8px;">
            <button type="button" class="pt-btn primary" id="pv-save">保存模板</button>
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
                <button type="button" class="pt-btn primary" data-pv-insert="${esc(p.id)}">填入输入框</button>
                <button type="button" class="pt-btn" data-pv-copy="${esc(p.id)}">复制</button>
                ${p.builtin ? '' : `<button type="button" class="pt-btn danger" data-pv-del="${esc(p.id)}">删除</button>`}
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
          <button type="button" class="pt-btn primary" id="pt-diag-refresh">${ICONS.refresh}<span>刷新实时探针</span></button>
          <button type="button" class="pt-btn" id="pt-live-clr">清除未读 (${live.unreadFinished || 0})</button>
        </div>
        ${p ? `
          <div class="pt-metrics">
            <div class="pt-card pt-metric"><div class="pt-muted">Daemon 内存占用</div><div class="pt-value">${p.memory?.rssMb ?? '--'} MB</div><div class="pt-muted">Heap ${p.memory?.heapUsedMb ?? '--'} / ${p.memory?.heapTotalMb ?? '--'} MB · 运行 ${p.uptimeSec}s</div></div>
            <div class="pt-card pt-metric"><div class="pt-muted">事件循环延迟 (P95)</div><div class="pt-value">${p.eventLoop?.p95Ms ?? 0} ms</div><div class="pt-muted">P50 ${p.eventLoop?.p50Ms ?? 0}ms · Max ${p.eventLoop?.maxMs ?? 0}ms</div></div>
            <div class="pt-card pt-metric"><div class="pt-muted">CDP 挂载客户端</div><div class="pt-value">${perf?.cdp?.attachedTargets ?? 0}</div><div class="pt-muted">${(p.caches || []).map(c => `${c.name} ${c.hitRatePercent ?? '--'}%`).join(' · ') || '缓存预热中'}</div></div>
          </div>
          <div class="pt-card">
            <div class="pt-card-head"><span>接口与 CDP RPC 延迟统计 (ms)</span></div>
            <div class="pt-table-wrap">
              <table><thead><tr><th>端点 / RPC 方法</th><th class="num">次数</th><th class="num">P50</th><th class="num">P95</th><th class="num">P99</th><th class="num">Max</th></tr></thead>
              <tbody>${(p.buckets || []).slice(0, 18).map(b => `<tr><td><code>${esc(b.name)}</code></td><td class="num">${b.count}</td><td class="num">${b.p50Ms}</td><td class="num">${b.p95Ms}</td><td class="num">${b.p99Ms}</td><td class="num">${b.maxMs}</td></tr>`).join('') || '<tr><td colspan="6" class="pt-muted">暂无采样</td></tr>'}</tbody></table>
            </div>
          </div>
        ` : ''}
        <div class="pt-card">
          <div class="pt-card-head"><span>实时 Hooks 监控线程 (${(live.activeThreads || []).length})</span></div>
          ${(live.activeThreads || []).length ? (live.activeThreads || []).map(t => `<div class="pt-sess-item" style="margin-bottom:6px;"><strong>${esc(t.threadId)}</strong> · <span class="pt-tag pri">${esc(t.status)}</span> · ${esc(t.currentTool || '空闲')} (累计工具 ${t.toolCount})</div>`).join('') : '<div class="pt-muted">当前暂无 Hooks 活跃线程。</div>'}
        </div>
      `;
    } else if (activeTab === 'settings') {
      bodyHtml = renderSettingsSection(ctx);
    }

    const modalHtml = exportModalOpen ? `
      <div class="pt-modal-bg" id="pt-export-bg">
        <div class="pt-modal">
          <div class="pt-card-head" style="margin:0;">导出会话为 Markdown</div>
          <div style="display:flex;justify-content:space-between;align-items:center;"><span style="font-size:13px;">包含工具调用详情</span><button type="button" role="switch" class="pt-switch" id="pt-exp-tools" aria-checked="true"><span class="pt-switch-thumb"></span></button></div>
          <div style="display:flex;justify-content:space-between;align-items:center;"><span style="font-size:13px;">包含思维摘要</span><button type="button" role="switch" class="pt-switch" id="pt-exp-think" aria-checked="false"><span class="pt-switch-thumb"></span></button></div>
          <div style="display:flex;gap:8px;justify-content:flex-end;">
            <button class="pt-btn" id="pt-exp-cancel">取消</button>
            <button class="pt-btn" id="pt-exp-copy">复制到剪贴板</button>
            <button class="pt-btn primary" id="pt-exp-dl">下载 .md 文件</button>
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
              <span class="pt-tag">v${esc(state?.version || '0.4.0')}</span>
            </div>
            <div class="pt-toolbar">
              <div class="pt-tabs">
                ${tabs.map(([id, label]) => `<button type="button" class="pt-tab" aria-current="${activeTab === id ? 'page' : 'false'}" data-pt-tab="${id}">${label}</button>`).join('')}
              </div>
              <button type="button" class="pt-btn" id="pt-open-cmdk" title="全局命令面板"><span class="pt-kbd">⌘⇧K</span></button>
              <button type="button" class="pt-btn icon" id="pt-ws-refresh" title="刷新">${ICONS.refresh}</button>
              <button type="button" class="pt-btn" id="pt-close-ws">${ICONS.back}<span>返回对话</span></button>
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
        if (btn?.isConnected) btn.textContent = '已复制 ✓';
      } catch {
        if (btn?.isConnected) btn.textContent = '复制失败';
      }
    });
    shadow.getElementById('pt-det-resume')?.addEventListener('click', async e => {
      if (!selectedSessionDetail?.resumeCommand) return;
      const btn = e.currentTarget;
      try {
        await navigator.clipboard.writeText(selectedSessionDetail.resumeCommand);
        if (btn?.isConnected) btn.textContent = '已复制 ✓';
      } catch {
        if (btn?.isConnected) btn.textContent = '复制失败';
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
          if (btn?.isConnected) btn.textContent = '已复制 ✓';
        } catch {
          if (btn?.isConnected) btn.textContent = '复制失败';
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
        if (btn?.isConnected) btn.textContent = '已复制 ✓';
      } catch {
        if (btn?.isConnected) btn.textContent = '复制失败';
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
      if (res && !res.ok && msg) msg.textContent = res.error || '保存失败';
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
          if (btn?.isConnected) btn.textContent = '已复制 ✓';
        } catch {
          if (btn?.isConnected) btn.textContent = '复制失败';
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
      const res = await rpc('detectProxies');
      const box = shadow.getElementById('pt-proxy-result');
      if (res?.proxies?.length) {
        const first = res.proxies[0].url;
        await rpc('updateSettings', { proxyUrl: first });
        if (box) box.textContent = `已检测到 ${res.proxies.map(p => `${p.label}`).join(' / ')}，已填入 ${first}`;
        await onStateChange();
      } else if (box) {
        box.textContent = '未检测到本地常见代理端口。';
      }
    });
    shadow.getElementById('pt-proxy-test')?.addEventListener('click', async () => {
      const url = shadow.getElementById('pt-proxy-url')?.value || s.proxyUrl;
      const res = await rpc('testProxy', { proxyUrl: url });
      const box = shadow.getElementById('pt-proxy-result');
      if (box) box.textContent = res.ok ? `连通正常 (${res.latencyMs}ms)` : `失败: ${res.error}`;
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
      const res = await rpc('checkUpdate');
      const msg = shadow.getElementById('pt-update-msg');
      if (msg) msg.textContent = res.ok ? (res.updateAvailable ? `发现新版本 v${res.latestVersion} (${res.mode})` : `已是最新版本 v${res.currentVersion} (${res.mode})`) : `检查失败: ${res.error}`;
    });
    shadow.getElementById('pt-apply-update')?.addEventListener('click', async () => {
      const res = await rpc('applyUpdate');
      const msg = shadow.getElementById('pt-update-msg');
      if (msg) msg.textContent = `状态: ${res.status}${res.error ? ` (${res.error})` : ''}`;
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
      const msg = shadow.getElementById('pt-sync-msg');
      if (msg) msg.textContent = res?.ok ? `汇总完成 (${res.deviceCount || 1} 台设备)` : `失败: ${res?.error || '未知错误'}`;
      ctx.onSyncSummary(res);
    });
    shadow.getElementById('pt-wd-test')?.addEventListener('click', async () => {
      const patch = await persistSyncInputs();
      const res = await rpc('webdavTest', { url: patch.webdavUrl, username: patch.webdavUsername, password: shadow.getElementById('pt-wd-pass')?.value || undefined }).catch(err => ({ ok: false, error: err.message }));
      const msg = shadow.getElementById('pt-sync-msg');
      if (msg) msg.textContent = res.ok ? `WebDAV 连接成功 (${res.status})` : `失败: ${res.error}`;
    });
    shadow.getElementById('pt-wd-push')?.addEventListener('click', async () => {
      await persistSyncInputs();
      const res = await rpc('webdavPush', { password: shadow.getElementById('pt-wd-pass')?.value || undefined }).catch(err => ({ ok: false, error: err.message }));
      const msg = shadow.getElementById('pt-sync-msg');
      if (msg) msg.textContent = res.ok ? '已推送非敏感配置到 WebDAV ✓' : `失败: ${res.error}`;
    });
    shadow.getElementById('pt-wd-pull')?.addEventListener('click', async () => {
      await persistSyncInputs();
      const res = await rpc('webdavPull', { password: shadow.getElementById('pt-wd-pass')?.value || undefined }).catch(err => ({ ok: false, error: err.message }));
      const msg = shadow.getElementById('pt-sync-msg');
      if (msg) msg.textContent = res.ok ? '已从 WebDAV 拉取并合并配置 ✓' : `失败: ${res.error}`;
      if (res.ok) await onStateChange();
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
        const res = await rpc('testAiProvider', prov);
        const msg = shadow.getElementById('pt-prov-msg');
        if (msg) msg.textContent = res.ok ? `连通正常，发现 ${res.modelCount} 个模型` : `失败: ${res.error}`;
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
