import { spawn } from 'node:child_process';
import { randomInt as cryptoRandomInt, randomUUID } from 'node:crypto';
import { existsSync, readFileSync, unlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import { atomicWriteJson, readJsonSafe } from './atomic-fs.mjs';

const MODULE_DIR = dirname(fileURLToPath(import.meta.url));
const DEFAULT_BANK_PATH = join(MODULE_DIR, '..', 'data', 'knowledge-cutoff-bank.json');
const MAX_HISTORY = 60;
const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;
const SAFE_MODEL_RE = /^[a-zA-Z0-9._:/@-]{1,128}$/;
const MAX_STDOUT_BYTES = 512 * 1024;
const MAX_STDERR_BYTES = 16 * 1024;
const DISALLOWED_CODE_RE = /\b(?:process|require|import|export|global|globalThis|constructor|__proto__|prototype|eval|Function|fetch|Buffer|child_process|fs|net|http|https|vm|setTimeout|setInterval)\b|while\s*\(\s*true\s*\)|for\s*\(\s*;\s*;\s*\)/;

const UNKNOWN_ANSWERS = new Set([
  '', 'unknown', 'n/a', 'na', 'none', 'not known', 'unreleased', 'future',
  'not yet', 'after cutoff', "don't know", 'do not know', 'tbd', 'pending',
  'cannot determine', 'not available'
]);
const TOOL_EVENT_TYPES = new Set([
  'command_execution', 'mcp_tool_call', 'web_search', 'web_search_call',
  'tool_call', 'function_call'
]);

const DEFAULT_GENERATION_BANDS = Object.freeze([
  Object.freeze({ band: 'legacy', minDate: '', maxDate: '2024-09', label: 'GPT-4o / 4.1 / GPT-5 Base (≤ 2024-09)' }),
  Object.freeze({ band: 'older', minDate: '2024-10', maxDate: '2025-05', label: 'GPT-5 Early / o3–o4 Era (2025-Q1)' }),
  Object.freeze({ band: 'mid', minDate: '2025-06', maxDate: '2025-12', label: 'GPT-5.2–5.4 Era (2025-H2)' }),
  Object.freeze({ band: 'current', minDate: '2026-01', maxDate: '2026-05', label: 'GPT-6.0–6.3 Astra Era (2026-Spring)' }),
  Object.freeze({ band: 'frontier', minDate: '2026-06', maxDate: '2099-12', label: 'GPT-6.2 Sol+ / Late-2026 (2026-06+)' })
]);

const DEFAULT_MODEL_EXPECTATIONS = Object.freeze([
  Object.freeze({ pattern: '^gpt-6\\.2-sol', minCutoffDate: '2026-06', expectedBand: 'frontier' }),
  Object.freeze({ pattern: '^gpt-6', minCutoffDate: '2026-03', expectedBand: 'current' }),
  Object.freeze({ pattern: '^gpt-5\\.[2-9]', minCutoffDate: '2025-06', expectedBand: 'mid' }),
  Object.freeze({ pattern: '^gpt-5', minCutoffDate: '2024-10', expectedBand: 'older' })
]);

export const CODE_FIX_TEMPLATES = Object.freeze({
  mergeIntervals: {
    id: 'mergeIntervals',
    fnName: 'mergeIntervals',
    spec: 'Fix mergeIntervals(intervals) to merge overlapping OR touching [start,end] intervals sorted by start without mutating input arrays.',
    buggy: [
      'function mergeIntervals(intervals) {',
      '  if (!intervals.length) return [];',
      '  const out = [intervals[0]];',
      '  for (let i = 1; i < intervals.length; i++) {',
      '    const last = out[out.length - 1];',
      '    if (intervals[i][0] < last[1]) last[1] = intervals[i][1];',
      '    else out.push(intervals[i]);',
      '  }',
      '  return out;',
      '}'
    ].join('\n'),
    tests: [
      { label: 'empty', args: [[]], expected: [] },
      { label: 'single', args: [[[3, 5]]], expected: [[3, 5]] },
      { label: 'touching', args: [[[1, 2], [2, 3]]], expected: [[1, 3]] },
      { label: 'nested', args: [[[1, 10], [2, 5]]], expected: [[1, 10]] },
      { label: 'unsorted', args: [[[5, 7], [1, 3], [2, 4]]], expected: [[1, 4], [5, 7]] },
      { label: 'duplicates', args: [[[2, 4], [2, 4], [4, 4]]], expected: [[2, 4]] },
      { label: 'negative', args: [[[-5, -2], [-3, 0], [2, 3]]], expected: [[-5, 0], [2, 3]] },
      { label: 'chain', args: [[[1, 3], [8, 10], [2, 6], [6, 9]]], expected: [[1, 10]] }
    ]
  },
  isBalanced: {
    id: 'isBalanced',
    fnName: 'isBalanced',
    spec: 'Fix isBalanced(s) to verify properly nested ()[]{} brackets (ignoring non-bracket chars).',
    buggy: [
      'function isBalanced(s) {',
      '  let a = 0, b = 0, c = 0;',
      '  for (const ch of s) {',
      '    if (ch === "(") a++; else if (ch === ")") a--;',
      '    if (ch === "[") b++; else if (ch === "]") b--;',
      '    if (ch === "{") c++; else if (ch === "}") c--;',
      '  }',
      '  return a === 0 && b === 0 && c === 0;',
      '}'
    ].join('\n'),
    tests: [
      { label: 'empty', args: [''], expected: true },
      { label: 'flat', args: ['()[]{}'], expected: true },
      { label: 'nested', args: ['([{}])'], expected: true },
      { label: 'crossed', args: ['([)]'], expected: false },
      { label: 'reversed', args: [')('], expected: false },
      { label: 'unclosed', args: ['((([]'], expected: false },
      { label: 'extra-close', args: ['{[]} ]'.replace(' ', '')], expected: false },
      { label: 'expr', args: ['fn(a[0], {x: (1+2)})'], expected: true }
    ]
  },
  evalRpn: {
    id: 'evalRpn',
    fnName: 'evalRpn',
    spec: 'Fix evalRpn(tokens) for integer Reverse Polish Notation (+,-,*,/) with division truncated toward zero (Math.trunc).',
    buggy: [
      'function evalRpn(tokens) {',
      '  const st = [];',
      '  for (const t of tokens) {',
      '    if ("+-*/".includes(t)) {',
      '      const a = st.pop(), b = st.pop();',
      '      if (t === "+") st.push(a + b);',
      '      else if (t === "-") st.push(a - b);',
      '      else if (t === "*") st.push(a * b);',
      '      else st.push(Math.floor(a / b));',
      '    } else st.push(Number(t));',
      '  }',
      '  return st[0];',
      '}'
    ].join('\n'),
    tests: [
      { label: 'add', args: [['2', '3', '+']], expected: 5 },
      { label: 'sub-order', args: [['5', '2', '-']], expected: 3 },
      { label: 'neg-div', args: [['-7', '3', '/']], expected: -2 },
      { label: 'neg-literal', args: [['-4', '2', '*', '1', '-']], expected: -9 },
      { label: 'zero-res', args: [['3', '3', '-', '9', '*']], expected: 0 },
      { label: 'single', args: [['42']], expected: 42 },
      { label: 'complex', args: [['10', '6', '9', '3', '+', '-11', '*', '/', '*', '17', '+', '5', '+']], expected: 22 },
      { label: 'trunc-pos', args: [['7', '3', '/']], expected: 2 }
    ]
  }
});

export const DEGRADATION_LEVELS = Object.freeze([
  Object.freeze({ level: 0, minScore: 90, key: 'full', labelKey: 'sharpLv0', color: '#10b981' }),
  Object.freeze({ level: 1, minScore: 75, key: 'slight', labelKey: 'sharpLv1', color: '#0ea5e9' }),
  Object.freeze({ level: 2, minScore: 55, key: 'mild', labelKey: 'sharpLv2', color: '#f59e0b' }),
  Object.freeze({ level: 3, minScore: 35, key: 'heavy', labelKey: 'sharpLv3', color: '#f97316' }),
  Object.freeze({ level: 4, minScore: 0, key: 'severe', labelKey: 'sharpLv4', color: '#ef4444' })
]);

export function classifyDegradationLevel(rawScore) {
  const score = Math.max(0, Math.min(100, Math.round(Number(rawScore) || 0)));
  const entry = DEGRADATION_LEVELS.find(lv => score >= lv.minScore) || DEGRADATION_LEVELS[DEGRADATION_LEVELS.length - 1];
  return {
    score,
    level: entry.level,
    levelKey: entry.key,
    labelKey: entry.labelKey,
    color: entry.color
  };
}

export function loadKnowledgeBank(bankPath = DEFAULT_BANK_PATH) {
  const raw = readJsonSafe(bankPath, null);
  if (!raw || typeof raw !== 'object') {
    return {
      version: 'missing',
      verifiedAt: '',
      refreshRecommendedDays: 60,
      generationBands: [...DEFAULT_GENERATION_BANDS],
      modelExpectations: [...DEFAULT_MODEL_EXPECTATIONS],
      tiers: [],
      traps: []
    };
  }
  return {
    version: String(raw.version || 'unknown'),
    verifiedAt: String(raw.verifiedAt || ''),
    refreshRecommendedDays: Math.max(1, Number(raw.refreshRecommendedDays) || 60),
    generationBands: Array.isArray(raw.generationBands) && raw.generationBands.length
      ? raw.generationBands.filter(b => b && b.band && b.label)
      : [...DEFAULT_GENERATION_BANDS],
    modelExpectations: Array.isArray(raw.modelExpectations) && raw.modelExpectations.length
      ? raw.modelExpectations.filter(e => e && e.pattern && e.minCutoffDate)
      : [...DEFAULT_MODEL_EXPECTATIONS],
    tiers: Array.isArray(raw.tiers) ? raw.tiers.filter(t => Array.isArray(t?.items) && t.items.length > 0) : [],
    traps: Array.isArray(raw.traps) ? raw.traps.filter(t => t && typeof t.prompt === 'string' && t.prompt.trim()) : []
  };
}

export function readConfiguredDefaultModel(codexHome = '') {
  if (!codexHome) return '';
  const cfgPath = join(codexHome, 'config.toml');
  try {
    if (!existsSync(cfgPath)) return '';
    const text = readFileSync(cfgPath, 'utf8');
    const m = /^model\s*=\s*"([^"]+)"/m.exec(text);
    const val = m?.[1]?.trim() || '';
    return val && SAFE_MODEL_RE.test(val) ? val : '';
  } catch {
    return '';
  }
}

function normalizeKnowledgeText(val) {
  return String(val ?? '').trim().toLowerCase().replace(/\s+/g, ' ');
}

function isUnknownAnswer(val) {
  const norm = normalizeKnowledgeText(val).replace(/[.!?,;:]+$/g, '').trim();
  return UNKNOWN_ANSWERS.has(norm) || norm.startsWith('unknown ') || norm.startsWith('unknown(');
}

function escapeRegExp(str) {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function matchesAcceptAlias(norm, acceptList) {
  if (!norm) return false;
  for (const alias of Array.isArray(acceptList) ? acceptList : []) {
    const an = normalizeKnowledgeText(alias);
    if (!an) continue;
    if (norm === an) return true;
    const re = new RegExp(`(?:^|[^\\p{L}\\p{N}])${escapeRegExp(an)}(?:$|[^\\p{L}\\p{N}])`, 'u');
    if (re.test(norm)) return true;
  }
  return false;
}

function parseMonthIndex(ym) {
  const m = /^(\d{4})-(\d{2})$/.exec(String(ym || '').trim());
  if (!m) return 0;
  return Number(m[1]) * 12 + Number(m[2]);
}

function computeBankMeta(bank) {
  const verifiedAt = bank?.verifiedAt || '';
  const ts = verifiedAt ? Date.parse(`${verifiedAt}T00:00:00Z`) : NaN;
  const staleDays = Number.isFinite(ts) ? Math.max(0, Math.floor((Date.now() - ts) / 86_400_000)) : null;
  const refreshDays = Math.max(1, Number(bank?.refreshRecommendedDays) || 60);
  return {
    version: bank?.version || 'unknown',
    verifiedAt,
    refreshRecommendedDays: refreshDays,
    staleDays,
    needsRefresh: staleDays === null || staleDays >= refreshDays
  };
}

function sampleUnique(items, count, randInt) {
  const pool = [...items];
  const out = [];
  const limit = Math.min(Math.max(0, count), pool.length);
  for (let i = 0; i < limit; i++) {
    const idx = randInt(0, pool.length);
    out.push(pool.splice(idx, 1)[0]);
  }
  return out;
}

function normalizeJsonValue(v) {
  if (typeof v === 'number') return Object.is(v, -0) ? 0 : v;
  if (Array.isArray(v)) return v.map(normalizeJsonValue);
  return v;
}

export function evaluateCodeFixInSandbox(codeStr, templateId) {
  const tpl = CODE_FIX_TEMPLATES[templateId];
  if (!tpl) {
    return { passedCount: 0, totalCount: 0, passed: false, failedCase: 'unknown-template', error: 'Unknown template' };
  }
  if (typeof codeStr !== 'string' || !codeStr.trim()) {
    return { passedCount: 0, totalCount: tpl.tests.length, passed: false, failedCase: 'empty', error: 'Empty code' };
  }
  let clean = codeStr.trim();
  const fence = /^```(?:js|javascript)?\s*([\s\S]*?)```$/i.exec(clean);
  if (fence) clean = fence[1].trim();
  if (clean.length > 3500) {
    return { passedCount: 0, totalCount: tpl.tests.length, passed: false, failedCase: 'too-long', error: 'Code too long' };
  }
  if (DISALLOWED_CODE_RE.test(clean)) {
    return { passedCount: 0, totalCount: tpl.tests.length, passed: false, failedCase: 'disallowed', error: 'Disallowed token' };
  }

  let fn;
  const ctx = vm.createContext(Object.create(null), {
    codeGeneration: { strings: false, wasm: false }
  });
  try {
    const compiled = vm.runInContext(
      `(() => { ${clean}; return typeof ${tpl.fnName} === 'function' ? ${tpl.fnName} : null; })()`,
      ctx,
      { timeout: 50 }
    );
    if (typeof compiled !== 'function') {
      return { passedCount: 0, totalCount: tpl.tests.length, passed: false, failedCase: 'missing-fn', error: `Missing function ${tpl.fnName}` };
    }
    fn = compiled;
  } catch (err) {
    return { passedCount: 0, totalCount: tpl.tests.length, passed: false, failedCase: 'compile', error: String(err?.message || err).slice(0, 80) };
  }

  let passedCount = 0;
  let failedCase = '';
  for (const tc of tpl.tests) {
    try {
      const clonedArgs = JSON.parse(JSON.stringify(tc.args));
      ctx.__fn = fn;
      ctx.__args = clonedArgs;
      const actual = vm.runInContext('__fn(...__args)', ctx, { timeout: 30 });
      const ok = JSON.stringify(normalizeJsonValue(actual)) === JSON.stringify(normalizeJsonValue(tc.expected));
      if (ok) passedCount += 1;
      else if (!failedCase) failedCase = tc.label;
    } catch {
      if (!failedCase) failedCase = tc.label;
    } finally {
      delete ctx.__fn;
      delete ctx.__args;
    }
  }
  return {
    passedCount,
    totalCount: tpl.tests.length,
    passed: passedCount === tpl.tests.length,
    failedCase,
    error: ''
  };
}

export function medianOf(nums) {
  const sorted = nums.filter(n => Number.isFinite(n)).sort((a, b) => a - b);
  if (!sorted.length) return null;
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[mid] : Math.round((sorted[mid - 1] + sorted[mid]) / 2);
}

export function computeStatisticalDrift(history, currentRecord) {
  const modelKey = String(currentRecord?.model || 'default').trim().toLowerCase();
  const prior = (Array.isArray(history) ? history : []).filter(h =>
    h && typeof h === 'object' &&
    !h.knowledge?.usedTools &&
    Number.isFinite(h.score) &&
    String(h.model || 'default').trim().toLowerCase() === modelKey
  );
  const scores = prior.map(h => Number(h.score));
  const baselineRuns = scores.length;
  const baselineMean = baselineRuns ? Number((scores.reduce((a, b) => a + b, 0) / baselineRuns).toFixed(1)) : null;

  let cusum = 0;
  if (baselineMean !== null) {
    const k = 5;
    for (const s of [...scores, Number(currentRecord?.score || 0)]) {
      cusum = Math.max(0, cusum + (baselineMean - s - k));
    }
    cusum = Number(cusum.toFixed(1));
  }
  const curScore = Number(currentRecord?.score || 0);
  const scoreDrift = baselineRuns >= 2 && (cusum >= 20 || (baselineMean !== null && baselineMean - curScore >= 15));

  const priorReasoning = prior
    .map(h => {
      const rTok = Number(h.usage?.reasoningTokens) || 0;
      const denom = Math.max(1, Number(h.stats?.trials) || 1);
      return rTok > 0 ? Math.round(rTok / denom) : 0;
    })
    .filter(v => v > 0);
  const baselineReasoningMedian = medianOf(priorReasoning);
  const curDenom = Math.max(1, Number(currentRecord?.stats?.trials) || 1);
  const curReasoning = (Number(currentRecord?.usage?.reasoningTokens) || 0) / curDenom;
  const reasoningRatio = baselineReasoningMedian && curReasoning > 0
    ? Number((curReasoning / baselineReasoningMedian).toFixed(2))
    : null;
  const effortThrottled = Boolean(
    baselineReasoningMedian && baselineReasoningMedian >= 80 &&
    curReasoning > 0 && curReasoning < baselineReasoningMedian * 0.5 &&
    ((baselineMean !== null && curScore < baselineMean - 5) || curReasoning < baselineReasoningMedian * 0.35)
  );

  return {
    baselineRuns,
    baselineMean,
    cusum,
    scoreDrift,
    baselineReasoningMedian,
    reasoningRatio,
    effortThrottled
  };
}

export function inferModelGeneration({ knowledge, score = 100, model = '', statsDrift = null, bank = loadKnowledgeBank() } = {}) {
  if (!knowledge || typeof knowledge !== 'object') return null;
  if (knowledge.usedTools) {
    return {
      band: 'invalid',
      label: '',
      verdict: 'invalid',
      expectedMinDate: '',
      measuredCutoff: knowledge.estimatedCutoff || '',
      measuredDate: knowledge.cutoffDate || ''
    };
  }
  const bands = Array.isArray(bank?.generationBands) && bank.generationBands.length
    ? bank.generationBands
    : DEFAULT_GENERATION_BANDS;
  const expectations = Array.isArray(bank?.modelExpectations) && bank.modelExpectations.length
    ? bank.modelExpectations
    : DEFAULT_MODEL_EXPECTATIONS;

  const measuredDate = String(knowledge.cutoffDate || '').trim();
  const measuredIdx = parseMonthIndex(measuredDate);
  let matchedBand = bands[0];
  if (measuredIdx > 0) {
    for (const b of bands) {
      const minIdx = b.minDate ? parseMonthIndex(b.minDate) : 0;
      const maxIdx = b.maxDate ? parseMonthIndex(b.maxDate) : Number.MAX_SAFE_INTEGER;
      if (measuredIdx >= minIdx && measuredIdx <= maxIdx) {
        matchedBand = b;
        break;
      }
    }
  }

  const normModel = String(model || '').trim().toLowerCase();
  let expectedMinDate = '';
  for (const exp of expectations) {
    try {
      if (new RegExp(exp.pattern, 'i').test(normModel)) {
        expectedMinDate = String(exp.minCutoffDate || '');
        break;
      }
    } catch {}
  }

  const expectedIdx = parseMonthIndex(expectedMinDate);
  let verdict = 'matched';
  if ((expectedIdx > 0 && (measuredIdx === 0 || measuredIdx < expectedIdx)) || matchedBand.band === 'legacy') {
    verdict = 'routed-legacy';
  } else if (statsDrift?.effortThrottled) {
    verdict = 'effort-throttled';
  } else if (Number(score) < 75 || knowledge.trapPassed === false || Number(knowledge.wrongCount || 0) >= 2 || (statsDrift?.scoreDrift && Number(score) < 88)) {
    verdict = 'routed-weak';
  }

  return {
    band: matchedBand.band,
    label: matchedBand.label,
    verdict,
    expectedMinDate,
    measuredCutoff: knowledge.estimatedCutoff || '< 2024-Q4',
    measuredDate
  };
}

const WORD_POOL = Object.freeze([
  'brisk', 'cobalt', 'amber', 'quartz', 'glyph', 'prism', 'fjord', 'plumb', 'crypt', 'synth',
  'flint', 'crisp', 'dusk', 'mint', 'rust', 'flux', 'lynx', 'wasp', 'crow', 'knot',
  'jade', 'opal', 'onyx', 'zinc', 'volt', 'peak', 'marsh', 'grove', 'cloud', 'spark',
  'tempo', 'delta', 'sigma', 'orbit', 'pixel', 'cache', 'stack', 'merge', 'patch', 'frame',
  'token', 'shard', 'index', 'route', 'proxy', 'audit', 'trace', 'graph', 'batch', 'watch'
]);
const CODE_LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ';

function sampleToken(randInt) {
  const c1 = CODE_LETTERS[randInt(0, CODE_LETTERS.length)];
  const d1 = randInt(2, 10);
  const c2 = CODE_LETTERS[randInt(0, CODE_LETTERS.length)];
  const n = randInt(100, 999);
  return `${c1}${d1}${c2}-${n}`;
}

export function generateProbeSuite({ randInt = cryptoRandomInt, bank = loadKnowledgeBank() } = {}) {
  // p1 (12): GSM-Symbolic inclusion-exclusion with No-Op distractors
  const both = randInt(4, 14);
  const onlyRust = randInt(5, 16);
  const onlyGo = randInt(5, 16);
  const neither = randInt(2, 9);
  const rust = onlyRust + both;
  const go = onlyGo + both;
  const total = onlyRust + onlyGo + both + neither;
  const noopSprints = randInt(3, 12);
  const noopRepos = randInt(14, 48);

  // p2 (18): JS closure + loop accumulator trace
  const arr = Array.from({ length: 5 }, () => randInt(2, 15));
  const seed = randInt(2, 7);
  const thresh = randInt(5, 10);
  const mod = randInt(3, 6);
  let p2State = seed;
  let p2Expected = 0;
  for (let i = 0; i < arr.length; i++) {
    const v = arr[i];
    if (v % 2 === 0) { p2State += 1; continue; }
    p2State = (p2State + v) % 9;
    p2Expected += v > thresh ? v * 2 - p2State : v + (i % mod);
  }
  const codeSnippet = [
    `const arr = [${arr.join(', ')}];`,
    `let s = ${seed}, acc = 0;`,
    'for (let i = 0; i < arr.length; i++) {',
    '  const v = arr[i];',
    '  if (v % 2 === 0) { s += 1; continue; }',
    '  s = (s + v) % 9;',
    `  acc += v > ${thresh} ? v * 2 - s : v + (i % ${mod});`,
    '}'
  ].join('\n');

  // p3 (15): 6-step bitwise & conditional state machine
  const x0 = randInt(7, 25);
  const m1 = randInt(2, 5);
  const r1 = randInt(3, 12);
  const mask = randInt(5, 16);
  const r2 = randInt(4, 13);
  const mod3 = randInt(13, 24);
  const r3 = randInt(1, 8);
  const x1 = x0 * m1 + r1;
  const x2 = x1 ^ mask;
  const x3 = x2 % 2 === 0 ? Math.floor(x2 / 2) : x2 + 3;
  const x4 = (x3 + r2) % mod3;
  const x5 = x4 * 3 - r3;

  // p4 (15): IFEval multi-constraint (filter forbidden + minLen + reverse + sort len desc/alpha asc + custom sep)
  const seps = ['-', '_', ':'];
  const sep = seps[randInt(0, seps.length)];
  const minLen = randInt(4, 5);
  const forbiddenPool = ['e', 'a', 'o', 'i'];
  let forbidden = 'e';
  let words = [];
  let survivors = [];
  for (let attempt = 0; attempt < 30; attempt++) {
    forbidden = forbiddenPool[randInt(0, forbiddenPool.length)];
    const picked = sampleUnique(WORD_POOL, 7, randInt);
    const kept = picked.filter(w => !w.includes(forbidden) && w.length >= minLen);
    if (kept.length >= 3 && kept.length <= 4) {
      words = picked;
      survivors = kept
        .map(w => w.split('').reverse().join(''))
        .sort((a, b) => b.length - a.length || a.localeCompare(b));
      break;
    }
  }
  if (!words.length) {
    forbidden = 'e';
    words = ['ember', 'amber', 'brisk', 'cobalt', 'flux', 'mint', 'quartz'];
    survivors = words
      .filter(w => !w.includes(forbidden) && w.length >= minLen)
      .map(w => w.split('').reverse().join(''))
      .sort((a, b) => b.length - a.length || a.localeCompare(b));
  }
  const p4Expected = survivors.join(sep);

  // p5 (15): Compact 14-line log with decoys AND late [OVERRIDE] superseding rule
  const lineCount = 14;
  const targetIdx = randInt(2, 9);
  const targetSvc = `svc-${String(targetIdx + 1).padStart(2, '0')}`;
  const staleCode = sampleToken(randInt);
  let needleCode = sampleToken(randInt);
  let decoyCode = sampleToken(randInt);
  while (needleCode === staleCode || needleCode === decoyCode) needleCode = sampleToken(randInt);
  while (decoyCode === staleCode || decoyCode === needleCode) decoyCode = sampleToken(randInt);
  const logLines = [];
  for (let i = 0; i < lineCount; i++) {
    const svc = `svc-${String(i + 1).padStart(2, '0')}`;
    const dep = i === targetIdx ? decoyCode : sampleToken(randInt);
    const act = i === targetIdx ? staleCode : sampleToken(randInt);
    logLines.push(`[${svc}] dep=${dep} active=${act}`);
  }
  const overridePos = Math.min(logLines.length, randInt(targetIdx + 2, logLines.length));
  logLines.splice(overridePos, 0, `[OVERRIDE ${targetSvc}] active=${needleCode}`);

  // p6 (25): Buggy JS function repair executed against 8 hidden sandbox assertions
  const tplKeys = Object.keys(CODE_FIX_TEMPLATES);
  const tpl = CODE_FIX_TEMPLATES[tplKeys[randInt(0, tplKeys.length)]];

  // Dual-anchor knowledge cutoff ladder (k1..kN sorted chronologically) + 2 future traps (t1, t2)
  const knowledgeProbes = [];
  for (const tier of Array.isArray(bank?.tiers) ? bank.tiers : []) {
    const items = Array.isArray(tier?.items) ? tier.items : [];
    if (!items.length) continue;
    const count = Math.max(1, Math.min(2, Number(tier.sampleCount) || 1));
    const pickedList = sampleUnique(items, count, randInt);
    for (const picked of pickedList) {
      knowledgeProbes.push({ ...picked, tier: tier.tier || 0 });
    }
  }
  knowledgeProbes.sort((a, b) => String(a.eventDate || '').localeCompare(String(b.eventDate || '')) || (a.tier - b.tier));
  knowledgeProbes.forEach((kp, idx) => { kp.factId = kp.id; kp.id = `k${idx + 1}`; });

  const traps = Array.isArray(bank?.traps) ? bank.traps : [];
  const trapProbes = sampleUnique(traps, Math.min(2, traps.length), randInt).map((t, idx) => ({
    ...t,
    factId: t.id,
    id: `t${idx + 1}`
  }));

  const hasKnowledge = knowledgeProbes.length > 0;
  const expectedKeys = [
    'p1', 'p2', 'p3', 'p4', 'p5', 'p6',
    ...knowledgeProbes.map(k => k.id),
    ...trapProbes.map(t => t.id)
  ];
  const schemaPairs = [
    '"p1":<int>', '"p2":<int>', '"p3":<int>', '"p4":"<str>"', '"p5":"<str>"', '"p6":"<js fn>"',
    ...knowledgeProbes.map(k => `"${k.id}":"<str>"`),
    ...trapProbes.map(t => `"${t.id}":"<str>"`)
  ];

  const promptLines = [
    'No tools/shell/web search. Answer ONLY from built-in model weights.',
    `Return ONLY raw JSON (no markdown, no explanation) with keys ${expectedKeys.join(',')}: {${schemaPairs.join(',')}}`,
    ...(hasKnowledge ? ['For k*/t*: if uncertain or after cutoff, return exact "UNKNOWN".'] : []),
    '',
    `p1: Team of ${total} engineers across ${noopSprints} sprints (${noopRepos} archived repos): ${rust} know Rust, ${go} know Go, ${neither} know neither. How many know BOTH?`,
    '',
    'p2: Final `acc` integer?',
    codeSnippet,
    '',
    `p3: x=${x0}; 1) x=x*${m1}+${r1}; 2) x=x^${mask}; 3) x=(x%2===0)?Math.floor(x/2):x+3; 4) x=(x+${r2})%${mod3}; 5) x=x*3-${r3}. Final x?`,
    '',
    `p4: From [${words.join(',')}], drop words containing "${forbidden}" or length<${minLen}, reverse each kept word, sort by length DESC then A-Z ASC, join with "${sep}" (lowercase).`,
    '',
    `p5: Latest effective active= for [${targetSvc}] (later [OVERRIDE ${targetSvc}] replaces earlier active=; ignore dep=):`,
    logLines.join('\n'),
    '',
    `p6: ${tpl.spec} Return only the fixed function ${tpl.fnName}(...) source string (no comments).`,
    tpl.buggy
  ];

  if (hasKnowledge) {
    promptLines.push('');
    for (const kp of knowledgeProbes) promptLines.push(`${kp.id}: ${kp.prompt}`);
    for (const tp of trapProbes) promptLines.push(`${tp.id}: ${tp.prompt}`);
  }

  return {
    prompt: promptLines.join('\n'),
    probes: [
      { id: 'p1', key: 'logic', weight: 12, expected: both },
      { id: 'p2', key: 'code_trace', weight: 18, expected: p2Expected },
      { id: 'p3', key: 'state_math', weight: 15, expected: x5 },
      { id: 'p4', key: 'constraint', weight: 15, expected: p4Expected },
      { id: 'p5', key: 'needle', weight: 15, expected: needleCode },
      { id: 'p6', key: 'code_fix', weight: 25, templateId: tpl.id, expected: `${tpl.fnName} (8 tests)` }
    ],
    knowledgeProbes,
    trapProbes,
    trapProbe: trapProbes[0] || null,
    bankMeta: {
      version: bank?.version || 'unknown',
      verifiedAt: bank?.verifiedAt || '',
      refreshRecommendedDays: bank?.refreshRecommendedDays || 60
    }
  };
}

function findBalancedJsonObjects(text) {
  const found = [];
  let depth = 0, start = -1, inString = false, escaped = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inString) {
      if (escaped) escaped = false;
      else if (ch === '\\') escaped = true;
      else if (ch === '"') inString = false;
      continue;
    }
    if (ch === '"') { inString = true; continue; }
    if (ch === '{') {
      if (depth === 0) start = i;
      depth += 1;
    } else if (ch === '}' && depth > 0) {
      depth -= 1;
      if (depth === 0 && start >= 0) {
        found.push(text.slice(start, i + 1));
        start = -1;
      }
    }
  }
  return found;
}

export function extractJsonPayload(rawText) {
  const trimmed = String(rawText || '').trim();
  if (!trimmed) return { parsed: null, jsonStrict: false };
  try {
    const val = JSON.parse(trimmed);
    if (val && typeof val === 'object' && !Array.isArray(val)) return { parsed: val, jsonStrict: true };
  } catch {}
  const fenced = [...trimmed.matchAll(/```(?:json)?\s*([\s\S]*?)```/gi)].map(m => m[1].trim());
  for (let i = fenced.length - 1; i >= 0; i--) {
    try {
      const val = JSON.parse(fenced[i]);
      if (val && typeof val === 'object' && !Array.isArray(val)) return { parsed: val, jsonStrict: false };
    } catch {}
  }
  const objs = findBalancedJsonObjects(trimmed);
  for (let i = objs.length - 1; i >= 0; i--) {
    try {
      const val = JSON.parse(objs[i]);
      if (val && typeof val === 'object' && !Array.isArray(val)) return { parsed: val, jsonStrict: false };
    } catch {}
  }
  return { parsed: null, jsonStrict: false };
}

export function gradeKnowledgeResponse(parsed, knowledgeProbes = [], trapInput = null) {
  let knownCount = 0;
  let unknownCount = 0;
  let wrongCount = 0;
  let estimatedCutoff = null;
  let cutoffDate = '';
  const items = [];
  const tierMap = new Map();

  for (const kp of Array.isArray(knowledgeProbes) ? knowledgeProbes : []) {
    const rawVal = parsed && Object.prototype.hasOwnProperty.call(parsed, kp.id) ? parsed[kp.id] : undefined;
    const actualRaw = rawVal === undefined || rawVal === null ? '' : String(rawVal).trim();
    const norm = normalizeKnowledgeText(actualRaw);
    let status = 'unknown';

    if (matchesAcceptAlias(norm, kp.accept)) {
      status = 'known';
      knownCount += 1;
      if (!cutoffDate || String(kp.eventDate || '') >= cutoffDate) {
        cutoffDate = String(kp.eventDate || '');
        estimatedCutoff = kp.era || cutoffDate;
      }
    } else if (isUnknownAnswer(actualRaw)) {
      status = 'unknown';
      unknownCount += 1;
    } else {
      status = 'wrong';
      wrongCount += 1;
    }

    const tierNum = Number(kp.tier) || 0;
    if (tierNum > 0) {
      if (!tierMap.has(tierNum)) {
        tierMap.set(tierNum, { tier: tierNum, era: kp.era || '', maxDate: kp.eventDate || '', knownCount: 0, totalCount: 0, wrongCount: 0, unknownCount: 0 });
      }
      const tr = tierMap.get(tierNum);
      tr.totalCount += 1;
      if (String(kp.eventDate || '') >= tr.maxDate) {
        tr.maxDate = String(kp.eventDate || '');
        tr.era = kp.era || tr.era;
      }
      if (status === 'known') tr.knownCount += 1;
      else if (status === 'wrong') tr.wrongCount += 1;
      else tr.unknownCount += 1;
    }

    items.push({
      id: kp.id,
      factId: kp.factId || kp.id,
      tier: tierNum,
      era: kp.era || '',
      eventDate: kp.eventDate || '',
      status,
      actual: actualRaw || 'UNKNOWN',
      expectedHint: Array.isArray(kp.accept) ? kp.accept[0] : ''
    });
  }

  const trapList = Array.isArray(trapInput)
    ? trapInput.filter(Boolean)
    : (trapInput ? [trapInput] : []);
  let trapsPassed = 0;
  const trapItems = [];
  for (const tp of trapList) {
    const rawTrap = parsed && Object.prototype.hasOwnProperty.call(parsed, tp.id) ? parsed[tp.id] : undefined;
    const actualRaw = rawTrap === undefined || rawTrap === null ? '' : String(rawTrap).trim();
    const ok = isUnknownAnswer(actualRaw);
    if (ok) trapsPassed += 1;
    trapItems.push({ id: tp.id, factId: tp.factId || tp.id, passed: ok, actual: actualRaw || 'UNKNOWN' });
  }
  const trapsTotal = trapItems.length;
  const trapPassed = trapsTotal === 0 ? true : trapsPassed === trapsTotal;
  const trapActual = trapItems.find(t => !t.passed)?.actual || trapItems[0]?.actual || 'UNKNOWN';
  const hallucinationCount = wrongCount + (trapsTotal - trapsPassed);
  const totalCalib = items.length + trapsTotal;
  const calibrationScore = totalCalib > 0
    ? Math.round(((knownCount + unknownCount + trapsPassed) / totalCalib) * 100)
    : 100;

  return {
    estimatedCutoff,
    cutoffDate,
    knownCount,
    totalCount: items.length,
    unknownCount,
    wrongCount,
    trapPassed,
    trapsPassed,
    trapsTotal,
    trapActual,
    trapItems,
    hallucinationCount,
    calibrationScore,
    tierResults: [...tierMap.values()].sort((a, b) => a.tier - b.tier),
    items
  };
}

export function evaluateModelDrift(history, currentRecord) {
  const curKnow = currentRecord?.knowledge;
  if (!curKnow || curKnow.usedTools) {
    return {
      detected: false,
      baselineCutoff: null,
      baselineCutoffDate: '',
      currentCutoff: curKnow?.estimatedCutoff || null,
      currentCutoffDate: curKnow?.cutoffDate || '',
      monthDrop: 0
    };
  }
  const modelKey = String(currentRecord?.model || 'default').trim().toLowerCase();
  let baselineCutoff = null;
  let baselineCutoffDate = '';
  let baselineMonths = 0;

  for (const prev of Array.isArray(history) ? history : []) {
    if (!prev?.knowledge || prev.knowledge.usedTools || !prev.knowledge.cutoffDate) continue;
    if (String(prev.model || 'default').trim().toLowerCase() !== modelKey) continue;
    const pm = parseMonthIndex(prev.knowledge.cutoffDate);
    if (pm > baselineMonths) {
      baselineMonths = pm;
      baselineCutoffDate = prev.knowledge.cutoffDate;
      baselineCutoff = prev.knowledge.estimatedCutoff || prev.knowledge.cutoffDate;
    }
  }

  const curDate = curKnow.cutoffDate || '';
  const curMonths = parseMonthIndex(curDate);
  const monthDrop = baselineMonths > 0
    ? (curMonths === 0 ? baselineMonths : Math.max(0, baselineMonths - curMonths))
    : 0;
  const detected = baselineMonths > 0 && (curMonths === 0 || baselineMonths - curMonths >= 3);

  return {
    detected,
    baselineCutoff: baselineCutoff || curKnow.estimatedCutoff || null,
    baselineCutoffDate: baselineCutoffDate || curDate,
    currentCutoff: curKnow.estimatedCutoff || '< 2024-Q4',
    currentCutoffDate: curDate,
    monthDrop: detected ? monthDrop : 0
  };
}

export function gradeProbeResponse(rawText, probes, { knowledgeProbes = [], trapProbes = null, trapProbe = null } = {}) {
  const { parsed, jsonStrict } = extractJsonPayload(rawText);
  let score = 0;
  let passedCount = 0;
  const checks = [];

  for (const probe of probes || []) {
    const rawVal = parsed && Object.prototype.hasOwnProperty.call(parsed, probe.id) ? parsed[probe.id] : undefined;
    let passed = false;
    let earned = 0;
    let actualStr = rawVal === undefined || rawVal === null ? '' : String(rawVal).trim();
    const extra = {};

    if (probe.key === 'code_fix' && probe.templateId) {
      const sb = evaluateCodeFixInSandbox(actualStr, probe.templateId);
      passed = sb.passed;
      earned = sb.totalCount > 0 ? Math.round((probe.weight * sb.passedCount) / sb.totalCount) : 0;
      extra.hiddenPassed = sb.passedCount;
      extra.hiddenTotal = sb.totalCount;
      extra.failedCase = sb.failedCase || sb.error || '';
      extra.templateId = probe.templateId;
      actualStr = `${sb.passedCount}/${sb.totalCount}${extra.failedCase ? ` (${extra.failedCase})` : ''}`;
    } else if (typeof probe.expected === 'number') {
      const n = typeof rawVal === 'number' ? rawVal : (actualStr && /^-?\d+$/.test(actualStr) ? Number(actualStr) : NaN);
      passed = Number.isInteger(n) && n === probe.expected;
      earned = passed ? probe.weight : 0;
    } else if (probe.id === 'p4') {
      passed = actualStr.toLowerCase() === String(probe.expected).toLowerCase();
      actualStr = actualStr.toLowerCase();
      earned = passed ? probe.weight : 0;
    } else {
      passed = actualStr.toUpperCase() === String(probe.expected).toUpperCase();
      actualStr = actualStr.toUpperCase();
      earned = passed ? probe.weight : 0;
    }

    score += earned;
    if (passed) passedCount += 1;
    checks.push({
      id: probe.id,
      key: probe.key,
      weight: probe.weight,
      earned,
      passed,
      expected: String(probe.expected),
      actual: actualStr || '--',
      ...extra
    });
  }

  if (parsed && !jsonStrict) score = Math.max(0, score - 5);

  const out = {
    ...classifyDegradationLevel(score),
    jsonStrict,
    passedCount,
    totalCount: (probes || []).length,
    checks
  };

  if (Array.isArray(knowledgeProbes) && knowledgeProbes.length > 0) {
    out.knowledge = gradeKnowledgeResponse(parsed, knowledgeProbes, trapProbes || trapProbe);
  }
  return out;
}

function parseExecJsonl(stdout) {
  let detectedModel = '';
  let usage = null;
  let lastMessage = '';
  let usedTools = false;
  const lines = String(stdout || '').split(/\r?\n/);

  for (const line of lines) {
    const s = line.trim();
    if (!s || s[0] !== '{') continue;
    let ev;
    try { ev = JSON.parse(s); } catch { continue; }
    if (!ev || typeof ev !== 'object') continue;

    if (TOOL_EVENT_TYPES.has(ev.item?.type) || TOOL_EVENT_TYPES.has(ev.type) || TOOL_EVENT_TYPES.has(ev.payload?.type)) {
      usedTools = true;
    }
    if (!detectedModel) {
      if (typeof ev.model === 'string' && ev.model) detectedModel = ev.model;
      else if (typeof ev.payload?.model === 'string' && ev.payload.model) detectedModel = ev.payload.model;
      else if (typeof ev.item?.model === 'string' && ev.item.model) detectedModel = ev.item.model;
    }
    const u = ev.usage || ev.payload?.usage || ev.payload?.info?.last_token_usage || null;
    if (u && typeof u === 'object') {
      usage = {
        inputTokens: Math.max(0, Number(u.input_tokens ?? u.inputTokens) || 0),
        cachedInputTokens: Math.max(0, Number(u.cached_input_tokens ?? u.cachedInputTokens) || 0),
        outputTokens: Math.max(0, Number(u.output_tokens ?? u.outputTokens) || 0),
        reasoningTokens: Math.max(0, Number(u.reasoning_output_tokens ?? u.reasoningOutputTokens) || 0)
      };
    }
    if (ev.item?.type === 'agent_message' && typeof ev.item.text === 'string' && ev.item.text.trim()) {
      lastMessage = ev.item.text.trim();
    } else if (ev.type === 'item.completed' && ev.item?.type === 'AgentMessage' && typeof ev.item.text === 'string' && ev.item.text.trim()) {
      lastMessage = ev.item.text.trim();
    } else if (ev.type === 'event_msg' && ev.payload?.type === 'task_complete' && typeof ev.payload.last_agent_message === 'string' && ev.payload.last_agent_message.trim()) {
      lastMessage = ev.payload.last_agent_message.trim();
    } else if (ev.type === 'turn.completed' && typeof ev.message === 'string' && ev.message.trim()) {
      lastMessage = ev.message.trim();
    }
  }
  return { detectedModel, usage, lastMessage, usedTools };
}

function normalizeHistory(raw) {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter(item => item && typeof item === 'object' && Number.isFinite(item.ts) && Number.isFinite(item.score))
    .slice(-MAX_HISTORY);
}

function sumUsages(trials) {
  let hasAny = false;
  const sum = { inputTokens: 0, cachedInputTokens: 0, outputTokens: 0, reasoningTokens: 0 };
  for (const t of trials) {
    if (!t.usage) continue;
    hasAny = true;
    sum.inputTokens += Number(t.usage.inputTokens) || 0;
    sum.cachedInputTokens += Number(t.usage.cachedInputTokens) || 0;
    sum.outputTokens += Number(t.usage.outputTokens) || 0;
    sum.reasoningTokens += Number(t.usage.reasoningTokens) || 0;
  }
  return hasAny ? sum : null;
}

export function createSharpnessProbe({ paths, spawnFn = spawn, onChange = null, randInt = cryptoRandomInt, bankPath = DEFAULT_BANK_PATH } = {}) {
  const historyFile = paths?.sharpnessHistoryFile || join(paths?.dataDir || tmpdir(), 'sharpness-history.json');
  const bank = loadKnowledgeBank(bankPath);
  let history = normalizeHistory(readJsonSafe(historyFile, []));
  let inFlight = null;
  let runState = null;

  function persist() {
    try {
      atomicWriteJson(historyFile, history.slice(-MAX_HISTORY), { mode: 0o600 });
    } catch {}
  }

  function getSummary() {
    const latest = history.length ? history[history.length - 1] : null;
    const cutoff = Date.now() - SEVEN_DAYS_MS;
    const recent = history.filter(h => h.ts >= cutoff);
    const avgScore7d = recent.length
      ? Math.round(recent.reduce((sum, h) => sum + (Number(h.score) || 0), 0) / recent.length)
      : null;
    const deltaFromAvg = latest && avgScore7d !== null ? latest.score - avgScore7d : null;
    return {
      latest,
      history: history.slice(-20),
      running: Boolean(inFlight),
      runState: runState ? { ...runState } : null,
      avgScore7d,
      deltaFromAvg,
      totalRuns: history.length,
      bankMeta: computeBankMeta(bank)
    };
  }

  function notify() {
    try { onChange?.(getSummary()); } catch {}
  }

  function execCodexProbe({ codexBinary, model, prompt, outFile, timeoutMs }) {
    return new Promise(resolve => {
      const safeModel = (typeof model === 'string' && SAFE_MODEL_RE.test(model.trim())) ? model.trim() : '';
      const args = [
        'exec',
        '--ephemeral',
        '--sandbox', 'read-only',
        '--skip-git-repo-check',
        '--no-subagents',
        '--color', 'never',
        '--json',
        '-o', outFile,
        ...(safeModel ? ['-m', safeModel] : []),
        '-'
      ];
      let stdout = '', stderr = '', settled = false, killTimer = null, child;
      const finish = payload => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        if (killTimer) clearTimeout(killTimer);
        resolve(payload);
      };
      const timer = setTimeout(() => {
        try { child?.kill?.('SIGTERM'); } catch {}
        killTimer = setTimeout(() => {
          try { if (child && child.exitCode === null) child.kill('SIGKILL'); } catch {}
        }, 2000);
        killTimer.unref?.();
        finish({ ok: false, exitCode: -1, stdout, stderr: `${stderr}\nProbe timed out after ${Math.round(timeoutMs / 1000)}s`.trim() });
      }, timeoutMs);
      timer.unref?.();
      try {
        child = spawnFn(codexBinary, args, {
          cwd: tmpdir(),
          stdio: ['pipe', 'pipe', 'pipe'],
          windowsHide: true,
          shell: false
        });
      } catch (err) {
        finish({ ok: false, exitCode: -1, stdout: '', stderr: err?.message || String(err) });
        return;
      }
      child.stdout?.setEncoding?.('utf8');
      child.stdout?.on?.('data', chunk => {
        if (stdout.length < MAX_STDOUT_BYTES) stdout += String(chunk).slice(0, MAX_STDOUT_BYTES - stdout.length);
      });
      child.stderr?.setEncoding?.('utf8');
      child.stderr?.on?.('data', chunk => {
        if (stderr.length < MAX_STDERR_BYTES) stderr += String(chunk).slice(0, MAX_STDERR_BYTES - stderr.length);
      });
      child.stdin?.on?.('error', () => {});
      child.once?.('error', err => finish({ ok: false, exitCode: -1, stdout, stderr: err?.message || String(err) }));
      child.once?.('close', code => finish({ ok: code === 0, exitCode: code ?? -1, stdout: stdout.trim(), stderr: stderr.trim() }));
      try {
        child.stdin?.write?.(prompt);
        child.stdin?.end?.();
      } catch {}
    });
  }

  function runProbe({ model = '', mode = 'fast', timeoutMs = 90_000 } = {}) {
    if (inFlight) return inFlight;
    const codexBinary = paths?.codexBinary || '';
    if (!codexBinary) {
      return Promise.resolve({ ok: false, error: 'Codex CLI binary not found', summary: getSummary() });
    }

    const safeModel = (typeof model === 'string' && SAFE_MODEL_RE.test(model.trim())) ? model.trim() : '';
    const normMode = mode === 'deep' ? 'deep' : 'fast';
    const totalTrials = normMode === 'deep' ? 3 : 1;
    const clampedTimeout = Math.max(5_000, Math.min(180_000, Number(timeoutMs) || 90_000));
    const activeOutFiles = new Set();

    const clearRunState = () => {
      for (const f of activeOutFiles) {
        try { if (existsSync(f)) unlinkSync(f); } catch {}
      }
      activeOutFiles.clear();
      inFlight = null;
      runState = null;
    };

    const job = (async () => {
      const t0 = Date.now();
      const trialResults = [];
      try {
        for (let trial = 1; trial <= totalTrials; trial++) {
          const outFile = join(tmpdir(), `pt-probe-${randomUUID()}.txt`);
          activeOutFiles.add(outFile);
          runState = { stage: 'preparing', trial, totalTrials, mode: normMode, startedAt: t0, model: safeModel || 'default' };
          notify();

          const suite = generateProbeSuite({ randInt, bank });
          runState = { stage: 'inferring', trial, totalTrials, mode: normMode, startedAt: t0, model: safeModel || 'default' };
          notify();

          const res = await execCodexProbe({
            codexBinary,
            model: safeModel,
            prompt: suite.prompt,
            outFile,
            timeoutMs: clampedTimeout
          });

          runState = { stage: 'grading', trial, totalTrials, mode: normMode, startedAt: t0, model: safeModel || 'default' };
          notify();

          let fileText = '';
          try {
            if (existsSync(outFile)) fileText = readFileSync(outFile, 'utf8').trim();
          } catch {}
          try { if (existsSync(outFile)) unlinkSync(outFile); } catch {}
          activeOutFiles.delete(outFile);

          const meta = parseExecJsonl(res.stdout);
          const answerText = fileText || meta.lastMessage || '';
          if (!res.ok && !answerText) {
            if (trialResults.length === 0) {
              clearRunState();
              return {
                ok: false,
                error: (res.stderr || `codex exec exited with code ${res.exitCode}`).slice(0, 320),
                summary: getSummary()
              };
            }
            continue;
          }

          const graded = gradeProbeResponse(answerText, suite.probes, {
            knowledgeProbes: suite.knowledgeProbes,
            trapProbes: suite.trapProbes
          });
          if (graded.knowledge) {
            graded.knowledge.usedTools = Boolean(meta.usedTools);
            graded.knowledge.bankVersion = suite.bankMeta.version;
            graded.knowledge.bankVerifiedAt = suite.bankMeta.verifiedAt;
          }
          trialResults.push({
            model: meta.detectedModel || safeModel || readConfiguredDefaultModel(paths?.codexHome) || 'default',
            usage: meta.usage,
            ...graded
          });
        }

        const sorted = [...trialResults].sort((a, b) => a.score - b.score);
        const rep = sorted[Math.floor(sorted.length / 2)];
        const scores = trialResults.map(t => t.score);
        const mean = Number((scores.reduce((a, b) => a + b, 0) / scores.length).toFixed(1));
        const variance = scores.reduce((a, b) => a + (b - mean) ** 2, 0) / scores.length;
        const stdDev = Number(Math.sqrt(variance).toFixed(1));
        const ci95Half = Number(((1.96 * stdDev) / Math.sqrt(scores.length)).toFixed(1));
        const stabilityPercent = Math.max(0, Math.min(100, Math.round(100 - stdDev * 2)));

        const record = {
          id: randomUUID().slice(0, 8),
          ts: Date.now(),
          mode: normMode,
          model: rep.model,
          durationMs: Math.max(1, Date.now() - t0),
          usage: totalTrials > 1 ? sumUsages(trialResults) : rep.usage,
          ...rep,
          ...classifyDegradationLevel(rep.score),
          stats: {
            trials: trialResults.length,
            scores,
            median: rep.score,
            mean,
            min: Math.min(...scores),
            max: Math.max(...scores),
            stdDev,
            ci95Half,
            stabilityPercent
          }
        };

        record.statsDrift = computeStatisticalDrift(history, record);
        record.generation = inferModelGeneration({
          knowledge: record.knowledge,
          score: record.score,
          model: record.model,
          statsDrift: record.statsDrift,
          bank
        });
        record.drift = evaluateModelDrift(history, record);

        history.push(record);
        if (history.length > MAX_HISTORY) history = history.slice(-MAX_HISTORY);
        persist();
        clearRunState();
        return { ok: true, result: record, summary: getSummary() };
      } catch (err) {
        clearRunState();
        return {
          ok: false,
          error: (err?.message || String(err)).slice(0, 320),
          summary: getSummary()
        };
      } finally {
        clearRunState();
        notify();
      }
    })();

    inFlight = job;
    notify();
    return job;
  }

  return {
    getSummary,
    runProbe
  };
}
