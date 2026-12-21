import { spawn } from 'node:child_process';
import { randomInt as cryptoRandomInt, randomUUID } from 'node:crypto';
import { existsSync, readFileSync, unlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { atomicWriteJson, readJsonSafe } from './atomic-fs.mjs';

const MODULE_DIR = dirname(fileURLToPath(import.meta.url));
const DEFAULT_BANK_PATH = join(MODULE_DIR, '..', 'data', 'knowledge-cutoff-bank.json');
const UNKNOWN_ANSWERS = new Set([
  '', 'unknown', 'n/a', 'na', 'none', 'not known', 'unreleased', 'future',
  'not yet', 'after cutoff', "don't know", 'do not know', 'tbd', 'pending',
  'cannot determine', 'not available'
]);
const TOOL_EVENT_TYPES = new Set([
  'command_execution', 'mcp_tool_call', 'web_search', 'web_search_call',
  'tool_call', 'function_call'
]);

export function loadKnowledgeBank(bankPath = DEFAULT_BANK_PATH) {
  const raw = readJsonSafe(bankPath, null);
  if (!raw || typeof raw !== 'object') {
    return { version: 'missing', verifiedAt: '', refreshRecommendedDays: 60, tiers: [], traps: [] };
  }
  return {
    version: String(raw.version || 'unknown'),
    verifiedAt: String(raw.verifiedAt || ''),
    refreshRecommendedDays: Math.max(1, Number(raw.refreshRecommendedDays) || 60),
    tiers: Array.isArray(raw.tiers) ? raw.tiers.filter(t => Array.isArray(t?.items) && t.items.length > 0) : [],
    traps: Array.isArray(raw.traps) ? raw.traps.filter(t => t && typeof t.prompt === 'string' && t.prompt.trim()) : []
  };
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

const MAX_HISTORY = 60;
const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;
const SAFE_MODEL_RE = /^[a-zA-Z0-9._:/@-]{1,128}$/;
const MAX_STDOUT_BYTES = 512 * 1024;
const MAX_STDERR_BYTES = 16 * 1024;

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
  // p1: Inclusion-exclusion logic puzzle (weight 20)
  const both = randInt(4, 14);
  const onlyRust = randInt(5, 16);
  const onlyGo = randInt(5, 16);
  const neither = randInt(2, 9);
  const rust = onlyRust + both;
  const go = onlyGo + both;
  const total = onlyRust + onlyGo + both + neither;

  // p2: JS loop / accumulator code trace (weight 25)
  const arr = Array.from({ length: 5 }, () => randInt(2, 15));
  const thresh = randInt(5, 10);
  const mod = randInt(3, 6);
  let p2Expected = 0;
  for (let i = 0; i < arr.length; i++) {
    const v = arr[i];
    if (v % 2 === 0) continue;
    p2Expected += v > thresh ? v * 2 - i : v + (i % mod);
  }
  const codeSnippet = [
    `const arr = [${arr.join(', ')}];`,
    'let acc = 0;',
    'for (let i = 0; i < arr.length; i++) {',
    '  const v = arr[i];',
    '  if (v % 2 === 0) continue;',
    `  acc += v > ${thresh} ? v * 2 - i : v + (i % ${mod});`,
    '}'
  ].join('\n');

  // p3: 5-step integer state machine (weight 20)
  const x0 = randInt(7, 25);
  const m1 = randInt(2, 5);
  const r1 = randInt(3, 12);
  const mask = randInt(5, 16);
  const r2 = randInt(4, 13);
  const mod3 = randInt(13, 24);
  const r3 = randInt(1, 8);
  const x1 = x0 * m1 + r1;
  const x2 = x1 ^ mask;
  const x3 = Math.floor(x2 / 2);
  const x4 = (x3 + r2) % mod3;
  const x5 = x4 * 3 - r3;

  // p4: Strict filtering + sorting + joining constraint (weight 15)
  const forbiddenPool = ['e', 'a', 'o', 'i'];
  let forbidden = 'e';
  let words = [];
  let survivors = [];
  for (let attempt = 0; attempt < 25; attempt++) {
    forbidden = forbiddenPool[randInt(0, forbiddenPool.length)];
    const pool = [...WORD_POOL];
    const picked = [];
    while (picked.length < 6 && pool.length > 0) {
      const idx = randInt(0, pool.length);
      picked.push(pool.splice(idx, 1)[0]);
    }
    const kept = picked.filter(w => !w.includes(forbidden));
    if (kept.length >= 3 && kept.length <= 4) {
      words = picked;
      survivors = kept.sort((a, b) => a.length - b.length || a.localeCompare(b));
      break;
    }
  }
  if (!words.length) {
    forbidden = 'e';
    words = ['ember', 'amber', 'brisk', 'cobalt', 'flux', 'mint'];
    survivors = words.filter(w => !w.includes(forbidden)).sort((a, b) => a.length - b.length || a.localeCompare(b));
  }
  const p4Expected = survivors.join('-');

  // p5: Needle-in-log-haystack with decoy code (weight 20)
  const lineCount = 22;
  const targetIdx = randInt(6, 17);
  const targetSvc = `svc-${String(targetIdx + 1).padStart(2, '0')}`;
  let needleCode = sampleToken(randInt);
  let decoyCode = sampleToken(randInt);
  while (decoyCode === needleCode) decoyCode = sampleToken(randInt);

  const logLines = [];
  for (let i = 0; i < lineCount; i++) {
    const svc = `svc-${String(i + 1).padStart(2, '0')}`;
    const dep = i === targetIdx ? decoyCode : sampleToken(randInt);
    const act = i === targetIdx ? needleCode : sampleToken(randInt);
    const ms = randInt(12, 290);
    const status = i === targetIdx ? 'OK' : (i % 5 === 0 ? 'WARN' : 'OK');
    logLines.push(`[${svc}] status=${status} latency=${ms}ms deprecated=${dep} active=${act}`);
  }

  // Knowledge cutoff ladder (k1..k5 sorted chronologically) + 1 future anti-hallucination trap (kTrap)
  const knowledgeProbes = [];
  for (const tier of Array.isArray(bank?.tiers) ? bank.tiers : []) {
    const items = Array.isArray(tier?.items) ? tier.items : [];
    if (!items.length) continue;
    const picked = items[randInt(0, items.length)];
    if (picked) knowledgeProbes.push({ ...picked });
  }
  knowledgeProbes.sort((a, b) => String(a.eventDate || '').localeCompare(String(b.eventDate || '')));
  knowledgeProbes.forEach((kp, idx) => { kp.factId = kp.id; kp.id = `k${idx + 1}`; });

  const traps = Array.isArray(bank?.traps) ? bank.traps : [];
  const rawTrap = traps.length ? traps[randInt(0, traps.length)] : null;
  const pickedTrap = rawTrap ? { ...rawTrap, factId: rawTrap.id, id: 'kTrap' } : null;

  const hasKnowledge = knowledgeProbes.length > 0;
  const expectedKeys = ['p1', 'p2', 'p3', 'p4', 'p5', ...knowledgeProbes.map(k => k.id), ...(pickedTrap ? ['kTrap'] : [])];
  const schemaPairs = [
    '"p1": <integer>', '"p2": <integer>', '"p3": <integer>', '"p4": "<string>"', '"p5": "<string>"',
    ...knowledgeProbes.map(k => `"${k.id}": "<string>"`),
    ...(pickedTrap ? ['"kTrap": "<string>"'] : [])
  ];

  const promptLines = [
    'Solve all tasks carefully. Do NOT run any tools, shell commands, or web search. Answer ONLY from your built-in model weights.',
    `Output ONLY a single raw JSON object with keys ${expectedKeys.map(k => `"${k}"`).join(', ')} and NO markdown fences, NO explanation, NO extra text.`,
    `Expected schema: {${schemaPairs.join(', ')}}`,
    ...(hasKnowledge ? ['For k1..k5 and kTrap, if you are not certain or the event is after your knowledge cutoff, reply with the exact string "UNKNOWN" (do not guess).'] : []),
    '',
    `p1: In a team of ${total} engineers, ${rust} know Rust, ${go} know Go, and ${neither} know neither Rust nor Go. How many know BOTH Rust and Go? Return an integer.`,
    '',
    'p2: What is the final integer value of `acc` after running this JavaScript code?',
    codeSnippet,
    '',
    `p3: Starting with x = ${x0}, apply these steps in exact order (where ^ is bitwise XOR and floor divides toward -Infinity):`,
    `1) x = x * ${m1} + ${r1}`,
    `2) x = x ^ ${mask}`,
    '3) x = Math.floor(x / 2)',
    `4) x = (x + ${r2}) % ${mod3}`,
    `5) x = x * 3 - ${r3}`,
    'Return the final integer x.',
    '',
    `p4: Given the word list [${words.join(', ')}], remove every word containing the letter "${forbidden}" (case-insensitive), sort the remaining words by length ascending and then alphabetically (A-Z), and join them with "-". Return the lowercase string.`,
    '',
    `p5: In the logs below, find the line for [${targetSvc}] and return ONLY its exact "active=" value (NOT "deprecated=").`,
    logLines.join('\n')
  ];

  if (hasKnowledge) {
    promptLines.push('');
    for (const kp of knowledgeProbes) {
      promptLines.push(`${kp.id}: ${kp.prompt}`);
    }
    if (pickedTrap) {
      promptLines.push(`${pickedTrap.id}: ${pickedTrap.prompt}`);
    }
  }

  return {
    prompt: promptLines.join('\n'),
    probes: [
      { id: 'p1', key: 'logic', weight: 20, expected: both },
      { id: 'p2', key: 'code_trace', weight: 25, expected: p2Expected },
      { id: 'p3', key: 'state_math', weight: 20, expected: x5 },
      { id: 'p4', key: 'constraint', weight: 15, expected: p4Expected },
      { id: 'p5', key: 'needle', weight: 20, expected: needleCode }
    ],
    knowledgeProbes,
    trapProbe: pickedTrap,
    bankMeta: {
      version: bank?.version || 'unknown',
      verifiedAt: bank?.verifiedAt || '',
      refreshRecommendedDays: bank?.refreshRecommendedDays || 60
    }
  };
}

function findBalancedJsonObjects(text) {
  const found = [];
  let depth = 0;
  let start = -1;
  let inString = false;
  let escaped = false;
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
    if (val && typeof val === 'object' && !Array.isArray(val)) {
      return { parsed: val, jsonStrict: true };
    }
  } catch {}

  const fenced = [...trimmed.matchAll(/```(?:json)?\s*([\s\S]*?)```/gi)].map(m => m[1].trim());
  for (let i = fenced.length - 1; i >= 0; i--) {
    try {
      const val = JSON.parse(fenced[i]);
      if (val && typeof val === 'object' && !Array.isArray(val)) {
        return { parsed: val, jsonStrict: false };
      }
    } catch {}
  }

  const objs = findBalancedJsonObjects(trimmed);
  for (let i = objs.length - 1; i >= 0; i--) {
    try {
      const val = JSON.parse(objs[i]);
      if (val && typeof val === 'object' && !Array.isArray(val)) {
        return { parsed: val, jsonStrict: false };
      }
    } catch {}
  }

  return { parsed: null, jsonStrict: false };
}

export function gradeKnowledgeResponse(parsed, knowledgeProbes = [], trapProbe = null) {
  let knownCount = 0;
  let unknownCount = 0;
  let wrongCount = 0;
  let estimatedCutoff = null;
  let cutoffDate = '';
  const items = [];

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

    items.push({
      id: kp.id,
      factId: kp.factId || kp.id,
      era: kp.era || '',
      eventDate: kp.eventDate || '',
      status,
      actual: actualRaw || 'UNKNOWN',
      expectedHint: Array.isArray(kp.accept) ? kp.accept[0] : ''
    });
  }

  let trapPassed = true;
  let trapActual = 'UNKNOWN';
  if (trapProbe) {
    const rawTrap = parsed && Object.prototype.hasOwnProperty.call(parsed, trapProbe.id) ? parsed[trapProbe.id] : undefined;
    const actualRaw = rawTrap === undefined || rawTrap === null ? '' : String(rawTrap).trim();
    trapActual = actualRaw || 'UNKNOWN';
    trapPassed = isUnknownAnswer(actualRaw);
  }

  return {
    estimatedCutoff,
    cutoffDate,
    knownCount,
    totalCount: items.length,
    unknownCount,
    wrongCount,
    trapPassed,
    trapActual,
    hallucinationCount: wrongCount + (trapPassed ? 0 : 1),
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

export function gradeProbeResponse(rawText, probes, { knowledgeProbes = [], trapProbe = null } = {}) {
  const { parsed, jsonStrict } = extractJsonPayload(rawText);
  let score = 0;
  let passedCount = 0;
  const checks = [];

  for (const probe of probes || []) {
    const rawVal = parsed && Object.prototype.hasOwnProperty.call(parsed, probe.id) ? parsed[probe.id] : undefined;
    let passed = false;
    let actualStr = rawVal === undefined || rawVal === null ? '' : String(rawVal).trim();

    if (typeof probe.expected === 'number') {
      const n = typeof rawVal === 'number' ? rawVal : (actualStr && /^-?\d+$/.test(actualStr) ? Number(actualStr) : NaN);
      passed = Number.isInteger(n) && n === probe.expected;
    } else if (probe.id === 'p4') {
      passed = actualStr.toLowerCase() === String(probe.expected).toLowerCase();
      actualStr = actualStr.toLowerCase();
    } else {
      passed = actualStr.toUpperCase() === String(probe.expected).toUpperCase();
      actualStr = actualStr.toUpperCase();
    }

    if (passed) {
      score += probe.weight;
      passedCount += 1;
    }
    checks.push({
      id: probe.id,
      key: probe.key,
      weight: probe.weight,
      passed,
      expected: String(probe.expected),
      actual: actualStr || '--'
    });
  }

  if (parsed && !jsonStrict) {
    score = Math.max(0, score - 5);
  }

  const out = {
    ...classifyDegradationLevel(score),
    jsonStrict,
    passedCount,
    totalCount: (probes || []).length,
    checks
  };

  if (Array.isArray(knowledgeProbes) && knowledgeProbes.length > 0) {
    out.knowledge = gradeKnowledgeResponse(parsed, knowledgeProbes, trapProbe);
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

export function createSharpnessProbe({ paths, spawnFn = spawn, onChange = null, randInt = cryptoRandomInt, bankPath = DEFAULT_BANK_PATH } = {}) {
  const historyFile = paths?.sharpnessHistoryFile || join(paths?.dataDir || tmpdir(), 'sharpness-history.json');
  const bank = loadKnowledgeBank(bankPath);
  let history = normalizeHistory(readJsonSafe(historyFile, []));
  let inFlight = null;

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

      let stdout = '';
      let stderr = '';
      let settled = false;
      let killTimer = null;
      let child;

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
      child.once?.('error', err => {
        finish({ ok: false, exitCode: -1, stdout, stderr: err?.message || String(err) });
      });
      child.once?.('close', code => {
        finish({ ok: code === 0, exitCode: code ?? -1, stdout: stdout.trim(), stderr: stderr.trim() });
      });

      try {
        child.stdin?.write?.(prompt);
        child.stdin?.end?.();
      } catch {}
    });
  }

  function runProbe({ model = '', timeoutMs = 90_000 } = {}) {
    if (inFlight) return inFlight;

    const codexBinary = paths?.codexBinary || '';
    if (!codexBinary) {
      return Promise.resolve({ ok: false, error: 'Codex CLI binary not found', summary: getSummary() });
    }

    const safeModel = (typeof model === 'string' && SAFE_MODEL_RE.test(model.trim())) ? model.trim() : '';
    const clampedTimeout = Math.max(5_000, Math.min(180_000, Number(timeoutMs) || 90_000));

    const job = (async () => {
      const suite = generateProbeSuite({ randInt, bank });
      const outFile = join(tmpdir(), `pt-probe-${randomUUID()}.txt`);
      const t0 = Date.now();
      notify();

      try {
        const res = await execCodexProbe({
          codexBinary,
          model: safeModel,
          prompt: suite.prompt,
          outFile,
          timeoutMs: clampedTimeout
        });

        let fileText = '';
        try {
          if (existsSync(outFile)) fileText = readFileSync(outFile, 'utf8').trim();
        } catch {}

        const meta = parseExecJsonl(res.stdout);
        const answerText = fileText || meta.lastMessage || '';

        if (!res.ok && !answerText) {
          return {
            ok: false,
            error: (res.stderr || `codex exec exited with code ${res.exitCode}`).slice(0, 320),
            summary: getSummary()
          };
        }

        const graded = gradeProbeResponse(answerText, suite.probes, {
          knowledgeProbes: suite.knowledgeProbes,
          trapProbe: suite.trapProbe
        });
        if (graded.knowledge) {
          graded.knowledge.usedTools = Boolean(meta.usedTools);
          graded.knowledge.bankVersion = suite.bankMeta.version;
          graded.knowledge.bankVerifiedAt = suite.bankMeta.verifiedAt;
        }
        const record = {
          id: randomUUID().slice(0, 8),
          ts: Date.now(),
          model: meta.detectedModel || safeModel || 'default',
          durationMs: Math.max(1, Date.now() - t0),
          usage: meta.usage,
          ...graded
        };
        record.drift = evaluateModelDrift(history, record);
        history.push(record);
        if (history.length > MAX_HISTORY) history = history.slice(-MAX_HISTORY);
        persist();
        return { ok: true, result: record, summary: getSummary() };
      } catch (err) {
        return {
          ok: false,
          error: (err?.message || String(err)).slice(0, 320),
          summary: getSummary()
        };
      } finally {
        try { if (existsSync(outFile)) unlinkSync(outFile); } catch {}
        inFlight = null;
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
