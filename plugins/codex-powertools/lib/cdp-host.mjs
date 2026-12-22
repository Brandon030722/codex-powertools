import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { performance } from 'node:perf_hooks';
import { listAiModels, testAiProvider } from './ai-provider.mjs';
import { buildAnalyticsSnapshot } from './analytics.mjs';
import { listThreads } from './codex-db.mjs';
import { detectClientVersions } from './compat-guard.mjs';
import { inspectGitWorkspace, listGitBranches, switchGitBranch } from './git-context.mjs';
import { inspectHooksStatus } from './hooks-manager.mjs';
import { buildDesktopI18nBootstrap } from './i18n-data.mjs';
import {
  buildCacheDoctor,
  buildQuotaForecast,
  buildSessionXray,
  buildSwarmGraph,
  buildToolTelemetry,
  buildWrappedInsights,
  generateWorklog,
  renderWrappedSvgCard
} from './insights.mjs';
import { createMacLauncher, inspectMacLauncher, removeMacLauncher } from './mac-launcher.mjs';
import { inspectLaunchAgent, installLaunchAgent, relaunchCodexWithCdp, removeLaunchAgent } from './mac-lifecycle.mjs';
import { estimateCacheSavingsUsd, estimateRequestCost } from './pricing.mjs';
import { enhancePrompt } from './prompt-enhancer.mjs';
import { detectLocalProxies, testProxyConnectivity } from './proxy.mjs';
import { exportSessionMarkdown, resolveSessionDetail, searchSessions } from './search-export.mjs';
import {
  buildContextAnatomy,
  buildSecurityRadar,
  buildSessionReplay,
  buildWhatIfSimulation,
  inspectAllWorktrees
} from './power-features.mjs';
import { exportPortableSettings, importPortableSettings, sanitizeSettingsForClient } from './settings.mjs';
import { syncUsageDirectory } from './sync-manager.mjs';

const CHUNK_CHARS = 1024 * 1024;

export function parseDevToolsPortFile(portFilePath) {
  if (!portFilePath || !existsSync(portFilePath)) return null;
  try {
    const lines = readFileSync(portFilePath, 'utf8').trim().split(/\r?\n/).map(s => s.trim()).filter(Boolean);
    const port = Number(lines[0]);
    const browserPath = lines[1] || '';
    if (!Number.isInteger(port) || port <= 0 || port > 65535) return null;
    return { port, browserPath, wsUrl: browserPath ? `ws://127.0.0.1:${port}${browserPath}` : '' };
  } catch {
    return null;
  }
}

function connectCdp(wsUrl) {
  return new Promise((resolvePromise, rejectPromise) => {
    const socket = new WebSocket(wsUrl);
    const pending = new Map();
    const listeners = new Set();
    let seq = 0;

    const timer = setTimeout(() => {
      try { socket.close(); } catch {}
      rejectPromise(new Error('CDP connect timeout'));
    }, 4000);

    const failAll = reason => {
      for (const p of pending.values()) {
        clearTimeout(p.timer);
        p.reject(new Error(reason));
      }
      pending.clear();
    };

    const onHandshakeClose = () => {
      clearTimeout(timer);
      failAll('CDP closed');
      rejectPromise(new Error('CDP closed during handshake'));
    };
    socket.addEventListener('error', () => {
      clearTimeout(timer);
      rejectPromise(new Error('CDP socket error'));
    });
    socket.addEventListener('close', onHandshakeClose);
    socket.addEventListener('message', ev => {
      let msg;
      try { msg = JSON.parse(ev.data); } catch { return; }
      if (msg.id && pending.has(msg.id)) {
        const p = pending.get(msg.id);
        pending.delete(msg.id);
        clearTimeout(p.timer);
        if (msg.error) p.reject(new Error(msg.error.message || 'CDP error'));
        else p.resolve(msg.result);
      } else {
        for (const fn of listeners) {
          Promise.resolve().then(() => fn(msg)).catch(() => {});
        }
      }
    });
    socket.addEventListener('open', () => {
      clearTimeout(timer);
      socket.removeEventListener('close', onHandshakeClose);
      socket.addEventListener('close', () => failAll('CDP closed'));
      resolvePromise({
        socket,
        onEvent(fn) {
          listeners.add(fn);
          return () => listeners.delete(fn);
        },
        send(method, params = {}) {
          if (socket.readyState !== WebSocket.OPEN) return Promise.reject(new Error('CDP disconnected'));
          return new Promise((res, rej) => {
            const id = ++seq;
            const t = setTimeout(() => {
              pending.delete(id);
              rej(new Error(`${method} timeout`));
            }, 12000);
            t.unref?.();
            pending.set(id, { resolve: res, reject: rej, timer: t });
            try {
              socket.send(JSON.stringify({ id, method, params }));
            } catch (err) {
              clearTimeout(t);
              pending.delete(id);
              rej(err);
            }
          });
        },
        close() {
          failAll('CDP closed');
          try { socket.close(); } catch {}
        }
      });
    });
  });
}

export function isCodexRendererTarget(target) {
  if (!target || target.type !== 'page') return false;
  const rawUrl = String(target.url || '');
  if (!rawUrl) return false;
  try {
    const u = new URL(rawUrl);
    // Strictly allow only the trusted ChatGPT/Codex desktop app scheme (never codex-sandbox:, codex-frame:, http:, https:, or title fallback)
    return u.protocol === 'app:';
  } catch {
    return false;
  }
}

async function sendReply(client, requestId, reply) {
  const idJson = JSON.stringify(requestId);
  let serialized;
  try {
    serialized = JSON.stringify(reply);
  } catch (err) {
    serialized = JSON.stringify({ error: err?.message || 'Serialize error' });
  }
  if (serialized === undefined) serialized = 'null';

  if (serialized.length <= CHUNK_CHARS) {
    await client.send('Runtime.evaluate', {
      expression: `globalThis.__codexPowertoolsReply?.(${idJson},${serialized})`
    });
    return;
  }

  const chunks = [];
  for (let offset = 0; offset < serialized.length; ) {
    let end = Math.min(offset + CHUNK_CHARS, serialized.length);
    if (end < serialized.length) {
      const prevCode = serialized.charCodeAt(end - 1);
      const nextCode = serialized.charCodeAt(end);
      if (prevCode >= 0xD800 && prevCode <= 0xDBFF && nextCode >= 0xDC00 && nextCode <= 0xDFFF) end += 1;
    }
    chunks.push(serialized.slice(offset, end));
    offset = end;
  }

  for (let i = 0; i < chunks.length; i++) {
    try {
      await client.send('Runtime.evaluate', {
        expression: `globalThis.__codexPowertoolsReplyChunk?.(${idJson},${i},${chunks.length},${JSON.stringify(chunks[i])})`
      });
    } catch (err) {
      try {
        await client.send('Runtime.evaluate', {
          expression: `globalThis.__codexPowertoolsReplyChunk?.(${idJson},-1,0,"")`
        });
      } catch {}
      throw err;
    }
  }
}

export function createCdpHost({
  paths,
  settingsStore,
  quotaTracker,
  fxStore,
  liveState,
  scanner,
  themeStore,
  compatGuard,
  updater,
  translator,
  webdavSync,
  coldStartCoordinator,
  profiler,
  promptStore,
  notifier,
  analyticsCache,
  sharpnessProbe = null,
  getServerOrigin,
  version = '0.4.0'
}) {
  let disposed = false;
  let pollTimer = null;
  let pushTimer = null;
  let pushDebounceTimer = null;
  let pollInFlight = false;
  let pollPending = false;
  let pushSeq = 0;
  let activePort = null;
  let portReachable = false;
  let lastNotifiedSeq = 0;
  const attachedClients = new Map();
  const attachingTargets = new Set();
  const desktopPanelsPath = resolve(paths.pluginRoot, 'lib', 'desktop-panels.js');
  const desktopUiPath = resolve(paths.pluginRoot, 'lib', 'desktop-ui.js');
  const daemonScriptPath = resolve(paths.pluginRoot, 'scripts', 'daemon.mjs');

  function readDesktopBundle() {
    try {
      const i18nCode = buildDesktopI18nBootstrap();
      const panelsCode = existsSync(desktopPanelsPath) ? readFileSync(desktopPanelsPath, 'utf8') : '';
      const uiCode = readFileSync(desktopUiPath, 'utf8');
      const code = `${i18nCode}\n${panelsCode}\n${uiCode}`;
      const hash = createHash('sha256').update(code).digest('hex').slice(0, 12);
      return { code, hash };
    } catch {
      return null;
    }
  }

  async function buildActiveSessionTelemetry(preferredThreadId = '') {
    let targetId = preferredThreadId;
    if (!targetId) {
      const recentThreads = listThreads(paths, { limit: 1, includeArchived: false });
      targetId = recentThreads[0]?.id || '';
    }
    if (!targetId) return null;

    const detail = resolveSessionDetail({ paths, scanner, threadId: targetId });
    if (!detail) return null;

    const settings = settingsStore.get();
    const customPricing = settings?.customPricing || {};
    const parsed = detail.parsed;
    const reqs = parsed?.requests || [];

    let totalInputTokens = 0;
    let newInputTokens = 0;
    let cacheReadTokens = 0;
    let outputTokens = 0;
    let reasoningTokens = 0;
    let costUsd = 0;
    let ttftSum = 0;
    let ttftCount = 0;
    let tpsSum = 0;
    let tpsCount = 0;

    const modelMap = new Map();
    for (const r of reqs) {
      totalInputTokens += r.totalInputTokens;
      newInputTokens += r.newInputTokens;
      cacheReadTokens += r.cacheReadTokens;
      outputTokens += r.outputTokens;
      reasoningTokens += r.reasoningTokens;
      const c = estimateRequestCost(r, customPricing);
      if (c != null) costUsd += c;
      if (r.ttftMs != null) { ttftSum += r.ttftMs; ttftCount++; }
      if (r.tps != null) { tpsSum += r.tps; tpsCount++; }

      const mKey = r.model || 'unknown';
      let mg = modelMap.get(mKey);
      if (!mg) {
        mg = { model: mKey, requests: 0, tokens: 0, costUsd: 0 };
        modelMap.set(mKey, mg);
      }
      mg.requests += 1;
      mg.tokens += r.totalTokens;
      if (c != null) mg.costUsd += c;
    }

    const cacheSavingsUsd = estimateCacheSavingsUsd(reqs, customPricing);
    const lastReq = reqs[reqs.length - 1];
    const cwd = detail.meta?.cwd || parsed?.meta?.cwd || '';
    const gitInfo = settings.composerGitPill !== false && cwd
      ? await inspectGitWorkspace(cwd, { profiler }).catch(() => ({ isRepo: false }))
      : { isRepo: false };

    const lastTurn = parsed?.turns?.[parsed.turns.length - 1];
    const recentTools = (lastTurn?.toolCalls || []).slice(-8).map(tc => ({
      name: tc.name,
      status: tc.status
    }));

    return {
      threadId: targetId,
      title: detail.meta?.title || targetId,
      cwd,
      gitBranch: gitInfo.branch || detail.meta?.gitBranch || parsed?.meta?.gitBranch || '',
      gitDirtyCount: gitInfo.dirtyCount || 0,
      gitRepoName: gitInfo.repoName || '',
      model: detail.meta?.model || lastReq?.model || '',
      effort: detail.meta?.reasoningEffort || lastTurn?.effort || '',
      turnCount: parsed?.turns?.length || 0,
      requestCount: reqs.length,
      compactionCount: parsed?.compactionCount || 0,
      subagentCount: detail.subagents?.length || 0,
      subagents: (detail.subagents || []).slice(0, 12).map(sub => ({
        threadId: sub.threadId,
        name: sub.agentNickname || sub.title,
        status: sub.status,
        model: sub.model,
        totalTokens: sub.totalTokens
      })),
      recentTools,
      modelBreakdown: [...modelMap.values()].sort((a, b) => b.tokens - a.tokens),
      latestContext: parsed?.latestContext || null,
      contextAnatomy: parsed ? buildContextAnatomy({ parsed }).segments.map(s => ({ key: s.key, label: s.label, color: s.color, sharePercent: s.sharePercent })) : null,
      totalTokens: totalInputTokens + outputTokens,
      newInputTokens,
      cacheReadTokens,
      outputTokens,
      reasoningTokens,
      cacheHitPercent: totalInputTokens > 0 ? Number(((cacheReadTokens / totalInputTokens) * 100).toFixed(1)) : null,
      costUsd: Number(costUsd.toFixed(4)),
      cacheSavingsUsd: Number(cacheSavingsUsd.toFixed(4)),
      avgTtftMs: ttftCount > 0 ? Math.round(ttftSum / ttftCount) : null,
      avgTps: tpsCount > 0 ? Number((tpsSum / tpsCount).toFixed(1)) : null,
      lastTps: lastReq?.tps ?? null,
      lastTtftMs: lastReq?.ttftMs ?? null,
      speedSeries: reqs.slice(-16).map(r => ({
        tps: r.tps,
        ttftMs: r.ttftMs,
        cacheHitPercent: r.cacheHitPercent
      })),
      forkCommand: detail.forkCommand,
      resumeCommand: detail.resumeCommand
    };
  }

  function buildThreadDatesMap() {
    const settings = settingsStore.get();
    if (!settings.sidebarDatePrefix) return null;
    const threads = listThreads(paths, { limit: 300, includeArchived: true });
    const map = {};
    for (const t of threads) {
      if (!t.createdAtMs) continue;
      const d = new Date(t.createdAtMs);
      map[t.id] = `${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    }
    return map;
  }

  async function buildStatePayload(activeThreadId = '') {
    const settings = settingsStore.get();
    const quotaData = await quotaTracker.readQuota({ force: false }).catch(() => ({ quota: null, history: [] }));
    const live = liveState.snapshot();
    const activeSession = await buildActiveSessionTelemetry(activeThreadId);
    const threadDates = buildThreadDatesMap();
    const clientVersions = detectClientVersions({ codexBinary: paths.codexBinary });

    const prompts = promptStore?.list?.() || [];
    const quotaForecast = buildQuotaForecast({ quota: quotaData.quota, quotaHistory: quotaData.history || [] });

    return {
      version,
      origin: getServerOrigin(),
      settings: sanitizeSettingsForClient(settings),
      themes: themeStore.listThemes(),
      prompts,
      fxRates: fxStore?.getRates?.() || { USD: 1 },
      hooks: inspectHooksStatus(paths.hooksJson),
      cdp: getStatus(),
      compat: compatGuard.getState(),
      clientVersions,
      updateStatus: updater.getUpdateStatus(version),
      macLauncher: inspectMacLauncher(),
      launchAgent: inspectLaunchAgent(),
      webdavHasPassword: webdavSync.getHasPassword(),
      quota: quotaData.quota,
      quotaHistory: quotaData.history || [],
      quotaForecast,
      live,
      activeSession,
      sharpness: sharpnessProbe?.getSummary?.() || null,
      threadDates
    };
  }

  async function handleRpc(entry, request) {
    const method = String(request?.method || '');
    const params = request?.params || {};
    const rpcT0 = performance.now();
    try {
      return await dispatchRpc(entry, method, params);
    } finally {
      profiler?.record?.(`rpc:${method || 'unknown'}`, performance.now() - rpcT0);
    }
  }

  async function dispatchRpc(entry, method, params) {

    switch (method) {
      case 'setActiveThread': {
        entry.activeThreadId = typeof params.threadId === 'string' ? params.threadId.trim() : '';
        return await buildStatePayload(entry.activeThreadId);
      }
      case 'getState': {
        if (typeof params.threadId === 'string' && params.threadId.trim()) {
          entry.activeThreadId = params.threadId.trim();
        }
        return await buildStatePayload(entry.activeThreadId);
      }
      case 'getOverview': {
        const settings = settingsStore.get();
        const quotaData = await quotaTracker.readQuota({ force: false });
        const ov = buildAnalyticsSnapshot({
          paths,
          scanner,
          settings,
          quota: quotaData.quota,
          range: params.range || settings.overviewRange || 'weeklyQuota',
          sourceFilter: params.source || 'all',
          modelFilter: params.model || 'all',
          projectFilter: params.project || 'all',
          anomalyFilter: params.anomaly || 'all',
          cache: analyticsCache,
          profiler
        });
        return {
          ...ov,
          quota: quotaData.quota,
          quotaHistory: quotaData.history || [],
          sharpness: sharpnessProbe?.getSummary?.() || null,
          fxRates: fxStore?.getRates?.() || { USD: 1 },
          settings: sanitizeSettingsForClient(settings)
        };
      }
      case 'refreshQuota':
        return await quotaTracker.readQuota({ force: true });
      case 'getSharpness':
        return sharpnessProbe?.getSummary?.() || { latest: null, history: [], running: false, avgScore7d: null, deltaFromAvg: null, totalRuns: 0 };
      case 'runSharpnessProbe': {
        if (!sharpnessProbe) return { ok: false, error: 'Sharpness probe unavailable' };
        const res = await sharpnessProbe.runProbe({
          model: typeof params.model === 'string' ? params.model : '',
          mode: params.mode === 'deep' ? 'deep' : 'fast'
        });
        void pushAll();
        return res;
      }
      case 'listSessions': {
        const limit = Math.max(1, Math.min(200, Number(params.limit) || 60));
        const includeArchived = params.archived !== false && params.archived !== '0';
        return { sessions: listThreads(paths, { limit, includeArchived }) };
      }
      case 'getSessionDetail': {
        const detail = resolveSessionDetail({ paths, scanner, threadId: params.threadId });
        if (!detail) return { error: 'Session not found' };
        return {
          meta: detail.meta,
          subagents: detail.subagents,
          forkCommand: detail.forkCommand,
          resumeCommand: detail.resumeCommand,
          parsed: detail.parsed ? {
            meta: detail.parsed.meta,
            compactionCount: detail.parsed.compactionCount,
            latestContext: detail.parsed.latestContext,
            requestCount: detail.parsed.requests.length,
            turnCount: detail.parsed.turns.length,
            turns: detail.parsed.turns.slice(-20).map(t => ({
              turnId: t.turnId,
              model: t.model,
              effort: t.effort,
              toolCallCount: t.toolCalls?.length || 0,
              userPreview: (t.userMessages?.[0] || '').slice(0, 300),
              assistantPreview: (t.assistantMessages?.[0] || '').slice(0, 500)
            }))
          } : null
        };
      }
      case 'searchHistory': {
        const results = searchSessions({
          paths,
          scanner,
          query: params.query || '',
          projectFilter: params.project || '',
          limit: Number(params.limit) || 30,
          cache: analyticsCache,
          profiler
        });
        return { query: typeof params.query === 'string' ? params.query : '', results };
      }
      case 'exportMarkdown': {
        const detail = resolveSessionDetail({ paths, scanner, threadId: params.threadId });
        if (!detail?.parsed) return { error: 'Rollout not found' };
        return {
          threadId: params.threadId,
          markdown: exportSessionMarkdown(detail, {
            includeTools: params.includeTools !== false,
            includeThinking: Boolean(params.includeThinking)
          })
        };
      }
      case 'clearUnread':
        return { live: liveState.clearUnread() };
      case 'updateSettings': {
        const next = settingsStore.set(params);
        analyticsCache?.clear?.();
        void pushAll();
        return { settings: sanitizeSettingsForClient(next) };
      }
      case 'resetSettings': {
        const next = settingsStore.reset();
        analyticsCache?.clear?.();
        void pushAll();
        return { settings: sanitizeSettingsForClient(next) };
      }
      case 'exportSettings':
        return exportPortableSettings(settingsStore.get());
      case 'importSettings': {
        const patch = importPortableSettings(params);
        const next = settingsStore.set(patch);
        analyticsCache?.clear?.();
        void pushAll();
        return { ok: true, settings: sanitizeSettingsForClient(next) };
      }
      // Git
      case 'getGitInfo':
        return await inspectGitWorkspace(typeof params.cwd === 'string' ? params.cwd : '', { profiler });
      case 'listGitBranches':
        return await listGitBranches(typeof params.cwd === 'string' ? params.cwd : '');
      case 'switchGitBranch': {
        const res = await switchGitBranch(typeof params.cwd === 'string' ? params.cwd : '', typeof params.branch === 'string' ? params.branch : '');
        if (res.ok) void pushAll();
        return res;
      }
      // Themes
      case 'listThemes':
        return { themes: themeStore.listThemes() };
      case 'saveCustomTheme': {
        const themes = themeStore.saveTheme(params);
        void pushAll();
        return { themes };
      }
      case 'deleteCustomTheme': {
        const themes = themeStore.deleteTheme(params.id);
        void pushAll();
        return { themes };
      }
      case 'resetBuiltinTheme': {
        const themes = themeStore.resetBuiltinTheme(params.id);
        void pushAll();
        return { themes };
      }
      // Proxy
      case 'detectProxies':
        return { proxies: await detectLocalProxies() };
      case 'testProxy': {
        let proxyUrl = typeof params.proxyUrl === 'string' ? params.proxyUrl : '';
        if (proxyUrl.includes('***')) {
          const saved = settingsStore.get().proxyUrl || '';
          try {
            const p1 = new URL(proxyUrl);
            const p2 = new URL(saved);
            if (p1.hostname === p2.hostname && p1.port === p2.port) proxyUrl = saved;
          } catch {}
        }
        return await testProxyConnectivity(proxyUrl);
      }
      // Lifecycle & Updates
      case 'checkUpdate': {
        const res = await updater.checkForUpdates({ channel: params?.channel });
        void pushAll();
        return res;
      }
      case 'applyUpdate': {
        const res = await updater.applyUpdate({ autoRelaunch: Boolean(params?.autoRelaunch) });
        void pushAll();
        return res;
      }
      case 'getUpdateStatus':
        return updater.getUpdateStatus(version);
      case 'retryCompat':
        compatGuard.reset();
        for (const entry of attachedClients.values()) entry.hash = '';
        void pollOnce();
        return { ok: true };
      case 'toggleLaunchAgent': {
        const cur = inspectLaunchAgent();
        return cur.installed
          ? removeLaunchAgent({ deferred: true })
          : installLaunchAgent({ nodeBin: process.execPath, daemonScript: daemonScriptPath, dataDir: paths.dataDir });
      }
      case 'createMacLauncher':
        return createMacLauncher();
      case 'removeMacLauncher':
        return removeMacLauncher();
      case 'relaunchWithCdp':
        return await relaunchCodexWithCdp({ settings: settingsStore.get() });
      // Sync
      case 'syncUsageNow': {
        const s = settingsStore.get();
        const quotaData = await quotaTracker.readQuota({ force: false });
        const ov = buildAnalyticsSnapshot({ paths, scanner, settings: s, quota: quotaData.quota, range: 'all', cache: analyticsCache, profiler });
        return syncUsageDirectory({
          syncDir: (typeof params.syncDir === 'string' ? params.syncDir : '') || s.syncDir,
          deviceName: (typeof params.deviceName === 'string' ? params.deviceName : '') || s.syncDeviceName,
          analyticsSnapshot: ov
        });
      }
      case 'webdavTest':
        return await webdavSync.webdavTest(params);
      case 'webdavPush':
        return await webdavSync.webdavPush(params);
      case 'webdavPull': {
        const res = await webdavSync.webdavPull(params);
        if (res.ok) {
          analyticsCache?.clear?.();
          res.settings = sanitizeSettingsForClient(res.settings);
          void pushAll();
        }
        return res;
      }
      // Beta AI
      case 'testAiProvider': {
        let prov = params && typeof params === 'object' ? { ...params } : {};
        if (!prov.apiKey && prov.id) {
          const stored = (settingsStore.get().externalProviders || []).find(p => p && p.id === prov.id);
          if (stored?.apiKey) prov.apiKey = stored.apiKey;
        }
        return await testAiProvider(prov);
      }
      case 'listAiModels':
        return await listAiModels(params);
      case 'enhancePrompt':
        return await enhancePrompt({ settings: settingsStore.get(), draft: params.draft, cwd: params.cwd });
      case 'translateText':
        return await translator.translate(params.text, { targetLang: params.targetLang });
      case 'reportUiError':
        compatGuard.recordFailure(entry.target.id, params.message || 'UI runtime error', {
          clientVersion: detectClientVersions({ codexBinary: paths.codexBinary }).desktopVersion,
          scriptHash: entry.hash
        });
        return { ok: true };
      // v0.3.0 Insights, Prompts, Swarm, X-Ray, Perf & Notifications
      case 'getWrapped': {
        const settings = settingsStore.get();
        const quotaData = await quotaTracker.readQuota({ force: false });
        const range = typeof params.range === 'string' ? params.range : 'all';
        const analytics = buildAnalyticsSnapshot({ paths, scanner, settings, quota: quotaData.quota, range, cache: analyticsCache, profiler });
        return buildWrappedInsights({ analytics, scanner, quota: quotaData.quota, range, cache: analyticsCache, paths, profiler });
      }
      case 'renderWrappedCard': {
        const settings = settingsStore.get();
        const quotaData = await quotaTracker.readQuota({ force: false });
        const range = typeof params.range === 'string' ? params.range : 'all';
        const analytics = buildAnalyticsSnapshot({ paths, scanner, settings, quota: quotaData.quota, range, cache: analyticsCache, profiler });
        const wrapped = buildWrappedInsights({ analytics, scanner, quota: quotaData.quota, range, cache: analyticsCache, paths, profiler });
        return { svg: renderWrappedSvgCard(wrapped, { dark: Boolean(params.dark) }) };
      }
      case 'getCacheDoctor': {
        const settings = settingsStore.get();
        const quotaData = await quotaTracker.readQuota({ force: false });
        const range = typeof params.range === 'string' ? params.range : (settings.overviewRange || 'weeklyQuota');
        const analytics = buildAnalyticsSnapshot({ paths, scanner, settings, quota: quotaData.quota, range, cache: analyticsCache, profiler });
        return buildCacheDoctor({ analytics, scanner, customPricing: settings.customPricing, quota: quotaData.quota, range, cache: analyticsCache, paths, profiler });
      }
      case 'getToolStats': {
        const quotaData = await quotaTracker.readQuota({ force: false });
        const range = typeof params.range === 'string' ? params.range : 'all';
        return buildToolTelemetry({ scanner, range, quota: quotaData.quota, cache: analyticsCache, paths, profiler });
      }
      case 'getQuotaForecast': {
        const settings = settingsStore.get();
        const quotaData = await quotaTracker.readQuota({ force: false });
        const analytics = buildAnalyticsSnapshot({ paths, scanner, settings, quota: quotaData.quota, range: 'weeklyQuota', cache: analyticsCache, profiler });
        return buildQuotaForecast({ quota: quotaData.quota, quotaHistory: quotaData.history || [], analytics });
      }
      case 'getWorklog':
        return generateWorklog({ paths, scanner, settings: settingsStore.get(), range: typeof params.range === 'string' ? params.range : 'today', format: typeof params.format === 'string' ? params.format : 'markdown', cache: analyticsCache, profiler });
      case 'getSwarmGraph': {
        const tid = typeof params.threadId === 'string' ? params.threadId.trim() : '';
        if (!tid) return { error: 'Invalid threadId', nodes: [], edges: [] };
        return buildSwarmGraph({ paths, scanner, settings: settingsStore.get(), threadId: tid });
      }
      case 'getSessionXray': {
        const detail = resolveSessionDetail({ paths, scanner, threadId: params.threadId });
        if (!detail?.parsed) return { error: 'Session not found', points: [] };
        return buildSessionXray({ parsed: detail.parsed, customPricing: settingsStore.get().customPricing });
      }
      case 'getQuotaHistory': {
        const range = typeof params.range === 'string' ? params.range : 'all';
        const quotaData = await quotaTracker.readQuota({ force: false, range });
        return { quota: quotaData.quota, history: quotaData.history || [] };
      }
      case 'getWhatIfSimulation': {
        const settings = settingsStore.get();
        const quotaData = await quotaTracker.readQuota({ force: false });
        const range = typeof params.range === 'string' ? params.range : (settings.overviewRange || 'weeklyQuota');
        return buildWhatIfSimulation({
          scanner,
          customPricing: settings.customPricing,
          quota: quotaData.quota,
          range,
          targetCacheHit: params.targetCacheHit,
          cache: analyticsCache,
          paths,
          profiler
        });
      }
      case 'getSessionReplay': {
        const detail = resolveSessionDetail({ paths, scanner, threadId: params.threadId });
        if (!detail?.parsed) return { error: 'Session not found', frames: [] };
        return buildSessionReplay({ parsed: detail.parsed, customPricing: settingsStore.get().customPricing });
      }
      case 'getContextAnatomy': {
        const detail = resolveSessionDetail({ paths, scanner, threadId: params.threadId });
        if (!detail?.parsed) return { error: 'Session not found', segments: [], topCulprits: [] };
        return buildContextAnatomy({ parsed: detail.parsed });
      }
      case 'getSecurityRadar': {
        const quotaData = await quotaTracker.readQuota({ force: false });
        const range = typeof params.range === 'string' ? params.range : 'all';
        return buildSecurityRadar({ scanner, quota: quotaData.quota, range, cache: analyticsCache, paths, profiler });
      }
      case 'listWorktrees':
        return await inspectAllWorktrees({ paths, force: Boolean(params.force), profiler });
      case 'getPerfMetrics':
        return { cdp: getStatus(), perf: profiler?.snapshot?.() || null };
      case 'listPrompts':
        return { prompts: promptStore?.list?.() || [] };
      case 'savePrompt': {
        const res = promptStore.save(params);
        void pushAll();
        return res;
      }
      case 'deletePrompt': {
        const res = promptStore.remove(params.id);
        void pushAll();
        return res;
      }
      case 'testNotification':
        return await (notifier?.testNotification?.() || Promise.resolve({ ok: false }));
      default:
        throw new Error(`Unknown RPC method: ${method}`);
    }
  }

  async function pushStateToEntry(entry) {
    if (entry.pushInFlight) {
      entry.pushDirty = true;
      return;
    }
    entry.pushInFlight = true;
    try {
      const seq = ++pushSeq;
      const payload = await buildStatePayload(entry.activeThreadId);
      payload.pushSeq = seq;
      if (entry.client.socket.readyState !== WebSocket.OPEN) return;
      await entry.client.send('Runtime.evaluate', {
        expression: `globalThis.__codexPowertoolsPush?.(${JSON.stringify(payload)})`
      });
    } catch {} finally {
      entry.pushInFlight = false;
      if (entry.pushDirty && !disposed && entry.client.socket.readyState === WebSocket.OPEN) {
        entry.pushDirty = false;
        void pushStateToEntry(entry);
      }
    }
  }

  function pushAll() {
    if (disposed || pushDebounceTimer) return;
    pushDebounceTimer = setTimeout(() => {
      pushDebounceTimer = null;
      for (const entry of attachedClients.values()) {
        void pushStateToEntry(entry);
      }
    }, 150);
    pushDebounceTimer.unref?.();
  }

  async function injectIntoClient(entry, code, hash) {
    const cv = detectClientVersions({ codexBinary: paths.codexBinary }).desktopVersion;
    compatGuard.syncContext({ clientVersion: cv, scriptHash: hash });
    if (compatGuard.isCircuitOpen()) return false;

    try {
      const initialState = await buildStatePayload(entry.activeThreadId);
      if (entry.client.socket.readyState !== WebSocket.OPEN) return false;
      const hJson = JSON.stringify(hash);
      const res = await entry.client.send('Runtime.evaluate', {
        expression: `try { if (globalThis.__codexPowertoolsState?.hash !== ${hJson}) globalThis.__codexPowertoolsDispose?.(); } catch {}\nglobalThis.__codexPowertoolsBoot = ${JSON.stringify(initialState)};\nglobalThis.__codexPowertoolsHash = ${hJson};\n${code}`
      });
      if (res?.exceptionDetails) {
        compatGuard.recordFailure(entry.target.id, res.exceptionDetails.text || 'Inject exception', { clientVersion: cv, scriptHash: hash });
        return false;
      }
      entry.hash = hash;
      compatGuard.recordSuccess(entry.target.id);
      return true;
    } catch (err) {
      compatGuard.recordFailure(entry.target.id, err?.message || String(err), { clientVersion: cv, scriptHash: hash });
      return false;
    }
  }

  function pruneAllAttached() {
    for (const [id, entry] of attachedClients) {
      if (entry.navTimer) clearTimeout(entry.navTimer);
      entry.off?.();
      try { entry.client.close(); } catch {}
      compatGuard.clearTarget?.(id);
    }
    attachedClients.clear();
  }

  async function attachToTarget(target) {
    if (attachedClients.has(target.id) || attachingTargets.has(target.id) || !target.webSocketDebuggerUrl) return;
    attachingTargets.add(target.id);
    let client;
    try {
      client = await connectCdp(target.webSocketDebuggerUrl);
      const entry = {
        client,
        target,
        off: null,
        navTimer: null,
        activeThreadId: '',
        hash: '',
        pushInFlight: false,
        pushDirty: false
      };

      const onClose = () => {
        if (entry.navTimer) { clearTimeout(entry.navTimer); entry.navTimer = null; }
        entry.off?.();
        if (attachedClients.get(target.id) === entry) {
          attachedClients.delete(target.id);
        }
        compatGuard.clearTarget?.(target.id);
      };
      client.socket.addEventListener('close', onClose);

      await client.send('Runtime.enable');
      await client.send('Page.enable').catch(() => {});
      await client.send('Runtime.addBinding', { name: '__codexPowertoolsHost' });

      entry.off = client.onEvent(async ev => {
        if (ev?.method === 'Runtime.bindingCalled' && ev?.params?.name === '__codexPowertoolsHost') {
          let req;
          try {
            req = JSON.parse(ev.params.payload || '{}');
          } catch {
            return;
          }
          const reqId = req.id;
          try {
            const result = await handleRpc(entry, req);
            if (reqId != null && client.socket.readyState === WebSocket.OPEN) {
              try { await sendReply(client, reqId, { ok: true, result }); } catch {}
            }
          } catch (err) {
            if (reqId != null && client.socket.readyState === WebSocket.OPEN) {
              try { await sendReply(client, reqId, { ok: false, error: err?.message || String(err) }); } catch {}
            }
          }
        } else if (ev?.method === 'Page.frameNavigated' && !ev?.params?.frame?.parentId) {
          entry.hash = '';
          if (entry.navTimer) clearTimeout(entry.navTimer);
          entry.navTimer = setTimeout(() => {
            entry.navTimer = null;
            if (disposed || attachedClients.get(target.id) !== entry) return;
            const bundle = readDesktopBundle();
            if (!bundle) return;
            void injectIntoClient(entry, bundle.code, bundle.hash).catch(() => {});
          }, 500);
          entry.navTimer.unref?.();
        }
      });

      if (client.socket.readyState !== WebSocket.OPEN) {
        onClose();
        return;
      }
      attachedClients.set(target.id, entry);

      const bundle = readDesktopBundle();
      if (bundle) {
        await injectIntoClient(entry, bundle.code, bundle.hash);
      }
    } catch {
      try { client?.close(); } catch {}
    } finally {
      attachingTargets.delete(target.id);
    }
  }

  function maybeTriggerColdStartRelaunch(settings) {
    if (settings.macAutoRelaunch && coldStartCoordinator) {
      void coldStartCoordinator.maybeRelaunch({ settings, cdpStatus: getStatus() }).catch(() => {});
    }
  }

  async function pollOnce() {
    if (disposed) return;
    if (pollInFlight) {
      pollPending = true;
      return;
    }
    pollInFlight = true;
    try {
      const settings = settingsStore.get();
      if (!settings.enabled || !settings.cdpEnabled) {
        for (const { client, off, navTimer } of attachedClients.values()) {
          if (navTimer) clearTimeout(navTimer);
          try {
            await client.send('Runtime.evaluate', { expression: 'globalThis.__codexPowertoolsDispose?.()' });
          } catch {}
          off?.();
          client.close();
        }
        attachedClients.clear();
        activePort = null;
        portReachable = false;
        return;
      }

      // Prune any dead sockets before checking port status
      for (const [id, entry] of attachedClients) {
        if (entry.client.socket.readyState !== WebSocket.OPEN) {
          if (entry.navTimer) clearTimeout(entry.navTimer);
          entry.off?.();
          attachedClients.delete(id);
          compatGuard.clearTarget?.(id);
        }
      }

      const info = parseDevToolsPortFile(paths.devToolsPortFile);
      if (!info) {
        pruneAllAttached();
        activePort = null;
        portReachable = false;
        maybeTriggerColdStartRelaunch(settings);
        return;
      }

      let targets = [];
      const controller = new AbortController();
      const t = setTimeout(() => controller.abort(), 1500);
      try {
        const res = await fetch(`http://127.0.0.1:${info.port}/json/list`, { signal: controller.signal });
        if (!res.ok) {
          pruneAllAttached();
          activePort = null;
          portReachable = false;
          maybeTriggerColdStartRelaunch(settings);
          return;
        }
        targets = await res.json();
        activePort = info.port;
        portReachable = true;
      } catch {
        pruneAllAttached();
        activePort = null;
        portReachable = false;
        maybeTriggerColdStartRelaunch(settings);
        return;
      } finally {
        clearTimeout(t);
      }

      const validIds = new Set();
      const bundle = readDesktopBundle();
      if (!bundle) return;
      for (const target of Array.isArray(targets) ? targets : []) {
        if (!isCodexRendererTarget(target)) continue;
        validIds.add(target.id);
        const existing = attachedClients.get(target.id);
        if (!existing) {
          await attachToTarget(target);
        } else if (existing.hash !== bundle.hash) {
          await injectIntoClient(existing, bundle.code, bundle.hash).catch(() => {});
        }
      }
      for (const [id, entry] of attachedClients) {
        if (!validIds.has(id)) {
          if (entry.navTimer) clearTimeout(entry.navTimer);
          entry.off?.();
          entry.client.close();
          attachedClients.delete(id);
          compatGuard.clearTarget?.(id);
        }
      }
    } finally {
      pollInFlight = false;
      if (pollPending && !disposed) {
        pollPending = false;
        void pollOnce();
      }
    }
  }

  function start() {
    pollTimer = setInterval(() => { void pollOnce(); }, 4000);
    pollTimer.unref?.();
    pushTimer = setInterval(() => { void pushAll(); }, 5000);
    pushTimer.unref?.();
    void pollOnce();
  }

  function getStatus() {
    const portFileExists = existsSync(paths.devToolsPortFile);
    return {
      enabled: settingsStore.get().cdpEnabled,
      portFileExists,
      portReachable,
      portFile: paths.devToolsPortFile,
      activePort,
      attachedTargets: attachedClients.size,
      mode: attachedClients.size > 0
        ? 'cdp-attached'
        : (portReachable && activePort ? 'port-detected' : (portFileExists ? 'stale-port' : 'standby'))
    };
  }

  return {
    start,
    pushLiveUpdate(snap) {
      const fin = snap?.lastFinishedEvent;
      if (fin && fin.seq > lastNotifiedSeq) {
        lastNotifiedSeq = fin.seq;
        void notifier?.notifyThreadFinished?.(fin).catch(() => {});
      }
      void pushAll();
    },
    notifySettingsUpdated() {
      void pushAll();
    },
    notifySharpnessUpdated() {
      void pushAll();
    },
    notifyUpdateStatusChanged() {
      void pushAll();
    },
    triggerPoll() {
      void pollOnce();
    },
    getStatus,
    async dispose() {
      disposed = true;
      if (pollTimer) clearInterval(pollTimer);
      if (pushTimer) clearInterval(pushTimer);
      if (pushDebounceTimer) clearTimeout(pushDebounceTimer);
      const entries = [...attachedClients.values()];
      attachedClients.clear();
      await Promise.all(entries.map(async ({ client, off, navTimer }) => {
        if (navTimer) clearTimeout(navTimer);
        try {
          if (client.socket.readyState === WebSocket.OPEN) {
            await Promise.race([
              client.send('Runtime.evaluate', { expression: 'globalThis.__codexPowertoolsDispose?.()' }),
              new Promise(r => setTimeout(r, 400))
            ]);
          }
        } catch {}
        off?.();
        client.close();
      }));
    }
  };
}
