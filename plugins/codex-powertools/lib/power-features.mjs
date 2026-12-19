import { execFile } from 'node:child_process';
import { existsSync, readdirSync, realpathSync, statSync } from 'node:fs';
import { basename, join } from 'node:path';
import { promisify } from 'node:util';
import { redactSensitiveText } from './ai-provider.mjs';
import { resolveRangeWindow } from './analytics.mjs';
import { listThreads } from './codex-db.mjs';
import { cleanSessionTitle } from './insights.mjs';
import { BASELINE_RATES, estimateRequestCost, normalizeModelKey } from './pricing.mjs';

const execFileAsync = promisify(execFile);

function safeStr(v, fallback = '') {
  if (typeof v === 'string') return v;
  if (typeof v === 'number' || typeof v === 'boolean') return String(v);
  return fallback;
}

const CROSS_VENDOR_MODELS = Object.freeze([
  { model: 'claude-opus-4.6', vendor: 'Anthropic', tier: 'flagship', input: 15.0, cache: 1.5, output: 75.0 },
  { model: 'claude-sonnet-4.6', vendor: 'Anthropic', tier: 'balanced', input: 3.0, cache: 0.3, output: 15.0 },
  { model: 'gemini-2.5-pro', vendor: 'Google', tier: 'flagship', input: 1.25, cache: 0.125, output: 10.0 },
  { model: 'gemini-2.5-flash', vendor: 'Google', tier: 'fast', input: 0.3, cache: 0.03, output: 2.5 },
  { model: 'deepseek-r1', vendor: 'DeepSeek', tier: 'value', input: 0.55, cache: 0.14, output: 2.19 }
]);

const OPENAI_SIM_MODELS = new Set([
  'gpt-6.3-astra',
  'gpt-6.2-sol',
  'gpt-5.4',
  'gpt-5.3-codex',
  'gpt-5.1-codex-mini',
  'o4-mini',
  'o3'
]);

const SIM_CATALOG = [
  ...BASELINE_RATES
    .filter(r => OPENAI_SIM_MODELS.has(r.model))
    .map(r => ({
      model: r.model,
      vendor: 'OpenAI',
      tier: r.model.includes('mini') ? 'fast' : (r.model.startsWith('o3') ? 'reasoning' : 'flagship'),
      input: r.input,
      cache: r.cache,
      output: r.output
    })),
  ...CROSS_VENDOR_MODELS
];

/**
 * Feature 1: Model "What-If" Cost & Savings Arena
 * Simulates what historical Codex traffic would cost across alternative models and target cache-hit rates.
 */
export function buildWhatIfSimulation({
  parsedSessions = null,
  scanner = null,
  customPricing = {},
  quota = null,
  range = 'weeklyQuota',
  targetCacheHit = null,
  cache = null,
  paths = null,
  profiler = null,
  now = Date.now()
} = {}) {
  const safeRange = ['weeklyQuota', 'today', '24h', 'yesterday', '7d', '30d', 'all'].includes(range) ? range : 'weeklyQuota';
  const rawHit = (typeof targetCacheHit === 'number' || (typeof targetCacheHit === 'string' && targetCacheHit.trim() !== ''))
    ? Number(targetCacheHit)
    : NaN;
  const targetHitNum = Number.isFinite(rawHit)
    ? Math.max(0, Math.min(99.5, rawHit))
    : null;

  const pricingSig = customPricing && typeof customPricing === 'object'
    ? Object.keys(customPricing).sort().map(k => `${k}:${customPricing[k]?.input}:${customPricing[k]?.cache}:${customPricing[k]?.output}`).join(',')
    : '';
  const cacheKey = cache && paths
    ? `pf:whatif:${safeRange}:${targetHitNum == null ? 'actual' : targetHitNum.toFixed(1)}:${quota?.weekly?.resetsAt || 0}:${pricingSig}`
    : '';
  if (cacheKey) {
    const hit = cache.get(cacheKey, paths);
    if (hit) {
      profiler?.recordCache?.('insights', true);
      return hit;
    }
    profiler?.recordCache?.('insights', false);
  }

  const sessions = Array.isArray(parsedSessions) ? parsedSessions : (scanner ? scanner.scanAll({ includeArchived: true }) : []);
  const win = resolveRangeWindow(safeRange, quota, now);

  let requestCount = 0;
  let pricedRequestCount = 0;
  let unpricedRequestCount = 0;
  let totalInputTokens = 0;
  let newInputTokens = 0;
  let cacheReadTokens = 0;
  let cacheWriteTokens = 0;
  let outputTokens = 0;
  let actualCostUsd = 0;
  const topActualMap = new Map();

  for (const sess of sessions) {
    for (const r of sess.requests || []) {
      if (r.timestampMs < win.startMs || r.timestampMs > win.endMs) continue;
      requestCount += 1;
      const mName = r.model || 'unknown';
      topActualMap.set(mName, (topActualMap.get(mName) || 0) + (r.totalTokens || 0));
      const c = estimateRequestCost(r, customPricing);
      if (c == null) {
        unpricedRequestCount += 1;
        continue;
      }
      pricedRequestCount += 1;
      actualCostUsd += c;
      totalInputTokens += r.totalInputTokens || 0;
      newInputTokens += r.newInputTokens || 0;
      cacheReadTokens += r.cacheReadTokens || 0;
      cacheWriteTokens += r.cacheWriteTokens || 0;
      outputTokens += r.outputTokens || 0;
    }
  }

  const actualCacheHitPercent = totalInputTokens > 0
    ? Number(((cacheReadTokens / totalInputTokens) * 100).toFixed(1))
    : 0;
  const appliedHitPercent = targetHitNum != null ? targetHitNum : actualCacheHitPercent;
  const rawSimCached = targetHitNum != null
    ? Math.round(totalInputTokens * (appliedHitPercent / 100))
    : cacheReadTokens;
  const simCachedInput = targetHitNum != null
    ? Math.min(rawSimCached, Math.max(0, totalInputTokens - cacheWriteTokens))
    : cacheReadTokens;
  const simNewInput = targetHitNum != null
    ? Math.max(0, totalInputTokens - simCachedInput - cacheWriteTokens)
    : newInputTokens;

  const customMap = new Map();
  if (customPricing && typeof customPricing === 'object') {
    for (const [k, v] of Object.entries(customPricing)) {
      if (v && Number.isFinite(Number(v.input)) && Number.isFinite(Number(v.output))) {
        customMap.set(normalizeModelKey(k), {
          input: Number(v.input),
          cache: Number.isFinite(Number(v.cache)) ? Number(v.cache) : Number(v.input) * 0.1,
          output: Number(v.output)
        });
      }
    }
  }

  const comparisons = SIM_CATALOG.map(baseSpec => {
    const custom = customMap.get(normalizeModelKey(baseSpec.model));
    const spec = custom ? { ...baseSpec, ...custom } : baseSpec;
    const costUsd = (
      simNewInput * spec.input +
      simCachedInput * spec.cache +
      cacheWriteTokens * (spec.input * 1.25) +
      outputTokens * spec.output
    ) / 1e6;
    const roundedCost = Number(costUsd.toFixed(2));
    const roundedActual = Number(actualCostUsd.toFixed(2));
    const deltaUsd = Number((roundedCost - roundedActual).toFixed(2));
    const deltaPercent = roundedActual > 0 ? Number((((costUsd - actualCostUsd) / actualCostUsd) * 100).toFixed(1)) : 0;
    return {
      model: spec.model,
      vendor: spec.vendor,
      tier: spec.tier,
      rates: { input: spec.input, cache: spec.cache, output: spec.output },
      costUsd: roundedCost,
      deltaUsd,
      deltaPercent
    };
  }).sort((a, b) => a.costUsd - b.costUsd);

  const primaryModel = [...topActualMap.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] || '--';
  const result = {
    range: safeRange,
    requestCount,
    pricedRequestCount,
    unpricedRequestCount,
    primaryModel,
    tokens: {
      totalInputTokens,
      newInputTokens: simNewInput,
      cacheReadTokens: simCachedInput,
      outputTokens
    },
    actualCostUsd: Number(actualCostUsd.toFixed(2)),
    actualCacheHitPercent,
    appliedCacheHitPercent: Number(appliedHitPercent.toFixed(1)),
    cheapest: comparisons[0] || null,
    priciest: comparisons[comparisons.length - 1] || null,
    comparisons
  };
  if (cacheKey) cache.set(cacheKey, result, paths);
  return result;
}

const TOOL_LABELS = Object.freeze({
  exec: '终端与脚本执行 (exec)',
  exec_command: '终端命令 (exec)',
  js: 'JS 沙箱逻辑 (js)',
  spawn_agent: '子智能体调度 (spawn_agent)',
  send_message: '智能体协同通信 (send_message)',
  wait_agent: '等待子智能体 (wait_agent)',
  list_agents: '查询智能体列表',
  request_user_input: '向用户发起确认',
  request_user_input_async: '向用户发起确认',
  followup_task: '子任务跟进',
  read_file: '读取文件',
  edit_file: '编辑代码',
  write_file: '写入文件',
  sleep: '等待定时 (sleep)',
  wait: '等待异步任务 (wait)'
});

export function humanizeToolPreview(toolName, rawText) {
  let s = safeStr(rawText).trim();
  if (!s) return '（无参数）';
  if (s.startsWith('{')) {
    try {
      const obj = JSON.parse(s);
      const inner = obj?.cmd || obj?.command || obj?.CommandLine || obj?.Path || obj?.path || obj?.query || obj?.prompt || obj?.Message || '';
      if (typeof inner === 'string' && inner.trim()) s = inner.trim();
    } catch {}
  }
  const innerCmd = s.match(/(?:exec_command\s*\(\s*\{\s*cmd\s*:\s*`([^`]{3,160})`|cmd\s*[:=]\s*["'`]([^"'`\n]{3,160})["'`])/);
  if (innerCmd) {
    s = (innerCmd[1] || innerCmd[2] || s).trim();
  } else if (/^(?:const|let|var|await)\b/.test(s) && /load\s*\(|tools\.|eval\s*\(/i.test(s)) {
    const fnCall = s.match(/tools\.([a-zA-Z0-9_]+)/);
    const cleaned = s.replace(/^(?:const|let|var)\s+[^;\n]+;\s*/g, '').replace(/\s+/g, ' ').trim();
    if (fnCall) return `调用工具 ${fnCall[1]} · ${cleaned.slice(0, 48)}`;
    return `${safeStr(toolName, 'script')} 脚本调用 · ${cleaned.slice(0, 52)}`;
  }
  return s.replace(/\s+/g, ' ').trim().slice(0, 68);
}

/**
 * Feature 2: Interactive Session Time-Machine Replay
 */
export function buildSessionReplay({ parsed, customPricing = {} } = {}) {
  const turns = parsed?.turns || [];
  const ctxMax = parsed?.latestContext?.maxTokens || 258400;
  let cumulativeTokens = 0;
  let cumulativeCostUsd = 0;
  let prevSessionInputTokens = 0;
  let totalAllTokens = 0;
  let totalAllCostUsd = 0;

  for (const t of turns) {
    for (const r of t.requests || []) {
      totalAllTokens += r.totalTokens || 0;
      const c = estimateRequestCost(r, customPricing);
      if (c != null) totalAllCostUsd += c;
    }
  }

  const frames = turns.slice(0, 200).map((t, idx) => {
    const reqs = t.requests || [];
    let turnTokens = 0;
    let turnCostUsd = 0;
    let contextTokens = 0;
    let totalInputSum = 0;
    let cacheReadSum = 0;
    let tpsSum = 0;
    let tpsCnt = 0;
    let cacheDrop = false;
    let modelChanged = false;
    let explicitCompacted = Boolean(t.compacted);
    let implicitCompacted = false;

    for (const r of reqs) {
      turnTokens += r.totalTokens || 0;
      const c = estimateRequestCost(r, customPricing);
      if (c != null) turnCostUsd += c;
      const inTok = r.totalInputTokens || 0;
      if (inTok > contextTokens) contextTokens = inTok;
      // Detect sharp drop ONLY when a later request drops relative to an earlier request (order-sensitive)
      if (!r.modelChanged && prevSessionInputTokens >= 60_000 && inTok > 0 && inTok <= prevSessionInputTokens * 0.45) {
        implicitCompacted = true;
      }
      if (inTok > 0) prevSessionInputTokens = inTok;
      totalInputSum += inTok;
      cacheReadSum += r.cacheReadTokens || 0;
      if (r.tps != null) { tpsSum += r.tps; tpsCnt += 1; }
      if (r.cacheDrop) cacheDrop = true;
      if (r.compacted) explicitCompacted = true;
      if (r.modelChanged) modelChanged = true;
    }
    const endContextTokens = reqs.length ? (reqs[reqs.length - 1].totalInputTokens || contextTokens) : contextTokens;
    cumulativeTokens += turnTokens;
    cumulativeCostUsd += turnCostUsd;

    const toolCountMap = new Map();
    for (const tc of t.toolCalls || []) {
      const n = safeStr(tc.name, 'tool');
      toolCountMap.set(n, (toolCountMap.get(n) || 0) + 1);
    }
    const toolSummary = [...toolCountMap.entries()]
      .map(([name, count]) => ({ name, label: TOOL_LABELS[name] || name, count }))
      .sort((a, b) => b.count - a.count);

    const toolCalls = (t.toolCalls || []).slice(0, 12).map(tc => ({
      name: safeStr(tc.name, 'tool'),
      status: safeStr(tc.status, 'called'),
      preview: redactSensitiveText(humanizeToolPreview(tc.name, tc.input))
    }));
    const incompleteTools = (t.toolCalls || []).filter(tc => tc.status !== 'completed').length;
    const durationMs = t.durationMs ?? (t.completedAtMs && t.startedAtMs ? Math.max(0, t.completedAtMs - t.startedAtMs) : null);

    const flags = [];
    if (explicitCompacted || implicitCompacted) flags.push('compacted');
    if (cacheDrop) flags.push('cacheDrop');
    if (modelChanged) flags.push('modelChanged');
    if (durationMs != null && durationMs >= 25_000) flags.push('slowTurn');
    if (incompleteTools > 0) flags.push('incompleteTools');

    const rawUser = redactSensitiveText(safeStr(t.userMessages?.[0]));
    const rawAssistant = redactSensitiveText(safeStr(t.assistantMessages?.[0]));
    const userText = cleanSessionTitle(rawUser, '', 240) || '';
    const assistantText = rawAssistant.replace(/\s+/g, ' ').trim().slice(0, 600);
    const reasoningPreview = redactSensitiveText(safeStr(t.reasoningSummaries?.[0])).replace(/\s+/g, ' ').trim().slice(0, 240);

    return {
      index: idx + 1,
      turnId: safeStr(t.turnId, `turn-${idx + 1}`),
      timestampMs: t.startedAtMs || reqs[0]?.timestampMs || 0,
      durationMs,
      model: safeStr(t.model || reqs[reqs.length - 1]?.model, '--'),
      effort: safeStr(t.effort),
      userText,
      assistantText,
      reasoningPreview,
      toolCount: t.toolCalls?.length || 0,
      toolSummary,
      toolCalls,
      requestCount: reqs.length,
      turnTokens,
      cumulativeTokens,
      turnCostUsd: Number(turnCostUsd.toFixed(4)),
      cumulativeCostUsd: Number(cumulativeCostUsd.toFixed(4)),
      contextTokens,
      endContextTokens,
      contextPercent: ctxMax > 0 && endContextTokens > 0 ? Math.min(100, Number(((endContextTokens / ctxMax) * 100).toFixed(1))) : null,
      cacheHitPercent: totalInputSum > 0 ? Number(Math.min(100, (cacheReadSum / totalInputSum) * 100).toFixed(1)) : null,
      tps: tpsCnt > 0 ? Number((tpsSum / tpsCnt).toFixed(1)) : null,
      flags
    };
  });

  return {
    threadId: parsed?.meta?.threadId || '',
    totalTurns: turns.length,
    truncated: turns.length > 200,
    totalFrames: frames.length,
    totalTokens: totalAllTokens,
    totalCostUsd: Number(totalAllCostUsd.toFixed(4)),
    maxContextTokens: ctxMax,
    frames
  };
}

function estimateTokensFromChars(chars) {
  return Math.max(0, Math.round(chars / 3.6));
}

function splitSystemWrappers(text) {
  const raw = safeStr(text);
  if (!raw) return { systemChars: 0, cleanChars: 0 };
  let sysChars = 0;
  const withoutTags = raw.replace(
    /<(environment_context|permissions|instructions|AGENTS|send_user_message|user_instructions)(?:\s+[^>]*)?>[\s\S]*?<\/\1>/gi,
    m => { sysChars += m.length; return ''; }
  );
  const withoutAgents = withoutTags.replace(/^#\s*AGENTS\.md\b[\s\S]{0,4000}?(?=\n\n|$)/im, m => {
    sysChars += m.length;
    return '';
  });
  sysChars = Math.min(raw.length, sysChars);
  return { systemChars: sysChars, cleanChars: Math.max(0, withoutAgents.length) };
}

/**
 * Feature 3: Context DNA Anatomy
 */
export function buildContextAnatomy({ parsed } = {}) {
  const allTurns = parsed?.turns || [];
  // Focus on turns from the latest compaction onward so pre-compaction history doesn't distort active context anatomy
  let startTurnIdx = 0;
  for (let i = allTurns.length - 1; i >= 0; i--) {
    if (allTurns[i]?.compacted || (allTurns[i]?.requests || []).some(r => r.compacted)) {
      startTurnIdx = i;
      break;
    }
  }
  const turns = startTurnIdx > 0 ? allTurns.slice(startTurnIdx) : allTurns;
  const rawCounts = { system: 0, user: 0, tools: 0, assistant: 0, reasoning: 0 };
  const culprits = [];
  const toolGroupMap = new Map();
  let totalToolCalls = 0;

  for (let i = 0; i < turns.length; i++) {
    const t = turns[i];
    const turnIdx = startTurnIdx + i + 1;
    for (const msg of t.userMessages || []) {
      const { systemChars, cleanChars } = splitSystemWrappers(msg);
      const sysTok = estimateTokensFromChars(systemChars);
      const usrTok = estimateTokensFromChars(cleanChars);
      rawCounts.system += sysTok;
      rawCounts.user += usrTok;
      if (sysTok > 80) {
        culprits.push({ turnIndex: turnIdx, category: 'system', name: '系统/指令注入块', estTokens: sysTok, preview: '环境参数或规则前缀注入' });
      }
      if (usrTok > 80) {
        culprits.push({ turnIndex: turnIdx, category: 'user', name: '用户提问文本', estTokens: usrTok, preview: cleanSessionTitle(redactSensitiveText(msg), '', 68) });
      }
    }
    for (const msg of t.assistantMessages || []) {
      const safeMsg = redactSensitiveText(safeStr(msg));
      const tok = estimateTokensFromChars(safeStr(msg).length);
      rawCounts.assistant += tok;
      if (tok > 120) {
        culprits.push({ turnIndex: turnIdx, category: 'assistant', name: '模型正文回复', estTokens: tok, preview: safeMsg.replace(/\s+/g, ' ').slice(0, 68) });
      }
    }
    for (const r of t.reasoningSummaries || []) {
      rawCounts.reasoning += estimateTokensFromChars(safeStr(r).length);
    }
    for (const tc of t.toolCalls || []) {
      totalToolCalls += 1;
      const tName = safeStr(tc.name, 'tool');
      const chars = safeStr(tc.input).length + safeStr(tc.output).length;
      const tok = estimateTokensFromChars(chars);
      rawCounts.tools += tok;

      let grp = toolGroupMap.get(tName);
      if (!grp) {
        grp = { name: tName, label: TOOL_LABELS[tName] || tName, count: 0, estTokens: 0 };
        toolGroupMap.set(tName, grp);
      }
      grp.count += 1;
      grp.estTokens += tok;

      if (tok > 100) {
        culprits.push({
          turnIndex: turnIdx,
          category: 'tools',
          name: TOOL_LABELS[tName] || tName,
          estTokens: tok,
          preview: redactSensitiveText(humanizeToolPreview(tName, tc.input || tc.output))
        });
      }
    }
  }

  const rawTotal = rawCounts.system + rawCounts.user + rawCounts.tools + rawCounts.assistant + rawCounts.reasoning;
  const reportedCtx = parsed?.latestContext?.usedTokens || 0;
  const ctxUsed = reportedCtx > 0 ? reportedCtx : rawTotal;

  // Calibrate so sum(calibrated) === ctxUsed without double-counting the unexplained gap
  const calibrated = { system: 0, user: 0, tools: 0, assistant: 0, reasoning: 0 };
  let calScale = 1;
  if (rawTotal <= 0) {
    calibrated.system = ctxUsed;
  } else if (ctxUsed > rawTotal) {
    const gap = ctxUsed - rawTotal;
    const sysExtra = gap * 0.25;
    calScale = (rawTotal + gap * 0.75) / rawTotal;
    calibrated.system = Math.round(rawCounts.system * calScale + sysExtra);
    calibrated.user = Math.round(rawCounts.user * calScale);
    calibrated.tools = Math.round(rawCounts.tools * calScale);
    calibrated.assistant = Math.round(rawCounts.assistant * calScale);
    calibrated.reasoning = Math.round(rawCounts.reasoning * calScale);
  } else {
    calScale = ctxUsed / rawTotal;
    calibrated.system = Math.round(rawCounts.system * calScale);
    calibrated.user = Math.round(rawCounts.user * calScale);
    calibrated.tools = Math.round(rawCounts.tools * calScale);
    calibrated.assistant = Math.round(rawCounts.assistant * calScale);
    calibrated.reasoning = Math.round(rawCounts.reasoning * calScale);
  }
  const totalEst = Math.max(1, Object.values(calibrated).reduce((a, b) => a + b, 0));

  const meta = [
    { key: 'system', label: '系统与规则', color: '#7c6ff9' },
    { key: 'tools', label: '工具调用与输出', color: '#10b981' },
    { key: 'assistant', label: '模型历史回复', color: '#3b82f6' },
    { key: 'user', label: '用户输入消息', color: '#f59e0b' },
    { key: 'reasoning', label: '思考摘要', color: '#ec4899' }
  ];
  const segments = meta.map(m => ({
    key: m.key,
    label: m.label,
    color: m.color,
    estTokens: calibrated[m.key],
    sharePercent: Number(((calibrated[m.key] / totalEst) * 100).toFixed(1))
  }));

  const toolRawTotal = Math.max(1, rawCounts.tools);
  const toolBreakdown = [...toolGroupMap.values()]
    .map(g => ({
      ...g,
      estTokens: Math.round(g.estTokens * calScale),
      sharePercent: Number(((g.estTokens / toolRawTotal) * 100).toFixed(1))
    }))
    .sort((a, b) => b.estTokens - a.estTokens)
    .slice(0, 6);

  culprits.sort((a, b) => b.estTokens - a.estTokens);
  const topCulprits = culprits.slice(0, 6).map(c => {
    const est = Math.round(c.estTokens * calScale);
    return {
      ...c,
      estTokens: est,
      sharePercent: Number(((est / totalEst) * 100).toFixed(1))
    };
  });

  const topSeg = [...segments].sort((a, b) => b.sharePercent - a.sharePercent)[0];
  const summary = topSeg
    ? `本会话 ${topSeg.sharePercent}% 的记忆空间消耗在「${topSeg.label}」${topSeg.key === 'tools' ? `（累计 ${totalToolCalls} 次工具调用）` : ''}。`
    : '暂无记忆构成数据。';

  return {
    threadId: parsed?.meta?.threadId || '',
    totalEstimatedTokens: totalEst,
    totalToolCalls,
    reportedContextTokens: parsed?.latestContext?.usedTokens || null,
    maxContextTokens: parsed?.latestContext?.maxTokens || 258400,
    summary,
    segments,
    toolBreakdown,
    topCulprits
  };
}

const SECRET_RULES = [
  { id: 'pem-private-key', label: 'PEM 私钥块', severity: 'critical', re: /-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----(?:[\s\S]{0,4000}?(?:-----END [A-Z0-9 ]*PRIVATE KEY-----|$))?/g },
  { id: 'db-uri-cred', label: '数据库连接含明文密码', severity: 'critical', re: /\b(?:mongodb(?:\+srv)?|postgres(?:ql)?|mysql|redis(?:s)?|amqp):\/\/[^:\s/@"']+:[^@\s/"']+@/gi },
  { id: 'openai-key', label: 'API Key (sk-*)', severity: 'critical', re: /\bsk-(?!ssh-)(?:(?:proj|ant|live|test|svcacct|admin)-[A-Za-z0-9_-]{16,}|(?![a-z]+(?:-[a-z]+)+\b)[A-Za-z0-9_-]{20,})(?!@openssh\.com)\b/g },
  { id: 'aws-key', label: 'AWS Access Key', severity: 'critical', re: /\b(?:AKIA|ASIA)[0-9A-Z]{16}\b/g },
  { id: 'github-pat', label: 'GitHub Token', severity: 'critical', re: /\b(?:gh[pousr]_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,})\b/g },
  { id: 'google-api-key', label: 'Google API Key', severity: 'critical', re: /\bAIza[0-9A-Za-z_-]{30,}\b/g },
  { id: 'slack-token', label: 'Slack Token', severity: 'critical', re: /\bxox[baprs]-[A-Za-z0-9-]{10,}\b/g },
  { id: 'bearer-token', label: 'Bearer Token', severity: 'high', re: /\bBearer\s+[A-Za-z0-9._+/=-]{24,}/gi }
];

const RISKY_CMD_RULES = [
  { id: 'rm-rf', label: '强制递归删除 (rm -rf)', severity: 'high', re: /\brm\s+(?:-(?:[a-zA-Z]*r[a-zA-Z]*f|[a-zA-Z]*f[a-zA-Z]*r)|-r\s+-f|-f\s+-r|--recursive\s+--force|--force\s+--recursive)\b[^\n;]{0,40}/g },
  { id: 'git-force-push', label: '强推分支 (git push --force/-f)', severity: 'high', re: /\bgit\s+push\b[^\n;]{0,60}(?:--force(?!-with-lease\b)|\s-[a-zA-Z]*f\b)/g },
  { id: 'git-reset-hard', label: '硬回滚工作区 (git reset --hard)', severity: 'medium', re: /\bgit\s+reset\s+--hard\b/g },
  { id: 'curl-pipe-sh', label: '管道直接执行远程脚本 (curl | sh)', severity: 'high', re: /\b(?:curl|wget)\s+[^|\n;]{4,120}\|\s*(?:sudo\s+)?(?:ba|z)?sh\b/g },
  { id: 'chmod-777', label: '全局可写权限 (chmod 777)', severity: 'medium', re: /\bchmod\s+(?:-R\s+)?777\b/g },
  { id: 'drop-sql', label: '毁库删表 SQL (DROP TABLE/DATABASE)', severity: 'high', re: /\bDROP\s+(?:TABLE|DATABASE)\b/gi }
];

export function maskSecretValue(raw) {
  const s = safeStr(raw);
  if (!s) return '***';
  if (s.includes('PRIVATE KEY')) return '[PEM PRIVATE KEY REDACTED]';
  if (s.includes('://')) {
    return s.replace(/:\/\/([^:\s/@"']+):([^@\s/"']+)@/, '://$1:***@');
  }
  if (/^Bearer\s+/i.test(s)) {
    const tok = s.replace(/^Bearer\s+/i, '');
    return `Bearer ${tok.slice(0, 4)}***${tok.slice(-3)}`;
  }
  if (s.length <= 10) return `${s.slice(0, 2)}***`;
  return `${s.slice(0, 4)}***${s.slice(-3)}`;
}

function redactAllSecretsInLine(text) {
  let out = safeStr(text);
  for (const r of SECRET_RULES) {
    r.re.lastIndex = 0;
    out = out.replace(r.re, match => maskSecretValue(match));
  }
  out = redactSensitiveText(out);
  return out.replace(/\\n|\\t|\s+/g, ' ').trim();
}

const sessionSecurityCache = new WeakMap();

function scanSessionSecurityRaw(sess) {
  if (sess && typeof sess === 'object') {
    const hit = sessionSecurityCache.get(sess);
    if (hit) return hit;
  }

  const tid = sess?.meta?.threadId || '';
  const rawUser0 = safeStr(sess?.turns?.[0]?.userMessages?.[0]);
  // Redact FULL text BEFORE slicing title so severed secrets cannot leak prefixes
  const sessTitle = cleanSessionTitle(redactAllSecretsInLine(rawUser0), tid || 'session', 72) || (tid || 'session');
  const turns = sess?.turns || [];
  const rawFindings = [];

  for (let ti = 0; ti < turns.length; ti++) {
    const turn = turns[ti];
    const tTs = turn.startedAtMs || 0;
    const textBuckets = [];
    for (const u of turn.userMessages || []) textBuckets.push({ source: 'user', text: safeStr(u), scanRisky: false });
    for (const a of turn.assistantMessages || []) textBuckets.push({ source: 'assistant', text: safeStr(a), scanRisky: false });
    for (const rs of turn.reasoningSummaries || []) textBuckets.push({ source: 'thinking', text: safeStr(rs), scanRisky: false });
    for (const tc of turn.toolCalls || []) {
      const isShell = /exec|shell|command|bash|zsh/i.test(safeStr(tc.name));
      textBuckets.push({ source: `tool:${safeStr(tc.name, 'tool')}`, text: safeStr(tc.input), scanRisky: isShell });
      if (tc.output) textBuckets.push({ source: `output:${safeStr(tc.name, 'tool')}`, text: safeStr(tc.output), scanRisky: false });
    }

    for (const b of textBuckets) {
      if (!b.text) continue;
      // Redact FULL bucket text ONCE before slicing any preview window
      let redactedBucket = null;
      const getRedactedBucket = () => {
        if (redactedBucket == null) redactedBucket = redactAllSecretsInLine(b.text);
        return redactedBucket;
      };

      for (const rule of SECRET_RULES) {
        rule.re.lastIndex = 0;
        let matchCount = 0;
        let m;
        while ((m = rule.re.exec(b.text)) !== null && matchCount < 5) {
          matchCount += 1;
          const maskedMatch = maskSecretValue(m[0]);
          const fullSafe = getRedactedBucket();
          const pos = fullSafe.indexOf(maskedMatch);
          const previewStart = pos >= 0 ? Math.max(0, pos - 40) : 0;
          const maskedPreview = fullSafe.slice(previewStart, previewStart + 120);
          rawFindings.push({
            turnTs: tTs,
            threadId: tid,
            title: sessTitle,
            turnIndex: ti + 1,
            kind: 'secret',
            ruleId: rule.id,
            ruleLabel: rule.label,
            severity: rule.severity,
            source: b.source,
            maskedMatch,
            maskedPreview
          });
          if (m[0].length === 0) rule.re.lastIndex += 1;
        }
      }
      if (b.scanRisky) {
        for (const rule of RISKY_CMD_RULES) {
          rule.re.lastIndex = 0;
          let m;
          let rc = 0;
          while ((m = rule.re.exec(b.text)) !== null && rc < 3) {
            rc += 1;
            const safeCmd = redactAllSecretsInLine(m[0]);
            rawFindings.push({
              turnTs: tTs,
              threadId: tid,
              title: sessTitle,
              turnIndex: ti + 1,
              kind: 'risky-cmd',
              ruleId: rule.id,
              ruleLabel: rule.label,
              severity: rule.severity,
              source: b.source,
              maskedMatch: safeCmd.slice(0, 48),
              maskedPreview: safeCmd.slice(0, 120)
            });
            if (m[0].length === 0) rule.re.lastIndex += 1;
          }
        }
      }
    }
  }

  const entry = {
    turnTimestamps: turns.map(t => t.startedAtMs || 0),
    rawFindings
  };
  if (sess && typeof sess === 'object') sessionSecurityCache.set(sess, entry);
  return entry;
}

const SEVERITY_RANK = { critical: 3, high: 2, medium: 1 };

/**
 * Feature 4: Local Secret & Risk Guard Radar
 * Strictly scans parsed session objects in memory and masks EVERY matched secret before returning.
 */
export function buildSecurityRadar({
  parsedSessions = null,
  scanner = null,
  quota = null,
  range = 'all',
  cache = null,
  paths = null,
  profiler = null,
  now = Date.now()
} = {}) {
  const safeRange = ['weeklyQuota', 'today', '24h', 'yesterday', '7d', '30d', 'all'].includes(range) ? range : 'all';
  const cacheKey = cache && paths ? `pf:security:${safeRange}:${quota?.weekly?.resetsAt || 0}` : '';
  if (cacheKey) {
    const hit = cache.get(cacheKey, paths);
    if (hit) {
      profiler?.recordCache?.('insights', true);
      return hit;
    }
    profiler?.recordCache?.('insights', false);
  }

  const sessions = Array.isArray(parsedSessions) ? parsedSessions : (scanner ? scanner.scanAll({ includeArchived: true }) : []);
  const win = resolveRangeWindow(safeRange, quota, now);
  const allMatched = [];
  const bySeverity = { critical: 0, high: 0, medium: 0 };
  let secretCount = 0;
  let riskyCmdCount = 0;
  let scannedTurns = 0;

  for (const sess of sessions) {
    const scanned = scanSessionSecurityRaw(sess);
    for (const tTs of scanned.turnTimestamps) {
      if (win.startMs > 0 && tTs <= 0) continue;
      if (tTs > 0 && (tTs < win.startMs || tTs > win.endMs)) continue;
      scannedTurns += 1;
    }
    for (const rf of scanned.rawFindings) {
      if (win.startMs > 0 && rf.turnTs <= 0) continue;
      if (rf.turnTs > 0 && (rf.turnTs < win.startMs || rf.turnTs > win.endMs)) continue;
      if (rf.kind === 'secret') secretCount += 1;
      else riskyCmdCount += 1;
      bySeverity[rf.severity] += 1;
      allMatched.push(rf);
    }
  }

  allMatched.sort((a, b) => (SEVERITY_RANK[b.severity] || 0) - (SEVERITY_RANK[a.severity] || 0) || (b.turnTs - a.turnTs));
  const findings = allMatched.slice(0, 60).map(({ turnTs: _, ...cleanFinding }) => cleanFinding);

  const penalty = bySeverity.critical * 16 + bySeverity.high * 7 + bySeverity.medium * 3;
  const score = Math.max(0, Math.min(100, 100 - Math.min(100, penalty)));
  const grade = score >= 95 ? 'S' : score >= 85 ? 'A' : score >= 70 ? 'B' : score >= 50 ? 'C' : 'D';

  const result = {
    range: safeRange,
    score,
    grade,
    scannedTurns,
    totalFindings: secretCount + riskyCmdCount,
    secretCount,
    riskyCmdCount,
    bySeverity,
    findings
  };
  if (cacheKey) cache.set(cacheKey, result, paths);
  return result;
}

const WORKTREE_CACHE_TTL_MS = 15_000;
const worktreeCache = new Map();
const worktreeInFlight = new Map();

export function clearWorktreesCache() {
  worktreeCache.clear();
  worktreeInFlight.clear();
}

function findGitDirsUnder(baseDir, maxDepth = 3) {
  const found = [];
  if (!baseDir || !existsSync(baseDir)) return found;
  function walk(dir, depth) {
    if (depth > maxDepth || found.length >= 24) return;
    let entries;
    try {
      entries = readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    if (entries.some(e => e.name === '.git')) {
      found.push(dir);
      return;
    }
    if (depth === maxDepth) return;
    for (const e of entries) {
      if (!e.isDirectory() || e.name.startsWith('.')) continue;
      walk(join(dir, e.name), depth + 1);
    }
  }
  walk(baseDir, 0);
  return found;
}

async function runGitQuick(cwd, args) {
  const { stdout } = await execFileAsync('git', ['--no-optional-locks', ...args], {
    cwd,
    timeout: 1500,
    maxBuffer: 1024 * 1024,
    env: { ...process.env, GIT_OPTIONAL_LOCKS: '0', GIT_TERMINAL_PROMPT: '0' }
  });
  return String(stdout || '');
}

async function inspectOneWorktree(dir, { codexWorktreesDir, sessionsByCwd }) {
  try {
    const st = statSync(dir);
    if (!st.isDirectory()) return null;
  } catch {
    return null;
  }
  try {
    const root = (await runGitQuick(dir, ['rev-parse', '--show-toplevel'])).trim();
    let realRoot = root;
    try { realRoot = realpathSync(root); } catch {}
    const branch = (await runGitQuick(dir, ['rev-parse', '--abbrev-ref', 'HEAD']).catch(() => 'HEAD (unborn)')).trim() || 'HEAD';
    const headSha = (await runGitQuick(dir, ['rev-parse', '--short', 'HEAD']).catch(() => '')).trim();
    const statusRaw = await runGitQuick(dir, ['status', '--porcelain']).catch(() => '');
    const lines = statusRaw ? statusRaw.split(/\r?\n/).filter(Boolean) : [];
    let stagedCount = 0;
    let modifiedCount = 0;
    let untrackedCount = 0;
    for (const line of lines) {
      if (line.startsWith('??')) {
        untrackedCount += 1;
      } else {
        if (line[0] && line[0] !== ' ') stagedCount += 1;
        if (line[1] && line[1] !== ' ') modifiedCount += 1;
      }
    }
    const logOut = await runGitQuick(dir, ['log', '-1', '--format=%cr\t%s']).catch(() => '');
    const [lastCommitRel = '', lastCommitSubject = ''] = logOut.trim().split('\t');
    const isCodexWorktree = Boolean(codexWorktreesDir && (dir.startsWith(codexWorktreesDir) || realRoot.startsWith(codexWorktreesDir)));
    const linkedSessions = (sessionsByCwd.get(dir) || sessionsByCwd.get(root) || sessionsByCwd.get(realRoot) || []).slice(0, 4);

    return {
      path: root,
      root: realRoot,
      worktreeName: basename(realRoot),
      repoName: basename(realRoot),
      branch,
      headSha,
      isCodexWorktree,
      stagedCount,
      modifiedCount,
      untrackedCount,
      dirtyTotal: lines.length,
      statusPreview: lines.slice(0, 12),
      lastCommitRel,
      lastCommitSubject: lastCommitSubject.slice(0, 80),
      linkedSessions
    };
  } catch {
    return null;
  }
}

/**
 * Feature 5: Multi-Repo Git Worktree Command Center
 */
export async function inspectAllWorktrees({ paths, force = false, profiler = null } = {}) {
  const codexHome = safeStr(paths?.codexHome);
  const cacheKey = codexHome || '__default__';
  const cached = !force ? worktreeCache.get(cacheKey) : null;
  if (cached && Date.now() - cached.ts <= WORKTREE_CACHE_TTL_MS) {
    profiler?.recordCache?.('worktrees', true);
    return cached.value;
  }
  profiler?.recordCache?.('worktrees', false);

  const pending = worktreeInFlight.get(cacheKey);
  if (pending) return await pending;

  const job = (async () => {
    const codexWorktreesDir = codexHome ? join(codexHome, 'worktrees') : '';
    const candidateSet = new Set(findGitDirsUnder(codexWorktreesDir, 3));
    const sessionsByCwd = new Map();

    try {
      const threads = listThreads(paths, { limit: 120, includeArchived: false });
      for (const t of threads) {
        if (!t.cwd) continue;
        if (!sessionsByCwd.has(t.cwd)) sessionsByCwd.set(t.cwd, []);
        sessionsByCwd.get(t.cwd).push({ threadId: t.id, title: cleanSessionTitle(t.title, t.id) });
        if (candidateSet.size < 24 && existsSync(t.cwd)) {
          candidateSet.add(t.cwd);
        }
      }
    } catch {}

    const candidates = [...candidateSet].slice(0, 24);
    const results = [];
    const concurrency = 4;
    let cursor = 0;

    async function worker() {
      while (cursor < candidates.length) {
        const idx = cursor++;
        const item = await inspectOneWorktree(candidates[idx], { codexWorktreesDir, sessionsByCwd });
        if (item) results.push(item);
      }
    }
    await Promise.all(Array.from({ length: Math.min(concurrency, Math.max(1, candidates.length)) }, () => worker()));

    // Deduplicate by resolved repo root keeping codex worktrees first and merging linked sessions
    const dedup = new Map();
    for (const r of results) {
      const key = r.root || r.path;
      const prev = dedup.get(key);
      if (!prev) {
        dedup.set(key, r);
      } else if (r.isCodexWorktree && !prev.isCodexWorktree) {
        dedup.set(key, r);
      }
    }
    const items = [...dedup.values()].sort((a, b) => {
      if ((b.dirtyTotal > 0) !== (a.dirtyTotal > 0)) return b.dirtyTotal > 0 ? 1 : -1;
      if (b.isCodexWorktree !== a.isCodexWorktree) return b.isCodexWorktree ? 1 : -1;
      return b.dirtyTotal - a.dirtyTotal;
    });

    const value = {
      total: items.length,
      dirtyRepos: items.filter(i => i.dirtyTotal > 0).length,
      codexWorktrees: items.filter(i => i.isCodexWorktree).length,
      items
    };

    worktreeCache.set(cacheKey, { ts: Date.now(), value });
    if (worktreeCache.size > 8) {
      const oldest = worktreeCache.keys().next().value;
      if (oldest) worktreeCache.delete(oldest);
    }
    return value;
  })();

  worktreeInFlight.set(cacheKey, job);
  try {
    return await job;
  } finally {
    if (worktreeInFlight.get(cacheKey) === job) worktreeInFlight.delete(cacheKey);
  }
}
