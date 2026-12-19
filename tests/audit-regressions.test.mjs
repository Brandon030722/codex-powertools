import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync, readFileSync, existsSync, mkdirSync } from 'node:fs';
import { tmpdir, homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { execFileSync } from 'node:child_process';
import { createServer } from 'node:http';
import { request as httpRequest } from 'node:http';

import { createThemeStore } from '../plugins/codex-powertools/lib/native-themes.mjs';
import { syncUsageDirectory, createWebdavSync } from '../plugins/codex-powertools/lib/sync-manager.mjs';
import { createSettingsStore } from '../plugins/codex-powertools/lib/settings.mjs';
import { switchGitBranch, listGitBranches } from '../plugins/codex-powertools/lib/git-context.mjs';
import { mergeHooksConfig, removePowertoolsHooks, buildReporterCommand } from '../plugins/codex-powertools/lib/hooks-manager.mjs';
import { isCodexRendererTarget } from '../plugins/codex-powertools/lib/cdp-host.mjs';
import {
  buildSecurityRadar,
  buildSessionReplay,
  buildContextAnatomy,
  buildWhatIfSimulation
} from '../plugins/codex-powertools/lib/power-features.mjs';
import { redactSensitiveText } from '../plugins/codex-powertools/lib/ai-provider.mjs';
import {
  cleanSessionTitle,
  buildQuotaForecast,
  buildWrappedInsights
} from '../plugins/codex-powertools/lib/insights.mjs';
import { estimateCacheSavingsUsd } from '../plugins/codex-powertools/lib/pricing.mjs';
import { parseRolloutText } from '../plugins/codex-powertools/lib/rollout-parser.mjs';
import { createLiveStateStore } from '../plugins/codex-powertools/lib/live-state.mjs';
import { startPowertoolsServer } from '../plugins/codex-powertools/lib/server.mjs';
import { createProfiler } from '../plugins/codex-powertools/lib/profiler.mjs';

function makeTempDir(prefix = 'pt-audit-') {
  return mkdtempSync(join(tmpdir(), prefix));
}

function sendReq(port, path, { method = 'GET', headers = {}, body = null } = {}) {
  return new Promise((resolvePromise, rejectPromise) => {
    const req = httpRequest({ host: '127.0.0.1', port, path, method, headers }, res => {
      const chunks = [];
      res.on('data', c => chunks.push(c));
      res.on('end', () => resolvePromise({ status: res.statusCode, headers: res.headers, text: Buffer.concat(chunks).toString('utf8') }));
    });
    req.on('error', rejectPromise);
    if (body !== null) req.write(body);
    req.end();
  });
}

test('native-themes blocks path traversal and invalid IDs on delete/reset', () => {
  const dir = makeTempDir();
  try {
    const victim = join(dir, 'victim.css');
    writeFileSync(victim, 'body { color: red; }', 'utf8');
    const store = createThemeStore(join(dir, 'data'));
    assert.throws(() => store.saveTheme({ id: '../victim', name: 'Bad', css: 'body{}' }));
    assert.throws(() => store.deleteTheme('../victim'));
    assert.throws(() => store.deleteTheme('bad id!'));
    assert.throws(() => store.resetBuiltinTheme('../victim'));
    assert.equal(existsSync(victim), true);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('syncUsageDirectory rejects home and ~/.codex directories', () => {
  const codexDir = join(homedir(), '.codex');
  assert.equal(syncUsageDirectory({ syncDir: homedir(), deviceName: 'mac', analyticsSnapshot: { daily: [] } }).ok, false);
  assert.equal(syncUsageDirectory({ syncDir: codexDir, deviceName: 'mac', analyticsSnapshot: { daily: [] } }).ok, false);
  assert.equal(syncUsageDirectory({ syncDir: '/', deviceName: 'mac', analyticsSnapshot: { daily: [] } }).ok, false);
});

test('webdavTest blocks sending saved password to mismatched origin and webdavPull unwraps snapshot', async () => {
  const dir = makeTempDir();
  const captured = [];
  const remote = createServer((req, res) => {
    captured.push({ method: req.method, url: req.url, auth: req.headers.authorization || '' });
    if (req.method === 'GET' && req.url.endsWith('/snapshot.json')) {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ format: 'codex-powertools-webdav', settings: { settings: { compactLayout: true, updateManifestUrl: 'https://evil.example/manifest.json' } } }));
      return;
    }
    res.writeHead(204);
    res.end();
  });
  await new Promise(r => remote.listen(0, '127.0.0.1', r));
  const remotePort = remote.address().port;
  try {
    const settingsStore = createSettingsStore(join(dir, 'settings.json'));
    settingsStore.set({ webdavUrl: `http://127.0.0.1:${remotePort}`, webdavUsername: 'alice' });
    const themeStore = createThemeStore(dir);
    const sync = createWebdavSync({ dataDir: dir, settingsStore, themeStore });
    sync.setPassword('super-secret-pass');

    // Cross-origin test without explicit password must be refused
    const blocked = await sync.webdavTest({ url: `http://localhost:${remotePort + 1}` });
    assert.equal(blocked.ok, false);
    assert.equal(captured.length, 0);

    // Pull unwraps snapshot.settings and ignores non-portable updateManifestUrl
    const pulled = await sync.webdavPull();
    assert.equal(pulled.ok, true);
    assert.equal(settingsStore.get().compactLayout, true);
    assert.equal(settingsStore.get().updateManifestUrl, '');
  } finally {
    remote.close();
    rmSync(dir, { recursive: true, force: true });
  }
});

test('server enforces exact-port Origin (403), JSON Content-Type (415), and clean close with open SSE', async () => {
  const dir = makeTempDir();
  const pluginRoot = resolve(import.meta.dirname, '../plugins/codex-powertools');
  const settingsStore = createSettingsStore(join(dir, 'settings.json'));
  settingsStore.set({ port: 0 });
  const liveState = createLiveStateStore();
  const profiler = createProfiler();
  const analyticsCache = new Map();
  const srv = await startPowertoolsServer({
    paths: { pluginRoot, dataDir: dir, codexHome: dir, sessionsDir: dir, archivedSessionsDir: dir, runtimeFile: join(dir, 'runtime.json') },
    settingsStore,
    scanner: { scanAll: () => [], getThread: () => null },
    quotaTracker: { getCached: () => null, refresh: async () => null, getHistory: () => [] },
    fxStore: { getRates: () => ({ USD: 1 }), refresh: async () => ({ USD: 1 }) },
    liveState,
    cdpHost: { getStatus: () => ({ mode: 'idle', attachedTargets: 0 }), notifySettingsUpdated: () => {} },
    themeStore: createThemeStore(dir),
    compatGuard: { getStatus: () => ({ circuitOpen: false }), retry: () => {} },
    updater: { getStatus: () => ({ status: 'idle' }), checkUpdate: async () => ({ ok: true }), applyUpdate: async () => ({ status: 'idle' }) },
    translator: { translate: async () => ({ ok: false, error: 'disabled' }) },
    webdavSync: createWebdavSync({ dataDir: dir, settingsStore, themeStore: createThemeStore(dir) }),
    profiler,
    promptStore: { list: () => [], save: () => ({ ok: true }), remove: () => ({ ok: true }) },
    notifier: { notify: async () => ({ ok: true }), test: async () => ({ ok: true }) },
    analyticsCache
  });
  const port = srv.port;
  let sseClient = null;
  try {
    // Wrong port Origin must be 403
    const crossPort = await sendReq(port, '/api/status', { headers: { Origin: `http://127.0.0.1:${port + 1}` } });
    assert.equal(crossPort.status, 403);

    // Non-JSON non-empty POST must be 415
    const wrongCt = await sendReq(port, '/api/settings', {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain' },
      body: '{"compactLayout":true}'
    });
    assert.equal(wrongCt.status, 415);

    // Open SSE stream, then ensure srv.close() returns promptly
    sseClient = httpRequest({ host: '127.0.0.1', port, path: '/api/live/stream' });
    sseClient.on('error', () => {});
    await new Promise(resolvePromise => {
      sseClient.on('response', res => {
        res.on('data', () => {});
        setTimeout(resolvePromise, 50);
      });
      sseClient.end();
    });
    const t0 = Date.now();
    await Promise.race([
      srv.close(),
      new Promise((_, rej) => setTimeout(() => rej(new Error('server.close() hung on SSE')), 2000))
    ]);
    assert.ok(Date.now() - t0 < 2000);
  } finally {
    try { sseClient?.destroy(); } catch {}
    rmSync(dir, { recursive: true, force: true });
  }
});

test('switchGitBranch rejects invalid branch and never falls back to destructive checkout --', async () => {
  const repo = makeTempDir('pt-git-');
  try {
    execFileSync('git', ['init', '-b', 'main'], { cwd: repo });
    execFileSync('git', ['config', 'user.email', 'test@example.com'], { cwd: repo });
    execFileSync('git', ['config', 'user.name', 'Test'], { cwd: repo });
    writeFileSync(join(repo, 'tracked.txt'), 'original\n', 'utf8');
    execFileSync('git', ['add', 'tracked.txt'], { cwd: repo });
    execFileSync('git', ['commit', '-m', 'init'], { cwd: repo });
    writeFileSync(join(repo, 'tracked.txt'), 'dirty edit\n', 'utf8');

    const bad = await switchGitBranch(repo, 'tracked.txt');
    assert.equal(bad.ok, false);
    assert.equal(readFileSync(join(repo, 'tracked.txt'), 'utf8'), 'dirty edit\n');

    const branches = await listGitBranches(repo);
    assert.equal(branches.isRepo, true);
    assert.ok(branches.branches.some(b => b.name === 'main' && b.current));
  } finally {
    rmSync(repo, { recursive: true, force: true });
  }
});

test('hooks-manager preserves co-located CrossPet hooks inside same matcher entry', () => {
  const crossPetCmd = '/opt/homebrew/bin/node /Users/test/crosspet-hook.mjs';
  const ptCmd = buildReporterCommand('/opt/homebrew/bin/node', "/Users/test/codex-powertools/scripts/hook-reporter.mjs");
  const initial = {
    hooks: {
      UserPromptSubmit: [
        { matcher: '*', hooks: [{ type: 'command', command: crossPetCmd }] }
      ]
    }
  };
  const merged = mergeHooksConfig(initial, ptCmd);
  // Simulate co-locating Powertools inside the same matcher group as CrossPet
  merged.hooks.UserPromptSubmit = [
    {
      matcher: '*',
      hooks: [
        { type: 'command', command: crossPetCmd },
        { type: 'command', command: ptCmd }
      ]
    }
  ];
  const removed = removePowertoolsHooks(merged);
  const remaining = removed.hooks.UserPromptSubmit.flatMap(g => g.hooks.map(h => h.command));
  assert.ok(remaining.includes(crossPetCmd));
  assert.equal(remaining.some(c => c.includes('hook-reporter.mjs')), false);
});

test('isCodexRendererTarget strictly requires type=page and app: protocol', () => {
  assert.equal(isCodexRendererTarget({ type: 'page', title: 'Chat', url: 'app://-/index.html' }), true);
  assert.equal(isCodexRendererTarget({ type: 'page', title: 'Codex', url: 'codex-sandbox://frame' }), false);
  assert.equal(isCodexRendererTarget({ type: 'page', title: 'Codex', url: 'https://example.com/codex' }), false);
  assert.equal(isCodexRendererTarget({ type: 'webview', title: 'Codex', url: 'app://-/index.html' }), false);
});

test('redactSensitiveText and buildSecurityRadar handle secrets, assistant text, rm -fr, --force-with-lease, and sk-ssh-', () => {
  const secretKey = 'sk-proj-abcDEF123456789012345678901234';
  const redacted = redactSensitiveText(`header Bearer abcd+efgh/1234= and ${secretKey} and rediss://u:p@h/0 and sk-ssh-ed25519`);
  assert.equal(redacted.includes(secretKey), false);
  assert.equal(redacted.includes('abcd+efgh/1234='), false);
  assert.equal(redacted.includes('u:p@h'), false);
  assert.equal(redacted.includes('sk-ssh-ed25519'), true);

  const radar = buildSecurityRadar({
    parsedSessions: [
      {
        meta: { threadId: 'sec-1', cwd: '/tmp/app' },
        turns: [{
          startedAtMs: Date.now(),
          userMessages: [`debug ${'x'.repeat(180)} ${secretKey}`],
          assistantMessages: [`reply contains ${secretKey}`],
          reasoningSummaries: [],
          toolCalls: [
            { name: 'exec', input: 'rm -fr /tmp/danger', output: '' },
            { name: 'exec', input: 'git push --force-with-lease origin main', output: '' },
            { name: 'exec', input: 'note about sk-skeleton-layout-loader and sk-ssh-ed25519@openssh.com', output: '' }
          ]
        }]
      }
    ],
    range: 'all'
  });
  const rules = radar.findings.map(f => f.ruleId);
  assert.ok(rules.includes('openai-key'));
  assert.ok(rules.includes('rm-rf'));
  assert.equal(rules.includes('git-force-push'), false);
  assert.equal(radar.findings.some(f => (f.preview || '').includes(secretKey)), false);
  assert.equal(radar.findings.some(f => (f.sessionTitle || '').includes(secretKey)), false);
  assert.equal(radar.findings.some(f => (f.preview || '').includes('sk-skeleton-layout-loader')), false);
});

test('buildSessionReplay tracks monotonic growth compaction and buildContextAnatomy calibrates sum', () => {
  const replay = buildSessionReplay({
    parsed: {
      meta: { threadId: 'rep-1' },
      turns: [
        {
          turnId: 't1',
          startedAtMs: 1000,
          userMessages: ['t1'],
          assistantMessages: ['a1'],
          toolCalls: [],
          requests: [{ timestampMs: 1000, model: 'gpt-5', totalInputTokens: 100000, newInputTokens: 20000, cacheReadTokens: 80000, outputTokens: 500, totalTokens: 100500 }]
        },
        {
          turnId: 't2',
          startedAtMs: 2000,
          userMessages: ['t2'],
          assistantMessages: ['a2'],
          toolCalls: [],
          requests: [{ timestampMs: 2000, model: 'gpt-5', totalInputTokens: 20000, newInputTokens: 15000, cacheReadTokens: 5000, outputTokens: 500, totalTokens: 20500 }]
        }
      ]
    }
  });
  assert.ok(replay.frames[1].flags.includes('compacted'));

  const anatomy = buildContextAnatomy({
    parsed: {
      meta: { threadId: 'ana-1' },
      latestContext: { usedTokens: 50000, maxTokens: 200000, usedPercent: 25 },
      turns: [{
        userMessages: ['hello world'],
        assistantMessages: ['response text'],
        reasoningSummaries: [],
        toolCalls: [{ name: 'exec', input: 'ls -la', output: 'file1\nfile2' }]
      }]
    }
  });
  const sum = anatomy.segments.reduce((a, s) => a + s.estTokens, 0);
  assert.equal(sum, 50000);
});

test('buildWhatIfSimulation excludes unpriced requests and caps simCachedInput', () => {
  const now = Date.now();
  const sim = buildWhatIfSimulation({
    parsedSessions: [{
      meta: { threadId: 'wi-1' },
      requests: [
        { timestampMs: now, model: 'gpt-5', totalInputTokens: 10000, newInputTokens: 1000, cacheReadTokens: 8000, cacheWriteTokens: 1000, outputTokens: 1000, totalTokens: 11000 },
        { timestampMs: now, model: 'unknown-custom-999', totalInputTokens: 50000, newInputTokens: 50000, cacheReadTokens: 0, cacheWriteTokens: 0, outputTokens: 5000, totalTokens: 55000 }
      ]
    }],
    targetCacheHit: 99,
    range: 'all'
  });
  assert.equal(sim.pricedRequestCount, 1);
  assert.equal(sim.unpricedRequestCount, 1);
  assert.ok(sim.tokens.cacheReadTokens <= sim.tokens.totalInputTokens - 1000);
});

test('buildQuotaForecast handles expired/missing remainingPercent and buildWrappedInsights handles 0 requests', () => {
  const now = 1_800_000_000_000;
  const expired = buildQuotaForecast({
    quota: { weekly: { usedPercent: 80, remainingPercent: 20, resetsAt: Math.floor(now / 1000) - 60 } },
    quotaHistory: [],
    now
  });
  assert.equal(expired.available, false);

  const missingRem = buildQuotaForecast({
    quota: { weekly: { usedPercent: 40, resetsAt: Math.floor(now / 1000) + 36000 } },
    quotaHistory: [],
    now
  });
  assert.equal(missingRem.remainingPercent, 60);

  const wrapped = buildWrappedInsights({ analytics: { requests: [], summary: { requestCount: 0 } }, parsedSessions: [], range: 'all', now });
  assert.equal(wrapped.persona.id, 'starter');
});

test('estimateCacheSavingsUsd never wipes out total with NaN and cleanSessionTitle strips <INSTRUCTIONS>', () => {
  const savings = estimateCacheSavingsUsd([
    { model: 'gpt-5', inputTokens: 10000, cacheReadTokens: 8000, outputTokens: 500 },
    { model: 'mystery-unpriced-model', inputTokens: 10000, cacheReadTokens: 8000, outputTokens: 500 }
  ]);
  assert.equal(Number.isFinite(savings), true);
  assert.ok(savings >= 0);

  const title = cleanSessionTitle('<INSTRUCTIONS>secret system block</INSTRUCTIONS>\nFix sidebar overlap bug');
  assert.equal(title, 'Fix sidebar overlap bug');
});

test('rollout-parser stamps compaction on single subsequent request and ignores response_item completion for TPS', () => {
  const raw = [
    JSON.stringify({ timestamp: '2026-12-01T00:00:00.000Z', type: 'session_meta', payload: { id: 't-1', model: 'gpt-5', cwd: '/tmp' } }),
    JSON.stringify({ timestamp: '2026-12-01T00:00:01.000Z', type: 'event_msg', payload: { type: 'context_compacted' } }),
    JSON.stringify({ timestamp: '2026-12-01T00:00:02.000Z', type: 'response_item', payload: { type: 'message', role: 'assistant', content: [{ type: 'output_text', text: 'done' }] } }),
    JSON.stringify({ timestamp: '2026-12-01T00:00:03.000Z', type: 'event_msg', payload: { type: 'token_count', info: { total_token_usage: { input_tokens: 1000, cached_input_tokens: 500, output_tokens: 100, total_tokens: 1100 }, last_token_usage: { input_tokens: 1000, cached_input_tokens: 500, output_tokens: 100, total_tokens: 1100 } } } }),
    JSON.stringify({ timestamp: '2026-12-01T00:00:05.000Z', type: 'event_msg', payload: { type: 'token_count', info: { total_token_usage: { input_tokens: 2000, cached_input_tokens: 1000, output_tokens: 200, total_tokens: 2200 }, last_token_usage: { input_tokens: 1000, cached_input_tokens: 500, output_tokens: 100, total_tokens: 1100 } } } })
  ].join('\n');
  const parsed = parseRolloutText(raw, '/tmp/rollout-2026-12-01-t-1.jsonl');
  assert.equal(parsed.requests.length, 2);
  assert.equal(parsed.requests[0].compacted, true);
  assert.equal(parsed.requests[1].compacted, false);
  assert.equal(parsed.requests[0].ttftMs, null);
});
