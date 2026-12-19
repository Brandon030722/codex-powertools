const I18N = {
  'zh-CN': {
    navOverview: '用量概览',
    navRequests: '请求明细',
    navSessions: '会话与检索',
    navLive: '实时监控',
    navQuota: '额度与曲线',
    navSettings: '设置与外观',
    rangeWeeklyQuota: '本轮周限额',
    rangeToday: '今天',
    range24h: '近 24 小时',
    rangeYesterday: '昨天',
    range7d: '近 7 天',
    range30d: '近 30 天',
    rangeAll: '全部',
    btnRefresh: '刷新',
    btnHud: 'HUD 小窗',
    btnLiveQuota: '实时校验',
    btnSearch: '全文检索',
    btnClear: '重置',
    btnClearUnread: '清除未读计数',
    quotaPaceTitle: '5 小时与周限额 · 7 天匀速节奏',
    speedChartTitle: '近期速率 (TPS) 与缓存命中率',
    heatmapTitle: '90 天活跃热力图',
    modelBreakdownTitle: '模型消耗分布',
    projectBreakdownTitle: '项目与来源分布',
    anomalyAll: '全部请求',
    anomalyCacheDrop: '短间隔掉缓存',
    anomalyCompacted: '触发上下文压缩',
    anomalyModelChanged: '模型切换',
    recentSessions: '最近会话',
    sessionDetail: '会话详情',
    liveHooksTitle: '实时 Hooks 会话状态',
    quotaHistoryTitle: '本地额度消耗曲线',
    generalSettings: '常规与显示',
    themeSettings: '主题预设与自定义 CSS',
    integrationStatus: '桌面端挂载 & 外部子智能体状态'
  },
  en: {
    navOverview: 'Overview',
    navRequests: 'Requests',
    navSessions: 'Sessions & Search',
    navLive: 'Live Monitor',
    navQuota: 'Quota History',
    navSettings: 'Settings',
    rangeWeeklyQuota: 'Weekly Quota Cycle',
    rangeToday: 'Today',
    range24h: 'Last 24h',
    rangeYesterday: 'Yesterday',
    range7d: 'Last 7d',
    range30d: 'Last 30d',
    rangeAll: 'All Time',
    btnRefresh: 'Refresh',
    btnHud: 'HUD Window',
    btnLiveQuota: 'Live Check',
    btnSearch: 'Search',
    btnClear: 'Reset',
    btnClearUnread: 'Clear Unread',
    quotaPaceTitle: '5h & Weekly Quota · 7-Day Steady Pace',
    speedChartTitle: 'Recent Speed (TPS) & Cache Hit %',
    heatmapTitle: '90-Day Activity Heatmap',
    modelBreakdownTitle: 'Models',
    projectBreakdownTitle: 'Projects & Sources',
    anomalyAll: 'All Requests',
    anomalyCacheDrop: 'Cache Drop',
    anomalyCompacted: 'Compacted',
    anomalyModelChanged: 'Model Changed',
    recentSessions: 'Recent Sessions',
    sessionDetail: 'Session Detail',
    liveHooksTitle: 'Live Hooks Activity',
    quotaHistoryTitle: 'Local Quota History Curve',
    generalSettings: 'General & Formatting',
    themeSettings: 'Themes & Custom CSS',
    integrationStatus: 'Desktop Overlay & External Workers'
  }
};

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

let state = {
  overview: null,
  status: null,
  sessions: [],
  selectedThreadId: '',
  selectedDetail: null,
  searchResults: null,
  live: null
};

const $ = id => document.getElementById(id);

function escapeHtml(str) {
  return String(str ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

function fmtTokens(n, unit = 'compact') {
  const num = Number(n) || 0;
  if (unit === 'zh') {
    if (num >= 1e8) return `${(num / 1e8).toFixed(2)} 亿`;
    if (num >= 1e4) return `${(num / 1e4).toFixed(1)} 万`;
    return String(num);
  }
  if (num >= 1e9) return `${(num / 1e9).toFixed(2)}B`;
  if (num >= 1e6) return `${(num / 1e6).toFixed(2)}M`;
  if (num >= 1e3) return `${(num / 1e3).toFixed(1)}K`;
  return String(num);
}

function fmtMoney(usd, settings, fxRates) {
  const cur = settings?.currency || 'USD';
  const rate = fxRates?.[cur] ?? 1;
  const meta = CURRENCY_META[cur] || CURRENCY_META.USD;
  const val = (Number(usd) || 0) * rate;
  return `${meta.symbol}${val.toFixed(meta.decimals)}`;
}

function fmtCountdown(unixSec) {
  if (!unixSec) return '--';
  const diff = Math.max(0, unixSec * 1000 - Date.now());
  const mins = Math.floor(diff / 60000);
  const days = Math.floor(mins / 1440);
  const hours = Math.floor((mins % 1440) / 60);
  const remMins = mins % 60;
  if (days > 0) return `${days}d ${hours}h`;
  if (hours > 0) return `${hours}h ${remMins}m`;
  return `${remMins}m`;
}

function applyThemeAndI18n(settings, themes = []) {
  const lang = settings?.language === 'en' ? 'en' : 'zh-CN';
  const dict = I18N[lang];
  document.documentElement.lang = lang;
  document.documentElement.dataset.theme = settings?.theme || 'auto';
  for (const el of document.querySelectorAll('[data-i18n]')) {
    const k = el.getAttribute('data-i18n');
    if (dict[k]) el.textContent = dict[k];
  }
  const activeNav = document.querySelector('.nav-btn.active');
  if (activeNav) {
    const k = activeNav.getAttribute('data-i18n');
    if (dict[k]) $('page-title').textContent = dict[k];
  }
  const preset = themes.find(t => t.id === settings?.activeThemeId)?.css || '';
  const userCss = settings?.customCssEnabled ? (settings?.customCss || '') : '';
  $('pt-custom-css').textContent = `${preset}\n${userCss}`;
}

function renderOverview() {
  const ov = state.overview;
  if (!ov) return;
  const s = ov.summary;
  const settings = ov.settings || {};
  const unit = settings.tokenUnit || 'compact';
  const fx = ov.fxRates || {};

  $('window-tag').textContent = ov.window?.range || 'weeklyQuota';

  // Populate filters cleanly
  const syncSelect = (el, list, allLabel) => {
    const prev = el.value || 'all';
    el.innerHTML = `<option value="all">${allLabel}</option>` +
      list.map(v => `<option value="${escapeHtml(v)}">${escapeHtml(v)}</option>`).join('');
    if ([...el.options].some(o => o.value === prev)) el.value = prev;
  };
  syncSelect($('filter-source'), ov.filters.sources, '所有来源');
  syncSelect($('filter-model'), ov.filters.models, '所有模型');
  syncSelect($('filter-project'), ov.filters.projects, '所有项目');

  $('kpi-grid').innerHTML = `
    <div class="kpi-card">
      <div class="kpi-label">总 Token 消耗</div>
      <div class="kpi-val">${fmtTokens(s.totalTokens, unit)}</div>
      <div class="kpi-sub">新输入 ${fmtTokens(s.newInputTokens, unit)} · 输出 ${fmtTokens(s.outputTokens, unit)}</div>
    </div>
    <div class="kpi-card">
      <div class="kpi-label">缓存命中率</div>
      <div class="kpi-val">${s.cacheHitPercent != null ? `${s.cacheHitPercent}%` : '--'}</div>
      <div class="kpi-sub">命中 ${fmtTokens(s.cacheReadTokens, unit)} · 节省 ${fmtMoney(s.cacheSavingsUsd, settings, fx)}</div>
    </div>
    <div class="kpi-card">
      <div class="kpi-label">参考费用</div>
      <div class="kpi-val">${fmtMoney(s.costUsd, settings, fx)}</div>
      <div class="kpi-sub">${s.requestCount} 次请求 · ${s.sessionCount} 个会话</div>
    </div>
    <div class="kpi-card">
      <div class="kpi-label">平均速率 / 首字</div>
      <div class="kpi-val">${s.avgTps != null ? `${s.avgTps} tok/s` : '--'}</div>
      <div class="kpi-sub">TTFT ${s.avgTtftMs != null ? `${s.avgTtftMs} ms` : '--'}</div>
    </div>
  `;

  // Quota box
  const q = ov.quota;
  if (!q) {
    $('quota-summary-box').innerHTML = '<div class="muted">暂无额度样本，可点击右上角「实时校验」。</div>';
  } else {
    const pace = q.sevenDayPace;
    const renderWin = (label, win, elapsedPct) => {
      if (!win) return `<div class="muted">${label}: 无数据</div>`;
      return `
        <div class="quota-item">
          <div class="quota-item-head">
            <span><strong>${label}</strong> · 剩余 ${win.remainingPercent}% (已用 ${win.usedPercent}%)</span>
            <span class="muted">重置: ${fmtCountdown(win.resetsAt)}</span>
          </div>
          <div class="bar-track">
            <div class="bar-fill" style="width:${win.usedPercent}%"></div>
            ${elapsedPct != null ? `<div class="bar-pace-marker" style="left:${elapsedPct}%" title="时间匀速刻度 ${elapsedPct}%"></div>` : ''}
          </div>
        </div>
      `;
    };
    const paceHtml = pace
      ? `<div class="muted" style="font-size:12px;">7 天时间进度 <strong>${pace.elapsedPercent}%</strong>，当前消耗 <strong>${pace.usedPercent}%</strong>（差值 ${pace.paceDelta >= 0 ? '+' : ''}${pace.paceDelta}% · ${pace.paceStatus}）</div>`
      : '';
    $('quota-summary-box').innerHTML = `
      <div class="quota-row">
        ${renderWin('5 小时窗口', q.fiveHour, q.fiveHourElapsedPercent)}
        ${renderWin('7 天周限额', q.weekly, pace?.elapsedPercent ?? null)}
        ${paceHtml}
        <div class="muted" style="font-size:12px;">Plan: <strong>${escapeHtml(q.planType || 'unknown')}</strong> · Reset Credits: <strong>${q.resetCreditsAvailable ?? 0}</strong> · 来源: ${escapeHtml(q.source || '')}</div>
      </div>
    `;
  }

  // Speed SVG sparkline
  const pts = ov.speedSeries || [];
  if (!pts.length) {
    $('speed-chart-box').innerHTML = '<div class="muted">暂无速度曲线数据</div>';
  } else {
    const W = 460, H = 150, P = 18;
    const maxTps = Math.max(20, ...pts.map(p => p.tps || 0));
    const xStep = pts.length > 1 ? (W - P * 2) / (pts.length - 1) : 0;
    const tpsPath = pts.map((p, i) => {
      const x = P + i * xStep;
      const y = H - P - ((p.tps || 0) / maxTps) * (H - P * 2);
      return `${i === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`;
    }).join(' ');
    const hitPath = pts.map((p, i) => {
      const x = P + i * xStep;
      const y = H - P - ((p.cacheHitPercent || 0) / 100) * (H - P * 2);
      return `${i === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`;
    }).join(' ');
    $('speed-chart-box').innerHTML = `
      <svg viewBox="0 0 ${W} ${H}" width="100%" height="160">
        <path d="${hitPath}" fill="none" stroke="#14b8a6" stroke-width="2" stroke-dasharray="4 3"/>
        <path d="${tpsPath}" fill="none" stroke="#6d5ef8" stroke-width="2.5"/>
      </svg>
    `;
  }

  // Heatmap
  const maxDayTokens = Math.max(1, ...ov.heatmap.map(d => d.tokens));
  $('heatmap-box').innerHTML = ov.heatmap.map(d => {
    const ratio = d.tokens / maxDayTokens;
    const cls = d.tokens === 0 ? '' : ratio > 0.7 ? 'heat-4' : ratio > 0.4 ? 'heat-3' : ratio > 0.15 ? 'heat-2' : 'heat-1';
    return `<div class="heat-cell ${cls}" title="${d.day}: ${fmtTokens(d.tokens, unit)} tokens (${d.requests} reqs)"></div>`;
  }).join('');
  const activeDays = ov.heatmap.filter(d => d.requests > 0).length;
  $('heatmap-summary').textContent = `近 90 天活跃 ${activeDays} 天`;

  // Models & Projects tables
  const renderGroupTable = (rows, emptyText) => {
    if (!rows.length) return `<div class="muted">${emptyText}</div>`;
    return `<table>
      <thead><tr><th>名称</th><th>请求</th><th>Token</th><th>命中率</th><th>费用</th></tr></thead>
      <tbody>${rows.map(r => `<tr>
        <td>${escapeHtml(r.name)}</td>
        <td>${r.requests}</td>
        <td>${fmtTokens(r.totalTokens, unit)}</td>
        <td>${r.cacheHitPercent != null ? `${r.cacheHitPercent}%` : '--'}</td>
        <td>${fmtMoney(r.costUsd, settings, fx)}</td>
      </tr>`).join('')}</tbody>
    </table>`;
  };
  $('model-table-box').innerHTML = renderGroupTable(ov.models, '暂无模型数据');
  $('project-table-box').innerHTML = renderGroupTable([...ov.projects, ...ov.sources], '暂无项目数据');

  renderRequestsTable();
  renderQuotaHistory();
}

function renderRequestsTable() {
  const ov = state.overview;
  if (!ov) return;
  const settings = ov.settings || {};
  const unit = settings.tokenUnit || 'compact';
  const fx = ov.fxRates || {};
  const list = ov.recentRequests || [];
  $('req-count-hint').textContent = `显示最近 ${list.length} 条请求`;
  if (!list.length) {
    $('requests-table-box').innerHTML = '<div class="muted">当前筛选下无请求记录</div>';
    return;
  }
  $('requests-table-box').innerHTML = `<table>
    <thead><tr><th>时间</th><th>模型</th><th>来源</th><th>新输入</th><th>缓存</th><th>输出</th><th>命中</th><th>TTFT / TPS</th><th>费用</th><th>标记</th></tr></thead>
    <tbody>${list.map(r => {
      const tags = [];
      if (r.cacheDrop) tags.push('<span class="tag tag-danger">掉缓存</span>');
      if (r.compacted) tags.push('<span class="tag tag-warn">压缩</span>');
      if (r.modelChanged) tags.push('<span class="tag">换模</span>');
      const timeStr = r.timestampMs ? new Date(r.timestampMs).toLocaleString() : '--';
      return `<tr>
        <td>${escapeHtml(timeStr)}</td>
        <td>${escapeHtml(r.model)}</td>
        <td>${escapeHtml(r.sourceKind)}</td>
        <td>${fmtTokens(r.newInputTokens, unit)}</td>
        <td>${fmtTokens(r.cacheReadTokens, unit)}</td>
        <td>${fmtTokens(r.outputTokens, unit)}</td>
        <td>${r.cacheHitPercent != null ? `${r.cacheHitPercent}%` : '--'}</td>
        <td>${r.ttftMs != null ? `${r.ttftMs}ms` : '--'} / ${r.tps != null ? `${r.tps}` : '--'}</td>
        <td>${r.costUsd != null ? fmtMoney(r.costUsd, settings, fx) : '--'}</td>
        <td>${tags.join(' ') || '-'}</td>
      </tr>`;
    }).join('')}</tbody>
  </table>`;
}

function renderSessionsList() {
  const box = $('sessions-list-box');
  if (state.searchResults) {
    $('sessions-list-title').textContent = `检索结果 (${state.searchResults.length})`;
    if (!state.searchResults.length) {
      box.innerHTML = '<div class="muted">没有匹配的历史记录</div>';
      return;
    }
    box.innerHTML = state.searchResults.map(item => `
      <div class="session-item ${state.selectedThreadId === item.threadId ? 'active' : ''}" data-tid="${escapeHtml(item.threadId)}">
        <div class="session-item-title">${escapeHtml(item.title)}</div>
        <div class="session-item-meta">${escapeHtml(item.sourceKind)} · 命中 ${item.hitCount} 处</div>
        <div class="session-item-meta">${escapeHtml(item.hits[0]?.snippet || '')}</div>
      </div>
    `).join('');
  } else {
    $('sessions-list-title').textContent = `最近会话 (${state.sessions.length})`;
    box.innerHTML = state.sessions.map(s => `
      <div class="session-item ${state.selectedThreadId === s.id ? 'active' : ''}" data-tid="${escapeHtml(s.id)}">
        <div class="session-item-title">${escapeHtml(s.title)}</div>
        <div class="session-item-meta">${escapeHtml(s.sourceKind)} · ${escapeHtml(s.model || '-')} · ${new Date(s.updatedAtMs).toLocaleString()}</div>
      </div>
    `).join('');
  }

  for (const el of box.querySelectorAll('.session-item')) {
    el.addEventListener('click', () => loadSessionDetail(el.dataset.tid));
  }
}

async function loadSessionDetail(threadId) {
  state.selectedThreadId = threadId;
  renderSessionsList();
  const res = await fetch(`/api/session/${encodeURIComponent(threadId)}`);
  if (!res.ok) return;
  const detail = await res.json();
  state.selectedDetail = detail;
  $('session-actions').hidden = false;
  $('session-detail-title').textContent = detail.meta?.title || threadId;

  const parsed = detail.parsed;
  const subs = detail.subagents || [];
  const ctx = parsed?.latestContext;
  $('session-detail-box').innerHTML = `
    <div style="display:flex;flex-direction:column;gap:12px;">
      <div class="muted">
        Thread: <code>${escapeHtml(threadId)}</code> · Workspace: <code>${escapeHtml(detail.meta?.cwd || '')}</code>
      </div>
      <div>
        <strong>轮次</strong>: ${parsed?.turns?.length ?? 0} ·
        <strong>请求</strong>: ${parsed?.requests?.length ?? 0} ·
        <strong>压缩次数</strong>: ${parsed?.compactionCount ?? 0} ·
        <strong>最新上下文</strong>: ${ctx ? `${fmtTokens(ctx.usedTokens)} (${ctx.usedPercent ?? '--'}%)` : '--'}
      </div>
      <div>
        <div class="muted" style="margin-bottom:4px;">CLI 分支 / 恢复命令：</div>
        <pre class="code-box">${escapeHtml(detail.forkCommand)}\n${escapeHtml(detail.resumeCommand)}</pre>
      </div>
      ${subs.length ? `<div>
        <strong>关联 Subagents (${subs.length})</strong>
        <ul>${subs.map(sub => `<li><strong>${escapeHtml(sub.agentNickname || sub.title)}</strong> (${escapeHtml(sub.status)}) — ${escapeHtml(sub.model || '-')} · ${fmtTokens(sub.totalTokens)} tokens</li>`).join('')}</ul>
      </div>` : ''}
      <div>
        <strong>对话预览</strong>
        ${(parsed?.turns || []).slice(-6).map((t, idx) => `
          <div style="border-top:1px solid var(--pt-border);padding-top:8px;margin-top:8px;">
            <div class="muted">Turn ${idx + 1} · ${escapeHtml(t.model || '')} · 工具 ${t.toolCalls?.length || 0} 次</div>
            ${t.userMessages?.length ? `<div><strong>User:</strong> ${escapeHtml(t.userMessages[0].slice(0, 240))}</div>` : ''}
            ${t.assistantMessages?.length ? `<div><strong>Assistant:</strong> ${escapeHtml(t.assistantMessages[0].slice(0, 300))}</div>` : ''}
          </div>
        `).join('')}
      </div>
    </div>
  `;
}

function renderLive() {
  const live = state.live;
  if (!live) return;
  const badge = $('live-badge');
  if (badge) {
    if (live.unreadFinished > 0) {
      badge.hidden = false;
      badge.textContent = String(live.unreadFinished);
    } else {
      badge.hidden = true;
    }
  }

  const threadsHtml = live.activeThreads?.length
    ? live.activeThreads.map(t => `<div class="session-item">
        <div class="session-item-title">${escapeHtml(t.threadId)} · <span class="tag">${escapeHtml(t.status)}</span></div>
        <div class="session-item-meta">${escapeHtml(t.cwd || '')} · 工具累计 ${t.toolCount} · 当前: ${escapeHtml(t.currentTool || '空闲')}</div>
      </div>`).join('')
    : '<div class="muted">当前暂无通过 Hooks 捕获的活跃会话（运行一次 Codex 对话后会自动出现）。</div>';

  const eventsHtml = live.recentEvents?.length
    ? `<table><thead><tr><th>时间</th><th>事件</th><th>Thread</th><th>工具</th></tr></thead><tbody>
      ${live.recentEvents.slice(0, 20).map(ev => `<tr>
        <td>${new Date(ev.ts).toLocaleTimeString()}</td>
        <td>${escapeHtml(ev.event)}</td>
        <td><code>${escapeHtml(ev.threadId.slice(0, 12))}</code></td>
        <td>${escapeHtml(ev.toolName || '-')}</td>
      </tr>`).join('')}</tbody></table>`
    : '';

  $('live-box').innerHTML = `<div style="display:flex;flex-direction:column;gap:14px;">${threadsHtml}${eventsHtml}</div>`;
}

function renderQuotaHistory() {
  const hist = state.overview?.quotaHistory || [];
  if (!hist.length) {
    $('quota-history-chart').innerHTML = '<div class="muted">暂无历史额度采样，使用一段时间后会自动积累消耗曲线。</div>';
    return;
  }
  const W = 760, H = 220, P = 24;
  const xStep = hist.length > 1 ? (W - P * 2) / (hist.length - 1) : 0;
  const line = key => hist.map((pt, i) => {
    const v = Number(pt[key]) || 0;
    const x = P + i * xStep;
    const y = H - P - (v / 100) * (H - P * 2);
    return `${i === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`;
  }).join(' ');
  $('quota-history-chart').innerHTML = `
    <svg viewBox="0 0 ${W} ${H}" width="100%" height="230">
      <path d="${line('weeklyUsed')}" fill="none" stroke="#6d5ef8" stroke-width="2.5"/>
      <path d="${line('fiveHourUsed')}" fill="none" stroke="#14b8a6" stroke-width="2"/>
    </svg>
  `;
}

function renderSettings() {
  const st = state.status;
  if (!st) return;
  const s = st.settings;
  $('settings-general-form').innerHTML = `
    <div class="form-row">
      <label>启用 Codex Powertools</label>
      <input type="checkbox" id="set-enabled" ${s.enabled !== false ? 'checked' : ''} />
    </div>
    <div class="form-row">
      <label>语言 / Language</label>
      <select class="select" id="set-lang">
        <option value="zh-CN" ${s.language === 'zh-CN' ? 'selected' : ''}>简体中文</option>
        <option value="zh-TW" ${s.language === 'zh-TW' ? 'selected' : ''}>繁體中文</option>
        <option value="en" ${s.language === 'en' ? 'selected' : ''}>English</option>
      </select>
    </div>
    <div class="form-row">
      <label>外观主题</label>
      <select class="select" id="set-theme">
        <option value="auto" ${s.theme === 'auto' ? 'selected' : ''}>跟随系统</option>
        <option value="light" ${s.theme === 'light' ? 'selected' : ''}>浅色</option>
        <option value="dark" ${s.theme === 'dark' ? 'selected' : ''}>深色</option>
      </select>
    </div>
    <div class="form-row">
      <label>Token 单位</label>
      <select class="select" id="set-unit">
        <option value="compact" ${s.tokenUnit === 'compact' ? 'selected' : ''}>K / M / B</option>
        <option value="zh" ${s.tokenUnit === 'zh' ? 'selected' : ''}>万 / 亿</option>
      </select>
    </div>
    <div class="form-row">
      <label>开启可选 CDP 桌面浮窗注入</label>
      <input type="checkbox" id="set-cdp" ${s.cdpEnabled ? 'checked' : ''} />
    </div>
    <div class="form-row">
      <label>启用外部子智能体 MCP (Opt-in)</label>
      <input type="checkbox" id="set-ext" ${s.externalWorkerEnabled ? 'checked' : ''} />
    </div>
    <button class="btn btn-primary" id="save-general-btn">保存常规设置</button>
  `;

  $('settings-css-form').innerHTML = `
    <div class="form-row">
      <label>主题预设</label>
      <select class="select" id="set-preset">
        ${(st.themes || []).map(t => `<option value="${escapeHtml(t.id)}" ${s.activeThemeId === t.id ? 'selected' : ''}>${escapeHtml(t.name)}</option>`).join('')}
      </select>
    </div>
    <div class="form-row">
      <label>启用自定义 CSS</label>
      <input type="checkbox" id="set-css-enabled" ${s.customCssEnabled ? 'checked' : ''} />
    </div>
    <textarea class="textarea" id="set-css-text" placeholder="/* 自定义 CSS 变量与样式 */">${escapeHtml(s.customCss || '')}</textarea>
    <button class="btn btn-primary" id="save-css-btn">应用样式</button>
  `;

  $('settings-integration-box').innerHTML = `
    <div>CDP 模式: <strong>${escapeHtml(st.cdp?.mode || 'standby')}</strong> (PortFile: <code>${escapeHtml(st.cdp?.portFile || '')}</code>)</div>
    <div class="muted" style="margin-top:6px;">Hooks: ${st.hooks?.installed ? `已挂载 ${st.hooks.events} 类事件（已完整保留其他工具的 ${st.hooks.totalOtherEntries} 条原有 Hook）` : '未挂载'}</div>
    <div class="muted" style="margin-top:6px;">如需开启桌面内嵌浮窗，可退出 Codex Desktop 后运行：<code>open -a /Applications/ChatGPT.app --args --remote-debugging-port=0</code></div>
  `;

  $('save-general-btn').onclick = () => saveSettings({
    enabled: $('set-enabled').checked,
    language: $('set-lang').value,
    theme: $('set-theme').value,
    tokenUnit: $('set-unit').value,
    cdpEnabled: $('set-cdp').checked,
    externalWorkerEnabled: $('set-ext').checked
  });
  $('save-css-btn').onclick = () => saveSettings({
    activeThemeId: $('set-preset').value,
    customCssEnabled: $('set-css-enabled').checked,
    customCss: $('set-css-text').value
  });
}

async function saveSettings(patch) {
  const res = await fetch('/api/settings', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(patch)
  });
  if (res.ok) await refreshAll();
}

async function refreshAll() {
  const params = new URLSearchParams({
    range: $('range-select').value,
    source: $('filter-source').value || 'all',
    model: $('filter-model').value || 'all',
    project: $('filter-project').value || 'all',
    anomaly: $('req-anomaly-filter').value || 'all'
  });
  const [stRes, ovRes, sessRes] = await Promise.all([
    fetch('/api/status'),
    fetch(`/api/overview?${params}`),
    fetch('/api/sessions?limit=60')
  ]);
  if (stRes.ok) state.status = await stRes.json();
  if (ovRes.ok) state.overview = await ovRes.json();
  if (sessRes.ok) state.sessions = (await sessRes.json()).sessions || [];

  if (state.status) {
    $('brand-version').textContent = `v${state.status.version}`;
    $('cdp-status-label').textContent = `CDP: ${state.status.cdp?.mode || 'standby'}`;
    $('hooks-status-label').textContent = `Hooks: ${state.status.hooks?.installed ? `${state.status.hooks.events} events` : 'off'}`;
    $('currency-select').value = state.status.settings?.currency || 'USD';
    $('range-select').value = params.get('range');
    applyThemeAndI18n(state.status.settings, state.status.themes);
    state.live = state.status.live;
  }

  renderOverview();
  renderSessionsList();
  renderLive();
  renderSettings();
}

// Navigation
for (const btn of document.querySelectorAll('.nav-btn')) {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.nav-btn').forEach(b => b.classList.remove('active'));
    document.querySelectorAll('.tab-panel').forEach(p => p.classList.remove('active'));
    btn.classList.add('active');
    $(`tab-${btn.dataset.tab}`).classList.add('active');
    $('page-title').textContent = btn.querySelector('[data-i18n]')?.textContent?.trim() || btn.textContent.trim();
  });
}

$('refresh-btn').onclick = refreshAll;
$('range-select').onchange = refreshAll;
$('filter-source').onchange = refreshAll;
$('filter-model').onchange = refreshAll;
$('filter-project').onchange = refreshAll;
$('req-anomaly-filter').onchange = refreshAll;
$('currency-select').onchange = () => saveSettings({ currency: $('currency-select').value });

const forceQuota = async () => {
  await fetch('/api/quota?refresh=1');
  await refreshAll();
};
$('force-quota-btn').onclick = forceQuota;
$('quota-tab-refresh-btn').onclick = forceQuota;

$('search-btn').onclick = async () => {
  const q = $('search-input').value.trim();
  if (!q) return;
  const res = await fetch(`/api/search?q=${encodeURIComponent(q)}&limit=40`);
  if (res.ok) {
    const data = await res.json();
    state.searchResults = data.results || [];
    renderSessionsList();
  }
};
$('search-input').addEventListener('keydown', e => {
  if (e.key === 'Enter') $('search-btn').click();
});
$('clear-search-btn').onclick = () => {
  $('search-input').value = '';
  state.searchResults = null;
  renderSessionsList();
};

$('copy-fork-btn').onclick = async () => {
  if (!state.selectedDetail?.forkCommand) return;
  await navigator.clipboard.writeText(state.selectedDetail.forkCommand);
  $('copy-fork-btn').textContent = '已复制 ✓';
  setTimeout(() => { $('copy-fork-btn').textContent = '复制 Fork 命令'; }, 1500);
};
$('export-md-btn').onclick = () => {
  if (!state.selectedThreadId) return;
  window.open(`/api/export?threadId=${encodeURIComponent(state.selectedThreadId)}&format=md`, '_blank');
};
$('clear-unread-btn').onclick = async () => {
  const res = await fetch('/api/live/clear-unread', { method: 'POST' });
  if (res.ok) {
    state.live = (await res.json()).live;
    renderLive();
  }
};

// SSE Live Stream
const es = new EventSource('/api/live/stream');
es.addEventListener('live', ev => {
  try {
    state.live = JSON.parse(ev.data);
    renderLive();
  } catch {}
});

void refreshAll();
