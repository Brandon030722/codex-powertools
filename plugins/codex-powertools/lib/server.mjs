import { createServer } from 'node:http';
import { existsSync, readFileSync, realpathSync, statSync } from 'node:fs';
import { extname, resolve, sep } from 'node:path';
import { performance } from 'node:perf_hooks';
import { listAiModels, testAiProvider } from './ai-provider.mjs';
import { buildAnalyticsSnapshot } from './analytics.mjs';
import { atomicWriteJson } from './atomic-fs.mjs';
import { getThreadMeta, listThreads } from './codex-db.mjs';
import { detectClientVersions } from './compat-guard.mjs';
import { runExternalWorker } from './external-worker.mjs';
import { inspectGitWorkspace, listGitBranches, switchGitBranch } from './git-context.mjs';
import { inspectHooksStatus } from './hooks-manager.mjs';
import {
  buildCacheDoctor,
  buildQuotaForecast,
  buildSessionXray,
  buildSwarmGraph,
  buildToolTelemetry,
  buildWrappedInsights,
  generateWorklog
} from './insights.mjs';
import { createMacLauncher, inspectMacLauncher, removeMacLauncher } from './mac-launcher.mjs';
import { inspectLaunchAgent, installLaunchAgent, relaunchCodexWithCdp, removeLaunchAgent } from './mac-lifecycle.mjs';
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

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png'
};

function isLoopbackHost(hostHeader = '') {
  if (typeof hostHeader !== 'string') return false;
  const clean = hostHeader.trim().toLowerCase();
  if (!clean) return false;
  return /^(?:127\.0\.0\.1|localhost|\[::1\])(?::\d+)?$/.test(clean);
}

function isAllowedOrigin(originHeader = '', actualPort = null) {
  if (!originHeader) return true;
  if (typeof originHeader !== 'string') return false;
  try {
    const u = new URL(originHeader);
    if (u.protocol !== 'http:') return false;
    const isLoop = u.hostname === '127.0.0.1' || u.hostname === 'localhost' || u.hostname === '::1' || u.hostname === '[::1]';
    if (!isLoop) return false;
    if (actualPort != null) {
      const originPort = u.port || '80';
      return originPort === String(actualPort);
    }
    return true;
  } catch {
    return false;
  }
}

function isAllowedFetchSite(req) {
  const sfs = String(req.headers['sec-fetch-site'] || '').trim().toLowerCase();
  if (!sfs) return true;
  if (sfs === 'cross-site') return false;
  if (req.method !== 'GET' && req.method !== 'HEAD' && sfs !== 'same-origin' && sfs !== 'none') {
    return false;
  }
  return true;
}

function safeStr(v, fallback = '') {
  if (typeof v === 'string') return v;
  if (typeof v === 'number' || typeof v === 'boolean') return String(v);
  return fallback;
}

function safeDecodeParam(raw) {
  try {
    return decodeURIComponent(raw).trim();
  } catch {
    const err = new Error('Malformed URI parameter');
    err.status = 400;
    throw err;
  }
}

function readJsonBody(req, maxBytes = 512 * 1024) {
  return new Promise((resolvePromise, rejectPromise) => {
    const chunks = [];
    const hardLimit = maxBytes * 8;
    let totalBytes = 0;
    let settled = false;
    const fail = (err, status = 400) => {
      if (settled) return;
      settled = true;
      err.status = status;
      rejectPromise(err);
    };
    const ct = String(req.headers['content-type'] || '').trim().toLowerCase();
    const contentLength = Number(req.headers['content-length'] || 0);
    let tooLarge = contentLength > maxBytes;
    if (contentLength > hardLimit) {
      fail(new Error('Payload too large'), 413);
      try { req.destroy(); } catch {}
      return;
    }
    if (ct && !ct.includes('application/json') && (contentLength > 0 || req.headers['transfer-encoding'])) {
      fail(new Error('Content-Type must be application/json'), 415);
      try { req.resume(); } catch {}
      return;
    }
    req.on('data', chunk => {
      const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk));
      totalBytes += buf.length;
      if (totalBytes > hardLimit) {
        chunks.length = 0;
        fail(new Error('Payload too large'), 413);
        try { req.destroy(); } catch {}
        return;
      }
      if (settled) return;
      if (tooLarge || totalBytes > maxBytes) {
        tooLarge = true;
        chunks.length = 0;
        return;
      }
      chunks.push(buf);
    });
    req.on('end', () => {
      if (settled) return;
      if (tooLarge) {
        fail(new Error('Payload too large'), 413);
        return;
      }
      const raw = Buffer.concat(chunks).toString('utf8');
      if (!raw.trim()) { settled = true; resolvePromise({}); return; }
      if (ct && !ct.includes('application/json')) {
        fail(new Error('Content-Type must be application/json'), 415);
        return;
      }
      try {
        const parsed = JSON.parse(raw);
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
          fail(new Error('JSON body must be a JSON object'), 400);
          return;
        }
        settled = true;
        resolvePromise(parsed);
      } catch {
        fail(new Error('Invalid JSON'), 400);
      }
    });
    req.on('error', err => fail(err, 400));
    req.on('close', () => {
      if (!settled && !req.complete) fail(new Error('Request aborted'), 400);
    });
  });
}

const KNOWN_API_ROUTES = new Set([
  '/api/status', '/api/quota', '/api/overview', '/api/sessions', '/api/export', '/api/search',
  '/api/live', '/api/live/stream', '/api/live/event', '/api/live/clear-unread',
  '/api/settings', '/api/settings/reset', '/api/settings/export', '/api/settings/import',
  '/api/fx/refresh', '/api/git/info', '/api/git/branches', '/api/git/switch',
  '/api/themes', '/api/proxy/detect', '/api/proxy/test',
  '/api/update/status', '/api/update/check', '/api/update/apply',
  '/api/compat/retry', '/api/mac-launcher', '/api/mac-launcher/create', '/api/mac-launcher/remove',
  '/api/launch-agent/toggle', '/api/relaunch-cdp',
  '/api/sync/usage', '/api/sync/webdav/test', '/api/sync/webdav/push', '/api/sync/webdav/pull',
  '/api/ai/test', '/api/ai/models', '/api/ai/enhance', '/api/ai/translate', '/api/external-worker',
  '/api/perf', '/api/insights/wrapped', '/api/insights/cache-doctor', '/api/insights/tools',
  '/api/insights/forecast', '/api/insights/worklog', '/api/insights/what-if', '/api/insights/security',
  '/api/worktrees', '/api/prompts', '/api/notify/test',
  '/api/sharpness', '/api/sharpness/probe'
]);

function routeMetricTag(pathname) {
  if (pathname.startsWith('/api/session/')) return 'http:/api/session/:id';
  if (pathname.startsWith('/api/themes/')) return 'http:/api/themes/:id';
  if (pathname.startsWith('/api/prompts/')) return 'http:/api/prompts/:id';
  if (pathname.startsWith('/api/insights/swarm/')) return 'http:/api/insights/swarm/:id';
  if (pathname.startsWith('/api/insights/xray/')) return 'http:/api/insights/xray/:id';
  if (pathname.startsWith('/api/insights/replay/')) return 'http:/api/insights/replay/:id';
  if (pathname.startsWith('/api/insights/anatomy/')) return 'http:/api/insights/anatomy/:id';
  if (KNOWN_API_ROUTES.has(pathname)) return `http:${pathname}`;
  if (pathname.startsWith('/api/')) return 'http:/api/unknown';
  return 'http:static';
}

function sendJson(res, status, payload) {
  if (res.headersSent || res.writableEnded) return;
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff'
  });
  res.end(JSON.stringify(payload));
}

export async function startPowertoolsServer({
  paths,
  settingsStore,
  scanner,
  quotaTracker,
  fxStore,
  liveState,
  cdpHost,
  themeStore,
  compatGuard,
  updater,
  translator,
  webdavSync,
  profiler,
  promptStore,
  notifier,
  analyticsCache,
  sharpnessProbe = null,
  port: portOverride,
  version = '0.4.0'
}) {
  const webDir = resolve(paths.pluginRoot, 'web');
  const daemonScriptPath = resolve(paths.pluginRoot, 'scripts', 'daemon.mjs');

  const server = createServer(async (req, res) => {
    const reqT0 = performance.now();
    let routeTag = 'http:unknown';
    res.once('finish', () => {
      profiler?.record?.(routeTag, performance.now() - reqT0);
    });
    try {
      const listeningPort = server.address()?.port;
      if (!isLoopbackHost(req.headers.host) || !isAllowedOrigin(req.headers.origin, listeningPort) || !isAllowedFetchSite(req)) {
        sendJson(res, 403, { error: 'Forbidden host or origin' });
        return;
      }

      const rawUrl = typeof req.url === 'string' ? req.url : '/';
      if (rawUrl.startsWith('//')) {
        sendJson(res, 400, { error: 'Invalid request URL' });
        return;
      }
      let url;
      try {
        url = new URL(rawUrl, 'http://127.0.0.1');
      } catch {
        sendJson(res, 400, { error: 'Invalid request URL' });
        return;
      }
      const pathname = url.pathname;
      routeTag = routeMetricTag(pathname);

      if (req.method === 'GET' && pathname === '/api/status') {
        const settings = settingsStore.get();
        const quotaData = await quotaTracker.readQuota({ force: false });
        sendJson(res, 200, {
          ok: true,
          version,
          pid: process.pid,
          port: server.address()?.port,
          codexHome: paths.codexHome,
          codexBinary: Boolean(paths.codexBinary),
          hooks: inspectHooksStatus(paths.hooksJson),
          cdp: cdpHost ? cdpHost.getStatus() : { attached: false, mode: 'disabled' },
          compat: compatGuard?.getState?.() || null,
          clientVersions: detectClientVersions({ codexBinary: paths.codexBinary }),
          updateStatus: updater?.getUpdateStatus?.(version) || null,
          macLauncher: inspectMacLauncher(),
          launchAgent: inspectLaunchAgent(),
          webdavHasPassword: webdavSync?.getHasPassword?.() || false,
          quota: quotaData.quota,
          fxRates: fxStore.getRates(),
          live: liveState.snapshot(),
          sharpness: sharpnessProbe?.getSummary?.() || null,
          settings: sanitizeSettingsForClient(settings),
          themes: themeStore.listThemes()
        });
        return;
      }

      if (req.method === 'GET' && pathname === '/api/quota') {
        const force = url.searchParams.get('refresh') === '1';
        const range = url.searchParams.get('range') || 'all';
        sendJson(res, 200, await quotaTracker.readQuota({ force, range }));
        return;
      }

      if (req.method === 'GET' && pathname === '/api/overview') {
        const settings = settingsStore.get();
        const quotaData = await quotaTracker.readQuota({ force: false });
        const overview = buildAnalyticsSnapshot({
          paths,
          scanner,
          settings,
          quota: quotaData.quota,
          range: url.searchParams.get('range') || settings.overviewRange || 'weeklyQuota',
          sourceFilter: url.searchParams.get('source') || 'all',
          modelFilter: url.searchParams.get('model') || 'all',
          projectFilter: url.searchParams.get('project') || 'all',
          anomalyFilter: url.searchParams.get('anomaly') || 'all',
          cache: analyticsCache,
          profiler
        });
        sendJson(res, 200, {
          ...overview,
          quota: quotaData.quota,
          quotaHistory: quotaData.history,
          sharpness: sharpnessProbe?.getSummary?.() || null,
          fxRates: fxStore.getRates(),
          settings: sanitizeSettingsForClient(settings)
        });
        return;
      }

      if (req.method === 'GET' && pathname === '/api/sessions') {
        const limit = Math.max(1, Math.min(200, Number(url.searchParams.get('limit')) || 50));
        const includeArchived = url.searchParams.get('archived') !== '0';
        sendJson(res, 200, { sessions: listThreads(paths, { limit, includeArchived }) });
        return;
      }

      if (req.method === 'GET' && pathname.startsWith('/api/session/')) {
        const threadId = safeDecodeParam(pathname.slice('/api/session/'.length));
        const detail = resolveSessionDetail({ paths, scanner, threadId });
        if (!detail) { sendJson(res, 404, { error: 'Session not found' }); return; }
        sendJson(res, 200, detail);
        return;
      }

      if (req.method === 'GET' && pathname === '/api/export') {
        const threadId = safeStr(url.searchParams.get('threadId')).trim();
        const includeTools = url.searchParams.get('tools') !== '0';
        const includeThinking = url.searchParams.get('thinking') === '1';
        const detail = resolveSessionDetail({ paths, scanner, threadId });
        if (!detail?.parsed) { sendJson(res, 404, { error: 'Session rollout not found' }); return; }
        const markdown = exportSessionMarkdown(detail, { includeTools, includeThinking });
        if (url.searchParams.get('format') === 'md') {
          const safeFilename = (threadId.replace(/[^a-zA-Z0-9._-]/g, '_') || 'session').slice(0, 80);
          res.writeHead(200, {
            'Content-Type': 'text/markdown; charset=utf-8',
            'Content-Disposition': `attachment; filename="${safeFilename}.md"`
          });
          res.end(markdown);
        } else {
          sendJson(res, 200, { threadId, markdown });
        }
        return;
      }

      if (req.method === 'GET' && pathname === '/api/search') {
        const q = url.searchParams.get('q') || '';
        const results = searchSessions({
          paths,
          scanner,
          query: q,
          projectFilter: url.searchParams.get('project') || '',
          limit: Number(url.searchParams.get('limit')) || 30,
          cache: analyticsCache,
          profiler
        });
        sendJson(res, 200, { query: q, results });
        return;
      }

      if (req.method === 'GET' && pathname === '/api/live') {
        sendJson(res, 200, liveState.snapshot());
        return;
      }

      if (req.method === 'GET' && pathname === '/api/live/stream') {
        res.writeHead(200, {
          'Content-Type': 'text/event-stream; charset=utf-8',
          'Cache-Control': 'no-cache',
          'Connection': 'keep-alive'
        });
        const remove = liveState.addSseClient(res);
        req.on('close', remove);
        return;
      }

      if (req.method === 'POST' && pathname === '/api/live/event') {
        const snap = liveState.ingestEvent(await readJsonBody(req));
        sendJson(res, 200, { ok: true, live: snap });
        return;
      }

      if (req.method === 'POST' && pathname === '/api/live/clear-unread') {
        sendJson(res, 200, { ok: true, live: liveState.clearUnread() });
        return;
      }

      if (req.method === 'GET' && pathname === '/api/settings') {
        sendJson(res, 200, { settings: sanitizeSettingsForClient(settingsStore.get()), themes: themeStore.listThemes() });
        return;
      }
      if (req.method === 'POST' && pathname === '/api/settings') {
        const next = settingsStore.set(await readJsonBody(req));
        analyticsCache?.clear?.();
        cdpHost?.notifySettingsUpdated?.(next);
        sendJson(res, 200, { ok: true, settings: sanitizeSettingsForClient(next) });
        return;
      }
      if (req.method === 'POST' && pathname === '/api/settings/reset') {
        const next = settingsStore.reset();
        analyticsCache?.clear?.();
        cdpHost?.notifySettingsUpdated?.(next);
        sendJson(res, 200, { ok: true, settings: sanitizeSettingsForClient(next) });
        return;
      }
      if (req.method === 'GET' && pathname === '/api/settings/export') {
        sendJson(res, 200, exportPortableSettings(settingsStore.get()));
        return;
      }
      if (req.method === 'POST' && pathname === '/api/settings/import') {
        const patch = importPortableSettings(await readJsonBody(req));
        const next = settingsStore.set(patch);
        analyticsCache?.clear?.();
        cdpHost?.notifySettingsUpdated?.(next);
        sendJson(res, 200, { ok: true, settings: sanitizeSettingsForClient(next) });
        return;
      }

      if (req.method === 'POST' && pathname === '/api/fx/refresh') {
        const fx = await fxStore.refresh();
        sendJson(res, 200, { ok: true, fxRates: fx.rates });
        return;
      }

      // Git
      if (req.method === 'GET' && pathname === '/api/git/info') {
        sendJson(res, 200, await inspectGitWorkspace(url.searchParams.get('cwd') || '', { profiler }));
        return;
      }
      if (req.method === 'GET' && pathname === '/api/git/branches') {
        sendJson(res, 200, await listGitBranches(url.searchParams.get('cwd') || ''));
        return;
      }
      if (req.method === 'POST' && pathname === '/api/git/switch') {
        const body = await readJsonBody(req);
        const result = await switchGitBranch(safeStr(body.cwd), safeStr(body.branch));
        if (result.ok) cdpHost?.notifySettingsUpdated?.();
        sendJson(res, 200, result);
        return;
      }

      // Themes
      if (req.method === 'GET' && pathname === '/api/themes') {
        sendJson(res, 200, { themes: themeStore.listThemes() });
        return;
      }
      if (req.method === 'POST' && pathname === '/api/themes') {
        const body = await readJsonBody(req);
        try {
          const themes = themeStore.saveTheme(body);
          cdpHost?.notifySettingsUpdated?.();
          sendJson(res, 200, { ok: true, themes });
        } catch (err) {
          sendJson(res, 400, { ok: false, error: err?.message || 'Invalid theme' });
        }
        return;
      }
      if (req.method === 'DELETE' && pathname.startsWith('/api/themes/')) {
        const id = safeDecodeParam(pathname.slice('/api/themes/'.length));
        try {
          const themes = themeStore.deleteTheme(id);
          cdpHost?.notifySettingsUpdated?.();
          sendJson(res, 200, { ok: true, themes });
        } catch (err) {
          sendJson(res, 400, { ok: false, error: err?.message || 'Delete theme failed' });
        }
        return;
      }

      // Proxy
      if (req.method === 'GET' && pathname === '/api/proxy/detect') {
        sendJson(res, 200, { proxies: await detectLocalProxies() });
        return;
      }
      if (req.method === 'POST' && pathname === '/api/proxy/test') {
        const body = await readJsonBody(req);
        sendJson(res, 200, await testProxyConnectivity(safeStr(body.proxyUrl)));
        return;
      }

      // Updates & Lifecycle
      if (req.method === 'POST' && pathname === '/api/compat/retry') {
        compatGuard?.reset?.();
        cdpHost?.triggerPoll?.();
        sendJson(res, 200, { ok: true, compat: compatGuard?.getState?.() || null });
        return;
      }
      if (req.method === 'GET' && pathname === '/api/update/status') {
        sendJson(res, 200, updater?.getUpdateStatus?.(version) || { status: 'idle', currentVersion: version });
        return;
      }
      if (req.method === 'POST' && pathname === '/api/update/check') {
        const body = await readJsonBody(req);
        sendJson(res, 200, await updater.checkForUpdates({ channel: body?.channel }));
        return;
      }
      if (req.method === 'POST' && pathname === '/api/update/apply') {
        const body = await readJsonBody(req);
        sendJson(res, 200, await updater.applyUpdate({ autoRelaunch: Boolean(body?.autoRelaunch) }));
        return;
      }
      if (req.method === 'GET' && pathname === '/api/mac-launcher') {
        sendJson(res, 200, inspectMacLauncher());
        return;
      }
      if (req.method === 'POST' && pathname === '/api/mac-launcher/create') {
        sendJson(res, 200, { ok: true, ...createMacLauncher() });
        return;
      }
      if (req.method === 'POST' && pathname === '/api/mac-launcher/remove') {
        sendJson(res, 200, { ok: true, ...removeMacLauncher() });
        return;
      }
      if (req.method === 'POST' && pathname === '/api/launch-agent/toggle') {
        const cur = inspectLaunchAgent();
        const next = cur.installed
          ? removeLaunchAgent({ deferred: true })
          : installLaunchAgent({ nodeBin: process.execPath, daemonScript: daemonScriptPath, dataDir: paths.dataDir });
        sendJson(res, 200, { ok: true, ...next });
        return;
      }
      if (req.method === 'POST' && pathname === '/api/relaunch-cdp') {
        sendJson(res, 200, await relaunchCodexWithCdp({ settings: settingsStore.get() }));
        return;
      }

      // Sync
      if (req.method === 'POST' && pathname === '/api/sync/usage') {
        const body = await readJsonBody(req);
        const s = settingsStore.get();
        const quotaData = await quotaTracker.readQuota({ force: false });
        const ov = buildAnalyticsSnapshot({ paths, scanner, settings: s, quota: quotaData.quota, range: 'all', cache: analyticsCache, profiler });
        sendJson(res, 200, syncUsageDirectory({
          syncDir: safeStr(body.syncDir) || s.syncDir,
          deviceName: safeStr(body.deviceName) || s.syncDeviceName,
          analyticsSnapshot: ov
        }));
        return;
      }
      if (req.method === 'POST' && pathname === '/api/sync/webdav/test') {
        sendJson(res, 200, await webdavSync.webdavTest(await readJsonBody(req)));
        return;
      }
      if (req.method === 'POST' && pathname === '/api/sync/webdav/push') {
        sendJson(res, 200, await webdavSync.webdavPush(await readJsonBody(req)));
        return;
      }
      if (req.method === 'POST' && pathname === '/api/sync/webdav/pull') {
        const resPull = await webdavSync.webdavPull(await readJsonBody(req));
        if (resPull.ok) {
          analyticsCache?.clear?.();
          cdpHost?.notifySettingsUpdated?.();
          resPull.settings = sanitizeSettingsForClient(resPull.settings);
        }
        sendJson(res, 200, resPull);
        return;
      }

      // AI & Workers
      if (req.method === 'POST' && pathname === '/api/ai/test') {
        sendJson(res, 200, await testAiProvider(await readJsonBody(req)));
        return;
      }
      if (req.method === 'POST' && pathname === '/api/ai/models') {
        sendJson(res, 200, await listAiModels(await readJsonBody(req)));
        return;
      }
      if (req.method === 'POST' && pathname === '/api/ai/enhance') {
        const body = await readJsonBody(req);
        sendJson(res, 200, await enhancePrompt({ settings: settingsStore.get(), draft: body.draft, cwd: body.cwd }));
        return;
      }
      if (req.method === 'POST' && pathname === '/api/ai/translate') {
        const body = await readJsonBody(req);
        sendJson(res, 200, await translator.translate(safeStr(body.text), { targetLang: safeStr(body.targetLang) }));
        return;
      }
      if (req.method === 'POST' && pathname === '/api/external-worker') {
        const body = await readJsonBody(req);
        sendJson(res, 200, await runExternalWorker({
          settings: settingsStore.get(),
          target: safeStr(body.target) || undefined,
          prompt: safeStr(body.prompt),
          model: safeStr(body.model),
          cwd: safeStr(body.cwd),
          readOnly: body.readOnly !== false
        }));
        return;
      }

      // v0.3.0 Perf, Insights, Prompts & Notifications
      if (req.method === 'GET' && pathname === '/api/perf') {
        sendJson(res, 200, {
          ok: true,
          cdp: cdpHost ? cdpHost.getStatus() : { attached: false },
          perf: profiler?.snapshot?.() || null
        });
        return;
      }
      if (req.method === 'GET' && pathname === '/api/insights/wrapped') {
        const settings = settingsStore.get();
        const quotaData = await quotaTracker.readQuota({ force: false });
        const range = url.searchParams.get('range') || 'all';
        const analytics = buildAnalyticsSnapshot({ paths, scanner, settings, quota: quotaData.quota, range, cache: analyticsCache, profiler });
        sendJson(res, 200, buildWrappedInsights({ analytics, scanner, quota: quotaData.quota, range, cache: analyticsCache, paths, profiler }));
        return;
      }
      if (req.method === 'GET' && pathname === '/api/insights/cache-doctor') {
        const settings = settingsStore.get();
        const quotaData = await quotaTracker.readQuota({ force: false });
        const range = url.searchParams.get('range') || settings.overviewRange || 'weeklyQuota';
        const analytics = buildAnalyticsSnapshot({ paths, scanner, settings, quota: quotaData.quota, range, cache: analyticsCache, profiler });
        sendJson(res, 200, buildCacheDoctor({ analytics, scanner, customPricing: settings.customPricing, quota: quotaData.quota, range, cache: analyticsCache, paths, profiler }));
        return;
      }
      if (req.method === 'GET' && pathname === '/api/insights/tools') {
        const quotaData = await quotaTracker.readQuota({ force: false });
        const range = url.searchParams.get('range') || 'all';
        sendJson(res, 200, buildToolTelemetry({ scanner, range, quota: quotaData.quota, cache: analyticsCache, paths, profiler }));
        return;
      }
      if (req.method === 'GET' && pathname === '/api/insights/forecast') {
        const settings = settingsStore.get();
        const quotaData = await quotaTracker.readQuota({ force: false });
        const analytics = buildAnalyticsSnapshot({ paths, scanner, settings, quota: quotaData.quota, range: 'weeklyQuota', cache: analyticsCache, profiler });
        sendJson(res, 200, buildQuotaForecast({ quota: quotaData.quota, quotaHistory: quotaData.history || [], analytics }));
        return;
      }
      if (req.method === 'GET' && pathname === '/api/insights/worklog') {
        const settings = settingsStore.get();
        const range = url.searchParams.get('range') || 'today';
        const format = url.searchParams.get('format') || 'markdown';
        sendJson(res, 200, generateWorklog({ paths, scanner, settings, range, format, cache: analyticsCache, profiler }));
        return;
      }
      if (req.method === 'GET' && pathname.startsWith('/api/insights/swarm/')) {
        const threadId = safeDecodeParam(pathname.slice('/api/insights/swarm/'.length));
        const meta = getThreadMeta(paths, threadId);
        const detail = meta ? null : resolveSessionDetail({ paths, scanner, threadId });
        if (!meta && !detail) {
          sendJson(res, 404, { error: 'Session not found' });
          return;
        }
        sendJson(res, 200, buildSwarmGraph({ paths, scanner, settings: settingsStore.get(), threadId }));
        return;
      }
      if (req.method === 'GET' && pathname.startsWith('/api/insights/xray/')) {
        const threadId = safeDecodeParam(pathname.slice('/api/insights/xray/'.length));
        const detail = resolveSessionDetail({ paths, scanner, threadId });
        if (!detail?.parsed) { sendJson(res, 404, { error: 'Session not found' }); return; }
        sendJson(res, 200, buildSessionXray({ parsed: detail.parsed, customPricing: settingsStore.get().customPricing }));
        return;
      }
      if (req.method === 'GET' && pathname === '/api/insights/what-if') {
        const settings = settingsStore.get();
        const quotaData = await quotaTracker.readQuota({ force: false });
        const range = url.searchParams.get('range') || settings.overviewRange || 'weeklyQuota';
        const targetCacheHit = url.searchParams.get('cacheHit');
        sendJson(res, 200, buildWhatIfSimulation({
          scanner,
          customPricing: settings.customPricing,
          quota: quotaData.quota,
          range,
          targetCacheHit,
          cache: analyticsCache,
          paths,
          profiler
        }));
        return;
      }
      if (req.method === 'GET' && pathname.startsWith('/api/insights/replay/')) {
        const threadId = safeDecodeParam(pathname.slice('/api/insights/replay/'.length));
        const detail = resolveSessionDetail({ paths, scanner, threadId });
        if (!detail?.parsed) { sendJson(res, 404, { error: 'Session not found' }); return; }
        sendJson(res, 200, buildSessionReplay({ parsed: detail.parsed, customPricing: settingsStore.get().customPricing }));
        return;
      }
      if (req.method === 'GET' && pathname.startsWith('/api/insights/anatomy/')) {
        const threadId = safeDecodeParam(pathname.slice('/api/insights/anatomy/'.length));
        const detail = resolveSessionDetail({ paths, scanner, threadId });
        if (!detail?.parsed) { sendJson(res, 404, { error: 'Session not found' }); return; }
        sendJson(res, 200, buildContextAnatomy({ parsed: detail.parsed }));
        return;
      }
      if (req.method === 'GET' && pathname === '/api/insights/security') {
        const quotaData = await quotaTracker.readQuota({ force: false });
        const range = url.searchParams.get('range') || 'all';
        sendJson(res, 200, buildSecurityRadar({ scanner, quota: quotaData.quota, range, cache: analyticsCache, paths, profiler }));
        return;
      }
      if (req.method === 'GET' && pathname === '/api/worktrees') {
        const force = url.searchParams.get('refresh') === '1';
        sendJson(res, 200, await inspectAllWorktrees({ paths, force, profiler }));
        return;
      }
      if (req.method === 'GET' && pathname === '/api/prompts') {
        sendJson(res, 200, { prompts: promptStore?.list?.() || [] });
        return;
      }
      if (req.method === 'POST' && pathname === '/api/prompts') {
        const body = await readJsonBody(req);
        try {
          const saved = promptStore.save(body);
          cdpHost?.notifySettingsUpdated?.();
          sendJson(res, 200, saved);
        } catch (err) {
          sendJson(res, 400, { ok: false, error: err?.message || 'Invalid prompt' });
        }
        return;
      }
      if (req.method === 'DELETE' && pathname.startsWith('/api/prompts/')) {
        const id = safeDecodeParam(pathname.slice('/api/prompts/'.length));
        try {
          const removed = promptStore.remove(id);
          cdpHost?.notifySettingsUpdated?.();
          sendJson(res, 200, removed);
        } catch (err) {
          sendJson(res, 400, { ok: false, error: err?.message || 'Delete failed' });
        }
        return;
      }
      if (req.method === 'POST' && pathname === '/api/notify/test') {
        sendJson(res, 200, await (notifier?.testNotification?.() || Promise.resolve({ ok: false })));
        return;
      }
      if (req.method === 'GET' && pathname === '/api/sharpness') {
        sendJson(res, 200, {
          ok: true,
          ...(sharpnessProbe?.getSummary?.() || { latest: null, history: [], running: false, avgScore7d: null, deltaFromAvg: null, totalRuns: 0 })
        });
        return;
      }
      if (req.method === 'POST' && pathname === '/api/sharpness/probe') {
        const body = await readJsonBody(req);
        if (!sharpnessProbe) {
          sendJson(res, 503, { ok: false, error: 'Sharpness probe unavailable' });
          return;
        }
        const model = typeof body?.model === 'string' ? body.model : '';
        const mode = body?.mode === 'deep' ? 'deep' : 'fast';
        sendJson(res, 200, await sharpnessProbe.runProbe({ model, mode }));
        return;
      }

      // Static Web UI & Logo
      if (req.method !== 'GET' && req.method !== 'HEAD') {
        sendJson(res, 405, { error: 'Method not allowed' });
        return;
      }
      let rel = pathname === '/' ? 'index.html' : pathname.replace(/^\/+/, '');
      if (rel === 'hud') rel = 'hud.html';
      const targetPath = rel === 'assets/logo.svg'
        ? resolve(paths.pluginRoot, 'assets', 'logo.svg')
        : rel === 'lib/i18n-data.mjs'
          ? resolve(paths.pluginRoot, 'lib', 'i18n-data.mjs')
          : resolve(webDir, rel);
      const allowedRoot = rel === 'assets/logo.svg'
        ? resolve(paths.pluginRoot, 'assets')
        : rel === 'lib/i18n-data.mjs'
          ? resolve(paths.pluginRoot, 'lib')
          : webDir;
      const inRoot = targetPath === allowedRoot || targetPath.startsWith(allowedRoot + sep);
      if (!inRoot || !existsSync(targetPath) || !statSync(targetPath).isFile()) {
        sendJson(res, 404, { error: 'Not found' });
        return;
      }
      let realTarget = targetPath;
      let realRoot = allowedRoot;
      try {
        realTarget = realpathSync(targetPath);
        realRoot = realpathSync(allowedRoot);
      } catch {
        sendJson(res, 404, { error: 'Not found' });
        return;
      }
      if (realTarget !== realRoot && !realTarget.startsWith(realRoot + sep)) {
        sendJson(res, 404, { error: 'Not found' });
        return;
      }
      const ext = extname(realTarget);
      res.writeHead(200, {
        'Content-Type': MIME_TYPES[ext] || 'application/octet-stream',
        'Cache-Control': 'no-store',
        'X-Content-Type-Options': 'nosniff'
      });
      if (req.method === 'HEAD') res.end();
      else res.end(readFileSync(realTarget));
    } catch (err) {
      if (res.headersSent || res.writableEnded) {
        try { res.destroy(); } catch {}
        return;
      }
      const status = Number.isInteger(err?.status) ? err.status : 500;
      if (status === 413) {
        try { res.setHeader('Connection', 'close'); } catch {}
      }
      sendJson(res, status, { error: err?.message || 'Internal error' });
    }
  });

  const preferredPort = Number.isInteger(portOverride) && portOverride >= 0 && portOverride <= 65535
    ? portOverride
    : (settingsStore.get().port || 18421);
  await new Promise((resolveListen, rejectListen) => {
    const onError = err => {
      if (err.code === 'EADDRINUSE') {
        server.once('error', rejectListen);
        server.listen(0, '127.0.0.1', () => {
          server.removeListener('error', rejectListen);
          resolveListen();
        });
      } else {
        rejectListen(err);
      }
    };
    server.once('error', onError);
    server.listen(preferredPort, '127.0.0.1', () => {
      server.removeListener('error', onError);
      resolveListen();
    });
  });

  const actualPort = server.address()?.port;
  const origin = `http://127.0.0.1:${actualPort}`;
  atomicWriteJson(paths.runtimeFile, {
    pid: process.pid,
    port: actualPort,
    origin,
    version,
    startedAt: Date.now()
  }, { mode: 0o600 });

  return {
    server,
    port: actualPort,
    origin,
    async close() {
      liveState?.closeAllSseClients?.();
      server.closeIdleConnections?.();
      await new Promise(r => {
        const forceTimer = setTimeout(() => {
          server.closeAllConnections?.();
        }, 500);
        forceTimer.unref?.();
        server.close(() => {
          clearTimeout(forceTimer);
          r();
        });
      });
    }
  };
}
