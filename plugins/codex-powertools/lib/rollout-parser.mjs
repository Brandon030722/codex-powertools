import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { basename, join } from 'node:path';

const ROLLOUT_FILE_RE = /^rollout-.*\.jsonl$/;
const UUID_AT_END_RE = /([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\.jsonl$/i;

export function extractThreadIdFromFilename(filePath) {
  const m = UUID_AT_END_RE.exec(basename(filePath));
  return m ? m[1] : '';
}

export function listRolloutFiles(dirs = []) {
  const files = [];
  const seen = new Set();

  function walk(dir, depth = 0) {
    if (!dir || !existsSync(dir) || depth > 5) return;
    let entries;
    try {
      entries = readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      const full = join(dir, entry.name);
      if (entry.isDirectory()) {
        walk(full, depth + 1);
      } else if (entry.isFile() && ROLLOUT_FILE_RE.test(entry.name)) {
        if (!seen.has(full)) {
          seen.add(full);
          files.push(full);
        }
      }
    }
  }

  for (const dir of dirs) walk(dir, 0);
  return files;
}

function parseTimestampMs(ts, fallback = 0) {
  if (typeof ts === 'number' && Number.isFinite(ts)) {
    return ts > 1e12 ? ts : ts * 1000;
  }
  if (typeof ts === 'string' && ts) {
    const ms = Date.parse(ts);
    if (Number.isFinite(ms)) return ms;
  }
  return fallback;
}

/**
 * Exact Codex token accounting:
 * - In Codex telemetry (`token_usage_record` and `event_msg:token_count`),
 *   `input_tokens` INCLUDES `cached_input_tokens`.
 * - `output_tokens` INCLUDES `reasoning_output_tokens`.
 */
export function normalizeUsageNumbers(usage) {
  if (!usage || typeof usage !== 'object') {
    return {
      totalInputTokens: 0,
      cacheReadTokens: 0,
      cacheWriteTokens: 0,
      newInputTokens: 0,
      outputTokens: 0,
      reasoningTokens: 0,
      totalTokens: 0,
      cacheHitPercent: null
    };
  }
  const totalInputTokens = Math.max(0, Number(usage.input_tokens ?? usage.inputTokens) || 0);
  const cacheReadTokens = Math.max(0, Number(usage.cached_input_tokens ?? usage.cachedInputTokens) || 0);
  const cacheWriteTokens = Math.max(0, Number(usage.cache_write_input_tokens ?? usage.cacheWriteInputTokens) || 0);
  const newInputTokens = Math.max(0, totalInputTokens - cacheReadTokens - cacheWriteTokens);
  const outputTokens = Math.max(0, Number(usage.output_tokens ?? usage.outputTokens) || 0);
  const reasoningTokens = Math.max(0, Number(usage.reasoning_output_tokens ?? usage.reasoningOutputTokens) || 0);
  const totalTokens = Math.max(totalInputTokens + outputTokens, Number(usage.total_tokens ?? usage.totalTokens) || 0);
  const cacheHitPercent = totalInputTokens > 0
    ? Number(Math.min(100, (cacheReadTokens / totalInputTokens) * 100).toFixed(1))
    : null;

  return {
    totalInputTokens,
    cacheReadTokens,
    cacheWriteTokens,
    newInputTokens,
    outputTokens,
    reasoningTokens,
    totalTokens,
    cacheHitPercent
  };
}

export function normalizeRateLimits(limits) {
  if (!limits || typeof limits !== 'object') return null;
  const out = {};
  for (const win of [limits.primary, limits.secondary]) {
    if (!win || typeof win !== 'object') continue;
    const mins = Number(win.window_minutes ?? win.windowDurationMins);
    const usedPercent = Number(win.used_percent ?? win.usedPercent);
    const resetsAt = Number(win.resets_at ?? win.resetsAt);
    if (!Number.isFinite(usedPercent)) continue;
    const key = mins === 300 ? 'fiveHour' : mins === 10080 ? 'weekly' : null;
    if (!key || out[key]) continue;
    const clampedUsed = Math.max(0, Math.min(100, usedPercent));
    out[key] = {
      usedPercent: clampedUsed,
      remainingPercent: Number((100 - clampedUsed).toFixed(1)),
      remainingFraction: Math.max(0, Math.min(1, 1 - clampedUsed / 100)),
      windowMinutes: mins,
      resetsAt: Number.isFinite(resetsAt) && resetsAt > 0 ? resetsAt : null
    };
  }
  if (!out.fiveHour && !out.weekly) return null;
  return {
    ...out,
    planType: limits.plan_type ?? limits.planType ?? null,
    limitId: limits.limit_id ?? limits.limitId ?? 'codex'
  };
}

function extractTextFromMessageContent(content) {
  if (typeof content === 'string') return content;
  if (!Array.isArray(content)) return '';
  const parts = [];
  for (const block of content) {
    if (!block) continue;
    if (typeof block === 'string') parts.push(block);
    else if (typeof block.text === 'string') parts.push(block.text);
    else if (typeof block.input_text === 'string') parts.push(block.input_text);
    else if (typeof block.output_text === 'string') parts.push(block.output_text);
  }
  return parts.join('\n').trim();
}

export function parseRolloutText(rawText, filePath = '') {
  const lines = String(rawText || '').split(/\r?\n/);
  const fallbackId = extractThreadIdFromFilename(filePath);

  const meta = {
    threadId: fallbackId,
    sessionId: fallbackId,
    cwd: '',
    source: '',
    originator: '',
    cliVersion: '',
    modelProvider: 'openai',
    gitBranch: '',
    startedAtMs: 0,
    updatedAtMs: 0
  };

  const turnsById = new Map();
  const orderedTurns = [];
  const rawTokenRecords = [];
  const fallbackTokenCounts = [];
  const compactedEvents = [];
  const turnLastBoundaryTs = new Map();
  const turnFirstResponseTs = new Map();
  const fallbackLastBoundaryTs = new Map();
  const fallbackFirstResponseTs = new Map();
  let currentTurnId = '';
  let currentModel = '';
  let currentEffort = '';
  let latestContextWindow = null;
  let latestContext = null;
  let latestRateLimits = null;
  let latestRateLimitsObservedAt = 0;
  const rateLimitSamples = [];
  let lastRlSampleKey = '';
  let lastRlSampleTs = 0;

  const markBoundary = (turnId, ts) => {
    if (!turnId || !(ts > 0)) return;
    turnLastBoundaryTs.set(turnId, ts);
    turnFirstResponseTs.delete(turnId);
    fallbackLastBoundaryTs.set(turnId, ts);
    fallbackFirstResponseTs.delete(turnId);
  };

  const markFirstResponse = (turnId, ts) => {
    if (!turnId || !(ts > 0)) return;
    if (!turnFirstResponseTs.has(turnId)) turnFirstResponseTs.set(turnId, ts);
    if (!fallbackFirstResponseTs.has(turnId)) fallbackFirstResponseTs.set(turnId, ts);
  };

  const ensureTurn = (turnId, timestampMs) => {
    const id = turnId || '__default__';
    let turn = turnsById.get(id);
    if (!turn) {
      turn = {
        turnId: id,
        startedAtMs: timestampMs || 0,
        completedAtMs: 0,
        durationMs: null,
        ttftMs: null,
        model: currentModel,
        effort: currentEffort,
        cwd: meta.cwd,
        compacted: false,
        userMessages: [],
        assistantMessages: [],
        reasoningSummaries: [],
        toolCalls: [],
        requests: []
      };
      turnsById.set(id, turn);
      orderedTurns.push(turn);
    }
    return turn;
  };

  let prevModel = '';

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    if (!line) continue;
    let ev;
    try {
      ev = JSON.parse(line);
    } catch {
      continue;
    }
    if (!ev || typeof ev !== 'object') continue;
    const tsMs = parseTimestampMs(ev.timestamp, meta.updatedAtMs);
    if (tsMs > 0) {
      if (!meta.startedAtMs || tsMs < meta.startedAtMs) meta.startedAtMs = tsMs;
      if (tsMs > meta.updatedAtMs) meta.updatedAtMs = tsMs;
    }

    const p = ev.payload;

    if (ev.type === 'session_meta' && p) {
      if (p.id || p.session_id) meta.threadId = p.id || p.session_id;
      if (p.session_id) meta.sessionId = p.session_id;
      if (p.cwd) meta.cwd = p.cwd;
      if (p.source) meta.source = typeof p.source === 'string' ? p.source : JSON.stringify(p.source);
      if (p.originator) meta.originator = p.originator;
      if (p.cli_version) meta.cliVersion = p.cli_version;
      if (p.model_provider) meta.modelProvider = p.model_provider;
      if (p.git?.branch) meta.gitBranch = p.git.branch;
      continue;
    }

    if (ev.type === 'turn_context' && p) {
      currentTurnId = p.turn_id || currentTurnId;
      if (p.model) currentModel = p.model;
      if (p.effort) currentEffort = p.effort;
      if (p.cwd && !meta.cwd) meta.cwd = p.cwd;
      const turn = ensureTurn(currentTurnId, tsMs);
      if (p.model) turn.model = p.model;
      if (p.effort) turn.effort = p.effort;
      if (p.cwd) turn.cwd = p.cwd;
      continue;
    }

    if (ev.type === 'event_msg' && p) {
      if (p.type === 'task_started') {
        currentTurnId = p.turn_id || currentTurnId;
        if (Number.isFinite(p.model_context_window) && p.model_context_window > 0) {
          latestContextWindow = p.model_context_window;
        }
        const startedMs = parseTimestampMs(p.started_at, tsMs);
        const turn = ensureTurn(currentTurnId, startedMs);
        turn.startedAtMs = turn.startedAtMs || startedMs;
        markBoundary(currentTurnId, startedMs || tsMs);
      } else if (p.type === 'task_complete') {
        const tid = p.turn_id || currentTurnId;
        const turn = ensureTurn(tid, tsMs);
        turn.completedAtMs = parseTimestampMs(p.completed_at, tsMs);
        if (Number.isFinite(p.duration_ms)) turn.durationMs = p.duration_ms;
        if (Number.isFinite(p.time_to_first_token_ms)) turn.ttftMs = p.time_to_first_token_ms;
        if (typeof p.last_agent_message === 'string' && p.last_agent_message && !turn.assistantMessages.length) {
          turn.assistantMessages.push(p.last_agent_message);
        }
      } else if (p.type === 'item_completed') {
        const tid = p.turn_id || currentTurnId;
        const itemType = p.item?.type;
        if (itemType === 'AgentMessage' && Number.isFinite(p.item?.started_at_ms)) {
          // Only use explicit started_at_ms for TTFT; never use item completion timestamp as first-token time
          markFirstResponse(tid, parseTimestampMs(p.item.started_at_ms, 0));
        } else if (['UserMessage', 'CommandExecution', 'McpToolCall', 'Extension', 'ContextCompaction'].includes(itemType)) {
          markBoundary(tid, tsMs);
        }
      } else if (p.type === 'context_compacted' || p.type === 'compacted') {
        compactedEvents.push({ turnId: currentTurnId, timestampMs: tsMs });
        if (currentTurnId && turnsById.has(currentTurnId)) {
          turnsById.get(currentTurnId).compacted = true;
        }
        markBoundary(currentTurnId, tsMs);
      } else if (p.type === 'token_count') {
        const info = p.info;
        if (info && Number.isFinite(info.model_context_window) && info.model_context_window > 0) {
          latestContextWindow = info.model_context_window;
        }
        if (info?.last_token_usage) {
          const norm = normalizeUsageNumbers(info.last_token_usage);
          const ctxMax = info.model_context_window || latestContextWindow || 0;
          latestContext = {
            usedTokens: norm.totalInputTokens,
            cachedTokens: norm.cacheReadTokens,
            newInputTokens: norm.newInputTokens,
            outputTokens: norm.outputTokens,
            cacheHitPercent: norm.cacheHitPercent,
            maxTokens: ctxMax || null,
            usedPercent: ctxMax > 0 ? Math.min(100, Number(((norm.totalInputTokens / ctxMax) * 100).toFixed(1))) : null,
            timestampMs: tsMs
          };
          fallbackTokenCounts.push({
            turnId: currentTurnId,
            timestampMs: tsMs,
            model: currentModel,
            effort: currentEffort,
            boundaryTsMs: currentTurnId ? (fallbackLastBoundaryTs.get(currentTurnId) || 0) : 0,
            firstResponseTsMs: currentTurnId ? (fallbackFirstResponseTs.get(currentTurnId) || 0) : 0,
            usage: norm
          });
          if (currentTurnId && tsMs > 0) {
            fallbackLastBoundaryTs.set(currentTurnId, tsMs);
            fallbackFirstResponseTs.delete(currentTurnId);
          }
        }
        if (p.rate_limits && (p.rate_limits.limit_id == null || p.rate_limits.limit_id === 'codex')) {
          const normalized = normalizeRateLimits(p.rate_limits);
          if (normalized) {
            if (tsMs >= latestRateLimitsObservedAt) {
              latestRateLimits = normalized;
              latestRateLimitsObservedAt = tsMs;
            }
            if (tsMs > 0) {
              const wU = normalized.weekly?.usedPercent ?? null;
              const fU = normalized.fiveHour?.usedPercent ?? null;
              const wR = normalized.weekly?.resetsAt ?? null;
              const fR = normalized.fiveHour?.resetsAt ?? null;
              const rlKey = `${wU}|${fU}|${wR}|${fR}`;
              if (rlKey !== lastRlSampleKey || tsMs - lastRlSampleTs >= 10 * 60 * 1000) {
                rateLimitSamples.push({
                  ts: tsMs,
                  fiveHourUsed: fU,
                  fiveHourResetsAt: fR,
                  weeklyUsed: wU,
                  weeklyResetsAt: wR,
                  source: 'rollout'
                });
                if (rateLimitSamples.length > 160) {
                  rateLimitSamples.shift();
                }
                lastRlSampleKey = rlKey;
                lastRlSampleTs = tsMs;
              }
            }
          }
        }
      }
      continue;
    }

    if (ev.type === 'token_usage_record' && p?.usage) {
      const turnId = p.turn_id || currentTurnId;
      const model = p.model || currentModel;
      const norm = normalizeUsageNumbers(p.usage);
      const modelChanged = Boolean(prevModel && model && prevModel !== model);
      if (model) prevModel = model;
      rawTokenRecords.push({
        id: p.response_id || `${meta.threadId}:${ev.ordinal ?? i}`,
        turnId,
        timestampMs: tsMs,
        model,
        effort: currentEffort,
        modelChanged,
        boundaryTsMs: turnId ? (turnLastBoundaryTs.get(turnId) || 0) : 0,
        firstResponseTsMs: turnId ? (turnFirstResponseTs.get(turnId) || 0) : 0,
        usage: norm
      });
      if (turnId && tsMs > 0) {
        turnLastBoundaryTs.set(turnId, tsMs);
        turnFirstResponseTs.delete(turnId);
      }
      continue;
    }

    if (ev.type === 'response_item' && p) {
      const turn = ensureTurn(currentTurnId, tsMs);
      if (p.type === 'message') {
        const text = extractTextFromMessageContent(p.content);
        if (text) {
          if (p.role === 'user') turn.userMessages.push(text);
          else if (p.role === 'assistant') {
            turn.assistantMessages.push(text);
          }
        }
      } else if (p.type === 'reasoning') {
        const summaries = Array.isArray(p.summary)
          ? p.summary.map(s => (typeof s === 'string' ? s : s?.text || '')).filter(Boolean)
          : [];
        if (summaries.length) turn.reasoningSummaries.push(...summaries);
      } else if (p.type === 'function_call' || p.type === 'custom_tool_call') {
        turn.toolCalls.push({
          callId: p.call_id || p.id || '',
          name: p.name || 'tool',
          input: typeof p.arguments === 'string'
            ? p.arguments
            : (p.arguments != null ? JSON.stringify(p.arguments) : (typeof p.input === 'string' ? p.input : JSON.stringify(p.input ?? ''))),
          output: '',
          status: p.status || 'called',
          timestampMs: tsMs
        });
      } else if (p.type === 'function_call_output' || p.type === 'custom_tool_call_output') {
        markBoundary(currentTurnId, tsMs);
        const outStr = typeof p.output === 'string' ? p.output : JSON.stringify(p.output ?? '');
        const match = p.call_id ? turn.toolCalls.find(tc => tc.callId === p.call_id) : null;
        if (match) {
          match.output = outStr.slice(0, 8000);
          match.status = 'completed';
        }
      }
    }
  }

  // Prefer authoritative token_usage_record; fall back to token_count only for legacy rollouts
  let fbPrevModel = '';
  const sourceRequests = rawTokenRecords.length > 0
    ? rawTokenRecords
    : fallbackTokenCounts.map((item, idx) => {
        const modelChanged = Boolean(fbPrevModel && item.model && fbPrevModel !== item.model);
        if (item.model) fbPrevModel = item.model;
        return {
          id: `${meta.threadId}:tc:${idx}`,
          turnId: item.turnId,
          timestampMs: item.timestampMs,
          model: item.model,
          effort: item.effort,
          modelChanged,
          boundaryTsMs: item.boundaryTsMs || 0,
          firstResponseTsMs: item.firstResponseTsMs || 0,
          usage: item.usage
        };
      });

  // O(R) precompute of requests-per-turn to avoid O(R^2) filtering inside loop
  const turnReqCounts = new Map();
  for (const r of sourceRequests) {
    const key = r.turnId || '__default__';
    turnReqCounts.set(key, (turnReqCounts.get(key) || 0) + 1);
  }

  // Track compaction events in chronological order so each compaction stamps ONLY the first subsequent request
  const sortedCompactions = compactedEvents
    .map(c => c.timestampMs || 0)
    .sort((a, b) => a - b);
  let compactionCursor = 0;

  // Compute anomalies (cache drop, compaction) & attach turn/request timing (TTFT / TPS)
  const requests = [];
  let prevReq = null;
  for (const r of sourceRequests) {
    const turnKey = r.turnId || '__default__';
    const turn = turnsById.get(turnKey) || null;
    const sameTurnCount = turnReqCounts.get(turnKey) || 0;
    let ttftMs = null;
    let durationMs = null;
    let decodeMs = null;

    if (turn && sameTurnCount === 1 && turn.durationMs != null) {
      ttftMs = turn.ttftMs != null ? Math.max(0, turn.ttftMs) : null;
      durationMs = Math.max(0, turn.durationMs);
      decodeMs = (ttftMs != null && durationMs > ttftMs + 80)
        ? durationMs - ttftMs
        : durationMs;
    } else if (r.boundaryTsMs > 0 && r.timestampMs > r.boundaryTsMs) {
      const deltaMs = r.timestampMs - r.boundaryTsMs;
      if (deltaMs >= 150 && deltaMs <= 300_000) {
        durationMs = deltaMs;
        if (r.firstResponseTsMs > r.boundaryTsMs && r.firstResponseTsMs < r.timestampMs) {
          ttftMs = r.firstResponseTsMs - r.boundaryTsMs;
          decodeMs = Math.max(150, r.timestampMs - r.firstResponseTsMs);
        } else {
          decodeMs = deltaMs;
        }
      }
    }

    const rawTps = (r.usage.outputTokens > 0 && decodeMs != null && decodeMs >= 150)
      ? Number(((r.usage.outputTokens * 1000) / decodeMs).toFixed(1))
      : null;
    const tps = (rawTps != null && rawTps >= 0.5 && rawTps <= 2000) ? rawTps : null;

    const gapMs = (prevReq && r.timestampMs >= prevReq.timestampMs && prevReq.timestampMs > 0)
      ? r.timestampMs - prevReq.timestampMs
      : null;
    const prevHit = prevReq?.cacheHitPercent;
    const curHit = r.usage.cacheHitPercent;
    // Detect cache drops both within 5m and across longer idle gaps (up to 60m) so Cache Doctor catches >5m TTL evictions
    const cacheDrop = Boolean(
      prevReq &&
      gapMs != null &&
      gapMs <= 60 * 60 * 1000 &&
      prevHit != null &&
      curHit != null &&
      prevHit >= 50 &&
      prevHit - curHit >= 25
    );
    let compacted = false;
    while (compactionCursor < sortedCompactions.length && r.timestampMs >= sortedCompactions[compactionCursor]) {
      compacted = true;
      compactionCursor += 1;
    }

    const reqObj = {
      id: r.id,
      threadId: meta.threadId,
      turnId: r.turnId || '',
      timestampMs: r.timestampMs,
      model: r.model || turn?.model || currentModel || 'unknown',
      effort: r.effort || turn?.effort || '',
      cwd: turn?.cwd || meta.cwd || '',
      ...r.usage,
      ttftMs,
      durationMs,
      tps,
      gapMs,
      cacheDrop,
      compacted,
      modelChanged: Boolean(r.modelChanged)
    };
    requests.push(reqObj);
    if (turn) turn.requests.push(reqObj);
    prevReq = reqObj;
  }

  // Update latestContext from most recent request if token_count was absent
  if (!latestContext && requests.length) {
    const last = requests[requests.length - 1];
    latestContext = {
      usedTokens: last.totalInputTokens,
      cachedTokens: last.cacheReadTokens,
      newInputTokens: last.newInputTokens,
      outputTokens: last.outputTokens,
      cacheHitPercent: last.cacheHitPercent,
      maxTokens: latestContextWindow || null,
      usedPercent: latestContextWindow ? Math.min(100, Number(((last.totalInputTokens / latestContextWindow) * 100).toFixed(1))) : null,
      timestampMs: last.timestampMs
    };
  }

  return {
    filePath,
    meta,
    turns: orderedTurns,
    requests,
    compactionCount: compactedEvents.length,
    latestContext,
    latestRateLimits,
    latestRateLimitsObservedAt,
    rateLimitSamples
  };
}

export function createRolloutScanner(paths) {
  const fileCache = new Map();

  function parseFileCached(filePath) {
    if (!filePath || !existsSync(filePath)) return null;
    let st;
    try {
      st = statSync(filePath);
    } catch {
      return null;
    }
    const stamp = `${st.size}:${Math.floor(st.mtimeMs)}`;
    const cached = fileCache.get(filePath);
    if (cached && cached.stamp === stamp) {
      return cached.parsed;
    }
    let raw;
    try {
      raw = readFileSync(filePath, 'utf8');
    } catch {
      return null;
    }
    const parsed = parseRolloutText(raw, filePath);
    if (fileCache.size >= 1000) {
      const oldest = fileCache.keys().next().value;
      if (oldest) fileCache.delete(oldest);
    }
    fileCache.set(filePath, { stamp, parsed });
    return parsed;
  }

  function scanAll({ includeArchived = true, maxFiles } = {}) {
    const dirs = includeArchived
      ? [paths.sessionsDir, paths.archivedSessionsDir]
      : [paths.sessionsDir];
    let files = listRolloutFiles(dirs);
    const mtimeMap = new Map();
    if (maxFiles && files.length > maxFiles) {
      files = files
        .map(f => {
          let mtime = 0;
          try { mtime = statSync(f).mtimeMs; } catch {}
          mtimeMap.set(f, mtime);
          return { f, mtime };
        })
        .sort((a, b) => b.mtime - a.mtime)
        .slice(0, maxFiles)
        .map(x => x.f);
    }
    const byThread = new Map();
    for (const file of files) {
      const parsed = parseFileCached(file);
      if (!parsed) continue;
      const tid = parsed.meta?.threadId || file;
      const mtime = mtimeMap.get(file) ?? (() => { try { return statSync(file).mtimeMs; } catch { return 0; } })();
      const prev = byThread.get(tid);
      if (!prev || mtime >= prev.mtime) {
        byThread.set(tid, { mtime, parsed });
      }
    }
    return [...byThread.values()].map(x => x.parsed);
  }

  return {
    parseFileCached,
    scanAll,
    clearCache() {
      fileCache.clear();
    }
  };
}
