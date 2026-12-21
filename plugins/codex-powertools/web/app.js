import { LANGUAGE_META, UI_LANGUAGES, resolveLanguage, t } from '/lib/i18n-data.mjs';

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

function currentLang() {
  const setting = state.status?.settings?.language || state.overview?.settings?.language || 'auto';
  return resolveLanguage(setting, typeof navigator !== 'undefined' ? (navigator.language || '') : '');
}

function tr(key, vars = {}) {
  return t(currentLang(), key, vars);
}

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
    const lang = currentLang();
    const wan = lang === 'zh-TW' ? '萬' : '万';
    const yi = lang === 'zh-TW' ? '億' : '亿';
    if (num >= 1e8) return `${(num / 1e8).toFixed(2)} ${yi}`;
    if (num >= 1e4) return `${(num / 1e4).toFixed(1)} ${wan}`;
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
  const lang = resolveLanguage(settings?.language || 'auto', typeof navigator !== 'undefined' ? (navigator.language || '') : '');
  document.documentElement.lang = lang;
  document.documentElement.dataset.theme = settings?.theme || 'auto';
  for (const el of document.querySelectorAll('[data-i18n]')) {
    const k = el.getAttribute('data-i18n');
    if (k) el.textContent = t(lang, k);
  }
  for (const el of document.querySelectorAll('[data-i18n-placeholder]')) {
    const k = el.getAttribute('data-i18n-placeholder');
    if (k) el.setAttribute('placeholder', t(lang, k));
  }
  const activeNav = document.querySelector('.nav-btn.active');
  if (activeNav) {
    const k = activeNav.getAttribute('data-i18n') || activeNav.querySelector('[data-i18n]')?.getAttribute('data-i18n');
    if (k) $('page-title').textContent = t(lang, k);
  }
  const preset = themes.find(tItem => tItem.id === settings?.activeThemeId)?.css || '';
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

  const sharpEl = $('sharpness-hero-card');
  if (sharpEl) {
    if (settings.overviewSharpnessCard === false) {
      sharpEl.hidden = true;
    } else {
      sharpEl.hidden = false;
      const sharp = ov.sharpness || state.status?.sharpness || { latest: null, running: false, avgScore7d: null, deltaFromAvg: null };
      const latest = sharp.latest || null;
      const col = latest?.color || '#64748b';
      const checkName = key => ({
        logic: tr('sharpCheckLogic'),
        code_trace: tr('sharpCheckCode'),
        state_math: tr('sharpCheckMath'),
        constraint: tr('sharpCheckRules'),
        needle: tr('sharpCheckNeedle')
      }[key] || key);
      const isRun = Boolean(sharp.running || state.sharpnessRunning);
      sharpEl.innerHTML = `
        <div style="display:flex;align-items:center;justify-content:space-between;gap:14px;flex-wrap:wrap;">
          <div style="display:flex;align-items:center;gap:12px;">
            <div style="min-width:64px;height:52px;padding:0 10px;border-radius:10px;display:flex;flex-direction:column;align-items:center;justify-content:center;font-weight:700;color:${escapeHtml(col)};border:1px solid ${escapeHtml(col)}66;background:${escapeHtml(col)}18;">
              <span style="font-size:12px;line-height:1.1;">${latest ? `Lv.${latest.level}` : 'IQ'}</span>
              <span style="font-size:17px;line-height:1.15;">${latest ? latest.score : '--'}</span>
            </div>
            <div>
              <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
                <strong>${escapeHtml(tr('sharpTitle'))}</strong>
                <span class="tag" style="color:${escapeHtml(col)};">${escapeHtml(latest ? tr(`sharpLv${latest.level}`) : tr('sharpUntested'))}</span>
              </div>
              <div class="muted" style="margin-top:3px;">${escapeHtml(latest
                ? `${tr('sharpMetaLine', { model: latest.model || 'default', passed: latest.passedCount, total: latest.totalCount, sec: ((latest.durationMs || 0) / 1000).toFixed(1) })}${sharp.avgScore7d != null ? ` · ${tr('sharpAvgDelta', { avg: sharp.avgScore7d, delta: `${(sharp.deltaFromAvg ?? 0) >= 0 ? '+' : ''}${sharp.deltaFromAvg ?? 0}` })}` : ''}`
                : tr('sharpUntestedHint'))}</div>
            </div>
          </div>
          <div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center;">
            ${(latest?.checks || []).map(c => `<span class="tag" style="color:${c.passed ? '#10b981' : '#ef4444'};" title="${escapeHtml(tr('sharpExpectedTip', { exp: c.expected, act: c.actual }))}">${c.passed ? '✓' : '✕'} ${escapeHtml(checkName(c.key))}</span>`).join('')}
            ${latest?.knowledge ? `<span class="tag" style="color:#5b5bd6;">${escapeHtml(tr('sharpKnowledgeCutoff', { era: latest.knowledge.estimatedCutoff || tr('sharpKnowledgePre') }))}</span>` : ''}
            ${latest?.knowledge ? `<span class="tag" style="color:${latest.knowledge.trapPassed ? '#10b981' : '#ef4444'};">${latest.knowledge.trapPassed ? '✓ ' + escapeHtml(tr('sharpTrapPass')) : '✕ ' + escapeHtml(tr('sharpTrapFail', { act: String(latest.knowledge.trapActual || '').slice(0, 16) }))}</span>` : ''}
            ${latest?.knowledge?.usedTools ? `<span class="tag" style="color:#d97706;">${escapeHtml(tr('sharpUsedToolsWarn'))}</span>` : ''}
            ${latest?.drift?.detected ? `<span class="tag" style="color:#ef4444;font-weight:700;">⚠ ${escapeHtml(tr('sharpDriftWarn', { base: latest.drift.baselineCutoff || '--', cur: latest.drift.currentCutoff || '--' }))}</span>` : ''}
            <button class="btn btn-primary btn-sm" id="web-sharp-run" ${isRun ? 'disabled' : ''}>${escapeHtml(isRun ? tr('sharpRunning') : tr('sharpRunBtn'))}</button>
          </div>
        </div>
        ${sharp.bankMeta?.verifiedAt ? `<div class="muted" style="font-size:11px;margin-top:5px;${sharp.bankMeta.needsRefresh ? 'color:#d97706;' : ''}">${escapeHtml(sharp.bankMeta.needsRefresh ? tr('sharpBankStale', { days: sharp.bankMeta.staleDays }) : tr('sharpBankVerified', { date: sharp.bankMeta.verifiedAt }))}</div>` : ''}
        ${state.sharpnessError ? `<div class="muted" style="color:#ef4444;margin-top:6px;">${escapeHtml(tr('sharpErrPrefix', { err: state.sharpnessError }))}</div>` : ''}
      `;
      const runBtn = $('web-sharp-run');
      if (runBtn) {
        runBtn.onclick = async () => {
          state.sharpnessRunning = true;
          state.sharpnessError = '';
          renderOverview();
          try {
            const res = await fetch('/api/sharpness/probe', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({})
            });
            const data = await res.json().catch(() => ({ ok: false, error: `HTTP ${res.status}` }));
            if (data.summary && state.overview) state.overview.sharpness = data.summary;
            if (!data.ok) state.sharpnessError = data.error || 'Probe failed';
          } catch (err) {
            state.sharpnessError = err?.message || String(err);
          } finally {
            state.sharpnessRunning = false;
            renderOverview();
          }
        };
      }
    }
  }

  const syncSelect = (el, list, allLabel) => {
    const prev = el.value || 'all';
    el.innerHTML = `<option value="all">${escapeHtml(allLabel)}</option>` +
      list.map(v => `<option value="${escapeHtml(v)}">${escapeHtml(v)}</option>`).join('');
    if ([...el.options].some(o => o.value === prev)) el.value = prev;
  };
  syncSelect($('filter-source'), ov.filters.sources, tr('filterAllSources'));
  syncSelect($('filter-model'), ov.filters.models, tr('filterAllModels'));
  syncSelect($('filter-project'), ov.filters.projects, tr('filterAllProjects'));

  $('kpi-grid').innerHTML = `
    <div class="kpi-card">
      <div class="kpi-label">${escapeHtml(tr('webKpiTotalTokens'))}</div>
      <div class="kpi-val">${fmtTokens(s.totalTokens, unit)}</div>
      <div class="kpi-sub">${escapeHtml(tr('webKpiTokenSub', { newTok: fmtTokens(s.newInputTokens, unit), outTok: fmtTokens(s.outputTokens, unit) }))}</div>
    </div>
    <div class="kpi-card">
      <div class="kpi-label">${escapeHtml(tr('webKpiCacheHit'))}</div>
      <div class="kpi-val">${s.cacheHitPercent != null ? `${s.cacheHitPercent}%` : '--'}</div>
      <div class="kpi-sub">${escapeHtml(tr('webKpiCacheSub', { cached: fmtTokens(s.cacheReadTokens, unit), saved: fmtMoney(s.cacheSavingsUsd, settings, fx) }))}</div>
    </div>
    <div class="kpi-card">
      <div class="kpi-label">${escapeHtml(tr('webKpiEstCost'))}</div>
      <div class="kpi-val">${fmtMoney(s.costUsd, settings, fx)}</div>
      <div class="kpi-sub">${escapeHtml(tr('webKpiCostSub', { reqs: s.requestCount, sessions: s.sessionCount }))}</div>
    </div>
    <div class="kpi-card">
      <div class="kpi-label">${escapeHtml(tr('webKpiAvgSpeed'))}</div>
      <div class="kpi-val">${s.avgTps != null ? `${s.avgTps} tok/s` : '--'}</div>
      <div class="kpi-sub">TTFT ${s.avgTtftMs != null ? `${s.avgTtftMs} ms` : '--'}</div>
    </div>
  `;

  const q = ov.quota;
  if (!q) {
    $('quota-summary-box').innerHTML = `<div class="muted">${escapeHtml(tr('webNoQuotaSample'))}</div>`;
  } else {
    const pace = q.sevenDayPace;
    const renderWin = (label, win, elapsedPct) => {
      if (!win) return `<div class="muted">${escapeHtml(label)}: ${escapeHtml(tr('webNoData'))}</div>`;
      return `
        <div class="quota-item">
          <div class="quota-item-head">
            <span><strong>${escapeHtml(label)}</strong> · ${escapeHtml(tr('webQuotaWinSummary', { rem: win.remainingPercent, used: win.usedPercent }))}</span>
            <span class="muted">${escapeHtml(tr('webResetLabel', { in: fmtCountdown(win.resetsAt) }))}</span>
          </div>
          <div class="bar-track">
            <div class="bar-fill" style="width:${win.usedPercent}%"></div>
            ${elapsedPct != null ? `<div class="bar-pace-marker" style="left:${elapsedPct}%" title="${escapeHtml(tr('ovPaceMarkerTitle', { pct: elapsedPct }))}"></div>` : ''}
          </div>
        </div>
      `;
    };
    const paceHtml = pace
      ? `<div class="muted" style="font-size:12px;">${escapeHtml(tr('ovPaceSummary', { elapsed: pace.elapsedPercent, used: pace.usedPercent, delta: `${pace.paceDelta >= 0 ? '+' : ''}${pace.paceDelta}`, status: pace.paceStatus }))}</div>`
      : '';
    $('quota-summary-box').innerHTML = `
      <div class="quota-row">
        ${renderWin(tr('ovFiveHourWindow'), q.fiveHour, q.fiveHourElapsedPercent)}
        ${renderWin(tr('ovWeeklyWindow'), q.weekly, pace?.elapsedPercent ?? null)}
        ${paceHtml}
        <div class="muted" style="font-size:12px;">Plan: <strong>${escapeHtml(q.planType || 'unknown')}</strong> · Reset Credits: <strong>${q.resetCreditsAvailable ?? 0}</strong> · ${escapeHtml(tr('colSource'))}: ${escapeHtml(q.source || '')}</div>
      </div>
    `;
  }

  const pts = ov.speedSeries || [];
  if (!pts.length) {
    $('speed-chart-box').innerHTML = `<div class="muted">${escapeHtml(tr('webNoSpeedData'))}</div>`;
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

  const maxDayTokens = Math.max(1, ...ov.heatmap.map(d => d.tokens));
  $('heatmap-box').innerHTML = ov.heatmap.map(d => {
    const ratio = d.tokens / maxDayTokens;
    const cls = d.tokens === 0 ? '' : ratio > 0.7 ? 'heat-4' : ratio > 0.4 ? 'heat-3' : ratio > 0.15 ? 'heat-2' : 'heat-1';
    return `<div class="heat-cell ${cls}" title="${d.day}: ${fmtTokens(d.tokens, unit)} tokens (${d.requests} reqs)"></div>`;
  }).join('');
  const activeDays = ov.heatmap.filter(d => d.requests > 0).length;
  $('heatmap-summary').textContent = tr('webActiveDays90', { count: activeDays });

  const renderGroupTable = (rows, emptyText) => {
    if (!rows.length) return `<div class="muted">${escapeHtml(emptyText)}</div>`;
    return `<table>
      <thead><tr><th>${escapeHtml(tr('colName'))}</th><th>${escapeHtml(tr('colRequests'))}</th><th>${escapeHtml(tr('colTokens'))}</th><th>${escapeHtml(tr('colCacheHit'))}</th><th>${escapeHtml(tr('colCost'))}</th></tr></thead>
      <tbody>${rows.map(r => `<tr>
        <td>${escapeHtml(r.name)}</td>
        <td>${r.requests}</td>
        <td>${fmtTokens(r.totalTokens, unit)}</td>
        <td>${r.cacheHitPercent != null ? `${r.cacheHitPercent}%` : '--'}</td>
        <td>${fmtMoney(r.costUsd, settings, fx)}</td>
      </tr>`).join('')}</tbody>
    </table>`;
  };
  $('model-table-box').innerHTML = renderGroupTable(ov.models, tr('webNoModelData'));
  $('project-table-box').innerHTML = renderGroupTable([...ov.projects, ...ov.sources], tr('webNoProjectData'));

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
  $('req-count-hint').textContent = tr('reqShowing', { count: list.length });
  if (!list.length) {
    $('requests-table-box').innerHTML = `<div class="muted">${escapeHtml(tr('webNoRequests'))}</div>`;
    return;
  }
  $('requests-table-box').innerHTML = `<table>
    <thead><tr><th>${escapeHtml(tr('colTime'))}</th><th>${escapeHtml(tr('colModel'))}</th><th>${escapeHtml(tr('colSource'))}</th><th>${escapeHtml(tr('colNewInput'))}</th><th>${escapeHtml(tr('colCached'))}</th><th>${escapeHtml(tr('colOutput'))}</th><th>${escapeHtml(tr('colCacheHit'))}</th><th>TTFT / TPS</th><th>${escapeHtml(tr('colCost'))}</th><th>${escapeHtml(tr('colStatus'))}</th></tr></thead>
    <tbody>${list.map(r => {
      const tags = [];
      if (r.cacheDrop) tags.push(`<span class="tag tag-danger">${escapeHtml(tr('badgeCacheDrop'))}</span>`);
      if (r.compacted) tags.push(`<span class="tag tag-warn">${escapeHtml(tr('badgeCompacted'))}</span>`);
      if (r.modelChanged) tags.push(`<span class="tag">${escapeHtml(tr('badgeModelChanged'))}</span>`);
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
    $('sessions-list-title').textContent = tr('webSearchResultsTitle', { n: state.searchResults.length });
    if (!state.searchResults.length) {
      box.innerHTML = `<div class="muted">${escapeHtml(tr('webNoSearchHits'))}</div>`;
      return;
    }
    box.innerHTML = state.searchResults.map(item => `
      <div class="session-item ${state.selectedThreadId === item.threadId ? 'active' : ''}" data-tid="${escapeHtml(item.threadId)}">
        <div class="session-item-title">${escapeHtml(item.title)}</div>
        <div class="session-item-meta">${escapeHtml(item.sourceKind)} · ${escapeHtml(tr('sessHits', { n: item.hitCount }))}</div>
        <div class="session-item-meta">${escapeHtml(item.hits[0]?.snippet || '')}</div>
      </div>
    `).join('');
  } else {
    $('sessions-list-title').textContent = tr('webRecentSessionsTitle', { n: state.sessions.length });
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
        <strong>${escapeHtml(tr('webSessionTurns'))}</strong>: ${parsed?.turns?.length ?? 0} ·
        <strong>${escapeHtml(tr('webSessionReqs'))}</strong>: ${parsed?.requests?.length ?? 0} ·
        <strong>${escapeHtml(tr('webSessionCompactions'))}</strong>: ${parsed?.compactionCount ?? 0} ·
        <strong>${escapeHtml(tr('webSessionLatestCtx'))}</strong>: ${ctx ? `${fmtTokens(ctx.usedTokens)} (${ctx.usedPercent ?? '--'}%)` : '--'}
      </div>
      <div>
        <div class="muted" style="margin-bottom:4px;">${escapeHtml(tr('webCliCommands'))}</div>
        <pre class="code-box">${escapeHtml(detail.forkCommand)}\n${escapeHtml(detail.resumeCommand)}</pre>
      </div>
      ${subs.length ? `<div>
        <strong>${escapeHtml(tr('webLinkedSubagents', { n: subs.length }))}</strong>
        <ul>${subs.map(sub => `<li><strong>${escapeHtml(sub.agentNickname || sub.title)}</strong> (${escapeHtml(sub.status)}) — ${escapeHtml(sub.model || '-')} · ${fmtTokens(sub.totalTokens)} tokens</li>`).join('')}</ul>
      </div>` : ''}
      <div>
        <strong>${escapeHtml(tr('webChatPreview'))}</strong>
        ${(parsed?.turns || []).slice(-6).map((turn, idx) => `
          <div style="border-top:1px solid var(--pt-border);padding-top:8px;margin-top:8px;">
            <div class="muted">${escapeHtml(tr('webTurnMeta', { n: idx + 1, model: turn.model || '', tools: turn.toolCalls?.length || 0 }))}</div>
            ${turn.userMessages?.length ? `<div><strong>${escapeHtml(tr('dnaUser'))}:</strong> ${escapeHtml(turn.userMessages[0].slice(0, 240))}</div>` : ''}
            ${turn.assistantMessages?.length ? `<div><strong>${escapeHtml(tr('dnaAssistant'))}:</strong> ${escapeHtml(turn.assistantMessages[0].slice(0, 300))}</div>` : ''}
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
    ? live.activeThreads.map(item => `<div class="session-item">
        <div class="session-item-title">${escapeHtml(item.threadId)} · <span class="tag">${escapeHtml(item.status)}</span></div>
        <div class="session-item-meta">${escapeHtml(item.cwd || '')} · ${escapeHtml(tr('webToolsCount', { n: item.toolCount }))} · ${escapeHtml(tr('webCurrentLabel'))}: ${escapeHtml(item.currentTool || tr('hudIdle'))}</div>
      </div>`).join('')
    : `<div class="muted">${escapeHtml(tr('webNoLiveThreads'))}</div>`;

  const eventsHtml = live.recentEvents?.length
    ? `<table><thead><tr><th>${escapeHtml(tr('colTime'))}</th><th>${escapeHtml(tr('webColEvent'))}</th><th>Thread</th><th>${escapeHtml(tr('webColTool'))}</th></tr></thead><tbody>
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
    $('quota-history-chart').innerHTML = `<div class="muted">${escapeHtml(tr('webNoQuotaHistory'))}</div>`;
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
  const lang = currentLang();
  const unitZhLabel = lang === 'zh-TW' ? '萬 / 億' : '万 / 亿';
  const langOptions = [
    `<option value="auto" ${(!s.language || s.language === 'auto') ? 'selected' : ''}>${escapeHtml(tr('langAuto'))}</option>`,
    ...UI_LANGUAGES.map(code => `<option value="${code}" ${s.language === code ? 'selected' : ''}>${escapeHtml(LANGUAGE_META[code].label)}</option>`)
  ].join('');
  const themeLabel = preset => {
    const key = `theme_${preset.id}`;
    const val = tr(key);
    return val !== key ? val : preset.name;
  };

  $('settings-general-form').innerHTML = `
    <div class="form-row">
      <label>${escapeHtml(tr('setEnabledTitle'))}</label>
      <input type="checkbox" id="set-enabled" ${s.enabled !== false ? 'checked' : ''} />
    </div>
    <div class="form-row">
      <label>${escapeHtml(tr('setLangTitle'))}</label>
      <select class="select" id="set-lang">${langOptions}</select>
    </div>
    <div class="form-row">
      <label>${escapeHtml(tr('setThemeTitle'))}</label>
      <select class="select" id="set-theme">
        <option value="auto" ${s.theme === 'auto' ? 'selected' : ''}>${escapeHtml(tr('setThemeAuto'))}</option>
        <option value="light" ${s.theme === 'light' ? 'selected' : ''}>${escapeHtml(tr('setThemeLight'))}</option>
        <option value="dark" ${s.theme === 'dark' ? 'selected' : ''}>${escapeHtml(tr('setThemeDark'))}</option>
      </select>
    </div>
    <div class="form-row">
      <label>${escapeHtml(tr('setUnitTitle'))}</label>
      <select class="select" id="set-unit">
        <option value="compact" ${s.tokenUnit === 'compact' ? 'selected' : ''}>K / M / B</option>
        <option value="zh" ${s.tokenUnit === 'zh' ? 'selected' : ''}>${unitZhLabel}</option>
      </select>
    </div>
    <div class="form-row">
      <label>${escapeHtml(tr('webEnableCdp'))}</label>
      <input type="checkbox" id="set-cdp" ${s.cdpEnabled ? 'checked' : ''} />
    </div>
    <div class="form-row">
      <label>${escapeHtml(tr('webEnableExt'))}</label>
      <input type="checkbox" id="set-ext" ${s.externalWorkerEnabled ? 'checked' : ''} />
    </div>
    <button class="btn btn-primary" id="save-general-btn">${escapeHtml(tr('webSaveGeneral'))}</button>
  `;

  $('settings-css-form').innerHTML = `
    <div class="form-row">
      <label>${escapeHtml(tr('webThemePreset'))}</label>
      <select class="select" id="set-preset">
        ${(st.themes || []).map(preset => `<option value="${escapeHtml(preset.id)}" ${s.activeThemeId === preset.id ? 'selected' : ''}>${escapeHtml(themeLabel(preset))}</option>`).join('')}
      </select>
    </div>
    <div class="form-row">
      <label>${escapeHtml(tr('setCssAttach'))}</label>
      <input type="checkbox" id="set-css-enabled" ${s.customCssEnabled ? 'checked' : ''} />
    </div>
    <textarea class="textarea" id="set-css-text" placeholder="${escapeHtml(tr('webCssPlaceholder'))}">${escapeHtml(s.customCss || '')}</textarea>
    <button class="btn btn-primary" id="save-css-btn">${escapeHtml(tr('webApplyCss'))}</button>
  `;

  $('settings-integration-box').innerHTML = `
    <div>${escapeHtml(tr('webCdpMode'))}: <strong>${escapeHtml(st.cdp?.mode || 'standby')}</strong> (PortFile: <code>${escapeHtml(st.cdp?.portFile || '')}</code>)</div>
    <div class="muted" style="margin-top:6px;">${escapeHtml(st.hooks?.installed ? tr('webHooksMounted', { events: st.hooks.events, others: st.hooks.totalOtherEntries }) : tr('webHooksNotMounted'))}</div>
    <div class="muted" style="margin-top:6px;">${escapeHtml(tr('webCdpHint'))} <code>open -a /Applications/ChatGPT.app --args --remote-debugging-port=0</code></div>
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
    $('hooks-status-label').textContent = `Hooks: ${state.status.hooks?.installed ? tr('webHooksStatusEvents', { n: state.status.hooks.events }) : tr('webHooksStatusOff')}`;
    $('currency-select').value = state.status.settings?.currency || 'USD';
    $('range-select').value = params.get('range');
    applyThemeAndI18n(state.status.settings, state.status.themes);
    state.live = state.status.live;
  }

  renderOverview();
  renderSessionsList();
  renderLive();
  renderSettings();
  if (state.selectedDetail && state.selectedThreadId) {
    await loadSessionDetail(state.selectedThreadId);
  }
}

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
  $('copy-fork-btn').textContent = tr('btnCopied');
  setTimeout(() => { $('copy-fork-btn').textContent = tr('sessCopyFork'); }, 1500);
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

const es = new EventSource('/api/live/stream');
es.addEventListener('live', ev => {
  try {
    state.live = JSON.parse(ev.data);
    renderLive();
  } catch {}
});

void refreshAll();
