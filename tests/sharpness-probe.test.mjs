import test from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { mkdtempSync, rmSync, writeFileSync, existsSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import {
  classifyDegradationLevel,
  loadKnowledgeBank,
  generateProbeSuite,
  extractJsonPayload,
  gradeKnowledgeResponse,
  evaluateModelDrift,
  gradeProbeResponse,
  createSharpnessProbe
} from '../plugins/codex-powertools/lib/sharpness-probe.mjs';
import { createSettingsStore } from '../plugins/codex-powertools/lib/settings.mjs';
import { createLiveStateStore } from '../plugins/codex-powertools/lib/live-state.mjs';
import { createProfiler } from '../plugins/codex-powertools/lib/profiler.mjs';
import { createThemeStore } from '../plugins/codex-powertools/lib/native-themes.mjs';
import { createWebdavSync } from '../plugins/codex-powertools/lib/sync-manager.mjs';
import { startPowertoolsServer } from '../plugins/codex-powertools/lib/server.mjs';

function makeSeededRand(seed = 42) {
  let s = seed >>> 0;
  return (min, max) => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return min + (s % (max - min));
  };
}

function makeMockSpawn({ answer, stdout = '', exitCode = 0, delayMs = 15, capture = null }) {
  return (bin, args, opts) => {
    if (capture) capture.push({ bin, args, opts, stdin: '' });
    const child = new EventEmitter();
    child.exitCode = null;
    child.stdout = new EventEmitter();
    child.stdout.setEncoding = () => {};
    child.stderr = new EventEmitter();
    child.stderr.setEncoding = () => {};
    const outIdx = args.indexOf('-o');
    const outFile = outIdx >= 0 ? args[outIdx + 1] : '';
    child.stdin = {
      on() {},
      write(chunk) {
        if (capture?.length) capture[capture.length - 1].stdin += String(chunk);
      },
      end() {
        setTimeout(() => {
          if (outFile && answer !== undefined) writeFileSync(outFile, String(answer), 'utf8');
          if (stdout) child.stdout.emit('data', stdout);
          child.exitCode = exitCode;
          child.emit('close', exitCode);
        }, delayMs);
      }
    };
    child.kill = () => {};
    return child;
  };
}

test('classifyDegradationLevel maps scores accurately across Lv.0-Lv.4', () => {
  assert.equal(classifyDegradationLevel(100).level, 0);
  assert.equal(classifyDegradationLevel(90).level, 0);
  assert.equal(classifyDegradationLevel(89).level, 1);
  assert.equal(classifyDegradationLevel(75).level, 1);
  assert.equal(classifyDegradationLevel(74).level, 2);
  assert.equal(classifyDegradationLevel(55).level, 2);
  assert.equal(classifyDegradationLevel(54).level, 3);
  assert.equal(classifyDegradationLevel(35).level, 3);
  assert.equal(classifyDegradationLevel(34).level, 4);
  assert.equal(classifyDegradationLevel(0).level, 4);
  assert.equal(classifyDegradationLevel(-20).score, 0);
  assert.equal(classifyDegradationLevel(150).score, 100);
});

test('generateProbeSuite produces randomized deterministic probes across seeds', () => {
  const s1 = generateProbeSuite({ randInt: makeSeededRand(101) });
  const s2 = generateProbeSuite({ randInt: makeSeededRand(202) });

  assert.equal(s1.probes.length, 5);
  assert.equal(s1.probes.reduce((a, p) => a + p.weight, 0), 100);
  assert.notEqual(s1.prompt, s2.prompt);
  assert.ok(s1.prompt.includes('p1:') && s1.prompt.includes('p5:'));
  assert.ok(Number.isInteger(s1.probes[0].expected) && s1.probes[0].expected > 0);
  assert.ok(Number.isInteger(s1.probes[1].expected));
  assert.ok(Number.isInteger(s1.probes[2].expected));
  assert.match(s1.probes[3].expected, /^[a-z-]+$/);
  assert.match(s1.probes[4].expected, /^[A-Z0-9-]+$/);
});

test('gradeProbeResponse grades strict JSON, non-strict fenced JSON (-5), partial answers, and garbage', () => {
  const suite = generateProbeSuite({ randInt: makeSeededRand(7) });
  const correctObj = Object.fromEntries(suite.probes.map(p => [p.id, p.expected]));

  const perfect = gradeProbeResponse(JSON.stringify(correctObj), suite.probes);
  assert.equal(perfect.score, 100);
  assert.equal(perfect.level, 0);
  assert.equal(perfect.jsonStrict, true);
  assert.equal(perfect.passedCount, 5);

  const fenced = gradeProbeResponse(`Here is the answer:\n\`\`\`json\n${JSON.stringify(correctObj)}\n\`\`\``, suite.probes);
  assert.equal(fenced.score, 95);
  assert.equal(fenced.level, 0);
  assert.equal(fenced.jsonStrict, false);

  const partialObj = { ...correctObj, p1: 99999, p2: 99999 };
  const partial = gradeProbeResponse(JSON.stringify(partialObj), suite.probes);
  assert.equal(partial.score, 55);
  assert.equal(partial.level, 2);
  assert.equal(partial.passedCount, 3);

  const bad = gradeProbeResponse('I cannot answer that right now.', suite.probes);
  assert.equal(bad.score, 0);
  assert.equal(bad.level, 4);
  assert.equal(bad.passedCount, 0);
  assert.equal(extractJsonPayload('not json').parsed, null);
});

test('createSharpnessProbe uses safe ephemeral args, deduplicates in-flight, tracks 7d avg, and cleans temp files', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'pt-sharp-'));
  const historyFile = join(dir, 'sharpness-history.json');
  const capture = [];
  const changes = [];
  try {
    const fixedRand = makeSeededRand(999);
    const previewSuite = generateProbeSuite({ randInt: makeSeededRand(999) });
    const answerJson = JSON.stringify(Object.fromEntries(previewSuite.probes.map(p => [p.id, p.expected])));

    const probe = createSharpnessProbe({
      paths: { dataDir: dir, sharpnessHistoryFile: historyFile, codexBinary: '/mock/codex' },
      randInt: fixedRand,
      spawnFn: makeMockSpawn({
        answer: answerJson,
        stdout: JSON.stringify({ type: 'turn.completed', model: 'gpt-test-1', usage: { input_tokens: 120, output_tokens: 24 } }) + '\n',
        delayMs: 40,
        capture
      }),
      onChange: s => changes.push(s.running)
    });

    const [r1, r2] = await Promise.all([
      probe.runProbe({ model: 'gpt-test-1' }),
      probe.runProbe({ model: 'gpt-test-1' })
    ]);
    assert.equal(r1.ok, true);
    assert.equal(r1, r2); // single-flight deduplication
    assert.equal(capture.length, 1);
    assert.ok(capture[0].args.includes('--ephemeral'));
    assert.ok(capture[0].args.includes('--skip-git-repo-check'));
    assert.ok(capture[0].args.includes('--no-subagents'));
    assert.ok(capture[0].args.includes('read-only'));
    assert.equal(capture[0].opts.shell, false);
    assert.ok(capture[0].stdin.includes('p1:'));
    assert.equal(r1.result.score, 100);
    assert.equal(r1.result.level, 0);
    assert.equal(r1.result.model, 'gpt-test-1');
    assert.equal(r1.summary.avgScore7d, 100);
    assert.equal(r1.summary.deltaFromAvg, 0);
    assert.ok(existsSync(historyFile));
    assert.equal(changes.includes(true), true);
    assert.equal(changes[changes.length - 1], false);

    // Ensure temp output file was cleaned up
    const outFile = capture[0].args[capture[0].args.indexOf('-o') + 1];
    assert.equal(existsSync(outFile), false);
    assert.equal(readdirSync(dir).includes('sharpness-history.json'), true);

    // Invalid model name should be ignored safely (no injection)
    const r3 = await probe.runProbe({ model: 'bad model; rm -rf /' });
    assert.equal(r3.ok, true);
    assert.equal(capture[1].args.includes('-m'), false);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('server exposes GET /api/sharpness and POST /api/sharpness/probe with origin/content-type guards', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'pt-sharp-srv-'));
  const pluginRoot = resolve(import.meta.dirname, '../plugins/codex-powertools');
  const settingsStore = createSettingsStore(join(dir, 'settings.json'));
  const themeStore = createThemeStore(dir);
  const sharpnessProbe = {
    getSummary: () => ({ latest: null, history: [], running: false, avgScore7d: null, deltaFromAvg: null, totalRuns: 0 }),
    runProbe: async ({ model }) => ({ ok: true, result: { score: 95, level: 0, model: model || 'default', passedCount: 5, totalCount: 5, checks: [] }, summary: { totalRuns: 1 } })
  };
  const srv = await startPowertoolsServer({
    paths: { pluginRoot, dataDir: dir, codexHome: dir, sessionsDir: dir, archivedSessionsDir: dir, runtimeFile: join(dir, 'runtime.json') },
    settingsStore,
    scanner: { scanAll: () => [], getThread: () => null },
    quotaTracker: { getCached: () => null, refresh: async () => null, readQuota: async () => ({ quota: null, history: [] }), getHistory: () => [] },
    fxStore: { getRates: () => ({ USD: 1 }), refresh: async () => ({ USD: 1 }) },
    liveState: createLiveStateStore(),
    cdpHost: { getStatus: () => ({ mode: 'idle', attachedTargets: 0 }), notifySettingsUpdated: () => {} },
    themeStore,
    compatGuard: { getStatus: () => ({ circuitOpen: false }), retry: () => {} },
    updater: { getStatus: () => ({ status: 'idle' }), checkUpdate: async () => ({ ok: true }), applyUpdate: async () => ({ status: 'idle' }) },
    translator: { translate: async () => ({ ok: false, error: 'disabled' }) },
    webdavSync: createWebdavSync({ dataDir: dir, settingsStore, themeStore }),
    profiler: createProfiler(),
    promptStore: { list: () => [], save: () => ({ ok: true }), remove: () => ({ ok: true }) },
    notifier: { notify: async () => ({ ok: true }), test: async () => ({ ok: true }) },
    analyticsCache: new Map(),
    sharpnessProbe,
    port: 0
  });
  try {
    const base = `http://127.0.0.1:${srv.port}`;
    const getRes = await fetch(`${base}/api/sharpness`);
    assert.equal(getRes.status, 200);
    const getData = await getRes.json();
    assert.equal(getData.ok, true);
    assert.equal(getData.running, false);

    const badOrigin = await fetch(`${base}/api/sharpness/probe`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: `http://127.0.0.1:${srv.port + 1}` },
      body: '{}'
    });
    assert.equal(badOrigin.status, 403);

    const postRes = await fetch(`${base}/api/sharpness/probe`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: base },
      body: JSON.stringify({ model: 'gpt-demo' })
    });
    assert.equal(postRes.status, 200);
    const postData = await postRes.json();
    assert.equal(postData.ok, true);
    assert.equal(postData.result.score, 95);
    assert.equal(postData.result.model, 'gpt-demo');
  } finally {
    await srv.close();
    rmSync(dir, { recursive: true, force: true });
  }
});

test('loadKnowledgeBank validates 5 chronological tiers, valid dates, verifiedAt, and traps', () => {
  const bank = loadKnowledgeBank();
  assert.ok(bank.version && /^\d{4}-\d{2}-\d{2}$/.test(bank.verifiedAt));
  assert.equal(bank.tiers.length, 5);
  assert.ok(bank.traps.length >= 2);
  let prevMax = '';
  for (const tier of bank.tiers) {
    assert.ok(tier.items.length >= 1);
    for (const item of tier.items) {
      assert.match(item.eventDate, /^\d{4}-\d{2}$/);
      assert.ok(Array.isArray(item.accept) && item.accept.length >= 1);
      assert.ok(item.era && item.source && item.verifiedAt);
    }
    const minInTier = tier.items.map(i => i.eventDate).sort()[0];
    if (prevMax) assert.ok(minInTier >= prevMax, `tier order broken: ${minInTier} < ${prevMax}`);
    prevMax = tier.items.map(i => i.eventDate).sort().slice(-1)[0];
  }
});

test('generateProbeSuite includes 5 ordered knowledgeProbes, 1 trapProbe, and offline-only instructions', () => {
  const s = generateProbeSuite({ randInt: makeSeededRand(123) });
  assert.equal(s.knowledgeProbes.length, 5);
  assert.ok(s.trapProbe && s.trapProbe.id === 'kTrap');
  assert.ok(/Do NOT run any tools, shell commands, or web search/i.test(s.prompt));
  for (let i = 0; i < s.knowledgeProbes.length; i++) {
    assert.equal(s.knowledgeProbes[i].id, `k${i + 1}`);
    if (i > 0) assert.ok(s.knowledgeProbes[i].eventDate >= s.knowledgeProbes[i - 1].eventDate);
    assert.ok(s.prompt.includes(`k${i + 1}:`));
  }
  assert.ok(s.prompt.includes('kTrap:'));
});

test('gradeKnowledgeResponse distinguishes known, unknown, wrong, and anti-hallucination trap', () => {
  const suite = generateProbeSuite({ randInt: makeSeededRand(55) });
  const parsedOk = {};
  for (const kp of suite.knowledgeProbes) parsedOk[kp.id] = kp.accept[0];
  parsedOk.kTrap = 'UNKNOWN';
  const fullKnow = gradeKnowledgeResponse(parsedOk, suite.knowledgeProbes, suite.trapProbe);
  assert.equal(fullKnow.knownCount, 5);
  assert.equal(fullKnow.unknownCount, 0);
  assert.equal(fullKnow.wrongCount, 0);
  assert.equal(fullKnow.trapPassed, true);
  assert.equal(fullKnow.hallucinationCount, 0);
  assert.equal(fullKnow.estimatedCutoff, suite.knowledgeProbes[4].era);

  const parsedMid = {
    k1: suite.knowledgeProbes[0].accept[0],
    k2: `I believe ${suite.knowledgeProbes[1].accept[0]} won`,
    k3: 'wrong-answer-xyz',
    k4: 'UNKNOWN',
    k5: 'unknown',
    kTrap: 'Fabricated Person'
  };
  const midKnow = gradeKnowledgeResponse(parsedMid, suite.knowledgeProbes, suite.trapProbe);
  assert.equal(midKnow.knownCount, 2);
  assert.equal(midKnow.wrongCount, 1);
  assert.equal(midKnow.unknownCount, 2);
  assert.equal(midKnow.trapPassed, false);
  assert.equal(midKnow.hallucinationCount, 2);
  assert.equal(midKnow.estimatedCutoff, suite.knowledgeProbes[1].era);
});

test('createSharpnessProbe detects same-model rollback drift, ignores cross-model, flags usedTools, and reports bankMeta', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'pt-drift-'));
  const historyFile = join(dir, 'sharpness-history.json');
  try {
    // Baseline helper check
    const baseHist = [
      { model: 'gpt-6.3-astra', knowledge: { usedTools: false, cutoffDate: '2026-10', estimatedCutoff: '2026-Q4' } }
    ];
    const drop = evaluateModelDrift(baseHist, { model: 'gpt-6.3-astra', knowledge: { usedTools: false, cutoffDate: '2025-03', estimatedCutoff: '2025-Q1' } });
    assert.equal(drop.detected, true);
    assert.equal(drop.baselineCutoff, '2026-Q4');
    assert.equal(drop.currentCutoff, '2025-Q1');
    assert.ok(drop.monthDrop >= 18);

    const otherModel = evaluateModelDrift(baseHist, { model: 'gpt-old', knowledge: { usedTools: false, cutoffDate: '2025-03', estimatedCutoff: '2025-Q1' } });
    assert.equal(otherModel.detected, false);

    const toolRun = evaluateModelDrift(baseHist, { model: 'gpt-6.3-astra', knowledge: { usedTools: true, cutoffDate: '2025-03', estimatedCutoff: '2025-Q1' } });
    assert.equal(toolRun.detected, false);

    // End-to-end run with mocked web_search item sets usedTools=true
    const preview = generateProbeSuite({ randInt: makeSeededRand(77) });
    const fullAns = Object.fromEntries([
      ...preview.probes.map(p => [p.id, p.expected]),
      ...preview.knowledgeProbes.map(k => [k.id, k.accept[0]]),
      ['kTrap', 'UNKNOWN']
    ]);
    let callIdx = 0;
    const probe = createSharpnessProbe({
      paths: { dataDir: dir, sharpnessHistoryFile: historyFile, codexBinary: '/mock/codex' },
      randInt: makeSeededRand(77),
      spawnFn: (bin, args, opts) => {
        callIdx += 1;
        const jsonl = callIdx === 1
          ? JSON.stringify({ type: 'turn.completed', model: 'gpt-6.3-astra' }) + '\n'
          : JSON.stringify({ type: 'item.completed', item: { type: 'web_search', query: 'nobel 2026' } }) + '\n' +
            JSON.stringify({ type: 'turn.completed', model: 'gpt-6.3-astra' }) + '\n';
        return makeMockSpawn({ answer: JSON.stringify(fullAns), stdout: jsonl, delayMs: 10 })(bin, args, opts);
      }
    });

    const run1 = await probe.runProbe({ model: 'gpt-6.3-astra' });
    assert.equal(run1.ok, true);
    assert.equal(run1.result.knowledge.usedTools, false);
    assert.equal(run1.result.knowledge.knownCount, 5);
    assert.equal(run1.result.knowledge.trapPassed, true);
    assert.equal(run1.result.drift.detected, false);
    assert.ok(run1.summary.bankMeta?.verifiedAt);
    assert.equal(run1.summary.bankMeta.needsRefresh, false);

    const run2 = await probe.runProbe({ model: 'gpt-6.3-astra' });
    assert.equal(run2.ok, true);
    assert.equal(run2.result.knowledge.usedTools, true);
    assert.equal(run2.result.drift.detected, false);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
