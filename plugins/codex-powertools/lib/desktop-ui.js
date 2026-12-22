(() => {
  if (typeof document === 'undefined') return;
  const HASH = typeof globalThis.__codexPowertoolsHash === 'string' ? globalThis.__codexPowertoolsHash : '';
  if (globalThis.__codexPowertoolsState?.active && HASH && globalThis.__codexPowertoolsState.hash === HASH) {
    return;
  }
  if (globalThis.__codexPowertoolsDispose) {
    const preservedRenderWs = globalThis.__codexPowertoolsRenderWorkspace;
    globalThis.__codexPowertoolsDispose();
    if (preservedRenderWs && !globalThis.__codexPowertoolsRenderWorkspace) {
      globalThis.__codexPowertoolsRenderWorkspace = preservedRenderWs;
    }
  }

  const NAV_ATTR = 'data-codex-powertools-nav';
  const MONITOR_ATTR = 'data-codex-powertools-monitor';
  const COMPOSER_ATTR = 'data-codex-powertools-composer';
  const HALO_ATTR = 'data-codex-powertools-halo';
  const MASCOT_ATTR = 'data-codex-powertools-mascots';
  const RIGHT_BTN_ATTR = 'data-codex-powertools-rbtn';
  const UPDATE_PILL_ATTR = 'data-codex-powertools-update-pill';
  const MAIN_FRAME_ATTR = 'data-pt-main-frame';
  const POPOVER_ID = 'codex-powertools-popover-host';
  const WORKSPACE_ID = 'codex-powertools-workspace-host';
  const RIGHT_DRAWER_ID = 'codex-powertools-right-drawer';
  const CMDK_ID = 'codex-powertools-cmdk';
  const ZEN_EXIT_ID = 'codex-powertools-zen-exit';
  const OUTLINE_ID = 'codex-powertools-outline';
  const FALLBACK_ID = 'codex-powertools-fallback-host';
  const REVERT_ID = 'codex-powertools-enhance-revert';
  const STYLE_ID = 'codex-powertools-native-style';
  const TITLE_BADGE_RE = /^\(\d+\)\s+/;

  // --- 1. Bidirectional CDP RPC ---
  const INSTANCE_ID = Math.random().toString(36).slice(2, 8);
  let rpcSeq = 0;
  const pendingRpc = new Map();
  const pendingChunks = new Map();

  function rpc(method, params = {}, timeoutMs = 20000) {
    return new Promise((resolve, reject) => {
      const id = `${INSTANCE_ID}:${++rpcSeq}`;
      const timer = setTimeout(() => {
        pendingRpc.delete(id);
        pendingChunks.delete(id);
        reject(new Error(`RPC ${method} timeout`));
      }, timeoutMs);
      pendingRpc.set(id, { resolve, reject, timer });
      try {
        globalThis.__codexPowertoolsHost?.(JSON.stringify({ id, method, params }));
      } catch (err) {
        clearTimeout(timer);
        pendingRpc.delete(id);
        pendingChunks.delete(id);
        reject(err);
      }
    });
  }

  function settleRpc(id, envelope) {
    pendingChunks.delete(id);
    const p = pendingRpc.get(id);
    if (!p) return;
    pendingRpc.delete(id);
    clearTimeout(p.timer);
    if (envelope && envelope.ok === false) p.reject(new Error(envelope.error || 'RPC error'));
    else p.resolve(envelope?.result !== undefined ? envelope.result : envelope);
  }

  globalThis.__codexPowertoolsReply = (id, envelope) => settleRpc(id, envelope);
  globalThis.__codexPowertoolsReplyChunk = (id, idx, total, chunk) => {
    if (idx < 0 || total <= 0) {
      pendingChunks.delete(id);
      settleRpc(id, { ok: false, error: 'Chunk aborted' });
      return;
    }
    let buf = pendingChunks.get(id);
    if (!buf) {
      buf = { total, parts: new Array(total), received: 0 };
      pendingChunks.set(id, buf);
    }
    if (buf.parts[idx] === undefined) buf.received += 1;
    buf.parts[idx] = chunk;
    if (buf.received === buf.total) {
      pendingChunks.delete(id);
      try { settleRpc(id, JSON.parse(buf.parts.join(''))); }
      catch (err) { settleRpc(id, { ok: false, error: err?.message || 'Chunk parse error' }); }
    }
  };

  // --- 2. State ---
  let state = globalThis.__codexPowertoolsBoot || {};
  let workspaceOpen = false;
  let rightDrawerOpen = false;
  let activeTab = 'overview';
  let activePopoverKind = '';
  let lastActiveThreadId = '';
  let filterRange = state?.settings?.overviewRange || 'weeklyQuota';
  let filterSource = 'all';
  let filterModel = 'all';
  let filterProject = 'all';
  let filterAnomaly = 'all';
  let settingsGroup = 'general';
  let settingsSearch = '';
  let cachedOverview = null;
  let cachedSessions = [];
  let cachedSearch = null;
  let sessionListMode = 'primary';
  let sessionSubTab = 'replay';
  let selectedSessionId = '';
  let selectedSessionDetail = null;
  let exportModalOpen = false;
  let syncSummary = null;
  let insightsSubTab = 'wrapped';
  let cachedWrapped = null;
  let cachedDoctor = null;
  let cachedTools = null;
  let cachedForecast = null;
  let cachedWorklog = null;
  let worklogRange = 'today';
  let worklogFormat = 'markdown';
  let cachedPerf = null;
  let cachedSwarm = null;
  let cachedXray = null;
  let cachedWhatIf = null;
  let whatIfRange = state?.settings?.overviewRange || 'weeklyQuota';
  let whatIfCacheHit = '';
  let cachedSecurity = null;
  let securitySeverity = 'all';
  let cachedWorktrees = null;
  let worktreeFilter = '';
  let cachedReplay = null;
  let replayIndex = 0;
  let replayPlaying = false;
  let replaySpeed = 1;
  let replayTimer = null;
  let cachedAnatomy = null;
  let quotaRange = 'all';
  let cachedQuotaView = null;
  let cmdkOpen = false;
  let lastPlayedSeq = Number(state?.live?.finishedSeq) || 0;
  let audioCtx = null;
  let disposed = false;
  let boundAsideEl = null;
  let boundAsideClickHandler = null;
  let popoverSeq = 0;
  let sessionSeq = 0;
  let renderSeq = 0;
  let threadSeq = 0;
  let lastWorkspaceTheme = '';
  let lastWorkspaceLang = '';
  let lastOutlineNodes = [];
  let sharpnessModel = '';
  let sharpnessMode = 'fast';
  let sharpnessError = '';
  let sharpnessRunning = false;
  let sharpnessDetailsOpen = false;
  let sharpnessStartedAt = 0;
  let sharpnessTickTimer = null;
  let updatePillBusy = false;
  let updatePillError = '';
  let updatePillResetTimer = null;

  function activeLang() {
    const i18n = globalThis.__codexPowertoolsI18n;
    const nav = typeof navigator !== 'undefined' ? (navigator.language || '') : '';
    return i18n ? i18n.resolveLanguage(state?.settings?.language || 'auto', nav) : 'en';
  }

  function tr(key, vars) {
    const i18n = globalThis.__codexPowertoolsI18n;
    const nav = typeof navigator !== 'undefined' ? (navigator.language || '') : '';
    return i18n ? i18n.t(state?.settings?.language || 'auto', key, vars, nav) : key;
  }

  const esc = s => String(s ?? '')
    .replaceAll('&', '&amp;').replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;').replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
  const safeColor = (c, fb = '#64748b') => {
    const s = String(c ?? '').trim();
    return /^#[0-9a-fA-F]{3,8}$/.test(s) || s === 'currentColor' ? s : fb;
  };
  const safeLevel = v => Math.max(0, Math.min(4, Math.trunc(Number(v) || 0)));
  const verdictColor = v => (
    v === 'routed-legacy' ? '#ef4444'
      : v === 'routed-weak' ? '#d97706'
        : v === 'effort-throttled' ? '#d97706'
          : v === 'invalid' ? '#64748b'
            : '#10b981'
  );
  const verdictBg = v => (
    v === 'routed-legacy' ? 'rgba(239,68,68,0.14)'
      : v === 'routed-weak' || v === 'effort-throttled' ? 'rgba(245,158,11,0.14)'
        : v === 'invalid' ? 'rgba(100,116,139,0.14)'
          : 'rgba(16,185,129,0.12)'
  );

  function fmtTokens(n) {
    const v = Number(n) || 0;
    const unit = state?.settings?.tokenUnit || 'compact';
    if (unit === 'zh') {
      const lang = activeLang();
      const wan = lang === 'zh-TW' ? '萬' : '万';
      const yi = lang === 'zh-TW' ? '億' : '亿';
      if (v >= 1e8) return `${(v / 1e8).toFixed(2).replace(/\.0+$/, '')}${yi}`;
      if (v >= 1e4) return `${(v / 1e4).toFixed(1).replace(/\.0+$/, '')}${wan}`;
      return String(Math.round(v));
    }
    if (v >= 1e9) return `${(v / 1e9).toFixed(2)}B`;
    if (v >= 1e6) return `${(v / 1e6).toFixed(2)}M`;
    if (v >= 1e3) return `${(v / 1e3).toFixed(1)}K`;
    return String(Math.round(v));
  }

  function fmtMoney(usd) {
    const cur = state?.settings?.currency || 'USD';
    const rate = state?.fxRates?.[cur] ?? 1;
    const syms = { USD: '$', CNY: '¥', HKD: 'HK$', TWD: 'NT$', EUR: '€', GBP: '£', JPY: '¥', KRW: '₩', THB: '฿', SGD: 'S$', CAD: 'C$', AUD: 'A$', BRL: 'R$', TRY: '₺', VND: '₫', RUB: '₽' };
    return `${syms[cur] || '$'}${((Number(usd) || 0) * rate).toFixed(2)}`;
  }

  function fmtCountdown(unixSec) {
    if (!unixSec) return '--';
    const diff = Math.max(0, unixSec * 1000 - Date.now());
    const mins = Math.floor(diff / 60000);
    const d = Math.floor(mins / 1440), h = Math.floor((mins % 1440) / 60), m = mins % 60;
    return d > 0 ? `${d}d ${h}h` : (h > 0 ? `${h}h ${m}m` : `${m}m`);
  }

  function currentThemeMode() {
    const t = state?.settings?.theme || 'auto';
    if (t === 'light' || t === 'dark') return t;
    return document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light';
  }

  function detectActiveThreadId() {
    const activeRow = document.querySelector('[data-app-action-sidebar-thread-active="true"]');
    if (activeRow) {
      const a = activeRow.getAttribute('data-sidebar-archive-thread-id');
      if (a) return a.trim();
      const raw = activeRow.getAttribute('data-app-action-sidebar-thread-id') || '';
      if (raw) return raw.replace(/^local:/, '').trim();
    }
    const urlMatch = location.href.match(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i);
    return urlMatch ? urlMatch[0] : '';
  }

  // --- 3. Native Page Style Sheet (Beams, Halos, Bubbles, Fonts, Compact, Themes) ---
  function resolveBubbleColor(s) {
    const presets = {
      accent: 'var(--text-accent, #635bff)',
      slate: '#64748b',
      ocean: '#0ea5e9',
      sage: '#10b981',
      sand: '#d97706',
      plum: '#8b5cf6',
      custom: s.userBubbleCustomColor || '#6d5ef8'
    };
    return presets[s.userBubblePreset] || presets.accent;
  }

  function resolveBeamColors(palette) {
    const map = {
      indigo: ['#635bff', '#3b82f6', '#14b8a6'],
      aurora: ['#22c55e', '#14b8a6', '#8b5cf6'],
      colorful: ['#f43f5e', '#f59e0b', '#3b82f6'],
      neon: ['#ec4899', '#8b5cf6', '#06b6d4'],
      accent: ['#635bff', '#818cf8', '#635bff'],
      quota: ['#10b981', '#f59e0b', '#ef4444']
    };
    return map[palette] || map.indigo;
  }

  function ensureNativeStyle() {
    let el = document.getElementById(STYLE_ID);
    if (!el) {
      el = document.createElement('style');
      el.id = STYLE_ID;
      document.head.appendChild(el);
    }
    const dark = currentThemeMode() === 'dark';
    const nextThemeAttr = dark ? 'dark' : 'light';
    if (document.documentElement.getAttribute('data-pt-theme') !== nextThemeAttr) {
      document.documentElement.setAttribute('data-pt-theme', nextThemeAttr);
    }
    const s = state?.settings || {};
    if (s.enabled === false) {
      if (el.textContent !== '') el.textContent = '';
      return;
    }

    const runningIds = new Set(
      (state?.live?.activeThreads || [])
        .filter(t => t.status === 'running' || t.status === 'compacting')
        .map(t => t.threadId)
    );
    const activeTid = state?.activeSession?.threadId || '';
    const isActiveRunning = Boolean(activeTid && runningIds.has(activeTid));
    const [c1, c2, c3] = resolveBeamColors(s.workingBeamPalette);
    const beamDur = `${(2.2 / Math.max(0.25, Number(s.workingBeamSpeed) || 1)).toFixed(2)}s`;

    const parts = [];
    parts.push(`
      html[data-pt-workspace-open="true"] [${MAIN_FRAME_ATTR}="1"] {
        position: relative !important;
      }
      html[data-pt-workspace-open="true"] [${MAIN_FRAME_ATTR}="1"] > :not(#${WORKSPACE_ID}):not(#${RIGHT_DRAWER_ID}) {
        visibility: hidden !important;
        pointer-events: none !important;
      }
      html[data-pt-workspace-open="true"] [data-app-shell-main-titlebar="true"] {
        visibility: hidden !important;
        pointer-events: none !important;
      }
      html[data-pt-workspace-open="true"] [data-app-shell-fade="true"] {
        opacity: 0 !important;
        pointer-events: none !important;
      }
      html[data-pt-workspace-open="true"][data-pt-theme="dark"] [data-app-shell-main-surface],
      html[data-pt-workspace-open="true"][data-pt-theme="dark"] [${MAIN_FRAME_ATTR}="1"] {
        background: #111318 !important;
      }
      html[data-pt-workspace-open="true"][data-pt-theme="dark"] header[data-app-shell-titlebar] [data-app-shell-header-slot="end"] button {
        color: #eef2f8 !important;
      }
      [${COMPOSER_ATTR}="1"] {
        display: inline-flex; align-items: center; gap: 1px; margin-inline: 2px auto;
        padding: 0; border: 0; background: transparent;
        font-size: 12px; line-height: 1;
        color: var(--color-text-secondary, var(--app-color-text-secondary, rgba(26,28,31,0.65)));
        user-select: none; flex: 0 1 auto; min-width: 0; overflow: hidden;
      }
      [${COMPOSER_ATTR}="1"] .pt-chip {
        display: inline-flex; align-items: center; gap: 3px; height: 26px; padding: 0 4px;
        border-radius: 9999px; border: 0; background: transparent; color: inherit;
        font: inherit; cursor: pointer; white-space: nowrap; font-variant-numeric: tabular-nums;
        flex: none;
        transition: background-color 120ms ease, color 120ms ease;
      }
      [${COMPOSER_ATTR}="1"] .pt-chip:hover {
        background: var(--color-background-secondary-soft, rgba(26,28,31,0.055));
        color: var(--color-text-primary, inherit);
      }
      [${COMPOSER_ATTR}="1"] [data-pt-chip="git"] {
        flex: 0 1 auto; min-width: 0;
      }
      [${COMPOSER_ATTR}="1"] [data-pt-chip="git"] .pt-chip-lbl {
        max-width: 78px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
      }
      [${COMPOSER_ATTR}="1"] [data-pt-chip="prompts"] {
        flex: none; padding: 0 5px;
      }
      [${COMPOSER_ATTR}="1"][data-pt-hide-git="1"] [data-pt-chip="git"] { display: none !important; }
      [${COMPOSER_ATTR}="1"][data-pt-hide-speed="1"] [data-pt-chip="speed"] { display: none !important; }
      @media (max-width: 1020px) {
        [${COMPOSER_ATTR}="1"] [data-pt-chip="git"] { display: none !important; }
      }
      @media (max-width: 820px) {
        [${COMPOSER_ATTR}="1"] [data-pt-chip="speed"] { display: none !important; }
      }
      [${NAV_ATTR}="1"][data-pt-open="true"] {
        background: var(--color-background-secondary-soft-hover, rgba(91,91,214,0.12)) !important;
        font-weight: 600;
      }
      [${MONITOR_ATTR}="1"] {
        margin: 4px 8px 8px; padding: 7px 9px; border-radius: 9px;
        border: 1px solid rgba(91,91,214,0.24);
        background: rgba(91,91,214,0.07);
        font-size: 11.5px; display: flex; flex-direction: column; gap: 4px;
      }
      [${RIGHT_BTN_ATTR}="1"] {
        position: relative; width: 28px; height: 28px; padding: 0; border: 0; border-radius: 9999px;
        background: transparent;
        color: var(--color-text-secondary, var(--app-color-text-secondary, rgba(26,28,31,0.65)));
        display: inline-flex; align-items: center; justify-content: center;
        cursor: pointer; flex: none;
        -webkit-app-region: no-drag; app-region: no-drag;
        transition: background-color 120ms ease, color 120ms ease;
      }
      [${RIGHT_BTN_ATTR}="1"]:hover {
        background: var(--color-background-secondary-soft, rgba(26,28,31,0.06));
        color: var(--color-text-primary, inherit);
      }
      [${RIGHT_BTN_ATTR}="1"][aria-pressed="true"] {
        background: color-mix(in srgb, #5b5bd6 12%, transparent);
        color: #5b5bd6;
      }
      [${RIGHT_BTN_ATTR}="1"] .pt-rbtn-dot {
        position: absolute; right: 4px; bottom: 4px; width: 5.5px; height: 5.5px; border-radius: 50%;
        box-shadow: 0 0 0 1.5px var(--color-surface, #ffffff);
      }
      @keyframes ptUpdPulse {
        0%, 100% { opacity: 1; }
        50% { opacity: 0.72; }
      }
      [${UPDATE_PILL_ATTR}="1"] {
        display: inline-flex; align-items: center; gap: 5px; flex: none;
        height: 24px; padding: 0 10px; margin-right: 4px; border: 0; border-radius: 9999px;
        background: linear-gradient(135deg, #2563eb 0%, #3b82f6 100%);
        color: #ffffff; font: 600 11.5px/1 -apple-system, BlinkMacSystemFont, "SF Pro Text", "Segoe UI", sans-serif;
        letter-spacing: -0.01em; white-space: nowrap; cursor: pointer;
        box-shadow: 0 1px 2px rgba(37,99,235,0.28), 0 0 0 1px rgba(255,255,255,0.16) inset;
        -webkit-app-region: no-drag; app-region: no-drag;
        transition: filter 120ms ease, transform 120ms ease, box-shadow 120ms ease;
      }
      [${UPDATE_PILL_ATTR}="1"]:hover:not(:disabled) {
        filter: brightness(1.08);
        box-shadow: 0 2px 6px rgba(37,99,235,0.38), 0 0 0 1px rgba(255,255,255,0.22) inset;
      }
      [${UPDATE_PILL_ATTR}="1"]:active:not(:disabled) {
        transform: scale(0.97);
      }
      [${UPDATE_PILL_ATTR}="1"]:disabled {
        cursor: wait;
        animation: ptUpdPulse 1.2s ease-in-out infinite;
      }
      [${UPDATE_PILL_ATTR}="1"][data-pt-error="1"] {
        background: linear-gradient(135deg, #dc2626 0%, #ef4444 100%);
        box-shadow: 0 1px 2px rgba(220,38,38,0.32), 0 0 0 1px rgba(255,255,255,0.18) inset;
      }
      [${UPDATE_PILL_ATTR}="1"][data-pt-fixed="1"] {
        position: fixed; top: 9px; right: 16px; margin-right: 0; z-index: 2147482600;
      }
      [${UPDATE_PILL_ATTR}="1"] svg {
        width: 12px; height: 12px; flex: none;
      }
      [data-pt-date-badge="1"] {
        font-size: 10.5px; opacity: 0.58; margin-right: 4px; font-variant-numeric: tabular-nums; flex: none;
      }
      @keyframes ptBeamDash {
        from { stroke-dashoffset: 0; }
        to { stroke-dashoffset: -100; }
      }
      [${HALO_ATTR}="1"] {
        position: absolute; inset: 0; pointer-events: none; border-radius: inherit; z-index: 2; overflow: visible;
      }
      [${HALO_ATTR}="1"] svg {
        position: absolute; inset: -3px; width: calc(100% + 6px); height: calc(100% + 6px);
        pointer-events: none; overflow: visible; display: block;
      }
      [${HALO_ATTR}="1"] .pt-beam-arc {
        animation: ptBeamDash ${beamDur} linear infinite;
      }
      html[data-pt-zen="true"] aside.app-shell-left-panel {
        display: none !important;
      }
      html[data-pt-zen="true"] main {
        border-radius: 0 !important;
      }
      #${ZEN_EXIT_ID} {
        position: fixed; bottom: 16px; left: 16px; z-index: 2147482600;
        display: inline-flex; align-items: center; gap: 6px; height: 28px; padding: 0 11px;
        border-radius: 9999px; border: 1px solid rgba(91,91,214,0.38);
        background: ${dark ? 'rgba(24,27,34,0.94)' : 'rgba(255,255,255,0.94)'};
        color: ${dark ? '#eef2f8' : '#1a1c1f'}; font: 500 12px/1 -apple-system, sans-serif;
        cursor: pointer; box-shadow: 0 4px 14px rgba(0,0,0,${dark ? '0.38' : '0.12'});
        -webkit-app-region: no-drag; app-region: no-drag;
      }
      #${ZEN_EXIT_ID}:hover { border-color: #5b5bd6; }
      #${OUTLINE_ID} {
        position: fixed; right: 8px; top: 50%; transform: translateY(-50%); z-index: 2147480500;
        display: flex; flex-direction: column; align-items: flex-end; gap: 5px;
        padding: 8px 4px; max-height: 55vh; overflow-y: auto; scrollbar-width: none;
      }
      #${OUTLINE_ID}::-webkit-scrollbar { display: none; }
      #${OUTLINE_ID} .pt-ol-pip {
        width: 10px; height: 3px; border: 0; border-radius: 9999px; padding: 0;
        background: rgba(127,127,127,0.34); cursor: pointer;
        transition: width 140ms ease, background-color 140ms ease;
      }
      #${OUTLINE_ID}:hover .pt-ol-pip { width: 14px; }
      #${OUTLINE_ID} .pt-ol-pip:hover { width: 20px; background: #5b5bd6; }
    `);

    if (s.customFont) {
      parts.push(`body, .ProseMirror { font-family: ${JSON.stringify(s.customFont)}, -apple-system, BlinkMacSystemFont, sans-serif !important; }`);
    }
    if (s.customFontWeight > 0) {
      parts.push(`body { font-weight: ${Number(s.customFontWeight)} !important; }`);
    }
    if (s.compactLayout) {
      parts.push(`.ProseMirror { line-height: 1.42 !important; } article, [data-message-author-role] { padding-top: 6px !important; padding-bottom: 6px !important; }`);
    }
    if (s.userBubbleTint) {
      const tint = resolveBubbleColor(s);
      const str = Number(s.userBubbleStrength) || 16;
      parts.push(`
        [data-message-author-role="user"] {
          background: color-mix(in srgb, ${tint} ${str}%, transparent) !important;
          border: 1px solid color-mix(in srgb, ${tint} ${Math.min(55, str + 16)}%, transparent) !important;
          border-radius: 12px !important;
        }
      `);
    }
    if (s.sidebarRunningGlow !== false && runningIds.size > 0) {
      const styleMode = s.sidebarBeamStyle || 'sweep';
      for (const tid of runningIds) {
        const safe = CSS.escape(tid);
        if (styleMode === 'pulse-outside') {
          parts.push(`[data-sidebar-archive-thread-id="${safe}"] { box-shadow: 0 0 0 1.5px rgba(91,91,214,0.55); border-radius: 8px; }`);
        } else if (styleMode === 'pulse-inner') {
          parts.push(`[data-sidebar-archive-thread-id="${safe}"] { box-shadow: inset 0 0 12px rgba(91,91,214,0.22); border-radius: 8px; }`);
        } else {
          parts.push(`[data-sidebar-archive-thread-id="${safe}"] { box-shadow: inset 0 -2px 0 #5b5bd6; background: rgba(91,91,214,0.08); }`);
        }
      }
    }

    const activeTheme = (state?.themes || []).find(t => t.id === s.activeThemeId);
    if (activeTheme?.css) parts.push(activeTheme.css);
    if (s.customCssEnabled && s.customCss) parts.push(s.customCss);

    const nextCss = parts.join('\n');
    if (el.textContent !== nextCss) el.textContent = nextCss;
  }

  function applyTitleBadge() {
    const s = state?.settings || {};
    const count = Number(state?.live?.unreadFinished) || 0;
    const clean = document.title.replace(TITLE_BADGE_RE, '');
    const next = (s.enabled !== false && s.hooksUnreadBadge !== false && count > 0) ? `(${count}) ${clean}` : clean;
    if (document.title !== next) document.title = next;
  }

  // --- 4. SVG Helpers ---
  function donutSvg(pct, color, size = 15) {
    const p = Math.max(0, Math.min(100, Number(pct) || 0));
    const r = 5.5, c = 2 * Math.PI * r;
    return `<svg width="${size}" height="${size}" viewBox="0 0 16 16" style="flex:none"><circle cx="8" cy="8" r="${r}" fill="none" stroke="currentColor" stroke-opacity="0.2" stroke-width="2"/><circle cx="8" cy="8" r="${r}" fill="none" stroke="${color}" stroke-width="2" stroke-dasharray="${((p / 100) * c).toFixed(1)} ${c.toFixed(1)}" stroke-linecap="round" transform="rotate(-90 8 8)"/></svg>`;
  }

  function dualQuotaSvg(weeklyRem, fiveRem, mutedTone = false, size = 15) {
    const w = Math.max(0, Math.min(100, Number(weeklyRem) || 0));
    const f = Math.max(0, Math.min(100, Number(fiveRem) || 0));
    const ro = 6, co = 2 * Math.PI * ro, ri = 3.2, ci = 2 * Math.PI * ri;
    const wc = mutedTone ? 'currentColor' : (w <= 15 ? '#ef4444' : w <= 35 ? '#f59e0b' : '#635bff');
    const fc = mutedTone ? 'currentColor' : (f <= 15 ? '#ef4444' : f <= 35 ? '#f59e0b' : '#14b8a6');
    return `<svg width="${size}" height="${size}" viewBox="0 0 16 16" style="flex:none"><circle cx="8" cy="8" r="${ro}" fill="none" stroke="currentColor" stroke-opacity="0.18" stroke-width="1.8"/><circle cx="8" cy="8" r="${ro}" fill="none" stroke="${wc}" stroke-width="1.8" stroke-dasharray="${((w / 100) * co).toFixed(1)} ${co.toFixed(1)}" stroke-linecap="round" transform="rotate(-90 8 8)"/><circle cx="8" cy="8" r="${ri}" fill="none" stroke="currentColor" stroke-opacity="0.16" stroke-width="1.6"/><circle cx="8" cy="8" r="${ri}" fill="none" stroke="${fc}" stroke-width="1.6" stroke-dasharray="${((f / 100) * ci).toFixed(1)} ${ci.toFixed(1)}" stroke-linecap="round" transform="rotate(-90 8 8)"/></svg>`;
  }

  function gitBranchSvg(size = 13) {
    return `<svg width="${size}" height="${size}" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" style="flex:none;opacity:0.85;"><circle cx="4.5" cy="3.5" r="1.75"/><circle cx="11.5" cy="5.5" r="1.75"/><circle cx="4.5" cy="12.5" r="1.75"/><path d="M4.5 5.25v5.5M11.5 7.25c0 2.5-7 1.25-7 3.75"/></svg>`;
  }

  function boltSvg(size = 13) {
    return `<svg width="${size}" height="${size}" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" style="flex:none;opacity:0.82;"><path d="M9 1.75L3.75 9h4l-1 5.25L12.25 7h-4L9 1.75Z"/></svg>`;
  }

  function rightPanelSvg(size = 15) {
    return `<svg width="${size}" height="${size}" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" style="flex:none;"><rect x="1.75" y="2.5" width="12.5" height="11" rx="2.2"/><path d="M10.25 2.5v11"/></svg>`;
  }

  function promptsSvg(size = 13) {
    return `<svg width="${size}" height="${size}" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.45" stroke-linecap="round" stroke-linejoin="round" style="flex:none;opacity:0.85;"><path d="M3 2.75A1.25 1.25 0 0 1 4.25 1.5h7.5A1.25 1.25 0 0 1 13 2.75v10.5l-5-3-5 3V2.75Z"/></svg>`;
  }

  function sharpSvg(color = 'currentColor', size = 13) {
    return `<svg width="${size}" height="${size}" viewBox="0 0 16 16" fill="none" stroke="${color}" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" style="flex:none;"><path d="M3 11.5a5 5 0 1 1 10 0"/><path d="M8 8.5l2.6-2.8"/><circle cx="8" cy="11.5" r="1" fill="${color}" stroke="none"/></svg>`;
  }

  function sharpnessSignature(sharp) {
    return `${Boolean(sharp?.running)}:${sharp?.runState?.stage || ''}:${sharp?.runState?.trial || 0}:${sharp?.latest?.id || ''}:${sharp?.totalRuns || 0}`;
  }

  function stopSharpnessTick() {
    if (sharpnessTickTimer) {
      clearInterval(sharpnessTickTimer);
      sharpnessTickTimer = null;
    }
  }

  function ensureSharpnessTick() {
    if (!disposed && workspaceOpen && activeTab === 'overview' && (sharpnessRunning || state?.sharpness?.running)) {
      if (!sharpnessTickTimer) sharpnessTickTimer = setInterval(syncSharpnessProgressDom, 250);
    }
  }

  function syncSharpnessProgressDom() {
    if (disposed || !workspaceOpen || (!sharpnessRunning && !state?.sharpness?.running)) {
      stopSharpnessTick();
      return;
    }
    const host = document.getElementById(WORKSPACE_ID);
    const sh = host?.shadowRoot;
    if (!sh) return;
    const runSt = state?.sharpness?.runState;
    const started = Number(runSt?.startedAt || sharpnessStartedAt || 0);
    if (!started) return;
    const sec = Math.max(0.1, (Date.now() - started) / 1000);
    const el = sh.getElementById('pt-sharp-elapsed');
    if (el) el.textContent = tr('sharpElapsed', { sec: sec.toFixed(1) });
    const fill = sh.getElementById('pt-sharp-prog-fill');
    if (fill && runSt?.stage !== 'preparing' && runSt?.stage !== 'grading') {
      const trial = Math.max(1, Number(runSt?.trial) || 1);
      const total = Math.max(1, Number(runSt?.totalTrials) || (sharpnessMode === 'deep' ? 3 : 1));
      const basePct = ((trial - 1) / total) * 100;
      const trialSpan = 100 / total;
      const innerPct = Math.min(86, 18 + Math.round(sec * 3.1));
      fill.style.width = `${Math.min(96, Math.round(basePct + (innerPct / 100) * trialSpan))}%`;
    }
  }

  async function triggerSharpnessProbe(model = '', mode = sharpnessMode) {
    if (sharpnessRunning || state?.sharpness?.running) return;
    const normMode = mode === 'deep' ? 'deep' : 'fast';
    sharpnessRunning = true;
    sharpnessStartedAt = Date.now();
    sharpnessError = '';
    stopSharpnessTick();
    sharpnessTickTimer = setInterval(syncSharpnessProgressDom, 250);
    renderAllAnchors();
    if (workspaceOpen) void renderWorkspaceOverlay();
    try {
      const res = await rpc('runSharpnessProbe', { model: model || '', mode: normMode }, normMode === 'deep' ? 300000 : 120000);
      if (res?.summary) {
        state = { ...state, sharpness: res.summary };
      }
      if (!res?.ok) {
        sharpnessError = res?.error || 'Probe failed';
      }
    } catch (err) {
      sharpnessError = err?.message || String(err);
    } finally {
      sharpnessRunning = false;
      sharpnessStartedAt = 0;
      stopSharpnessTick();
      renderAllAnchors();
      if (workspaceOpen) void renderWorkspaceOverlay();
    }
  }

  function renderPromptVars(template) {
    const sess = state?.activeSession || {};
    const now = new Date();
    const dateStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
    const cwd = sess.cwd || '';
    const map = {
      branch: sess.gitBranch || 'main',
      cwd,
      project: cwd ? cwd.split('/').filter(Boolean).pop() : 'workspace',
      model: sess.model || 'codex',
      date: dateStr
    };
    return String(template || '').replace(/\{\{\s*(branch|cwd|project|model|date)\s*\}\}/g, (_, k) => map[k] ?? '');
  }

  function insertTextIntoEditor(text) {
    const rendered = renderPromptVars(text);
    const applyFocusAndInsert = () => {
      const editor = findVisibleEditor();
      if (!editor) return false;
      editor.focus();
      const ok = document.execCommand('insertText', false, rendered);
      if (!ok) {
        editor.textContent = rendered;
        editor.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText', data: rendered }));
      }
      return true;
    };
    if (workspaceOpen) {
      void toggleWorkspace(false).then(() => setTimeout(applyFocusAndInsert, 60));
    } else {
      closePopover();
      closeCommandPalette();
      setTimeout(applyFocusAndInsert, 20);
    }
  }

  function playChime(preset = state?.settings?.soundPreset || 'chime') {
    try {
      const Ctx = globalThis.AudioContext || globalThis.webkitAudioContext;
      if (!Ctx) return;
      if (!audioCtx) audioCtx = new Ctx();
      if (audioCtx.state === 'suspended') void audioCtx.resume().catch(() => {});
      const t0 = audioCtx.currentTime;
      const playTone = (freq, start, dur, type = 'sine', gain = 0.08) => {
        const osc = audioCtx.createOscillator();
        const g = audioCtx.createGain();
        osc.type = type;
        osc.frequency.setValueAtTime(freq, start);
        g.gain.setValueAtTime(0.0001, start);
        g.gain.exponentialRampToValueAtTime(gain, start + 0.015);
        g.gain.exponentialRampToValueAtTime(0.0001, start + dur);
        osc.connect(g);
        g.connect(audioCtx.destination);
        osc.start(start);
        osc.stop(start + dur + 0.02);
      };
      if (preset === 'warm') {
        playTone(110, t0, 0.28, 'triangle', 0.05);
        playTone(660, t0 + 0.08, 0.14, 'sine', 0.06);
        playTone(880, t0 + 0.2, 0.2, 'sine', 0.05);
      } else if (preset === 'retro') {
        playTone(523.25, t0, 0.09, 'square', 0.04);
        playTone(659.25, t0 + 0.08, 0.09, 'square', 0.04);
        playTone(783.99, t0 + 0.16, 0.18, 'square', 0.04);
      } else if (preset === 'subtle') {
        playTone(880, t0, 0.18, 'sine', 0.045);
      } else {
        playTone(783.99, t0, 0.18, 'sine', 0.07);
        playTone(1046.5, t0 + 0.11, 0.32, 'sine', 0.065);
      }
    } catch {}
  }

  function isVisibleElement(el) {
    if (!el || !(el instanceof Element)) return false;
    if (el.closest('.invisible, [hidden]')) return false;
    const cs = getComputedStyle(el);
    if (cs.display === 'none' || cs.visibility === 'hidden' || Number(cs.opacity) === 0) return false;
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0;
  }

  function findActiveMainContentFrame() {
    const aside = document.querySelector('aside.app-shell-left-panel');
    const asideRight = aside ? aside.getBoundingClientRect().right : 0;
    const mains = [...document.querySelectorAll('main')].filter(m => isVisibleElement(m));
    const activeMain = mains.find(m => m.getBoundingClientRect().left >= asideRight - 8)
      || mains.sort((a, b) => b.getBoundingClientRect().width - a.getBoundingClientRect().width)[0]
      || null;
    if (!activeMain) return null;
    const frame = activeMain.querySelector('.relative.isolate.flex.min-h-0.flex-1.overflow-hidden')
      || activeMain.querySelector('.flex.min-h-0.flex-1')
      || activeMain;
    return frame;
  }

  function detectSurfaceBackground() {
    const wantDark = currentThemeMode() === 'dark';
    const frame = findActiveMainContentFrame();
    const main = frame?.closest('main') || frame;
    if (main) {
      const bg = getComputedStyle(main).backgroundColor;
      const m = bg && bg.match(/rgba?\(\s*(\d+),\s*(\d+),\s*(\d+)(?:\s*,\s*([0-9.]+))?\s*\)/);
      const alpha = m && m[4] !== undefined ? Number(m[4]) : 1;
      if (m && alpha >= 0.98 && bg !== 'transparent') {
        const lum = 0.2126 * Number(m[1]) + 0.7152 * Number(m[2]) + 0.0722 * Number(m[3]);
        if ((lum < 128) === wantDark) return bg;
      }
    }
    return wantDark ? '#111318' : '#ffffff';
  }
  // --- 5. Left Sidebar Anchors (Powertools Entry + Active Monitor Group + Dates) ---
  function mountSidebarAnchors() {
    const aside = document.querySelector('aside.app-shell-left-panel');
    if (!aside) return false;
    const s = state?.settings || {};

    let btn = aside.querySelector(`[${NAV_ATTR}="1"]`);
    if (!btn) {
      const sidebarButtons = [...aside.querySelectorAll('button.sidebar-item')];
      const anchorBtn = sidebarButtons.find(b => /插件|Plugins|代码审查|Code Review|更多|More/i.test(b.innerText || '')) || sidebarButtons[sidebarButtons.length - 1];
      const navGroup = anchorBtn?.parentElement;
      if (!navGroup) return false;

      btn = document.createElement('button');
      btn.type = 'button';
      btn.setAttribute(NAV_ATTR, '1');
      btn.className = anchorBtn.className || 'sidebar-item flex w-full items-center gap-2 text-sm';
      btn.innerHTML = `
        <div class="flex min-w-0 items-center gap-nav-row-content text-base flex-1" style="display:flex;align-items:center;gap:8px;width:100%;min-width:0;">
          <span style="display:inline-flex;align-items:center;justify-content:center;width:16px;height:16px;flex:none;">
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="9" stroke-opacity="0.35"/><path d="M13 3L7 13h5l-1 8 6-10h-5l1-8z" fill="currentColor" stroke="none"/></svg>
          </span>
          <span style="flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;text-align:left;">Powertools</span>
          <span data-pt-nav-meta="1" style="font-size:11px;opacity:0.68;font-variant-numeric:tabular-nums;"></span>
        </div>
      `;
      btn.addEventListener('click', e => {
        e.preventDefault();
        e.stopPropagation();
        void toggleWorkspace(!workspaceOpen);
      });
      navGroup.appendChild(btn);

      if (!aside.dataset.ptCloseBound || boundAsideEl !== aside) {
        if (boundAsideEl && boundAsideClickHandler) {
          boundAsideEl.removeEventListener('click', boundAsideClickHandler, true);
          delete boundAsideEl.dataset.ptCloseBound;
        }
        aside.dataset.ptCloseBound = '1';
        boundAsideEl = aside;
        boundAsideClickHandler = e => {
          if (disposed) return;
          const t = e.target;
          if (!(t instanceof Element) || t.closest(`[${NAV_ATTR}="1"]`)) return;
          if (t.closest('button, a, [data-sidebar-archive-thread-id]') && workspaceOpen) {
            void toggleWorkspace(false);
          }
        };
        aside.addEventListener('click', boundAsideClickHandler, true);
      }
    }

    btn.setAttribute('data-pt-open', workspaceOpen ? 'true' : 'false');
    const metaEl = btn.querySelector('[data-pt-nav-meta="1"]');
    if (metaEl) {
      const unread = Number(state?.live?.unreadFinished) || 0;
      const wkRem = state?.quota?.weekly?.remainingPercent;
      if (s.enabled === false) {
        metaEl.textContent = 'off';
        metaEl.style.color = '';
      } else if (unread > 0) {
        metaEl.textContent = `● ${unread}`;
        metaEl.style.color = '#ef4444';
      } else if (wkRem != null) {
        metaEl.textContent = `${wkRem}%`;
        metaEl.style.color = '';
      } else {
        metaEl.textContent = '';
      }
    }

    // Active Monitor Group (only visible when threads are running)
    const running = (state?.live?.activeThreads || []).filter(t => t.status === 'running' || t.status === 'compacting');
    let mon = aside.querySelector(`[${MONITOR_ATTR}="1"]`);
    if (s.enabled !== false && s.sidebarMonitorGroup !== false && running.length > 0) {
      if (!mon) {
        mon = document.createElement('div');
        mon.setAttribute(MONITOR_ATTR, '1');
        btn.parentElement?.insertAdjacentElement('afterend', mon);
      }
      mon.innerHTML = `<div style="font-weight:600;display:flex;justify-content:space-between;"><span>${esc(tr('monRunning', { n: running.length }))}</span></div>` +
        running.slice(0, 3).map(t => `<div style="opacity:0.85;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">• ${esc(String(t.threadId || '').slice(0, 8))} · ${esc(t.currentTool || (t.status === 'compacting' ? tr('monCompacting') : 'thinking'))}</div>`).join('');
    } else if (mon) {
      mon.remove();
    }

    // Optional MM-DD Date Prefix
    const dateEnabled = s.enabled !== false && Boolean(s.sidebarDatePrefix);
    const map = state?.threadDates || {};
    for (const row of aside.querySelectorAll('[data-sidebar-archive-thread-id]')) {
      const existing = row.querySelector('[data-pt-date-badge="1"]');
      if (!dateEnabled) { if (existing) existing.remove(); continue; }
      const tid = row.getAttribute('data-sidebar-archive-thread-id');
      const d = tid ? map[tid] : '';
      if (!d) { if (existing) existing.remove(); continue; }
      if (existing) { if (existing.textContent !== d) existing.textContent = d; continue; }
      const targetBtn = row.querySelector('button') || row;
      const span = document.createElement('span');
      span.setAttribute('data-pt-date-badge', '1');
      span.textContent = d;
      targetBtn.insertBefore(span, targetBtn.firstChild);
    }
    return true;
  }

  // --- 6. Composer Bar, Outer Halo/Beam, Pixel Mascots & Popovers ---
  let haloResizeObs = null;
  let lastHaloCard = null;

  function findVisibleEditor() {
    for (const ed of document.querySelectorAll('.ProseMirror[role="textbox"]')) {
      const r = ed.getBoundingClientRect();
      if (r.width > 0 && r.height > 0) return ed;
    }
    return null;
  }

  function findVisibleComposerCard() {
    const ed = findVisibleEditor();
    if (!ed) return null;
    let cur = ed;
    for (let i = 0; i < 12 && cur; i++) {
      if (typeof cur.className === 'string' && (cur.className.includes('ComposerSurface') || cur.className.includes('ComposerLayoutBody'))) {
        const r = cur.getBoundingClientRect();
        if (r.width > 0 && r.height > 0) return cur;
      }
      cur = cur.parentElement;
    }
    return null;
  }

  function findComposerActionBar() {
    const editor = findVisibleEditor();
    if (!editor) return null;
    let cur = editor;
    for (let i = 0; i < 10 && cur; i++) {
      const footerBar = cur.querySelector('.col-span-full.row-start-2');
      if (footerBar && footerBar.children.length >= 2) {
        const r = footerBar.getBoundingClientRect();
        if (r.width > 0 && r.height > 0) return footerBar;
      }
      cur = cur.parentElement;
    }
    return null;
  }

  function drawComposerPerimeter(card, haloWrap) {
    if (!card || !haloWrap) return;
    const s = state?.settings || {};
    const runningIds = new Set(
      (state?.live?.activeThreads || [])
        .filter(t => t.status === 'running' || t.status === 'compacting')
        .map(t => t.threadId)
    );
    const activeTid = state?.activeSession?.threadId || '';
    const isWorkingBeam = Boolean(s.enabled !== false && s.workingComposerBeam && activeTid && runningIds.has(activeTid) && !document.hidden);
    const isQuotaHalo = Boolean(s.enabled !== false && !isWorkingBeam && s.composerQuotaHalo && state?.quota?.weekly);
    if (!isWorkingBeam && !isQuotaHalo) {
      if (haloWrap.dataset.ptSig !== '') {
        haloWrap.dataset.ptSig = '';
        haloWrap.innerHTML = '';
      }
      return;
    }

    const w = card.offsetWidth;
    const h = card.offsetHeight;
    if (w <= 0 || h <= 0) return;
    const rawR = parseFloat(getComputedStyle(card).borderRadius) || 22;
    const rx = Math.max(4, Math.min(rawR, w / 2, h / 2));
    const pad = 3;
    const vbW = w + pad * 2;
    const vbH = h + pad * 2;

    if (isWorkingBeam) {
      const [c1, c2, c3] = resolveBeamColors(s.workingBeamPalette);
      const sig = `beam:${w}x${h}:${rx.toFixed(1)}:${c1}:${c2}:${c3}`;
      if (haloWrap.dataset.ptSig === sig) return;
      haloWrap.dataset.ptSig = sig;
      haloWrap.innerHTML = `
        <svg viewBox="0 0 ${vbW} ${vbH}" aria-hidden="true">
          <defs>
            <linearGradient id="pt-beam-grad" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stop-color="${c1}"/>
              <stop offset="50%" stop-color="${c2}"/>
              <stop offset="100%" stop-color="${c3}"/>
            </linearGradient>
          </defs>
          <rect x="${pad}" y="${pad}" width="${w}" height="${h}" rx="${rx}" ry="${rx}" pathLength="100" fill="none" stroke="url(#pt-beam-grad)" stroke-width="3.6" opacity="0.28" stroke-dasharray="28 72" stroke-linecap="round" class="pt-beam-arc" style="filter:blur(2.4px)"/>
          <rect x="${pad}" y="${pad}" width="${w}" height="${h}" rx="${rx}" ry="${rx}" pathLength="100" fill="none" stroke="url(#pt-beam-grad)" stroke-width="1.5" opacity="0.92" stroke-dasharray="28 72" stroke-linecap="round" class="pt-beam-arc"/>
        </svg>
      `;
    } else {
      const rem = Math.max(0, Math.min(100, Number(state.quota.weekly.remainingPercent) || 0));
      const mono = s.composerQuotaHaloTone === 'monochrome';
      const dark = currentThemeMode() === 'dark';
      const sig = `quota:${w}x${h}:${rx.toFixed(1)}:${rem.toFixed(1)}:${mono}:${dark}`;
      if (haloWrap.dataset.ptSig === sig) return;
      haloWrap.dataset.ptSig = sig;
      const trackColor = dark ? 'rgba(255,255,255,0.1)' : 'rgba(26,28,31,0.09)';
      const strokeColor = mono
        ? (dark ? 'rgba(226,232,240,0.68)' : 'rgba(71,85,105,0.58)')
        : (rem <= 15 ? '#ef4444' : rem <= 35 ? '#f59e0b' : '#14b8a6');
      haloWrap.innerHTML = `
        <svg viewBox="0 0 ${vbW} ${vbH}" aria-hidden="true">
          <rect x="${pad}" y="${pad}" width="${w}" height="${h}" rx="${rx}" ry="${rx}" fill="none" stroke="${trackColor}" stroke-width="1.25"/>
          <rect x="${pad}" y="${pad}" width="${w}" height="${h}" rx="${rx}" ry="${rx}" pathLength="100" fill="none" stroke="${strokeColor}" stroke-width="3" opacity="0.22" stroke-dasharray="${rem.toFixed(2)} ${(100 - rem).toFixed(2)}" stroke-linecap="round" style="filter:blur(2.2px)"/>
          <rect x="${pad}" y="${pad}" width="${w}" height="${h}" rx="${rx}" ry="${rx}" pathLength="100" fill="none" stroke="${strokeColor}" stroke-width="1.45" opacity="0.86" stroke-dasharray="${rem.toFixed(2)} ${(100 - rem).toFixed(2)}" stroke-linecap="round"/>
        </svg>
      `;
    }
  }

  function mountComposerPerimeter() {
    const s = state?.settings || {};
    const card = findVisibleComposerCard();
    const runningIds = new Set(
      (state?.live?.activeThreads || [])
        .filter(t => t.status === 'running' || t.status === 'compacting')
        .map(t => t.threadId)
    );
    const activeTid = state?.activeSession?.threadId || '';
    const needHalo = Boolean(
      card && s.enabled !== false && (
        (s.workingComposerBeam && activeTid && runningIds.has(activeTid) && !document.hidden) ||
        (s.composerQuotaHalo && state?.quota?.weekly)
      )
    );
    for (const old of document.querySelectorAll(`[${HALO_ATTR}="1"]`)) {
      if (!needHalo || !card || !card.contains(old)) old.remove();
    }
    if (!needHalo || !card) {
      if (haloResizeObs) { haloResizeObs.disconnect(); haloResizeObs = null; }
      lastHaloCard = null;
      return;
    }
    if (getComputedStyle(card).position === 'static') card.style.position = 'relative';
    let haloWrap = card.querySelector(`[${HALO_ATTR}="1"]`);
    if (!haloWrap) {
      haloWrap = document.createElement('div');
      haloWrap.setAttribute(HALO_ATTR, '1');
      card.appendChild(haloWrap);
    }
    if (lastHaloCard !== card) {
      if (haloResizeObs) { haloResizeObs.disconnect(); haloResizeObs = null; }
      lastHaloCard = card;
      if (typeof ResizeObserver !== 'undefined') {
        haloResizeObs = new ResizeObserver(() => {
          const curWrap = card.querySelector(`[${HALO_ATTR}="1"]`);
          if (curWrap) drawComposerPerimeter(card, curWrap);
        });
        haloResizeObs.observe(card);
      }
    }
    drawComposerPerimeter(card, haloWrap);
  }

  function mountPixelMascots() {
    const s = state?.settings || {};
    const card = findVisibleComposerCard();
    const needMascots = Boolean(s.enabled !== false && s.activeThemeId === 'pixel-mascots' && card);
    for (const old of document.querySelectorAll(`[${MASCOT_ATTR}="1"]`)) {
      if (!needMascots || !card.contains(old)) old.remove();
    }
    if (!needMascots) return;
    let box = card.querySelector(`[${MASCOT_ATTR}="1"]`);
    if (!box) {
      box = document.createElement('div');
      box.setAttribute(MASCOT_ATTR, '1');
      box.innerHTML = `
        <svg viewBox="0 0 16 16" title="Builder"><rect x="3" y="4" width="10" height="8" rx="2" fill="#D97757"/><rect x="5" y="7" width="2" height="2" fill="#fff"/><rect x="9" y="7" width="2" height="2" fill="#fff"/><rect x="4" y="12" width="2" height="2" fill="#D97757"/><rect x="10" y="12" width="2" height="2" fill="#D97757"/></svg>
        <svg viewBox="0 0 16 16" title="Codex"><rect x="3" y="3" width="10" height="10" rx="5" fill="#10B981"/><rect x="5" y="6" width="2" height="2" fill="#fff"/><rect x="9" y="6" width="2" height="2" fill="#fff"/><rect x="6" y="10" width="4" height="1.5" fill="#fff"/></svg>
        <svg viewBox="0 0 16 16" title="Spark"><polygon points="8,1 10,6 15,8 10,10 8,15 6,10 1,8 6,6" fill="#7C6FF9"/><circle cx="6.5" cy="7.5" r="0.9" fill="#fff"/><circle cx="9.5" cy="7.5" r="0.9" fill="#fff"/></svg>
      `;
      card.appendChild(box);
    }
    const activeTid = state?.activeSession?.threadId || '';
    const running = (state?.live?.activeThreads || []).some(t => t.threadId === activeTid && (t.status === 'running' || t.status === 'compacting'));
    box.setAttribute('data-running', running ? 'true' : 'false');
  }

  function mountComposerBar() {
    const s = state?.settings || {};
    const bar = (s.enabled !== false && s.composerTelemetry !== false) ? findComposerActionBar() : null;
    for (const old of document.querySelectorAll(`[${COMPOSER_ATTR}="1"]`)) {
      if (!bar || !bar.contains(old)) old.remove();
    }
    if (!bar) return false;

    let cluster = bar.querySelector(`[${COMPOSER_ATTR}="1"]`);
    if (!cluster) {
      cluster = document.createElement('div');
      cluster.setAttribute(COMPOSER_ATTR, '1');
      cluster.innerHTML = `
        <button type="button" class="pt-chip" data-pt-chip="context"></button>
        <button type="button" class="pt-chip" data-pt-chip="speed"></button>
        <button type="button" class="pt-chip" data-pt-chip="quota"></button>
        <button type="button" class="pt-chip" data-pt-chip="sharpness"></button>
        <button type="button" class="pt-chip" data-pt-chip="git" style="display:none;"></button>
        <button type="button" class="pt-chip" data-pt-chip="prompts"></button>
      `;
      if (bar.children.length >= 2) bar.insertBefore(cluster, bar.children[1]);
      else bar.appendChild(cluster);

      cluster.addEventListener('click', e => {
        const btn = e.target instanceof Element ? e.target.closest('[data-pt-chip]') : null;
        if (!btn) return;
        e.preventDefault();
        e.stopPropagation();
        void togglePopover(btn.getAttribute('data-pt-chip'), btn);
      });
    }

    const sess = state?.activeSession;
    const ctx = sess?.latestContext;
    const ctxPct = ctx?.usedPercent;
    const mutedTone = s.composerIndicatorTone === 'muted';
    const ctxColor = mutedTone ? 'currentColor' : (ctxPct == null ? '#5b5bd6' : ctxPct >= 85 ? '#ef4444' : ctxPct >= 65 ? '#f59e0b' : '#22c55e');
    const ctxEl = cluster.querySelector('[data-pt-chip="context"]');
    ctxEl.title = tr('chipCtxTitle');
    if (ctxPct != null) {
      ctxEl.style.display = 'inline-flex';
      ctxEl.innerHTML = `${donutSvg(ctxPct, ctxColor)}<span>${ctxPct}%</span>`;
    } else {
      ctxEl.style.display = 'inline-flex';
      ctxEl.innerHTML = `${donutSvg(0, ctxColor)}<span>--</span>`;
    }

    const tps = sess?.lastTps ?? sess?.avgTps;
    const hit = ctx?.cacheHitPercent ?? sess?.cacheHitPercent;
    const speedEl = cluster.querySelector('[data-pt-chip="speed"]');
    speedEl.title = tr('chipSpeedTitle');
    if (tps != null && hit != null) {
      speedEl.style.display = 'inline-flex';
      speedEl.title = tr('chipSpeedTip', { tps, hit });
      speedEl.innerHTML = `${boltSvg()}<span>${Math.round(tps)}/s · ${Math.round(hit)}%</span>`;
    } else if (tps != null) {
      speedEl.style.display = 'inline-flex';
      speedEl.title = tr('chipSpeedOnlyTip', { tps });
      speedEl.innerHTML = `${boltSvg()}<span>${Math.round(tps)}/s</span>`;
    } else if (hit != null) {
      speedEl.style.display = 'inline-flex';
      speedEl.title = tr('chipCacheOnlyTip', { hit });
      speedEl.innerHTML = `${boltSvg()}<span>${Math.round(hit)}%</span>`;
    } else {
      speedEl.style.display = 'none';
    }

    const q = state?.quota;
    const wkRem = q?.weekly?.remainingPercent ?? null;
    const fhRem = q?.fiveHour?.remainingPercent ?? null;
    const qMode = s.composerQuotaMode || 'dual';
    let qLabel = '--';
    let qTitle = tr('chipQuotaTitle');
    if (qMode === 'weekly' && wkRem != null) {
      qLabel = `7d ${wkRem}%`;
      qTitle = tr('chipQuota7dOnly', { rem: wkRem });
    } else if (qMode === '5h' && fhRem != null) {
      qLabel = `5h ${fhRem}%`;
      qTitle = tr('chipQuota5hOnly', { rem: fhRem });
    } else if (wkRem != null && fhRem != null) {
      qLabel = `${fhRem}% / ${wkRem}%`;
      qTitle = tr('chipQuotaDual', { fh: fhRem, wk: wkRem });
    } else if (wkRem != null) {
      qLabel = `7d ${wkRem}%`;
      qTitle = tr('chipQuota7dOnly', { rem: wkRem });
    } else if (fhRem != null) {
      qLabel = `5h ${fhRem}%`;
      qTitle = tr('chipQuota5hOnly', { rem: fhRem });
    }
    const qEl = cluster.querySelector('[data-pt-chip="quota"]');
    qEl.title = qTitle;
    qEl.innerHTML = `${dualQuotaSvg(wkRem ?? 0, fhRem ?? 0, mutedTone)}<span>${qLabel}</span>`;

    const sharpEl = cluster.querySelector('[data-pt-chip="sharpness"]');
    if (sharpEl) {
      if (s.composerSharpnessPill !== false) {
        const sharp = state?.sharpness;
        const latest = sharp?.latest;
        const isRun = Boolean(sharpnessRunning || sharp?.running);
        sharpEl.style.display = 'inline-flex';
        if (isRun) {
          sharpEl.title = tr('sharpRunning');
          sharpEl.innerHTML = `${sharpSvg(mutedTone ? 'currentColor' : '#635bff')}<span>…</span>`;
        } else if (latest) {
          const lv = safeLevel(latest.level);
          const sc = Number(latest.score) || 0;
          const drift = Boolean(latest.drift?.detected);
          const legacyRoute = latest.generation?.verdict === 'routed-legacy';
          const warnFlag = drift || legacyRoute;
          const col = safeColor(mutedTone ? 'currentColor' : (warnFlag ? '#ef4444' : latest.color), '#10b981');
          const baseTip = tr('sharpChipTestedTip', { lv, score: sc, model: latest.model || 'default' });
          const genTip = latest.generation?.label ? ` · ${tr('sharpGenLabel')}: ${latest.generation.label}` : '';
          const driftTip = drift ? ` · ${tr('sharpDriftWarn', { base: latest.drift.baselineCutoff || '--', cur: latest.drift.currentCutoff || '--' })}` : (legacyRoute ? ` · ${tr('sharpVerdictLegacy')}` : '');
          sharpEl.title = `${baseTip}${genTip}${driftTip}`;
          sharpEl.innerHTML = `${sharpSvg(col)}<span style="color:${col};font-weight:500;">Lv.${lv}${warnFlag ? '!' : ''}</span>`;
        } else {
          sharpEl.title = tr('sharpChipTip');
          sharpEl.innerHTML = `${sharpSvg('currentColor')}<span>IQ</span>`;
        }
      } else {
        sharpEl.style.display = 'none';
      }
    }

    const gitEl = cluster.querySelector('[data-pt-chip="git"]');
    if (s.composerGitPill !== false && sess?.gitBranch) {
      gitEl.style.display = 'inline-flex';
      const brName = sess.gitBranch.slice(0, 14) + (sess.gitDirtyCount ? '*' : '');
      gitEl.title = tr('chipGitBranchTip', { branch: sess.gitBranch });
      gitEl.innerHTML = `${gitBranchSvg()}<span class="pt-chip-lbl">${esc(brName)}</span>`;
    } else {
      gitEl.title = tr('chipGitTitle');
      gitEl.style.display = 'none';
    }
    const promptsEl = cluster.querySelector('[data-pt-chip="prompts"]');
    if (promptsEl) {
      promptsEl.title = tr('chipPromptsTitle');
      promptsEl.innerHTML = `${promptsSvg()}`;
    }
    cluster.removeAttribute('data-pt-hide-git');
    cluster.removeAttribute('data-pt-hide-speed');
    if (cluster.clientWidth > 0 && cluster.scrollWidth > cluster.clientWidth + 1) {
      cluster.setAttribute('data-pt-hide-git', '1');
      if (cluster.scrollWidth > cluster.clientWidth + 1) {
        cluster.setAttribute('data-pt-hide-speed', '1');
      }
    }
    return true;
  }

  function closePopover() {
    popoverSeq += 1;
    activePopoverKind = '';
    document.querySelectorAll(`#${POPOVER_ID}`).forEach(el => el.remove());
  }

  async function togglePopover(kind, anchorEl) {
    if (activePopoverKind === kind) { closePopover(); return; }
    const mySeq = ++popoverSeq;
    activePopoverKind = kind;
    document.querySelectorAll(`#${POPOVER_ID}`).forEach(el => el.remove());

    const r = anchorEl.getBoundingClientRect();
    const host = document.createElement('div');
    host.id = POPOVER_ID;
    host.style.cssText = `position:fixed;left:${Math.max(12, Math.min(window.innerWidth - 350, r.left))}px;bottom:${Math.max(12, window.innerHeight - r.top + 8)}px;z-index:2147483200;`;
    const shadow = host.attachShadow({ mode: 'open' });
    const dark = currentThemeMode() === 'dark';
    const sess = state?.activeSession;
    const q = state?.quota;

    let bodyHtml = '';
    if (kind === 'git') {
      const gitData = sess?.cwd ? await rpc('listGitBranches', { cwd: sess.cwd }).catch(() => ({ isRepo: false, branches: [] })) : { isRepo: false, branches: [] };
      if (disposed || mySeq !== popoverSeq) return;
      bodyHtml = `
        <div class="hd"><span>${esc(tr('popGitTitle'))}</span><span class="muted">${esc(gitData.repoName || '')}</span></div>
        <div class="inp-wrap">
          <svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" style="opacity:0.55;flex:none;"><circle cx="7" cy="7" r="4.5"/><path d="M10.5 10.5L14 14" stroke-linecap="round"/></svg>
          <input class="inp" id="pt-git-search" placeholder="${esc(tr('popGitFilterPh'))}"/>
        </div>
        <div id="pt-git-list" style="max-height:230px;overflow-y:auto;padding-bottom:8px;margin-top:6px;display:flex;flex-direction:column;gap:2px;">
          ${(gitData.branches || []).map(b => `
            <button class="brow ${b.occupiedByWorktree ? 'occ' : ''} ${b.current ? 'cur' : ''}" data-branch="${esc(b.name)}" ${b.occupiedByWorktree ? 'disabled' : ''}>
              <span style="display:inline-flex;align-items:center;gap:6px;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${gitBranchSvg(12)}<span style="overflow:hidden;text-overflow:ellipsis;">${esc(b.name)}</span></span>
              <span class="muted" style="flex:none;">${b.occupiedByWorktree ? esc(tr('popGitWorktree')) : (b.current ? esc(tr('popGitCurrent')) : esc(b.relDate || ''))}</span>
            </button>
          `).join('') || `<div class="muted" style="padding:10px 4px;text-align:center;">${esc(tr('popGitEmpty'))}</div>`}
        </div>
        <div id="pt-git-msg" class="muted" style="margin-top:4px;"></div>
      `;
    } else if (kind === 'context') {
      const ctx = sess?.latestContext;
      const mb = sess?.modelBreakdown || [];
      const dna = Array.isArray(sess?.contextAnatomy) ? sess.contextAnatomy : [];
      bodyHtml = `
        <div class="hd"><span>${esc(tr('popCtxTitle'))}</span><span class="muted">${esc(sess?.model || '--')}</span></div>
        <div class="kv"><span>${esc(tr('popCtxUsed'))}</span><strong>${ctx ? `${fmtTokens(ctx.usedTokens)} / ${fmtTokens(ctx.maxTokens || 0)} (${ctx.usedPercent ?? '--'}%)` : '--'}</strong></div>
        ${dna.length ? (() => {
          const shortLabels = { system: tr('dnaSys'), tools: tr('dnaTools'), assistant: tr('dnaAssistant'), user: tr('dnaUser'), reasoning: tr('dnaReasoning') };
          return `<div style="margin:3px 0 5px;"><div style="display:flex;height:6px;border-radius:9999px;overflow:hidden;background:rgba(127,127,127,0.16);">${dna.filter(x => x.sharePercent > 0).map(x => `<span title="${esc(shortLabels[x.key] || x.label)} ${Number(x.sharePercent) || 0}%" style="width:${Number(x.sharePercent) || 0}%;background:${safeColor(x.color)};display:block;"></span>`).join('')}</div><div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:3px;font-size:10.5px;color:${dark ? '#98a2b3' : '#667085'};">${dna.slice(0, 4).map(x => `<span style="display:inline-flex;align-items:center;gap:3px;"><i style="width:6px;height:6px;border-radius:50%;background:${safeColor(x.color)};display:inline-block;"></i>${esc(shortLabels[x.key] || x.label)} ${Number(x.sharePercent) || 0}%</span>`).join('')}</div></div>`;
        })() : ''}
        <div class="kv"><span>${esc(tr('popCtxTotal'))}</span><strong>${fmtTokens(sess?.totalTokens || 0)}</strong></div>
        <div class="kv"><span>${esc(tr('popCtxSplit'))}</span><strong>${fmtTokens(sess?.newInputTokens || 0)} / ${fmtTokens(sess?.cacheReadTokens || 0)}</strong></div>
        <div class="kv"><span>${esc(tr('popCtxOutput'))}</span><strong>${fmtTokens(sess?.outputTokens || 0)} (${fmtTokens(sess?.reasoningTokens || 0)})</strong></div>
        <div class="kv"><span>${esc(tr('popCtxCost'))}</span><strong>${fmtMoney(sess?.costUsd || 0)} / ${fmtMoney(sess?.cacheSavingsUsd || 0)}</strong></div>
        ${mb.length > 1 ? `<div style="margin-top:6px;border-top:1px solid rgba(127,127,127,0.16);padding-top:4px;">${mb.map(m => `<div class="kv"><span>${esc(m.model)}</span><span>${fmtTokens(m.tokens)}</span></div>`).join('')}</div>` : ''}
        <div class="actions">
          <button class="btn" id="pt-copy-md">${esc(tr('popCtxCopyMd'))}</button>
          <button class="btn" id="pt-copy-fork">${esc(tr('popCtxCopyFork'))}</button>
          <button class="btn primary" id="pt-open-panel">${esc(tr('popCtxOpenPanel'))}</button>
        </div>
      `;
    } else if (kind === 'speed') {
      const pts = sess?.speedSeries || [];
      const W = 280, H = 76, P = 8, maxTps = Math.max(20, ...pts.map(p => p.tps || 0)), step = pts.length > 1 ? (W - P * 2) / (pts.length - 1) : 0;
      const tpsPath = pts.map((p, i) => `${i === 0 ? 'M' : 'L'}${(P + i * step).toFixed(1)},${(H - P - ((p.tps || 0) / maxTps) * (H - P * 2)).toFixed(1)}`).join(' ');
      const hitPath = pts.map((p, i) => `${i === 0 ? 'M' : 'L'}${(P + i * step).toFixed(1)},${(H - P - ((p.cacheHitPercent || 0) / 100) * (H - P * 2)).toFixed(1)}`).join(' ');
      bodyHtml = `
        <div class="hd"><span>${esc(tr('popSpeedTitle'))}</span><span class="muted">TTFT ${sess?.avgTtftMs ?? '--'}ms</span></div>
        <div class="kv"><span>${esc(tr('popSpeedLastAvg'))}</span><strong>${sess?.lastTps ?? '--'} / ${sess?.avgTps ?? '--'} tok/s</strong></div>
        <div class="kv"><span>${esc(tr('popSpeedHit'))}</span><strong>${sess?.cacheHitPercent ?? '--'}%</strong></div>
        ${pts.length ? `<svg viewBox="0 0 ${W} ${H}" width="100%" height="78" style="margin-top:6px;"><path d="${hitPath}" fill="none" stroke="#10b981" stroke-width="1.8" stroke-dasharray="3 2"/><path d="${tpsPath}" fill="none" stroke="#5b5bd6" stroke-width="2.2"/></svg>` : `<div class="muted" style="margin-top:6px;">${esc(tr('popSpeedEmpty'))}</div>`}
      `;
    } else if (kind === 'prompts') {
      const list = state?.prompts || [];
      bodyHtml = `
        <div class="hd"><span>${esc(tr('popPromptsTitle'))}</span><span class="muted">${esc(tr('popPromptsCount', { n: list.length }))}</span></div>
        <div class="inp-wrap">
          <svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" style="opacity:0.55;flex:none;"><circle cx="7" cy="7" r="4.5"/><path d="M10.5 10.5L14 14" stroke-linecap="round"/></svg>
          <input class="inp" id="pt-pop-prompt-search" placeholder="${esc(tr('popPromptsFilterPh'))}"/>
        </div>
        <div id="pt-pop-prompt-list" style="max-height:240px;overflow-y:auto;padding-bottom:8px;margin-top:6px;display:flex;flex-direction:column;gap:2px;">
          ${list.map(p => `
            <button class="brow" data-insert-prompt="${esc(p.id)}">
              <span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${esc(p.title)}</span>
              <span class="muted" style="flex:none;">${esc(p.category || 'custom')}</span>
            </button>
          `).join('') || `<div class="muted" style="padding:10px 4px;text-align:center;">${esc(tr('popPromptsEmpty'))}</div>`}
        </div>
        <div class="actions"><button class="btn primary" id="pt-open-vault">${esc(tr('popPromptsManage'))}</button></div>
      `;
    } else if (kind === 'sharpness') {
      const sharp = state?.sharpness || { latest: null, running: false, avgScore7d: null, deltaFromAvg: null };
      const latest = sharp.latest || null;
      const isRun = Boolean(sharpnessRunning || sharp.running);
      const col = safeColor(latest?.color, '#64748b');
      const lv = safeLevel(latest?.level);
      const checkLabel = key => ({
        logic: tr('sharpCheckLogic'),
        code_trace: tr('sharpCheckCode'),
        state_math: tr('sharpCheckMath'),
        constraint: tr('sharpCheckRules'),
        needle: tr('sharpCheckNeedle'),
        code_fix: tr('sharpCheckCodeFix')
      }[key] || key);
      bodyHtml = `
        <div class="hd"><span>${esc(tr('sharpTitle'))}</span><span class="muted">${esc(latest?.model || sess?.model || tr('sharpModelAuto'))}</span></div>
        ${latest ? `
          <div style="display:flex;align-items:center;justify-content:space-between;padding:8px 10px;border-radius:9px;background:${dark ? 'rgba(255,255,255,0.04)' : '#f8f9fb'};border:1px solid ${col}44;margin-bottom:8px;">
            <span style="font-weight:700;color:${col};font-size:14px;">Lv.${lv} · ${esc(tr(`sharpLv${lv}`))}</span>
            <strong style="font-size:15px;font-variant-numeric:tabular-nums;">${Number(latest.score) || 0}/100</strong>
          </div>
          ${(latest.checks || []).map(c => {
            const w = Number(c.weight) || 0;
            const earned = c.earned != null ? Number(c.earned) || 0 : (c.passed ? w : 0);
            const partial = !c.passed && earned > 0;
            const stCol = c.passed ? '#10b981' : (partial ? '#d97706' : '#ef4444');
            const stTxt = c.passed ? `+${w}` : (partial ? `+${earned}/${w}` : '0');
            return `<div class="kv" title="${esc(tr('sharpExpectedTip', { exp: c.expected, act: c.actual }))}"><span>${c.passed ? '✓' : (partial ? '◐' : '✕')} ${esc(checkLabel(c.key))}</span><strong style="color:${stCol};">${stTxt}</strong></div>`;
          }).join('')}
          ${!latest.jsonStrict ? `<div class="muted" style="color:#d97706;margin-top:4px;">${esc(tr('sharpStrictJsonWarn'))}</div>` : ''}
          ${latest.knowledge ? (() => {
            const kn = latest.knowledge;
            const dr = latest.drift;
            const chipRows = Array.isArray(kn.tierResults) && kn.tierResults.length
              ? kn.tierResults.map(t => {
                  const st = t.knownCount > 0 ? 'known' : (t.wrongCount > 0 ? 'wrong' : 'unknown');
                  return { era: t.era, status: st, label: `${t.era} ${t.knownCount}/${t.totalCount}` };
                })
              : (kn.items || []).map(it => ({ era: it.era, status: it.status, label: `${it.era} ${it.status === 'known' ? '✓' : (it.status === 'wrong' ? '✕' : '–')}` }));
            const eraRow = chipRows.map(it => `<span style="padding:1px 6px;border-radius:9999px;font-size:10.5px;border:1px solid ${it.status === 'known' ? '#10b98155' : (it.status === 'wrong' ? '#ef444455' : 'rgba(127,127,127,0.3)')};color:${it.status === 'known' ? '#10b981' : (it.status === 'wrong' ? '#ef4444' : 'inherit')};">${esc(it.label)}</span>`).join('');
            return `
              <div style="margin-top:8px;padding-top:7px;border-top:1px solid ${dark ? 'rgba(255,255,255,0.09)' : 'rgba(26,28,31,0.08)'};">
                <div class="kv"><span>${esc(tr('sharpKnowledgeHits', { known: kn.knownCount, total: kn.totalCount }))}</span><strong style="color:#5b5bd6;">${esc(kn.estimatedCutoff || tr('sharpKnowledgePre'))}</strong></div>
                ${latest.generation?.label ? `<div style="margin:4px 0;padding:4px 7px;border-radius:7px;font-size:11px;font-weight:600;background:${verdictBg(latest.generation.verdict)};color:${verdictColor(latest.generation.verdict)};">${esc(tr('sharpGenLabel'))}: ${esc(latest.generation.label)}</div>` : ''}
                <div style="display:flex;flex-wrap:wrap;gap:4px;margin:4px 0 5px;">${eraRow}</div>
                <div class="kv"><span>${kn.trapPassed ? '✓ ' + esc(tr('sharpTrapPass')) : '✕ ' + esc(tr('sharpTrapFail', { act: String(kn.trapActual || '').slice(0, 18) }))}</span><strong style="color:${kn.trapPassed ? '#10b981' : '#ef4444'};">${kn.trapPassed ? 'OK' : '!'}</strong></div>
                ${kn.usedTools ? `<div class="muted" style="color:#d97706;margin-top:3px;">${esc(tr('sharpUsedToolsWarn'))}</div>` : ''}
                ${dr?.detected ? `<div style="margin-top:4px;padding:4px 7px;border-radius:7px;background:rgba(239,68,68,0.12);color:#ef4444;font-weight:600;font-size:11.5px;">⚠ ${esc(tr('sharpDriftWarn', { base: dr.baselineCutoff || '--', cur: dr.currentCutoff || '--' }))}</div>` : ''}
              </div>
            `;
          })() : ''}
          ${sharp.bankMeta?.verifiedAt ? `<div class="muted" style="font-size:10.5px;margin-top:4px;${sharp.bankMeta.needsRefresh ? 'color:#d97706;' : ''}">${esc(sharp.bankMeta.needsRefresh ? tr('sharpBankStale', { days: sharp.bankMeta.staleDays }) : tr('sharpBankVerified', { date: sharp.bankMeta.verifiedAt }))}</div>` : ''}
          ${sharp.avgScore7d != null ? `<div class="muted" style="margin-top:4px;">${esc(tr('sharpAvgDelta', { avg: sharp.avgScore7d, delta: `${(sharp.deltaFromAvg ?? 0) >= 0 ? '+' : ''}${sharp.deltaFromAvg ?? 0}` }))}</div>` : ''}
        ` : `<div class="muted" style="padding:8px 0;">${esc(tr('sharpUntestedHint'))}</div>`}
        ${sharpnessError ? `<div class="muted" style="color:#ef4444;margin-top:4px;">${esc(tr('sharpErrPrefix', { err: sharpnessError }))}</div>` : ''}
        <div class="actions">
          <button class="btn primary" id="pt-pop-sharp-run" ${isRun ? 'disabled' : ''}>${esc(isRun ? tr('sharpRunning') : tr('sharpRunBtn'))}</button>
          <button class="btn" id="pt-open-panel">${esc(tr('popCtxOpenPanel'))}</button>
        </div>
      `;
    } else {
      const pace = q?.sevenDayPace;
      const fc = state?.quotaForecast;
      bodyHtml = `
        <div class="hd"><span>${esc(tr('popQuotaTitle'))}</span><span class="muted">${esc(q?.planType || '--')}</span></div>
        ${q?.fiveHour ? `<div class="kv"><span>${esc(tr('popQuota5h'))}</span><strong>${q.fiveHour.remainingPercent}% (${esc(tr('popQuotaReset', { in: fmtCountdown(q.fiveHour.resetsAt) }))})</strong></div>` : ''}
        ${q?.weekly ? `<div class="kv"><span>${esc(tr('popQuota7d'))}</span><strong>${q.weekly.remainingPercent}% (${esc(tr('popQuotaReset', { in: fmtCountdown(q.weekly.resetsAt) }))})</strong></div>` : ''}
        ${pace ? `<div class="kv"><span>${esc(tr('popQuotaPace'))}</span><strong>${esc(tr('popQuotaPaceVal', { el: pace.elapsedPercent, used: pace.usedPercent, delta: `${pace.paceDelta >= 0 ? '+' : ''}${pace.paceDelta}` }))}</strong></div>` : ''}
        ${fc?.available ? `<div class="kv"><span>${esc(tr('popQuotaForecast'))}</span><strong>${esc(tr('popQuotaForecastVal', { rate: `${fc.weeklyPctPerHour ?? '--'}%`, hrs: fc.projectedHoursLeft != null ? `${fc.projectedHoursLeft}h` : '--' }))}</strong></div>` : ''}
        <div class="kv"><span>Reset Credits</span><strong>${q?.resetCreditsAvailable ?? 0}</strong></div>
        <div class="actions"><button class="btn" id="pt-refresh-quota">${esc(tr('popQuotaRefresh'))}</button><button class="btn primary" id="pt-open-panel">${esc(tr('popQuotaFull'))}</button></div>
      `;
    }

    shadow.innerHTML = `
      <style>
        .box { width: 328px; padding: 13px 14px; border-radius: 12px; background: ${dark ? '#181b22' : '#ffffff'}; color: ${dark ? '#eef2f8' : '#1a1c1f'}; border: 1px solid ${dark ? 'rgba(255,255,255,0.12)' : 'rgba(26,28,31,0.1)'}; box-shadow: 0 12px 34px rgba(0,0,0,${dark ? '0.46' : '0.12'}), 0 2px 6px rgba(0,0,0,0.04); font: 12.5px/1.5 -apple-system, BlinkMacSystemFont, "SF Pro Text", sans-serif; }
        .hd { display:flex; justify-content:space-between; align-items:center; font-weight:600; margin-bottom:8px; padding-bottom:7px; border-bottom:1px solid ${dark ? 'rgba(255,255,255,0.09)' : 'rgba(26,28,31,0.08)'}; }
        .kv { display:flex; justify-content:space-between; gap:8px; padding:2.5px 0; font-variant-numeric:tabular-nums; }
        .muted { color: ${dark ? '#98a2b3' : '#667085'}; font-weight:400; font-size:11.5px; }
        .inp-wrap { display:flex; align-items:center; gap:7px; padding:5px 9px; border-radius:8px; border:1px solid ${dark ? 'rgba(255,255,255,0.14)' : 'rgba(26,28,31,0.12)'}; background:${dark ? '#222631' : '#f8f9fb'}; }
        .inp { width:100%; border:0; outline:none; background:transparent; color:inherit; font-size:12px; padding:0; }
        .brow { display:flex; justify-content:space-between; align-items:center; gap:8px; width:100%; padding:6px 8px; border:0; border-radius:7px; background:transparent; color:inherit; font:inherit; cursor:pointer; text-align:left; transition:background-color 110ms ease; }
        .brow:hover:not(:disabled) { background: ${dark ? 'rgba(255,255,255,0.07)' : '#f3f4f6'}; }
        .brow.cur { font-weight:600; color:#5b5bd6; }
        .brow.occ { opacity: 0.48; cursor: not-allowed; }
        .actions { display:flex; gap:6px; margin-top:10px; flex-wrap:wrap; }
        .btn { border: 1px solid ${dark ? 'rgba(255,255,255,0.14)' : 'rgba(26,28,31,0.12)'}; background: ${dark ? 'rgba(255,255,255,0.06)' : '#f8f9fb'}; color: inherit; border-radius: 7px; padding: 5px 10px; font-size: 11.5px; font-weight:500; cursor: pointer; }
        .btn:hover { background: ${dark ? 'rgba(255,255,255,0.1)' : '#f1f3f5'}; }
        .btn.primary { background: #5b5bd6; color: #fff; border-color: transparent; }
        .btn.primary:hover { filter: brightness(1.06); }
      </style>
      <div class="box">${bodyHtml}</div>
    `;
    document.documentElement.appendChild(host);

    shadow.getElementById('pt-open-panel')?.addEventListener('click', () => { closePopover(); void toggleWorkspace(true); });
    shadow.getElementById('pt-pop-sharp-run')?.addEventListener('click', async e => {
      const btn = e.currentTarget;
      if (btn) { btn.disabled = true; btn.textContent = tr('sharpRunning'); }
      await triggerSharpnessProbe(sess?.model || '');
      if (!disposed && activePopoverKind === 'sharpness') {
        const anchor = document.querySelector(`[${COMPOSER_ATTR}="1"] [data-pt-chip="sharpness"]`);
        closePopover();
        if (anchor) void togglePopover('sharpness', anchor);
      }
    });
    shadow.getElementById('pt-open-vault')?.addEventListener('click', () => { closePopover(); activeTab = 'prompts'; void toggleWorkspace(true); });
    shadow.getElementById('pt-pop-prompt-search')?.addEventListener('input', e => {
      const qVal = e.target.value.toLowerCase();
      for (const b of shadow.querySelectorAll('[data-insert-prompt]')) {
        b.style.display = b.textContent.toLowerCase().includes(qVal) ? 'flex' : 'none';
      }
    });
    for (const b of shadow.querySelectorAll('[data-insert-prompt]')) {
      b.addEventListener('click', () => {
        const item = (state?.prompts || []).find(p => p.id === b.getAttribute('data-insert-prompt'));
        if (item) insertTextIntoEditor(item.content);
      });
    }
    shadow.getElementById('pt-refresh-quota')?.addEventListener('click', async e => {
      e.currentTarget.textContent = tr('popQuotaRefreshing');
      await rpc('refreshQuota').catch(() => {});
      state = await rpc('getState', { threadId: lastActiveThreadId }).catch(() => state);
      closePopover();
      renderAllAnchors();
    });
    shadow.getElementById('pt-copy-fork')?.addEventListener('click', async e => {
      if (!sess?.forkCommand) return;
      const btn = e.currentTarget;
      try {
        await navigator.clipboard.writeText(sess.forkCommand);
        if (btn?.isConnected) btn.textContent = tr('btnCopied');
      } catch {
        if (btn?.isConnected) btn.textContent = tr('btnCopyFailed');
      }
    });
    shadow.getElementById('pt-copy-md')?.addEventListener('click', async e => {
      if (!sess?.threadId) return;
      const btn = e.currentTarget;
      try {
        const res = await rpc('exportMarkdown', { threadId: sess.threadId });
        if (res?.markdown) {
          await navigator.clipboard.writeText(res.markdown);
          if (btn?.isConnected) btn.textContent = tr('btnCopied');
        }
      } catch {
        if (btn?.isConnected) btn.textContent = tr('btnCopyFailed');
      }
    });
    shadow.getElementById('pt-git-search')?.addEventListener('input', e => {
      const qVal = e.target.value.toLowerCase();
      for (const b of shadow.querySelectorAll('.brow[data-branch]')) {
        b.style.display = b.getAttribute('data-branch').toLowerCase().includes(qVal) ? 'flex' : 'none';
      }
    });
    for (const b of shadow.querySelectorAll('.brow[data-branch]')) {
      b.addEventListener('click', async () => {
        const br = b.getAttribute('data-branch');
        const res = await rpc('switchGitBranch', { cwd: sess.cwd, branch: br });
        const msg = shadow.getElementById('pt-git-msg');
        if (res.ok) {
          state = await rpc('getState', { threadId: lastActiveThreadId }).catch(() => state);
          closePopover();
          renderAllAnchors();
        } else if (msg) {
          msg.textContent = res.error || tr('popGitFail');
        }
      });
    }
  }

  // --- 7. Native Titlebar Overview Trigger & Flex-Split Right Drawer ---
  function findTitlebarEndControls() {
    const tabBtns = [...document.querySelectorAll('button[aria-label="显示标签页"], button[aria-label="Show tabs"]')].filter(b => isVisibleElement(b));
    const tabBtn = tabBtns[0] || null;
    if (!tabBtn) return null;
    const controlsRow = tabBtn.closest('.inline-flex.items-center.no-drag.pointer-events-auto, .inline-flex.h-full.items-center');
    if (!controlsRow) return null;
    let tabWrapper = tabBtn;
    while (tabWrapper && tabWrapper.parentElement !== controlsRow) {
      tabWrapper = tabWrapper.parentElement;
    }
    return { controlsRow, tabWrapper: tabWrapper || null };
  }

  function mountRightOverviewTrigger() {
    const s = state?.settings || {};
    let btn = document.querySelector(`[${RIGHT_BTN_ATTR}="1"]`);
    if (s.enabled === false || s.rightOverviewPanel === false) {
      btn?.remove();
      document.getElementById(RIGHT_DRAWER_ID)?.remove();
      rightDrawerOpen = false;
      return;
    }

    const slot = findTitlebarEndControls();
    if (!btn) {
      btn = document.createElement('button');
      btn.type = 'button';
      btn.setAttribute(RIGHT_BTN_ATTR, '1');
      btn.title = tr('rdBtnTitle');
      btn.addEventListener('click', e => {
        e.preventDefault();
        e.stopPropagation();
        if (workspaceOpen) void toggleWorkspace(false);
        rightDrawerOpen = !rightDrawerOpen;
        btn.setAttribute('aria-pressed', rightDrawerOpen ? 'true' : 'false');
        renderRightDrawer();
      });
    }

    if (slot) {
      if (btn.parentElement !== slot.controlsRow) {
        if (slot.tabWrapper) slot.controlsRow.insertBefore(btn, slot.tabWrapper);
        else slot.controlsRow.appendChild(btn);
      }
    } else if (!btn.isConnected) {
      const hdr = [...document.querySelectorAll('header.shell-header-controls')].find(h => isVisibleElement(h));
      const fallbackRow = hdr?.querySelector('.inline-flex.items-center.no-drag') || hdr;
      if (fallbackRow) fallbackRow.appendChild(btn);
      else return;
    }

    const running = (state?.live?.activeThreads || []).some(t => t.status === 'running' || t.status === 'compacting');
    btn.title = tr('rdBtnTitle');
    btn.setAttribute('aria-pressed', rightDrawerOpen ? 'true' : 'false');
    btn.innerHTML = `${rightPanelSvg(15)}<span class="pt-rbtn-dot" style="background:${running ? '#5b5bd6' : '#22c55e'};"></span>`;
    if (rightDrawerOpen && !workspaceOpen) renderRightDrawer();
  }

  function isNewerVersion(nextVer, curVer) {
    const parse = v => {
      const m = /^v?(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-([0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*))?/.exec(String(v || '').trim());
      if (!m) return null;
      return {
        nums: [Number(m[1]), Number(m[2]), Number(m[3])],
        pre: m[4] ? m[4].split('.') : []
      };
    };
    const a = parse(nextVer);
    const b = parse(curVer);
    if (!a || !b) return false;
    for (let i = 0; i < 3; i++) {
      if (a.nums[i] !== b.nums[i]) return a.nums[i] > b.nums[i];
    }
    if (!a.pre.length && !b.pre.length) return false;
    if (!a.pre.length) return true;
    if (!b.pre.length) return false;
    const len = Math.max(a.pre.length, b.pre.length);
    for (let i = 0; i < len; i++) {
      const l = a.pre[i];
      const r = b.pre[i];
      if (l === undefined) return false;
      if (r === undefined) return true;
      if (l === r) continue;
      const ln = /^\d+$/.test(l);
      const rn = /^\d+$/.test(r);
      if (ln && rn) return Number(l) > Number(r);
      if (ln !== rn) return !ln;
      return l > r;
    }
    return false;
  }

  function updatePillIconSvg() {
    return '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8 11V3.5"/><path d="M5 6.2 8 3.2l3 3"/><path d="M3 12.5h10"/></svg>';
  }

  function mountUpdatePill() {
    const s = state?.settings || {};
    let pill = document.querySelector(`[${UPDATE_PILL_ATTR}="1"]`);
    if (s.enabled === false || s.autoCheckUpdates === false) {
      pill?.remove();
      return;
    }

    const upd = state?.updateStatus || null;
    const lc = upd?.lastCheck || null;
    const curVer = state?.version || upd?.currentVersion || '';
    const nextVer = lc?.latestVersion || '';
    const updAgeMs = upd?.updatedAt ? (Date.now() - Number(upd.updatedAt)) : 0;
    const rawBusyStatus = upd?.status === 'downloading' || upd?.status === 'verifying' || upd?.status === 'installing' || upd?.status === 'relaunching';
    const busyStale = rawBusyStatus && updAgeMs > 120_000;
    const busyStatus = rawBusyStatus && !busyStale;
    if (busyStale && !updatePillError) {
      updatePillError = 'timeout';
    }
    const hasUpdate = Boolean(lc?.updateAvailable && isNewerVersion(nextVer, curVer));
    const shouldShow = hasUpdate || updatePillBusy || busyStatus || busyStale;

    if (!shouldShow) {
      updatePillError = '';
      if (!updatePillBusy && updatePillResetTimer) {
        clearTimeout(updatePillResetTimer);
        updatePillResetTimer = null;
      }
      pill?.remove();
      return;
    }

    if (!pill) {
      pill = document.createElement('button');
      pill.type = 'button';
      pill.setAttribute(UPDATE_PILL_ATTR, '1');
      pill.addEventListener('click', async e => {
        e.preventDefault();
        e.stopPropagation();
        const curUpd = state?.updateStatus || null;
        const curBusy = curUpd?.status === 'downloading' || curUpd?.status === 'verifying' || curUpd?.status === 'installing' || curUpd?.status === 'relaunching';
        if (updatePillBusy || curBusy) return;
        updatePillBusy = true;
        updatePillError = '';
        if (updatePillResetTimer) clearTimeout(updatePillResetTimer);
        updatePillResetTimer = setTimeout(() => {
          updatePillResetTimer = null;
          if (!disposed && updatePillBusy) {
            updatePillBusy = false;
            updatePillError = 'timeout';
            mountUpdatePill();
          }
        }, 125_000);
        mountUpdatePill();
        try {
          const res = await rpc('applyUpdate', { autoRelaunch: true }, 120_000);
          if (disposed) return;
          if (res?.status === 'failed' || res?.status === 'rolled-back' || res?.status === 'busy') {
            updatePillBusy = false;
            updatePillError = res?.error || res?.status || 'failed';
            if (updatePillResetTimer) { clearTimeout(updatePillResetTimer); updatePillResetTimer = null; }
          } else if (res) {
            state = { ...state, updateStatus: { ...(state?.updateStatus || {}), ...res } };
            if (res.status !== 'relaunching' && res.status !== 'installing' && res.status !== 'downloading' && res.status !== 'verifying') {
              updatePillBusy = false;
              if (updatePillResetTimer) { clearTimeout(updatePillResetTimer); updatePillResetTimer = null; }
            }
          }
        } catch (err) {
          if (disposed) return;
          updatePillBusy = false;
          updatePillError = err?.message || String(err);
          if (updatePillResetTimer) { clearTimeout(updatePillResetTimer); updatePillResetTimer = null; }
        }
        mountUpdatePill();
      });
    }

    const slot = findTitlebarEndControls();
    const rightBtn = document.querySelector(`[${RIGHT_BTN_ATTR}="1"]`);
    if (slot) {
      pill.removeAttribute('data-pt-fixed');
      const anchor = (rightBtn && rightBtn.parentElement === slot.controlsRow) ? rightBtn : slot.tabWrapper;
      if (pill.parentElement !== slot.controlsRow || (anchor && pill.nextSibling !== anchor)) {
        if (anchor) slot.controlsRow.insertBefore(pill, anchor);
        else slot.controlsRow.appendChild(pill);
      }
    } else {
      const hdr = [...document.querySelectorAll('header.shell-header-controls')].find(h => isVisibleElement(h));
      const fallbackRow = hdr?.querySelector('.inline-flex.items-center.no-drag') || hdr;
      if (fallbackRow) {
        pill.removeAttribute('data-pt-fixed');
        const anchor = (rightBtn && rightBtn.parentElement === fallbackRow) ? rightBtn : fallbackRow.firstChild;
        if (pill.parentElement !== fallbackRow) {
          if (anchor) fallbackRow.insertBefore(pill, anchor);
          else fallbackRow.appendChild(pill);
        }
      } else {
        pill.setAttribute('data-pt-fixed', '1');
        if (pill.parentElement !== document.documentElement) {
          document.documentElement.appendChild(pill);
        }
      }
    }

    const isRestarting = upd?.status === 'relaunching';
    const isBusy = busyStatus || updatePillBusy;
    const label = isRestarting
      ? tr('updPillRestarting')
      : (isBusy ? tr('updPillUpdating') : tr('updPillLabel'));
    const tip = updatePillError
      ? tr('updPillFailed', { err: updatePillError })
      : tr('updPillTip', { cur: curVer || '0.0.0', next: nextVer || curVer || '0.0.0' });

    pill.disabled = isBusy;
    if (updatePillError) pill.setAttribute('data-pt-error', '1');
    else pill.removeAttribute('data-pt-error');
    pill.title = tip;
    pill.setAttribute('aria-label', tip);
    pill.innerHTML = `${updatePillIconSvg()}<span>${esc(label)}</span>`;
  }

  function renderRightDrawer() {
    let host = document.getElementById(RIGHT_DRAWER_ID);
    const triggerBtn = document.querySelector(`[${RIGHT_BTN_ATTR}="1"]`);
    if (triggerBtn) triggerBtn.setAttribute('aria-pressed', rightDrawerOpen ? 'true' : 'false');

    if (!rightDrawerOpen || workspaceOpen) { host?.remove(); return; }

    const frame = findActiveMainContentFrame();
    const topInset = computeFrameTitlebarInset(frame);
    if (!host) {
      host = document.createElement('div');
      host.id = RIGHT_DRAWER_ID;
      host.attachShadow({ mode: 'open' });
    }
    if (frame) {
      host.style.cssText = `flex:0 0 308px;width:308px;margin-top:${topInset}px;height:calc(100% - ${topInset}px);z-index:30;display:block;overflow:hidden;`;
      if (host.parentElement !== frame) frame.appendChild(host);
    } else {
      host.style.cssText = `position:fixed;top:${topInset}px;right:0;bottom:0;width:308px;z-index:2147481500;display:block;overflow:hidden;`;
      if (host.parentElement !== document.documentElement) document.documentElement.appendChild(host);
    }
    const prevPanelScrollTop = host.shadowRoot.querySelector('.panel')?.scrollTop || 0;

    const dark = currentThemeMode() === 'dark';
    const bg = detectSurfaceBackground();
    const sess = state?.activeSession;
    const q = state?.quota;
    const live = (state?.live?.activeThreads || []).find(t => t.threadId === sess?.threadId);
    const isRunning = live?.status === 'running' || live?.status === 'compacting';
    const phase = live?.status === 'compacting' ? tr('rdPhaseCompact') : live?.currentTool ? tr('rdPhaseTool', { tool: live.currentTool }) : live?.status === 'running' ? tr('rdPhaseThinking') : tr('rdPhaseIdle');
    const orbColor = live?.status === 'running' ? '#5b5bd6' : live?.status === 'compacting' ? '#d97706' : '#10b981';
    const recentTools = (sess?.recentTools || []).slice(-6).reverse();
    const ctxPct = sess?.latestContext?.usedPercent;
    const fillRatio = isRunning ? 65 : (recentTools.length ? 100 : 15);
    const filledPips = Math.round((fillRatio / 100) * 20);
    const borderCol = dark ? 'rgba(255,255,255,0.1)' : 'rgba(26,28,31,0.09)';
    const cardBg = dark ? '#181b22' : '#ffffff';
    const secBg = dark ? '#222631' : '#f3f4f6';
    const fgCol = dark ? '#eef2f8' : '#1a1c1f';
    const mutedCol = dark ? '#98a2b3' : '#667085';

    host.shadowRoot.innerHTML = `
      <style>
        :host { all: initial; display: block; width: 100%; height: 100%; font-family: -apple-system, BlinkMacSystemFont, "SF Pro Text", "Segoe UI", sans-serif; }
        * { box-sizing: border-box; }
        .panel { height:100%; background:${bg}; color:${fgCol}; border-left:1px solid ${borderCol}; padding:14px; display:flex; flex-direction:column; gap:12px; font-size:12.5px; line-height:1.45; overflow:auto; }
        .hd-bar { display:flex; justify-content:space-between; align-items:center; gap:8px; padding-bottom:2px; }
        .hd-title { display:inline-flex; align-items:center; gap:7px; font-size:13.5px; font-weight:600; }
        .icon-btn { width:26px; height:26px; border:0; border-radius:9999px; background:transparent; color:${mutedCol}; display:inline-grid; place-items:center; cursor:pointer; }
        .icon-btn:hover { background:${secBg}; color:${fgCol}; }
        .card { border:1px solid ${borderCol}; background:${cardBg}; border-radius:11px; padding:11px 12px; display:flex; flex-direction:column; gap:8px; }
        .card-hd { display:flex; justify-content:space-between; align-items:center; font-size:12px; font-weight:600; color:${fgCol}; }
        .orb-row { display:flex; align-items:center; gap:11px; }
        .orb { width:32px; height:32px; border-radius:50%; background:radial-gradient(circle at 32% 30%, #fff, ${orbColor}); box-shadow:0 0 14px color-mix(in srgb, ${orbColor} 55%, transparent); flex:none; }
        .dots { display:grid; grid-template-columns:repeat(20, 1fr); gap:2px; height:12px; padding:0 5px; align-items:center; border-radius:6px; border:1px solid ${borderCol}; background:${secBg}; }
        .pip { width:3px; height:3px; border-radius:50%; background:color-mix(in srgb, ${fgCol} 16%, transparent); justify-self:center; }
        .pip.on { background:${orbColor}; }
        .muted { color:${mutedCol}; font-size:11.5px; }
        .kv { display:flex; justify-content:space-between; align-items:center; gap:8px; font-size:12px; font-variant-numeric:tabular-nums; }
        .track { height:5px; border-radius:9999px; background:${secBg}; overflow:hidden; margin-top:4px; }
        .fill { height:100%; border-radius:inherit; background:linear-gradient(90deg, #5b5bd6, #14b8a6); }
        .trail { position:relative; display:flex; flex-direction:column; gap:5px; padding-left:2px; }
        .trail::before { content:''; position:absolute; left:6px; top:8px; bottom:8px; width:1px; background:${borderCol}; }
        .t-row { position:relative; display:flex; align-items:center; gap:8px; font-size:12px; min-width:0; }
        .t-dot { width:7px; height:7px; border-radius:50%; background:${mutedCol}; box-shadow:0 0 0 2.5px ${cardBg}; flex:none; z-index:1; }
        .t-dot.completed { background:#10b981; }
        .t-dot.called, .t-dot.running { background:#5b5bd6; }
        .t-name { flex:1; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
        .full-btn { width:100%; border:1px solid ${borderCol}; background:${cardBg}; color:${fgCol}; border-radius:9px; padding:7px 10px; font:inherit; font-size:12px; font-weight:500; cursor:pointer; display:inline-flex; align-items:center; justify-content:center; gap:6px; transition:background-color 120ms ease; }
        .full-btn:hover { background:${secBg}; }
      </style>
      <div class="panel">
        <div class="hd-bar">
          <span class="hd-title">${rightPanelSvg(15)}<span>${esc(tr('rdTitle'))}</span></span>
          <button class="icon-btn" id="pt-rd-close" title="${esc(tr('rdCloseTitle'))}">
            <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><path d="M4 4l8 8M12 4l-8 8"/></svg>
          </button>
        </div>
        <div class="card">
          <div class="orb-row">
            <div class="orb"></div>
            <div style="min-width:0;flex:1;">
              <div style="font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${esc(phase)}</div>
              <div class="muted">${esc(sess?.model || '--')} · ${esc(tr('rdTurns', { n: sess?.turnCount || 0 }))}${ctxPct != null ? ` · ${esc(tr('rdCtxPct', { pct: ctxPct }))}` : ''}</div>
            </div>
          </div>
          <div class="dots">${Array.from({ length: 20 }, (_, i) => `<span class="pip ${i < filledPips ? 'on' : ''}"></span>`).join('')}</div>
        </div>
        <div class="card">
          <div class="card-hd"><span>${esc(tr('rdQuotaTitle'))}</span><span class="muted">${esc(q?.planType || '--')}</span></div>
          ${q?.fiveHour ? `<div><div class="kv"><span>${esc(tr('ovFiveHourWindow'))}</span><strong>${esc(tr('hudLeft', { rem: q.fiveHour.remainingPercent }))}</strong></div><div class="track"><div class="fill" style="width:${q.fiveHour.usedPercent}%"></div></div></div>` : ''}
          ${q?.weekly ? `<div><div class="kv"><span>${esc(tr('ovWeeklyWindow'))}</span><strong>${esc(tr('hudLeft', { rem: q.weekly.remainingPercent }))}</strong></div><div class="track"><div class="fill" style="width:${q.weekly.usedPercent}%"></div></div></div>` : ''}
          ${!q?.fiveHour && !q?.weekly ? `<div class="muted">${esc(tr('rdNoQuota'))}</div>` : ''}
        </div>
        ${(() => {
          const sharp = state?.sharpness;
          const latest = sharp?.latest;
          const isRun = Boolean(sharpnessRunning || sharp?.running);
          const col = safeColor(latest?.color, '#64748b');
          const lv = safeLevel(latest?.level);
          const kn = latest?.knowledge || null;
          const dr = latest?.drift || null;
          return `<div class="card">
            <div class="card-hd"><span>${esc(tr('sharpTitle'))}</span><span class="muted" style="color:${col};font-weight:600;">${latest ? `Lv.${lv} · ${Number(latest.score) || 0}` : '--'}</span></div>
            <div class="muted">${esc(latest ? `${tr(`sharpLv${lv}`)} · ${latest.passedCount}/${latest.totalCount}` : tr('sharpUntested'))}</div>
            ${kn ? `<div class="muted" style="font-size:11px;margin-top:3px;color:${kn.trapPassed ? '#5b5bd6' : '#ef4444'};">${esc(tr('sharpKnowledgeCutoff', { era: kn.estimatedCutoff || tr('sharpKnowledgePre') }))} · ${esc(kn.trapPassed ? tr('sharpTrapPass') : tr('sharpTrapFail', { act: String(kn.trapActual || '').slice(0, 14) }))}</div>` : ''}
            ${latest?.generation?.label ? `<div style="font-size:10.5px;margin-top:2px;font-weight:600;color:${verdictColor(latest.generation.verdict)};">${esc(latest.generation.label)}</div>` : ''}
            ${dr?.detected ? `<div style="font-size:11px;font-weight:600;color:#ef4444;margin-top:3px;">⚠ ${esc(tr('sharpDriftWarn', { base: dr.baselineCutoff || '--', cur: dr.currentCutoff || '--' }))}</div>` : ''}
            <button class="full-btn" id="pt-rd-sharp-run" ${isRun ? 'disabled' : ''}>${sharpSvg(col, 13)}<span>${esc(isRun ? tr('sharpRunning') : tr('sharpRunBtn'))}</span></button>
          </div>`;
        })()}
        <div class="card">
          <div class="card-hd"><span>${esc(tr('rdRecentTools'))}</span><span class="muted">${sess?.recentTools?.length || 0}</span></div>
          ${recentTools.length ? `<div class="trail">${recentTools.map(tc => `<div class="t-row"><span class="t-dot ${esc(tc.status)}"></span><span class="t-name">${esc(tc.name)}</span><span class="muted">${esc(tc.status)}</span></div>`).join('')}</div>` : `<div class="muted">${esc(tr('rdNoTools'))}</div>`}
        </div>
        <div class="card">
          <div class="card-hd"><span>${esc(tr('rdSubagents'))}</span><span class="muted">${sess?.subagents?.length || 0}</span></div>
          ${(sess?.subagents || []).map(sub => `<div class="kv"><span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${esc(sub.name)}</span><span class="muted">${fmtTokens(sub.totalTokens)}</span></div>`).join('') || `<div class="muted">${esc(tr('rdNoSubagents'))}</div>`}
        </div>
        <button class="full-btn" id="pt-rd-full">${boltSvg(13)}<span>${esc(tr('rdOpenFull'))}</span></button>
      </div>
    `;
    if (prevPanelScrollTop > 0) {
      const nextPanel = host.shadowRoot.querySelector('.panel');
      if (nextPanel) nextPanel.scrollTop = prevPanelScrollTop;
    }
    host.shadowRoot.getElementById('pt-rd-close')?.addEventListener('click', () => { rightDrawerOpen = false; renderRightDrawer(); });
    host.shadowRoot.getElementById('pt-rd-sharp-run')?.addEventListener('click', () => { void triggerSharpnessProbe(sess?.model || ''); });
    host.shadowRoot.getElementById('pt-rd-full')?.addEventListener('click', () => { rightDrawerOpen = false; renderRightDrawer(); void toggleWorkspace(true); });
  }

  // --- 8. Embedded Native Powertools Workspace ---
  let workspaceResizeObs = null;

  function clearMainFrameAttrs() {
    document.querySelectorAll(`[${MAIN_FRAME_ATTR}="1"]`).forEach(el => el.removeAttribute(MAIN_FRAME_ATTR));
  }

  function findVisibleTitlebarHeader() {
    const candidates = [
      ...document.querySelectorAll('header[data-app-shell-titlebar], header.shell-header-controls, header.flex.h-toolbar')
    ];
    return candidates.find(h => {
      if (!isVisibleElement(h)) return false;
      const r = h.getBoundingClientRect();
      return r.height >= 24 && r.height <= 96 && r.top <= 16;
    }) || null;
  }

  function computeFrameTitlebarInset(frame) {
    const header = findVisibleTitlebarHeader();
    const headerBottom = header ? Math.max(0, Math.round(header.getBoundingClientRect().bottom)) : 46;
    if (!frame) return headerBottom;
    const frameTop = Math.round(frame.getBoundingClientRect().top);
    return Math.max(0, headerBottom - frameTop);
  }

  function syncWorkspaceBounds(host) {
    if (!host) return;
    const frame = findActiveMainContentFrame();
    const topInset = computeFrameTitlebarInset(frame);
    if (frame) {
      if (host.parentElement !== frame) {
        clearMainFrameAttrs();
        frame.setAttribute(MAIN_FRAME_ATTR, '1');
        frame.appendChild(host);
      }
      host.style.cssText = `position:absolute;top:${topInset}px;left:0;right:0;bottom:0;width:auto;height:auto;z-index:40;display:block;overflow:hidden;`;
      return;
    }
    clearMainFrameAttrs();
    const aside = document.querySelector('aside.app-shell-left-panel');
    const left = aside ? Math.max(0, Math.round(aside.getBoundingClientRect().right)) : 240;
    const top = computeFrameTitlebarInset(null);
    host.style.cssText = `position:fixed;left:${left}px;top:${top}px;right:0;bottom:0;z-index:2147482000;display:block;overflow:hidden;`;
    if (host.parentElement !== document.documentElement) document.documentElement.appendChild(host);
  }

  function stopReplayTimer() {
    if (replayTimer) {
      clearInterval(replayTimer);
      replayTimer = null;
    }
    replayPlaying = false;
  }

  function startReplayTimer() {
    stopReplayTimer();
    const total = cachedReplay?.frames?.length || 0;
    if (total <= 1) return;
    if (replayIndex >= total - 1) replayIndex = 0;
    replayPlaying = true;
    const intervalMs = Math.max(350, Math.round(1400 / Math.max(1, replaySpeed)));
    replayTimer = setInterval(() => {
      if (disposed || !workspaceOpen || activeTab !== 'sessions') {
        stopReplayTimer();
        return;
      }
      const len = cachedReplay?.frames?.length || 0;
      if (replayIndex >= len - 1) {
        stopReplayTimer();
        void renderWorkspaceOverlay();
        return;
      }
      replayIndex += 1;
      void renderWorkspaceOverlay();
    }, intervalMs);
  }

  async function toggleWorkspace(open) {
    workspaceOpen = Boolean(open);
    closePopover();
    if (!workspaceOpen) stopReplayTimer();
    if (workspaceOpen && rightDrawerOpen) {
      rightDrawerOpen = false;
      renderRightDrawer();
    }
    mountSidebarAnchors();

    const existing = document.getElementById(WORKSPACE_ID);
    if (!workspaceOpen) {
      exportModalOpen = false;
      lastWorkspaceTheme = '';
      lastWorkspaceLang = '';
      stopSharpnessTick();
      if (workspaceResizeObs) { workspaceResizeObs.disconnect(); workspaceResizeObs = null; }
      document.documentElement.removeAttribute('data-pt-workspace-open');
      clearMainFrameAttrs();
      existing?.remove();
      return;
    }

    document.documentElement.setAttribute('data-pt-workspace-open', 'true');
    let host = existing;
    if (!host) {
      host = document.createElement('div');
      host.id = WORKSPACE_ID;
      syncWorkspaceBounds(host);
      const aside = document.querySelector('aside.app-shell-left-panel');
      const titlebar = findVisibleTitlebarHeader();
      const frame = findActiveMainContentFrame();
      if (typeof ResizeObserver !== 'undefined' && (aside || titlebar || frame)) {
        workspaceResizeObs = new ResizeObserver(() => syncWorkspaceBounds(host));
        if (aside) workspaceResizeObs.observe(aside);
        if (titlebar) workspaceResizeObs.observe(titlebar);
        if (frame) workspaceResizeObs.observe(frame);
      }
      const sh = host.attachShadow({ mode: 'open' });
      const dark = currentThemeMode() === 'dark';
      const bg = detectSurfaceBackground();
      sh.innerHTML = `<div style="width:100%;height:100%;display:grid;place-items:center;background:${bg};color:${dark ? '#eef2f8' : '#1a1c1f'};font:13.5px -apple-system,BlinkMacSystemFont,sans-serif;">${esc(tr('loadingWorkspace'))}</div>`;
    } else {
      syncWorkspaceBounds(host);
    }
    void rpc('clearUnread').catch(() => {});
    await renderWorkspaceOverlay();
  }

  async function fetchOverviewData() {
    cachedOverview = await rpc('getOverview', {
      range: filterRange,
      source: filterSource,
      model: filterModel,
      project: filterProject,
      anomaly: filterAnomaly
    }).catch(() => cachedOverview);
  }

  async function fetchTabData() {
    if (activeTab === 'insights') {
      if (insightsSubTab === 'wrapped' && !cachedWrapped) {
        cachedWrapped = await rpc('getWrapped', { range: 'all' }).catch(() => null);
      } else if (insightsSubTab === 'cache-doctor' && !cachedDoctor) {
        cachedDoctor = await rpc('getCacheDoctor', { range: filterRange }).catch(() => null);
      } else if (insightsSubTab === 'worklog' && !cachedWorklog) {
        cachedWorklog = await rpc('getWorklog', { range: worklogRange, format: worklogFormat }).catch(() => null);
      } else if (insightsSubTab === 'tools' && !cachedTools) {
        cachedTools = await rpc('getToolStats', { range: 'all' }).catch(() => null);
      } else if (insightsSubTab === 'what-if' && !cachedWhatIf) {
        cachedWhatIf = await rpc('getWhatIfSimulation', { range: whatIfRange, targetCacheHit: whatIfCacheHit === '' ? null : Number(whatIfCacheHit) }).catch(() => null);
      } else if (insightsSubTab === 'security' && !cachedSecurity) {
        cachedSecurity = await rpc('getSecurityRadar', { range: 'all' }).catch(() => null);
      } else if (insightsSubTab === 'worktrees' && !cachedWorktrees) {
        cachedWorktrees = await rpc('listWorktrees', { force: false }).catch(() => null);
      }
    } else if (activeTab === 'quota') {
      const jobs = [];
      if (!cachedForecast) jobs.push(rpc('getQuotaForecast').then(r => { cachedForecast = r; }).catch(() => null));
      if (!cachedQuotaView) jobs.push(rpc('getQuotaHistory', { range: quotaRange }).then(r => { cachedQuotaView = r; }).catch(() => null));
      if (jobs.length) await Promise.all(jobs);
    } else if (activeTab === 'diagnostics') {
      cachedPerf = await rpc('getPerfMetrics').catch(() => cachedPerf);
    }
  }

  async function renderWorkspaceOverlay() {
    const host = document.getElementById(WORKSPACE_ID);
    if (!host?.shadowRoot || typeof globalThis.__codexPowertoolsRenderWorkspace !== 'function') return;
    const myRenderSeq = ++renderSeq;
    const activeTheme = currentThemeMode();
    lastWorkspaceTheme = activeTheme;
    lastWorkspaceLang = activeLang();
    await Promise.all([
      cachedOverview ? Promise.resolve() : fetchOverviewData(),
      cachedSessions.length ? Promise.resolve() : rpc('listSessions', { limit: 100 }).then(r => { cachedSessions = r?.sessions || []; }).catch(() => {}),
      fetchTabData()
    ]);
    if (disposed || !workspaceOpen || myRenderSeq !== renderSeq) return;
    const curHost = document.getElementById(WORKSPACE_ID);
    if (!curHost?.shadowRoot) return;
    ensureSharpnessTick();

    await globalThis.__codexPowertoolsRenderWorkspace(curHost.shadowRoot, {
      state,
      dark: activeTheme === 'dark',
      surfaceBg: detectSurfaceBackground(),
      activeTab,
      insightsSubTab,
      overview: cachedOverview,
      sessions: cachedSessions,
      searchResults: cachedSearch,
      sessionListMode,
      sessionSubTab,
      selectedSessionId,
      selectedSessionDetail,
      xray: cachedXray,
      swarm: cachedSwarm,
      replay: cachedReplay,
      replayIndex,
      replayPlaying,
      replaySpeed,
      anatomy: cachedAnatomy,
      wrapped: cachedWrapped,
      cacheDoctor: cachedDoctor,
      toolStats: cachedTools,
      whatIf: cachedWhatIf,
      whatIfRange,
      whatIfCacheHit,
      security: cachedSecurity,
      securitySeverity,
      worktrees: cachedWorktrees,
      worktreeFilter,
      forecast: cachedForecast,
      quotaRange,
      quotaView: cachedQuotaView,
      worklog: cachedWorklog,
      worklogRange,
      worklogFormat,
      perf: cachedPerf,
      settingsGroup,
      settingsSearch,
      filterSource,
      filterModel,
      filterProject,
      filterAnomaly,
      exportModalOpen,
      syncSummary,
      sharpness: state?.sharpness,
      sharpnessRunning,
      sharpnessDetailsOpen,
      sharpnessStartedAt,
      sharpnessModel,
      sharpnessMode,
      sharpnessError,
      onSharpnessModelChange: m => { sharpnessModel = m || ''; },
      onSharpnessModeChange: m => {
        sharpnessMode = m === 'deep' ? 'deep' : 'fast';
        void renderWorkspaceOverlay();
      },
      onRunSharpnessProbe: async (m, modeArg) => {
        const pickedModel = m !== undefined ? m : sharpnessModel;
        await triggerSharpnessProbe(pickedModel || '', modeArg || sharpnessMode);
      },
      onToggleSharpnessDetails: () => {
        sharpnessDetailsOpen = !sharpnessDetailsOpen;
        void renderWorkspaceOverlay();
      },
      rpc,
      onClose: () => { stopReplayTimer(); void toggleWorkspace(false); },
      onOpenCmdk: () => { openCommandPalette(); },
      onNavigate: async (tab, opts = {}) => {
        if (tab !== 'sessions') stopReplayTimer();
        activeTab = tab;
        if (opts.refresh) {
          if (tab === 'overview' || tab === 'requests') await fetchOverviewData();
          if (tab === 'sessions') {
            cachedSessions = (await rpc('listSessions', { limit: 100 }).catch(() => ({ sessions: cachedSessions }))).sessions || cachedSessions;
          }
          if (tab === 'prompts' || tab === 'settings' || tab === 'diagnostics') {
            state = await rpc('getState', { threadId: lastActiveThreadId }).catch(() => state);
          }
          if (tab === 'insights') {
            cachedWrapped = null; cachedDoctor = null; cachedTools = null; cachedWorklog = null;
            cachedWhatIf = null; cachedSecurity = null;
            if (insightsSubTab === 'worktrees') cachedWorktrees = await rpc('listWorktrees', { force: true }).catch(() => null);
            else cachedWorktrees = null;
          }
          if (tab === 'quota') { cachedForecast = null; cachedQuotaView = null; }
        }
        await renderWorkspaceOverlay();
      },
      onInsightsSubTab: async sub => {
        insightsSubTab = sub;
        await renderWorkspaceOverlay();
      },
      onSessionListMode: async mode => {
        sessionListMode = mode === 'all' ? 'all' : 'primary';
        await renderWorkspaceOverlay();
      },
      onSessionSubTab: async sub => {
        if (sub !== 'replay') stopReplayTimer();
        sessionSubTab = sub || 'replay';
        await renderWorkspaceOverlay();
      },
      onQuotaRange: async r => {
        quotaRange = r || 'all';
        cachedQuotaView = await rpc('getQuotaHistory', { range: quotaRange }).catch(() => cachedQuotaView);
        await renderWorkspaceOverlay();
      },
      onWhatIfChange: async ({ range, cacheHit }) => {
        if (range !== undefined) whatIfRange = range;
        if (cacheHit !== undefined) whatIfCacheHit = cacheHit;
        cachedWhatIf = await rpc('getWhatIfSimulation', { range: whatIfRange, targetCacheHit: whatIfCacheHit === '' ? null : Number(whatIfCacheHit) }).catch(() => cachedWhatIf);
        await renderWorkspaceOverlay();
      },
      onSecuritySeverity: async sev => {
        securitySeverity = sev || 'all';
        await renderWorkspaceOverlay();
      },
      onWorktreeFilter: val => {
        worktreeFilter = val || '';
      },
      onWorktreesRefresh: async () => {
        cachedWorktrees = await rpc('listWorktrees', { force: true }).catch(() => cachedWorktrees);
        await renderWorkspaceOverlay();
      },
      onReplayControl: async action => {
        const len = cachedReplay?.frames?.length || 0;
        if (!len) return;
        if (action.type === 'toggle') {
          if (replayPlaying) stopReplayTimer();
          else startReplayTimer();
        } else if (action.type === 'seek') {
          stopReplayTimer();
          replayIndex = Math.max(0, Math.min(len - 1, Number(action.index) || 0));
        } else if (action.type === 'step') {
          stopReplayTimer();
          replayIndex = Math.max(0, Math.min(len - 1, replayIndex + (Number(action.delta) || 0)));
        } else if (action.type === 'speed') {
          replaySpeed = Math.max(1, Math.min(4, Number(action.speed) || 1));
          if (replayPlaying) startReplayTimer();
        }
        await renderWorkspaceOverlay();
      },
      onWorklogChange: async ({ range, format }) => {
        if (range) worklogRange = range;
        if (format) worklogFormat = format;
        cachedWorklog = await rpc('getWorklog', { range: worklogRange, format: worklogFormat }).catch(() => cachedWorklog);
        await renderWorkspaceOverlay();
      },
      onRefreshPerf: async () => {
        cachedPerf = await rpc('getPerfMetrics').catch(() => cachedPerf);
        await renderWorkspaceOverlay();
      },
      onInsertPrompt: content => insertTextIntoEditor(content),
      onSavePrompt: async payload => {
        const res = await rpc('savePrompt', payload).catch(err => ({ ok: false, error: err.message }));
        if (res?.ok) {
          state = await rpc('getState', { threadId: lastActiveThreadId }).catch(() => state);
          await renderWorkspaceOverlay();
        }
        return res;
      },
      onDeletePrompt: async id => {
        const res = await rpc('deletePrompt', { id }).catch(err => ({ ok: false, error: err.message }));
        if (res?.ok) state = await rpc('getState', { threadId: lastActiveThreadId }).catch(() => state);
        await renderWorkspaceOverlay();
        return res;
      },
      onPreviewSound: preset => playChime(preset || state?.settings?.soundPreset),
      onTestNotification: async () => await rpc('testNotification').catch(err => ({ ok: false, error: err.message })),
      onFilterChange: async patch => {
        if (patch.range !== undefined) filterRange = patch.range;
        if (patch.source !== undefined) filterSource = patch.source;
        if (patch.model !== undefined) filterModel = patch.model;
        if (patch.project !== undefined) filterProject = patch.project;
        if (patch.anomaly !== undefined) filterAnomaly = patch.anomaly;
        cachedDoctor = null;
        await fetchOverviewData();
        await renderWorkspaceOverlay();
      },
      onSearch: async q => {
        cachedSearch = q.trim() ? ((await rpc('searchHistory', { query: q.trim(), limit: 40 }).catch(() => ({ results: [] }))).results || []) : null;
        await renderWorkspaceOverlay();
      },
      onSelectSession: async tid => {
        const mySeq = ++sessionSeq;
        stopReplayTimer();
        replayIndex = 0;
        selectedSessionId = tid;
        const [det, xray, swarm, replay, anatomy] = await Promise.all([
          rpc('getSessionDetail', { threadId: tid }).catch(() => null),
          rpc('getSessionXray', { threadId: tid }).catch(() => null),
          rpc('getSwarmGraph', { threadId: tid }).catch(() => null),
          rpc('getSessionReplay', { threadId: tid }).catch(() => null),
          rpc('getContextAnatomy', { threadId: tid }).catch(() => null)
        ]);
        if (disposed || mySeq !== sessionSeq) return;
        selectedSessionDetail = det;
        cachedXray = xray;
        cachedSwarm = swarm;
        cachedReplay = replay;
        cachedAnatomy = anatomy;
        await renderWorkspaceOverlay();
      },
      onToggleExportModal: async open => {
        exportModalOpen = Boolean(open);
        await renderWorkspaceOverlay();
      },
      onSettingsGroup: async g => {
        settingsGroup = g;
        await renderWorkspaceOverlay();
      },
      onSettingsSearch: q => {
        settingsSearch = q;
      },
      onSyncSummary: async res => {
        syncSummary = res;
        await renderWorkspaceOverlay();
      },
      onStateChange: async (opts = {}) => {
        state = await rpc('getState', { threadId: lastActiveThreadId }).catch(() => state);
        if (opts.refreshOverview) {
          cachedQuotaView = null;
          cachedForecast = null;
          await fetchOverviewData();
        }
        renderAllAnchors();
        await renderWorkspaceOverlay();
      }
    });
  }

  // --- 8.5 Global Command Palette (⌘⇧K), Zen Mode (⌘⇧Z) & Outline Rail ---
  function closeCommandPalette() {
    cmdkOpen = false;
    document.getElementById(CMDK_ID)?.remove();
  }

  function openCommandPalette() {
    if (disposed) return;
    cmdkOpen = true;
    document.getElementById(CMDK_ID)?.remove();

    const host = document.createElement('div');
    host.id = CMDK_ID;
    host.style.cssText = 'position:fixed;inset:0;z-index:2147483500;display:flex;align-items:flex-start;justify-content:center;padding-top:12vh;background:rgba(0,0,0,0.34);backdrop-filter:blur(2px);';
    const sh = host.attachShadow({ mode: 'open' });
    const dark = currentThemeMode() === 'dark';
    const bg = dark ? '#181b22' : '#ffffff';
    const sec = dark ? '#222631' : '#f3f4f6';
    const fg = dark ? '#eef2f8' : '#1a1c1f';
    const muted = dark ? '#98a2b3' : '#667085';
    const border = dark ? 'rgba(255,255,255,0.12)' : 'rgba(26,28,31,0.1)';
    const s = state?.settings || {};

    const items = [
      { id: 'tab-overview', group: tr('cmdkGrpPanel'), label: tr('cmdkOpenOverview'), hint: 'Overview', run: () => { activeTab = 'overview'; void toggleWorkspace(true); } },
      { id: 'tab-insights', group: tr('cmdkGrpPanel'), label: tr('cmdkOpenInsights'), hint: 'Insights', run: () => { activeTab = 'insights'; void toggleWorkspace(true); } },
      { id: 'tab-whatif', group: tr('cmdkGrpPanel'), label: tr('cmdkOpenWhatIf'), hint: 'What-If', run: () => { activeTab = 'insights'; insightsSubTab = 'what-if'; void toggleWorkspace(true); } },
      { id: 'tab-security', group: tr('cmdkGrpPanel'), label: tr('cmdkOpenSecurity'), hint: 'Security', run: () => { activeTab = 'insights'; insightsSubTab = 'security'; void toggleWorkspace(true); } },
      { id: 'tab-worktrees', group: tr('cmdkGrpPanel'), label: tr('cmdkOpenWorktrees'), hint: 'Worktrees', run: () => { activeTab = 'insights'; insightsSubTab = 'worktrees'; void toggleWorkspace(true); } },
      { id: 'tab-requests', group: tr('cmdkGrpPanel'), label: tr('cmdkOpenRequests'), hint: 'Requests', run: () => { activeTab = 'requests'; void toggleWorkspace(true); } },
      { id: 'tab-sessions', group: tr('cmdkGrpPanel'), label: tr('cmdkOpenSessions'), hint: 'Sessions', run: () => { activeTab = 'sessions'; void toggleWorkspace(true); } },
      { id: 'tab-quota', group: tr('cmdkGrpPanel'), label: tr('cmdkOpenQuota'), hint: 'Quota', run: () => { activeTab = 'quota'; void toggleWorkspace(true); } },
      { id: 'tab-prompts', group: tr('cmdkGrpPanel'), label: tr('cmdkOpenPrompts'), hint: 'Vault', run: () => { activeTab = 'prompts'; void toggleWorkspace(true); } },
      { id: 'tab-diag', group: tr('cmdkGrpPanel'), label: tr('cmdkOpenDiag'), hint: 'Profiler', run: () => { activeTab = 'diagnostics'; void toggleWorkspace(true); } },
      { id: 'tab-settings', group: tr('cmdkGrpPanel'), label: tr('cmdkOpenSettings'), hint: 'Settings', run: () => { activeTab = 'settings'; void toggleWorkspace(true); } },
      { id: 'act-zen', group: tr('cmdkGrpQuick'), label: s.zenMode ? tr('cmdkZenOff') : tr('cmdkZenOn'), hint: '⌘⇧Z', run: async () => { await rpc('updateSettings', { zenMode: !s.zenMode }); state = await rpc('getState', { threadId: lastActiveThreadId }); renderAllAnchors(); } },
      { id: 'act-drawer', group: tr('cmdkGrpQuick'), label: rightDrawerOpen ? tr('cmdkDrawerClose') : tr('cmdkDrawerOpen'), hint: 'Drawer', run: () => { if (workspaceOpen) void toggleWorkspace(false); rightDrawerOpen = !rightDrawerOpen; renderRightDrawer(); } },
      { id: 'act-sound', group: tr('cmdkGrpQuick'), label: tr('cmdkSound'), hint: s.soundPreset || 'chime', run: () => playChime(s.soundPreset) },
      { id: 'act-sharpness', group: tr('cmdkGrpQuick'), label: tr('cmdkRunSharpness'), hint: 'IQ', run: () => { activeTab = 'overview'; void toggleWorkspace(true); void triggerSharpnessProbe(state?.activeSession?.model || ''); } },
      { id: 'act-standup', group: tr('cmdkGrpQuick'), label: tr('cmdkStandup'), hint: 'Worklog', run: async () => { worklogRange = 'today'; worklogFormat = 'markdown'; const wl = await rpc('getWorklog', { range: 'today', format: 'markdown' }); if (wl?.text) await navigator.clipboard.writeText(wl.text).catch(() => {}); activeTab = 'insights'; insightsSubTab = 'worklog'; cachedWorklog = wl; void toggleWorkspace(true); } },
      ...(state?.prompts || []).slice(0, 12).map(p => ({
        id: `pr-${p.id}`,
        group: tr('cmdkGrpPrompt'),
        label: p.title,
        hint: p.category || 'prompt',
        run: () => insertTextIntoEditor(p.content)
      }))
    ];

    sh.innerHTML = `
      <style>
        :host { all: initial; font-family: -apple-system, BlinkMacSystemFont, "SF Pro Text", sans-serif; }
        * { box-sizing: border-box; }
        .card { width: min(560px, calc(100vw - 32px)); border-radius: 14px; background: ${bg}; color: ${fg}; border: 1px solid ${border}; box-shadow: 0 22px 54px rgba(0,0,0,${dark ? '0.52' : '0.18'}); overflow: hidden; }
        .top { display: flex; align-items: center; gap: 9px; padding: 12px 14px; border-bottom: 1px solid ${border}; }
        .inp { width: 100%; border: 0; outline: none; background: transparent; color: ${fg}; font: inherit; font-size: 14px; }
        .inp::placeholder { color: ${muted}; }
        .list { max-height: 360px; overflow-y: auto; padding: 6px 6px 12px; display: flex; flex-direction: column; gap: 2px; }
        .item { display: flex; align-items: center; justify-content: space-between; gap: 10px; width: 100%; padding: 8px 10px; border: 0; border-radius: 8px; background: transparent; color: ${fg}; font: inherit; font-size: 13px; text-align: left; cursor: pointer; }
        .item.sel, .item:hover { background: ${sec}; }
        .item.sel { box-shadow: inset 2.5px 0 0 #5b5bd6; }
        .grp { font-size: 10.5px; color: ${muted}; padding: 5px 10px 2px; font-weight: 600; }
        .hint { font-size: 11px; color: ${muted}; font-family: ui-monospace, Menlo, monospace; flex: none; }
        .foot { display: flex; justify-content: space-between; padding: 7px 14px; border-top: 1px solid ${border}; font-size: 11px; color: ${muted}; background: color-mix(in srgb, ${sec} 45%, ${bg}); }
      </style>
      <div class="card">
        <div class="top">
          <svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="${muted}" stroke-width="1.5" stroke-linecap="round"><circle cx="7" cy="7" r="4.5"/><path d="M10.5 10.5L14 14"/></svg>
          <input class="inp" id="pt-cmdk-inp" placeholder="${esc(tr('cmdkInputPh'))}"/>
          <span class="hint">ESC</span>
        </div>
        <div class="list" id="pt-cmdk-list"></div>
        <div class="foot"><span>${esc(tr('cmdkFooter'))}</span><span>Codex Powertools ⌘⇧K</span></div>
      </div>
    `;

    let filtered = [...items];
    let selIdx = 0;
    const listEl = sh.getElementById('pt-cmdk-list');
    const inpEl = sh.getElementById('pt-cmdk-inp');

    const renderList = () => {
      let lastGrp = '';
      listEl.innerHTML = filtered.map((it, idx) => {
        const grpHead = it.group !== lastGrp ? `<div class="grp">${esc(it.group)}</div>` : '';
        lastGrp = it.group;
        return `${grpHead}<button type="button" class="item ${idx === selIdx ? 'sel' : ''}" data-cmd-idx="${idx}"><span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${esc(it.label)}</span><span class="hint">${esc(it.hint)}</span></button>`;
      }).join('') || `<div style="padding:20px;text-align:center;color:${muted};font-size:12.5px;">${esc(tr('cmdkEmpty'))}</div>`;
      for (const b of listEl.querySelectorAll('[data-cmd-idx]')) {
        b.addEventListener('click', () => {
          const picked = filtered[Number(b.getAttribute('data-cmd-idx'))];
          closeCommandPalette();
          if (picked) void picked.run();
        });
      }
    };

    renderList();
    inpEl.addEventListener('input', () => {
      const q = inpEl.value.trim().toLowerCase();
      filtered = q ? items.filter(it => `${it.group} ${it.label} ${it.hint}`.toLowerCase().includes(q)) : [...items];
      selIdx = 0;
      renderList();
    });
    inpEl.addEventListener('keydown', e => {
      if (e.key === 'ArrowDown') { e.preventDefault(); selIdx = filtered.length ? (selIdx + 1) % filtered.length : 0; renderList(); }
      else if (e.key === 'ArrowUp') { e.preventDefault(); selIdx = filtered.length ? (selIdx - 1 + filtered.length) % filtered.length : 0; renderList(); }
      else if (e.key === 'Enter' && filtered[selIdx]) { e.preventDefault(); const picked = filtered[selIdx]; closeCommandPalette(); void picked.run(); }
      else if (e.key === 'Escape') { e.preventDefault(); closeCommandPalette(); }
    });
    host.addEventListener('click', e => { if (e.target === host) closeCommandPalette(); });
    document.documentElement.appendChild(host);
    setTimeout(() => inpEl?.focus(), 10);
  }

  function toggleCommandPalette() {
    if (cmdkOpen) closeCommandPalette();
    else openCommandPalette();
  }

  function syncZenMode() {
    const s = state?.settings || {};
    const on = Boolean(s.enabled !== false && s.zenMode);
    if (on) {
      document.documentElement.setAttribute('data-pt-zen', 'true');
      let pill = document.getElementById(ZEN_EXIT_ID);
      if (!pill) {
        pill = document.createElement('button');
        pill.id = ZEN_EXIT_ID;
        pill.type = 'button';
        pill.addEventListener('click', async () => {
          await rpc('updateSettings', { zenMode: false }).catch(() => {});
          state = await rpc('getState', { threadId: lastActiveThreadId }).catch(() => state);
          renderAllAnchors();
        });
        document.documentElement.appendChild(pill);
      }
      const nextZenText = tr('zenExitLabel');
      if (pill.textContent !== nextZenText) pill.textContent = nextZenText;
    } else {
      document.documentElement.removeAttribute('data-pt-zen');
      document.getElementById(ZEN_EXIT_ID)?.remove();
    }
  }

  function mountOutlineRail() {
    const s = state?.settings || {};
    const existing = document.getElementById(OUTLINE_ID);
    if (s.enabled === false || s.conversationOutline === false || workspaceOpen || rightDrawerOpen) {
      existing?.remove();
      return;
    }
    const frame = findActiveMainContentFrame();
    const userMsgs = frame
      ? [...frame.querySelectorAll('[data-message-author-role="user"]')].filter(el => el.getBoundingClientRect().height > 0)
      : [];
    if (userMsgs.length < 2) {
      existing?.remove();
      return;
    }
    const rail = existing || document.createElement('div');
    rail.id = OUTLINE_ID;
    const nodes = userMsgs.slice(0, 40);
    const sameNodes = nodes.length === lastOutlineNodes.length && nodes.every((el, idx) => el === lastOutlineNodes[idx]);
    if (!sameNodes || !rail.childElementCount) {
      lastOutlineNodes = nodes;
      rail.dataset.sig = String(nodes.length);
      rail.innerHTML = '';
      nodes.forEach((el, idx) => {
        const pip = document.createElement('button');
        pip.type = 'button';
        pip.className = 'pt-ol-pip';
        pip.title = `#${idx + 1}: ${(el.innerText || '').trim().replace(/\s+/g, ' ').slice(0, 60)}`;
        pip.addEventListener('click', () => el.scrollIntoView({ behavior: 'smooth', block: 'center' }));
        rail.appendChild(pip);
      });
    }
    if (!rail.isConnected) document.documentElement.appendChild(rail);
  }

  // --- 9. Beta AI: Prompt Enhancer Hotkey (Alt+Shift+E) with 1-click Revert ---
  function matchesHotkey(e, combo) {
    const parts = String(combo || 'Alt+Shift+E').toLowerCase().split('+').map(s => s.trim());
    const main = parts[parts.length - 1];
    const needAlt = parts.includes('alt') || parts.includes('option');
    const needShift = parts.includes('shift');
    const needCtrl = parts.includes('ctrl') || parts.includes('control');
    const needMeta = parts.includes('meta') || parts.includes('cmd');
    if (e.altKey !== needAlt || e.shiftKey !== needShift || e.ctrlKey !== needCtrl || e.metaKey !== needMeta) return false;
    const keyMatch = (e.key || '').toLowerCase() === main;
    const codeMatch = main.length === 1 && (
      e.code === `Key${main.toUpperCase()}` ||
      e.code === `Digit${main}`
    );
    return keyMatch || codeMatch;
  }

  function showRevertBanner(editor, originalText) {
    document.getElementById(REVERT_ID)?.remove();
    const banner = document.createElement('div');
    banner.id = REVERT_ID;
    banner.style.cssText = 'position:fixed;bottom:108px;left:50%;transform:translateX(-50%);z-index:2147483000;background:#171a22;color:#eef2f8;padding:6px 12px;border-radius:999px;border:1px solid rgba(99,91,255,0.45);font:12px sans-serif;display:flex;gap:8px;align-items:center;box-shadow:0 8px 24px rgba(0,0,0,0.3);';
    banner.innerHTML = `<span>${esc(tr('revertBannerText'))}</span><button style="border:0;background:#635bff;color:#fff;border-radius:999px;padding:2px 8px;cursor:pointer;font-size:11.5px;">${esc(tr('revertBannerBtn'))}</button>`;
    banner.querySelector('button').onclick = () => {
      if (!editor?.isConnected) { banner.remove(); return; }
      editor.focus();
      document.execCommand('selectAll', false);
      document.execCommand('insertText', false, originalText);
      banner.remove();
    };
    document.documentElement.appendChild(banner);
    setTimeout(() => banner.remove(), 20000);
  }

  async function handlePromptEnhanceHotkey(e) {
    const s = state?.settings || {};
    if (s.enabled === false || !s.betaPromptEnhance) return;
    if (!matchesHotkey(e, s.betaPromptEnhanceHotkey)) return;
    const editor = findVisibleEditor();
    if (!editor) return;
    const original = (editor.innerText || '').trim();
    if (!original) return;
    e.preventDefault();
    e.stopPropagation();

    const res = await rpc('enhancePrompt', { draft: original, cwd: state?.activeSession?.cwd || '' }, 35000).catch(err => ({ ok: false, error: err.message }));
    if (disposed || !editor.isConnected) return;
    if (res?.ok && res.enhanced) {
      editor.focus();
      document.execCommand('selectAll', false);
      document.execCommand('insertText', false, res.enhanced);
      showRevertBanner(editor, original);
    }
  }

  // --- 10. Anchor Orchestrator & Observers ---
  function syncFallbackPill(hasNav, hasComposer) {
    const existing = document.getElementById(FALLBACK_ID);
    const enabled = state?.settings?.enabled !== false;
    if (!enabled || hasNav || hasComposer) { existing?.remove(); return; }
    if (existing) return;
    const host = document.createElement('div');
    host.id = FALLBACK_ID;
    host.style.cssText = 'position:fixed;right:16px;bottom:14px;z-index:2147482500;';
    const sh = host.attachShadow({ mode: 'open' });
    sh.innerHTML = `<button style="padding:6px 12px;border-radius:999px;border:1px solid rgba(127,127,127,0.28);background:#171a22;color:#eef2f8;font:12px sans-serif;cursor:pointer;">⚡ Powertools</button>`;
    sh.querySelector('button').addEventListener('click', () => { void toggleWorkspace(!workspaceOpen); });
    document.documentElement.appendChild(host);
  }

  function renderAllAnchors() {
    if (disposed) return;
    try {
      ensureNativeStyle();
      syncZenMode();
      applyTitleBadge();
      const hasNav = mountSidebarAnchors();
      const hasComposer = mountComposerBar();
      mountComposerPerimeter();
      mountPixelMascots();
      mountRightOverviewTrigger();
      mountUpdatePill();
      mountOutlineRail();
      syncFallbackPill(hasNav, hasComposer);
      if (workspaceOpen) {
        const ws = document.getElementById(WORKSPACE_ID);
        if (!ws) {
          void toggleWorkspace(true);
        } else {
          syncWorkspaceBounds(ws);
          if ((lastWorkspaceTheme && lastWorkspaceTheme !== currentThemeMode()) || (lastWorkspaceLang && lastWorkspaceLang !== activeLang())) {
            void renderWorkspaceOverlay();
          }
        }
      }
    } catch (err) {
      void rpc('reportUiError', { message: err?.message || String(err) }).catch(() => {});
    }
  }

  let observeTimer = null;
  function scheduleScan() {
    if (disposed || observeTimer) return;
    observeTimer = setTimeout(() => {
      observeTimer = null;
      const detected = detectActiveThreadId();
      if (detected !== lastActiveThreadId) {
        lastActiveThreadId = detected;
        const mySeq = ++threadSeq;
        void rpc('setActiveThread', { threadId: detected || '' }).then(nextState => {
          if (disposed || mySeq !== threadSeq) return;
          if (nextState) { state = nextState; renderAllAnchors(); }
        }).catch(() => {});
      } else {
        renderAllAnchors();
      }
    }, 120);
  }

  function isPowertoolsNode(node) {
    if (!(node instanceof Element)) return false;
    return Boolean(
      node.closest(`[${NAV_ATTR}]`) || node.closest(`[${MONITOR_ATTR}]`) ||
      node.closest(`[${COMPOSER_ATTR}]`) || node.closest(`[${MASCOT_ATTR}]`) ||
      node.closest(`[${HALO_ATTR}]`) || node.closest(`[${RIGHT_BTN_ATTR}]`) ||
      node.closest(`[${UPDATE_PILL_ATTR}]`) ||
      node.closest(`#${WORKSPACE_ID}`) || node.closest(`#${POPOVER_ID}`) ||
      node.closest(`#${RIGHT_DRAWER_ID}`) || node.closest(`#${CMDK_ID}`) ||
      node.closest(`#${OUTLINE_ID}`) || node.closest(`#${ZEN_EXIT_ID}`) ||
      node.closest(`#${FALLBACK_ID}`) || node.closest(`#${REVERT_ID}`) ||
      node.closest(`#${STYLE_ID}`) || node.closest('[data-pt-date-badge="1"]')
    );
  }

  const observer = new MutationObserver(mutations => {
    for (const m of mutations) {
      if (isPowertoolsNode(m.target)) continue;
      if (m.type === 'childList') {
        const touched = [...m.addedNodes, ...m.removedNodes].filter(n => n instanceof Element);
        if (touched.length > 0 && touched.every(isPowertoolsNode)) continue;
      }
      scheduleScan();
      break;
    }
  });
  observer.observe(document.documentElement, {
    childList: true, subtree: true, attributes: true,
    attributeFilter: ['data-theme', 'data-app-action-sidebar-thread-active']
  });

  const onDocClick = e => {
    if (!activePopoverKind) return;
    const t = e.target;
    if (t instanceof Element && (t.closest(`#${POPOVER_ID}`) || t.closest(`[${COMPOSER_ATTR}]`))) return;
    closePopover();
  };
  const onKeyDown = e => {
    if (e.isComposing) return;
    const k = (e.key || '').toLowerCase();
    if ((e.metaKey || e.ctrlKey) && e.shiftKey && (k === 'k' || e.code === 'KeyK')) {
      e.preventDefault();
      e.stopPropagation();
      toggleCommandPalette();
      return;
    }
    if ((e.metaKey || e.ctrlKey) && e.shiftKey && (k === 'z' || e.code === 'KeyZ')) {
      e.preventDefault();
      e.stopPropagation();
      const nextZen = !(state?.settings?.zenMode);
      void rpc('updateSettings', { zenMode: nextZen }).then(res => {
        if (res?.settings) state = { ...state, settings: res.settings };
        renderAllAnchors();
      }).catch(() => {});
      return;
    }
    if (e.key === 'Escape' || e.code === 'Escape') {
      if (cmdkOpen) { e.preventDefault(); e.stopPropagation(); closeCommandPalette(); }
      else if (exportModalOpen) { e.preventDefault(); e.stopPropagation(); exportModalOpen = false; void renderWorkspaceOverlay(); }
      else if (activePopoverKind) { e.preventDefault(); e.stopPropagation(); closePopover(); }
      else if (workspaceOpen) { e.preventDefault(); e.stopPropagation(); void toggleWorkspace(false); }
      else if (rightDrawerOpen) { e.preventDefault(); e.stopPropagation(); rightDrawerOpen = false; renderRightDrawer(); }
      return;
    }
    void handlePromptEnhanceHotkey(e);
  };
  document.addEventListener('click', onDocClick, true);
  window.addEventListener('keydown', onKeyDown, true);

  globalThis.__codexPowertoolsPush = nextState => {
    if (disposed || !nextState) return;
    const prevSeq = lastPlayedSeq;
    const nextSeq = Number(nextState?.live?.finishedSeq) || 0;
    const prevSharpSig = sharpnessSignature(state?.sharpness);
    const nextSharpSig = sharpnessSignature(nextState?.sharpness);
    const prevUpdSig = `${state?.updateStatus?.status || ''}|${state?.updateStatus?.lastCheck?.latestVersion || ''}`;
    const nextUpdSig = `${nextState?.updateStatus?.status || ''}|${nextState?.updateStatus?.lastCheck?.latestVersion || ''}`;
    state = nextState;
    if (nextSeq > prevSeq) {
      lastPlayedSeq = nextSeq;
      if (state?.settings?.enabled !== false && state?.settings?.soundAlerts !== false) {
        playChime(state?.settings?.soundPreset);
      }
    }
    const serverRunning = Boolean(nextState?.sharpness?.running);
    if (serverRunning && workspaceOpen && activeTab === 'overview') {
      ensureSharpnessTick();
    } else if (!sharpnessRunning && !serverRunning) {
      stopSharpnessTick();
    }
    renderAllAnchors();
    if (workspaceOpen && activeTab === 'overview' && nextSharpSig !== prevSharpSig) {
      void renderWorkspaceOverlay();
    } else if (workspaceOpen && activeTab === 'settings' && nextUpdSig !== prevUpdSig) {
      void renderWorkspaceOverlay();
    }
  };

  globalThis.__codexPowertoolsDispose = () => {
    disposed = true;
    stopReplayTimer();
    stopSharpnessTick();
    if (observeTimer) clearTimeout(observeTimer);
    if (updatePillResetTimer) clearTimeout(updatePillResetTimer);
    observer.disconnect();
    if (boundAsideEl && boundAsideClickHandler) {
      boundAsideEl.removeEventListener('click', boundAsideClickHandler, true);
      delete boundAsideEl.dataset.ptCloseBound;
      boundAsideEl = null;
      boundAsideClickHandler = null;
    }
    for (const el of document.querySelectorAll('[data-pt-close-bound]')) {
      delete el.dataset.ptCloseBound;
    }
    document.removeEventListener('click', onDocClick, true);
    window.removeEventListener('keydown', onKeyDown, true);
    for (const [, p] of pendingRpc) {
      clearTimeout(p.timer);
      try { p.reject(new Error('Disposed')); } catch {}
    }
    pendingRpc.clear();
    pendingChunks.clear();
    lastOutlineNodes = [];
    if (workspaceResizeObs) workspaceResizeObs.disconnect();
    if (haloResizeObs) haloResizeObs.disconnect();
    if (audioCtx && audioCtx.state !== 'closed') {
      try { void audioCtx.close().catch(() => {}); } catch {}
    }
    audioCtx = null;
    document.documentElement.removeAttribute('data-pt-workspace-open');
    document.documentElement.removeAttribute('data-pt-zen');
    document.documentElement.removeAttribute('data-pt-theme');
    clearMainFrameAttrs();
    document.querySelectorAll(`[${NAV_ATTR}],[${MONITOR_ATTR}],[${COMPOSER_ATTR}],[${MASCOT_ATTR}],[${HALO_ATTR}],[${RIGHT_BTN_ATTR}],[${UPDATE_PILL_ATTR}],[data-pt-date-badge="1"]`).forEach(el => el.remove());
    document.getElementById(POPOVER_ID)?.remove();
    document.getElementById(WORKSPACE_ID)?.remove();
    document.getElementById(RIGHT_DRAWER_ID)?.remove();
    document.getElementById(CMDK_ID)?.remove();
    document.getElementById(ZEN_EXIT_ID)?.remove();
    document.getElementById(OUTLINE_ID)?.remove();
    document.getElementById(FALLBACK_ID)?.remove();
    document.getElementById(REVERT_ID)?.remove();
    document.getElementById(STYLE_ID)?.remove();
    document.title = document.title.replace(TITLE_BADGE_RE, '');
    delete globalThis.__codexPowertoolsPush;
    delete globalThis.__codexPowertoolsReply;
    delete globalThis.__codexPowertoolsReplyChunk;
    delete globalThis.__codexPowertoolsState;
    delete globalThis.__codexPowertoolsRenderWorkspace;
    delete globalThis.__codexPowertoolsDispose;
  };

  globalThis.__codexPowertoolsState = { active: true, hash: HASH };
  lastActiveThreadId = detectActiveThreadId();
  renderAllAnchors();
  if (lastActiveThreadId) {
    void rpc('setActiveThread', { threadId: lastActiveThreadId }).then(nextState => {
      if (nextState) { state = nextState; renderAllAnchors(); }
    }).catch(() => {});
  }
})();
