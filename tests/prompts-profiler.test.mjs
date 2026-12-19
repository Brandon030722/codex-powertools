import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createNotifier, formatOsascriptNotificationArgs } from '../plugins/codex-powertools/lib/notifier.mjs';
import { computePercentiles, createProfiler } from '../plugins/codex-powertools/lib/profiler.mjs';
import { BUILTIN_PROMPTS, createPromptStore, renderPromptTemplate } from '../plugins/codex-powertools/lib/prompts.mjs';

test('PromptStore CRUD, built-in protection, and dynamic template rendering', () => {
  const dir = mkdtempSync(join(tmpdir(), 'pt-prompts-'));
  try {
    const store = createPromptStore(join(dir, 'prompts.json'));
    const initial = store.list();
    assert.equal(initial.length, BUILTIN_PROMPTS.length);

    const saved = store.save({ title: 'Audit', category: 'security', content: 'Check {{branch}} in {{project}}' });
    assert.equal(saved.ok, true);
    assert.equal(store.list().length, BUILTIN_PROMPTS.length + 1);

    assert.throws(() => store.remove(BUILTIN_PROMPTS[0].id));
    assert.throws(() => store.save({ id: BUILTIN_PROMPTS[0].id, title: 'x', content: 'y' }));

    const rendered = renderPromptTemplate(saved.prompt.content, { branch: 'feat/x', cwd: '/Users/dev/demo' });
    assert.equal(rendered, 'Check feat/x in demo');

    store.remove(saved.prompt.id);
    assert.equal(store.list().length, BUILTIN_PROMPTS.length);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('Profiler computes accurate percentiles and cache hit rates', () => {
  assert.equal(computePercentiles([]).count, 0);
  const p = computePercentiles([10, 20, 30, 40, 50, 60, 70, 80, 90, 100]);
  assert.equal(p.p50Ms, 50);
  assert.equal(p.p95Ms, 100);
  assert.equal(p.maxMs, 100);

  const prof = createProfiler({ enableEventLoopMonitor: false });
  prof.record('rpc:getState', 5);
  prof.record('rpc:getState', 15);
  prof.recordCache('analytics', true);
  prof.recordCache('analytics', true);
  prof.recordCache('analytics', false);
  const snap = prof.snapshot();
  assert.equal(snap.buckets[0].name, 'rpc:getState');
  assert.equal(snap.caches[0].hitRatePercent, 66.7);
  prof.dispose();
});

test('Notifier enforces opt-in, min duration, cooldown, and safe osascript argv passing', async () => {
  const calls = [];
  const execMock = (cmd, args, opts, cb) => {
    calls.push({ cmd, args });
    cb(null);
  };
  const unsafeTitle = '"; do shell script "rm -rf /';
  const argv = formatOsascriptNotificationArgs({ title: unsafeTitle, subtitle: 'sub', body: 'ok' });
  assert.equal(argv[2], '--');
  assert.equal(argv[3], unsafeTitle);

  let enabled = false;
  const notifier = createNotifier({
    settingsStore: { get: () => ({ enabled: true, desktopNotifications: enabled, notifyMinDurationSec: 15 }) },
    platform: 'darwin',
    execFileFn: execMock
  });
  const skipped = await notifier.notifyThreadFinished({ threadId: 't1', durationMs: 20000, toolCount: 2 });
  assert.equal(skipped.skipped, 'disabled');

  enabled = true;
  const tooShort = await notifier.notifyThreadFinished({ threadId: 't1', durationMs: 5000, toolCount: 1 });
  assert.equal(tooShort.skipped, 'below-min-duration');

  const ok = await notifier.notifyThreadFinished({ threadId: 't1', durationMs: 25000, toolCount: 3 });
  assert.equal(ok.ok, true);
  assert.equal(calls.length, 1);

  const cooled = await notifier.notifyThreadFinished({ threadId: 't1', durationMs: 25000, toolCount: 3 });
  assert.equal(cooled.skipped, 'cooldown');
});
