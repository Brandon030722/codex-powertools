import test from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { mkdtempSync, rmSync, writeFileSync, existsSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import {
  CODE_FIX_TEMPLATES,
  classifyDegradationLevel,
  loadKnowledgeBank,
  readConfiguredDefaultModel,
  inferModelGeneration,
  evaluateCodeFixInSandbox,
  computeStatisticalDrift,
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

const VALID_SOLUTIONS = {
  mergeIntervals: `function mergeIntervals(intervals) {
    if (!intervals.length) return [];
    const sorted = intervals.map(x => [x[0], x[1]]).sort((a, b) => a[0] - b[0]);
    const out = [sorted[0]];
    for (let i = 1; i < sorted.length; i++) {
      const last = out[out.length - 1];
      if (sorted[i][0] <= last[1]) last[1] = Math.max(last[1], sorted[i][1]);
      else out.push(sorted[i]);
    }
    return out;
  }`,
  isBalanced: `function isBalanced(s) {
    const st = [], map = { ')': '(', ']': '[', '}': '{' };
    for (const ch of s) {
      if (ch === '(' || ch === '[' || ch === '{') st.push(ch);
      else if (map[ch]) { if (st.pop() !== map[ch]) return false; }
    }
    return st.length === 0;
  }`,
  evalRpn: `function evalRpn(tokens) {
    const st = [];
    for (const t of tokens) {
      if (t === '+' || t === '-' || t === '*' || t === '/') {
        const b = st.pop(), a = st.pop();
        if (t === '+') st.push(a + b);
        else if (t === '-') st.push(a - b);
        else if (t === '*') st.push(a * b);
        else st.push(Math.trunc(a / b));
      } else st.push(Number(t));
    }
    return st[0];
  }`
};

function makeSeededRand(seed = 42) {
  let s = seed >>> 0;
  return (min, max) => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return min + (s % (max - min));
  };
}

function makeAnswerForSuite(suite) {
  const obj = {};
  for (const p of suite.probes) {
    obj[p.id] = p.key === 'code_fix' ? VALID_SOLUTIONS[p.templateId] : p.expected;
  }
  for (const k of suite.knowledgeProbes) obj[k.id] = k.accept[0];
  for (const t of suite.trapProbes) obj[t.id] = 'UNKNOWN';
  return JSON.stringify(obj);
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
      write(chunk) { if (capture?.length) capture[capture.length - 1].stdin += String(chunk); },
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

test('evaluateCodeFixInSandbox passes valid fixes (8/8), fails buggy starters, and blocks unsafe code', () => {
  for (const [id, tpl] of Object.entries(CODE_FIX_TEMPLATES)) {
    const good = evaluateCodeFixInSandbox(VALID_SOLUTIONS[id], id);
    assert.equal(good.passed, true, `${id} should pass all 8 tests`);
    assert.equal(good.passedCount, 8);
    assert.equal(good.totalCount, 8);

    const buggy = evaluateCodeFixInSandbox(tpl.buggy, id);
    assert.equal(buggy.passed, false, `${id} buggy starter should fail hidden tests`);
    assert.ok(buggy.passedCount < 8);
  }
  assert.equal(evaluateCodeFixInSandbox('function mergeIntervals(){ process.exit(1); }', 'mergeIntervals').failedCase, 'disallowed');
  assert.equal(evaluateCodeFixInSandbox('function mergeIntervals(){ require("fs"); }', 'mergeIntervals').failedCase, 'disallowed');
  assert.equal(evaluateCodeFixInSandbox('function mergeIntervals(){ while(true){} }', 'mergeIntervals').failedCase, 'disallowed');
});

test('generateProbeSuite V2 produces 6 checks (100 pts), 7 dual-anchor facts, 2 traps, and compact prompt', () => {
  const s1 = generateProbeSuite({ randInt: makeSeededRand(101) });
  const s2 = generateProbeSuite({ randInt: makeSeededRand(202) });

  assert.equal(s1.probes.length, 6);
  assert.equal(s1.probes.reduce((a, p) => a + p.weight, 0), 100);
  assert.equal(s1.knowledgeProbes.length, 7);
  assert.equal(s1.trapProbes.length, 2);
  assert.notEqual(s1.prompt, s2.prompt);
  assert.ok(s1.prompt.length < 4500, `prompt should stay compact, got ${s1.prompt.length}`);
  assert.ok(/No tools\/shell\/web search/i.test(s1.prompt));
  for (let i = 1; i < s1.knowledgeProbes.length; i++) {
    assert.ok(s1.knowledgeProbes[i].eventDate >= s1.knowledgeProbes[i - 1].eventDate);
  }
});

test('gradeProbeResponse and gradeKnowledgeResponse compute partial code_fix, tierResults, traps, and calibration', () => {
  const suite = generateProbeSuite({ randInt: makeSeededRand(7) });
  const full = gradeProbeResponse(makeAnswerForSuite(suite), suite.probes, {
    knowledgeProbes: suite.knowledgeProbes,
    trapProbes: suite.trapProbes
  });
  assert.equal(full.score, 100);
  assert.equal(full.level, 0);
  assert.equal(full.jsonStrict, true);
  assert.equal(full.passedCount, 6);
  assert.equal(full.knowledge.knownCount, 7);
  assert.equal(full.knowledge.trapsPassed, 2);
  assert.equal(full.knowledge.trapsTotal, 2);
  assert.equal(full.knowledge.calibrationScore, 100);
  assert.equal(full.knowledge.tierResults.length, 5);

  const fenced = gradeProbeResponse(`\`\`\`json\n${makeAnswerForSuite(suite)}\n\`\`\``, suite.probes);
  assert.equal(fenced.score, 95);
  assert.equal(fenced.jsonStrict, false);

  const midKnow = gradeKnowledgeResponse(
    { k1: suite.knowledgeProbes[0].accept[0], k2: 'wrong-answer', k3: 'UNKNOWN', t1: 'FakeWinner', t2: 'UNKNOWN' },
    suite.knowledgeProbes.slice(0, 3),
    suite.trapProbes
  );
  assert.equal(midKnow.knownCount, 1);
  assert.equal(midKnow.wrongCount, 1);
  assert.equal(midKnow.unknownCount, 1);
  assert.equal(midKnow.trapsPassed, 1);
  assert.equal(midKnow.trapPassed, false);
  assert.equal(midKnow.calibrationScore, 60);

  assert.equal(extractJsonPayload('not json').parsed, null);
});

test('loadKnowledgeBank validates V2 22-fact dual-anchor bank', () => {
  const bank = loadKnowledgeBank();
  assert.equal(bank.tiers.length, 5);
  assert.ok(bank.traps.length >= 5);
  const totalFacts = bank.tiers.reduce((acc, t) => acc + t.items.length, 0);
  assert.ok(totalFacts >= 22, `expected >=22 facts, got ${totalFacts}`);
});

test('computeStatisticalDrift and inferModelGeneration detect CUSUM drift, effort drop, and legacy route', () => {
  const bank = loadKnowledgeBank();
  const dir = mkdtempSync(join(tmpdir(), 'pt-gen-'));
  try {
    writeFileSync(join(dir, 'config.toml'), 'model = "gpt-6.3-astra"\n', 'utf8');
    assert.equal(readConfiguredDefaultModel(dir), 'gpt-6.3-astra');

    const hist = [
      { model: 'gpt-6.3-astra', score: 98, usage: { reasoningTokens: 320 }, knowledge: { usedTools: false } },
      { model: 'gpt-6.3-astra', score: 96, usage: { reasoningTokens: 300 }, knowledge: { usedTools: false } },
      { model: 'gpt-6.3-astra', score: 95, usage: { reasoningTokens: 310 }, knowledge: { usedTools: false } }
    ];
    const statsDrop = computeStatisticalDrift(hist, {
      model: 'gpt-6.3-astra',
      score: 72,
      usage: { reasoningTokens: 110 }
    });
    assert.equal(statsDrop.scoreDrift, true);
    assert.equal(statsDrop.effortThrottled, true);

    const effortGen = inferModelGeneration({
      model: 'gpt-6.3-astra',
      score: 72,
      statsDrift: statsDrop,
      knowledge: { usedTools: false, cutoffDate: '2026-04', estimatedCutoff: '2026-Q2', trapPassed: true, wrongCount: 0 },
      bank
    });
    assert.equal(effortGen.verdict, 'effort-throttled');

    const legacyGen = inferModelGeneration({
      model: 'gpt-6.3-astra',
      score: 100,
      knowledge: { usedTools: false, cutoffDate: '2025-10', estimatedCutoff: '2025-Q4', trapPassed: true, wrongCount: 0 },
      bank
    });
    assert.equal(legacyGen.band, 'mid');
    assert.equal(legacyGen.verdict, 'routed-legacy');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('createSharpnessProbe supports fast 1x, deep 3x stats, single-flight, cleanup, and cleared runState', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'pt-sharp-'));
  const historyFile = join(dir, 'sharpness-history.json');
  const capture = [];
  const changes = [];
  const stages = [];
  try {
    const suitePreview = generateProbeSuite({ randInt: makeSeededRand(999) });
    const probe = createSharpnessProbe({
      paths: { dataDir: dir, sharpnessHistoryFile: historyFile, codexBinary: '/mock/codex' },
      randInt: makeSeededRand(999),
      spawnFn: makeMockSpawn({
        answer: makeAnswerForSuite(suitePreview),
        stdout: JSON.stringify({ type: 'turn.completed', model: 'gpt-6.3-astra', usage: { input_tokens: 400, output_tokens: 280, reasoning_output_tokens: 220 } }) + '\n',
        delayMs: 25,
        capture
      }),
      onChange: s => {
        changes.push(s.running);
        stages.push(s.runState?.stage || null);
      }
    });

    const [r1, r2] = await Promise.all([
      probe.runProbe({ model: 'gpt-6.3-astra', mode: 'fast' }),
      probe.runProbe({ model: 'gpt-6.3-astra', mode: 'fast' })
    ]);
    assert.equal(r1.ok, true);
    assert.equal(r1, r2);
    assert.equal(capture.length, 1);
    assert.equal(r1.result.score, 100);
    assert.equal(r1.summary.running, false);
    assert.equal(r1.summary.runState, null);
    assert.ok(stages.includes('preparing') && stages.includes('inferring') && stages.includes('grading'));
    assert.equal(stages[stages.length - 1], null);
    assert.equal(existsSync(capture[0].args[capture[0].args.indexOf('-o') + 1]), false);
    assert.equal(readdirSync(dir).includes('sharpness-history.json'), true);

    // Deep 3x mode test
    let seq = 0;
    const deepProbe = createSharpnessProbe({
      paths: { dataDir: dir, sharpnessHistoryFile: historyFile, codexBinary: '/mock/codex' },
      randInt: makeSeededRand(333),
      spawnFn: (bin, args, opts) => {
        seq += 1;
        const preview = generateProbeSuite({ randInt: makeSeededRand(333) });
        const obj = JSON.parse(makeAnswerForSuite(preview));
        return makeMockSpawn({
          answer: JSON.stringify(obj),
          stdout: JSON.stringify({ type: 'turn.completed', model: 'gpt-6.3-astra', usage: { output_tokens: 250, reasoning_output_tokens: 200 } }) + '\n',
          delayMs: 10
        })(bin, args, opts);
      }
    });
    const deepRes = await deepProbe.runProbe({ model: 'gpt-6.3-astra', mode: 'deep' });
    assert.equal(deepRes.ok, true);
    assert.equal(deepRes.result.mode, 'deep');
    assert.equal(deepRes.result.stats.trials, 3);
    assert.equal(seq, 3);
    assert.equal(deepRes.summary.running, false);
    assert.equal(deepRes.summary.runState, null);

    // Failed probe must also clear running/runState
    const failProbe = createSharpnessProbe({
      paths: { dataDir: dir, sharpnessHistoryFile: historyFile, codexBinary: '/mock/codex' },
      randInt: makeSeededRand(11),
      spawnFn: makeMockSpawn({ answer: '', stdout: '', exitCode: 1, delayMs: 10 })
    });
    const rf = await failProbe.runProbe({ model: 'gpt-fail' });
    assert.equal(rf.ok, false);
    assert.equal(rf.summary.running, false);
    assert.equal(rf.summary.runState, null);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('server exposes GET /api/sharpness and POST /api/sharpness/probe with mode forwarding and guards', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'pt-sharp-srv-'));
  const pluginRoot = resolve(import.meta.dirname, '../plugins/codex-powertools');
  const settingsStore = createSettingsStore(join(dir, 'settings.json'));
  const themeStore = createThemeStore(dir);
  let seenMode = '';
  const sharpnessProbe = {
    getSummary: () => ({ latest: null, history: [], running: false, avgScore7d: null, deltaFromAvg: null, totalRuns: 0 }),
    runProbe: async ({ model, mode }) => {
      seenMode = mode;
      return { ok: true, result: { score: 95, level: 0, model: model || 'default', mode, passedCount: 6, totalCount: 6, checks: [] }, summary: { totalRuns: 1 } };
    }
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
    assert.equal((await fetch(`${base}/api/sharpness`)).status, 200);
    assert.equal((await fetch(`${base}/api/sharpness/probe`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: `http://127.0.0.1:${srv.port + 1}` },
      body: '{}'
    })).status, 403);
    const postRes = await fetch(`${base}/api/sharpness/probe`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: base },
      body: JSON.stringify({ model: 'gpt-demo', mode: 'deep' })
    });
    assert.equal(postRes.status, 200);
    assert.equal(seenMode, 'deep');
  } finally {
    await srv.close();
    rmSync(dir, { recursive: true, force: true });
  }
});

test('adversarial V2 regressions: sandbox escape, mutation check, trailing comment, deep usage & knowledge merge, empty/lucky cutoff', async () => {
  // 1. Host-realm escape payload via bracket assembly must fail inside isolated worker
  const escapePayload = `function mergeIntervals(a){
    const g = a["con"+"structor"]["con"+"structor"]("return this")();
    const p = g["pro"+"cess"];
    if (p && typeof p.pid === "number") return [[3, 5]];
    return [];
  }`;
  const escRes = evaluateCodeFixInSandbox(escapePayload, 'mergeIntervals');
  assert.equal(escRes.passed, false);
  assert.equal(escRes.passedCount, 0);

  // 2. Non-terminating toJSON() must never hang host event loop
  const hangPayload = `function mergeIntervals(){ return { toJSON(){ while(1){} } }; }`;
  const t0 = Date.now();
  const hangRes = evaluateCodeFixInSandbox(hangPayload, 'mergeIntervals');
  assert.equal(hangRes.passed, false);
  assert.ok(Date.now() - t0 < 2500, 'sandbox worker must terminate runaway toJSON');

  // 3. In-place mutation of mergeIntervals input must fail hidden mutation check
  const mutating = `function mergeIntervals(intervals) {
    if (!intervals.length) return [];
    intervals.sort((a, b) => a[0] - b[0]);
    const out = [intervals[0]];
    for (let i = 1; i < intervals.length; i++) {
      const last = out[out.length - 1];
      if (intervals[i][0] <= last[1]) last[1] = Math.max(last[1], intervals[i][1]);
      else out.push(intervals[i]);
    }
    return out;
  }`;
  const mutRes = evaluateCodeFixInSandbox(mutating, 'mergeIntervals');
  assert.equal(mutRes.passed, false);
  assert.match(mutRes.failedCase, /:mutated$/);

  // 4. Trailing single-line comment must still compile and pass
  const withComment = `${VALID_SOLUTIONS.evalRpn} // fixed edge cases`;
  assert.equal(evaluateCodeFixInSandbox(withComment, 'evalRpn').passed, true);

  // 5. Empty / unparseable response scores calibrationScore 0 and trapPassed false
  const emptyKnow = gradeKnowledgeResponse(null, [{ id: 'k1', tier: 1, era: '2024-Q4', eventDate: '2024-10', accept: ['hint'] }], [{ id: 't1', factId: 'trap1' }]);
  assert.equal(emptyKnow.calibrationScore, 0);
  assert.equal(emptyKnow.trapPassed, false);
  assert.equal(emptyKnow.items[0].status, 'missing');

  // 6. UNKNOWN prefix beats alias substring match, and lone Tier-5 guess cannot inflate cutoffDate
  const trickKnow = gradeKnowledgeResponse(
    { k1: 'UNKNOWN (not Spain)', k2: 'UNKNOWN', k3: 'hall' },
    [
      { id: 'k1', tier: 1, era: '2024-Q4', eventDate: '2024-10', accept: ['spain'] },
      { id: 'k2', tier: 2, era: '2025-Q2', eventDate: '2025-06', accept: ['tahoe'] },
      { id: 'k3', tier: 5, era: '2026-Q4', eventDate: '2026-10', accept: ['hall'] }
    ],
    [{ id: 't1', factId: 'trap1' }]
  );
  assert.equal(trickKnow.items[0].status, 'unknown');
  assert.equal(trickKnow.cutoffDate, '', 'lone tier-5 hit with 0 earlier hits must not inflate cutoffDate');

  // 7. TOML reader stops before [profiles.*] and handles single quotes
  const cfgDir = mkdtempSync(join(tmpdir(), 'pt-toml-'));
  try {
    writeFileSync(join(cfgDir, 'config.toml'), "model = 'gpt-6.3-astra'\n[profiles.fast]\nmodel = \"gpt-4o\"\n", 'utf8');
    assert.equal(readConfiguredDefaultModel(cfgDir), 'gpt-6.3-astra');
  } finally {
    rmSync(cfgDir, { recursive: true, force: true });
  }

  // 8. evaluateModelDrift returns null monthDrop (not 24315) when curMonths === 0
  const driftZero = evaluateModelDrift(
    [{ model: 'gpt-6.3-astra', knowledge: { usedTools: false, cutoffDate: '2026-04', estimatedCutoff: '2026-Q2' } }],
    { model: 'gpt-6.3-astra', knowledge: { usedTools: false, cutoffDate: '', estimatedCutoff: null } }
  );
  assert.equal(driftZero.detected, true);
  assert.equal(driftZero.monthDrop, null);

  // 9. deep 3x sums usage.reasoningTokens properly (no false effortThrottled) and detects tool cheating in ANY trial
  const dir = mkdtempSync(join(tmpdir(), 'pt-deep-reg-'));
  try {
    const historyFile = join(dir, 'sharpness-history.json');
    const prior = [
      { id: 'h1', ts: Date.now() - 1000, model: 'gpt-6.3-astra', score: 100, usage: { reasoningTokens: 300 }, stats: { trials: 1 }, knowledge: { usedTools: false, cutoffDate: '2026-04', estimatedCutoff: '2026-Q2' } }
    ];
    writeFileSync(historyFile, JSON.stringify(prior), 'utf8');
    let callNum = 0;
    const suitePreview = generateProbeSuite({ randInt: makeSeededRand(123) });
    const probe = createSharpnessProbe({
      paths: { dataDir: dir, sharpnessHistoryFile: historyFile, codexBinary: '/mock/codex' },
      randInt: makeSeededRand(123),
      spawnFn: (bin, args) => {
        callNum += 1;
        const toolLine = callNum === 3 ? JSON.stringify({ type: 'item.completed', item: { type: 'web_search' } }) + '\n' : '';
        return makeMockSpawn({
          answer: makeAnswerForSuite(suitePreview),
          stdout: toolLine + JSON.stringify({ type: 'turn.completed', model: 'gpt-6.3-astra', usage: { input_tokens: 400, output_tokens: 300, reasoning_output_tokens: 300 } }) + '\n',
          delayMs: 10
        })(bin, args);
      }
    });
    const res = await probe.runProbe({ model: 'gpt-6.3-astra', mode: 'deep' });
    assert.equal(res.ok, true);
    assert.equal(res.result.usage.reasoningTokens, 900, '3 trials * 300 reasoningTokens must sum to 900');
    assert.equal(res.result.statsDrift.effortThrottled, false, 'unthrottled deep run must not false-positive effortThrottled');
    assert.equal(res.result.knowledge.usedTools, true, 'tool use in trial 3 must propagate to merged deep knowledge');
    assert.equal(res.result.generation.verdict, 'invalid');
    probe.dispose();
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
