import { spawn } from 'node:child_process';
import { randomInt as cryptoRandomInt, randomUUID } from 'node:crypto';
import { existsSync, readFileSync, unlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { atomicWriteJson, readJsonSafe } from './atomic-fs.mjs';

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

export function generateProbeSuite({ randInt = cryptoRandomInt } = {}) {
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

  const prompt = [
    'Solve all 5 tasks carefully. Do NOT run any tools or shell commands.',
    'Output ONLY a single raw JSON object with keys "p1", "p2", "p3", "p4", "p5" and NO markdown fences, NO explanation, NO extra text.',
    'Expected schema: {"p1": <integer>, "p2": <integer>, "p3": <integer>, "p4": "<string>", "p5": "<string>"}',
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
  ].join('\n');

  return {
    prompt,
    probes: [
      { id: 'p1', key: 'logic', weight: 20, expected: both },
      { id: 'p2', key: 'code_trace', weight: 25, expected: p2Expected },
      { id: 'p3', key: 'state_math', weight: 20, expected: x5 },
      { id: 'p4', key: 'constraint', weight: 15, expected: p4Expected },
      { id: 'p5', key: 'needle', weight: 20, expected: needleCode }
    ]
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

export function gradeProbeResponse(rawText, probes) {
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

  return {
    ...classifyDegradationLevel(score),
    jsonStrict,
    passedCount,
    totalCount: (probes || []).length,
    checks
  };
}

function parseExecJsonl(stdout) {
  let detectedModel = '';
  let usage = null;
  let lastMessage = '';
  const lines = String(stdout || '').split(/\r?\n/);

  for (const line of lines) {
    const s = line.trim();
    if (!s || s[0] !== '{') continue;
    let ev;
    try { ev = JSON.parse(s); } catch { continue; }
    if (!ev || typeof ev !== 'object') continue;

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
  return { detectedModel, usage, lastMessage };
}

function normalizeHistory(raw) {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter(item => item && typeof item === 'object' && Number.isFinite(item.ts) && Number.isFinite(item.score))
    .slice(-MAX_HISTORY);
}

export function createSharpnessProbe({ paths, spawnFn = spawn, onChange = null, randInt = cryptoRandomInt } = {}) {
  const historyFile = paths?.sharpnessHistoryFile || join(paths?.dataDir || tmpdir(), 'sharpness-history.json');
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
      totalRuns: history.length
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
      const suite = generateProbeSuite({ randInt });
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

        const graded = gradeProbeResponse(answerText, suite.probes);
        const record = {
          id: randomUUID().slice(0, 8),
          ts: Date.now(),
          model: meta.detectedModel || safeModel || 'default',
          durationMs: Math.max(1, Date.now() - t0),
          usage: meta.usage,
          ...graded
        };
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
