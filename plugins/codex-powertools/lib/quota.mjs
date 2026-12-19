import { atomicWriteJson, readJsonSafe } from './atomic-fs.mjs';
import { queryAppServer } from './app-server-rpc.mjs';
import { normalizeRateLimits } from './rollout-parser.mjs';

const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;
const FIVE_HOURS_MS = 5 * 60 * 60 * 1000;
const MAX_HISTORY_SAMPLES = 1500;
const MIN_SAMPLE_GAP_MS = 60 * 1000;
const RPC_CACHE_TTL_MS = 90 * 1000;
const BACKFILL_CACHE_TTL_MS = 10 * 1000;

export function buildBackfilledHistory({
  parsedSessions = [],
  liveHistory = [],
  range = 'all',
  weeklyResetsAt = null,
  maxPoints = 240,
  now = Date.now()
} = {}) {
  const combined = [];
  for (const s of parsedSessions || []) {
    if (!Array.isArray(s?.rateLimitSamples)) continue;
    for (const pt of s.rateLimitSamples) {
      if (pt && Number.isFinite(pt.ts) && pt.ts > 0 && (Number.isFinite(pt.weeklyUsed) || Number.isFinite(pt.fiveHourUsed))) {
        combined.push({
          ts: pt.ts,
          fiveHourUsed: Number.isFinite(pt.fiveHourUsed) ? pt.fiveHourUsed : null,
          fiveHourResetsAt: pt.fiveHourResetsAt ?? null,
          weeklyUsed: Number.isFinite(pt.weeklyUsed) ? pt.weeklyUsed : null,
          weeklyResetsAt: pt.weeklyResetsAt ?? null,
          source: pt.source || 'rollout'
        });
      }
    }
  }
  for (const pt of liveHistory || []) {
    if (pt && Number.isFinite(pt.ts) && pt.ts > 0 && (Number.isFinite(pt.weeklyUsed) || Number.isFinite(pt.fiveHourUsed))) {
      combined.push({
        ts: pt.ts,
        fiveHourUsed: Number.isFinite(pt.fiveHourUsed) ? pt.fiveHourUsed : null,
        fiveHourResetsAt: pt.fiveHourResetsAt ?? null,
        weeklyUsed: Number.isFinite(pt.weeklyUsed) ? pt.weeklyUsed : null,
        weeklyResetsAt: pt.weeklyResetsAt ?? null,
        source: pt.source || 'app-server'
      });
    }
  }

  combined.sort((a, b) => a.ts - b.ts);
  if (!combined.length) return [];

  // Preserve plateau boundaries & step/reset transitions while collapsing redundant middle samples
  const compacted = [];
  for (let i = 0; i < combined.length; i++) {
    const cur = combined[i];
    const prev = compacted[compacted.length - 1];
    const next = combined[i + 1];
    if (prev && next) {
      const samePrev = cur.weeklyUsed === prev.weeklyUsed && cur.fiveHourUsed === prev.fiveHourUsed && cur.weeklyResetsAt === prev.weeklyResetsAt;
      const sameNext = cur.weeklyUsed === next.weeklyUsed && cur.fiveHourUsed === next.fiveHourUsed && cur.weeklyResetsAt === next.weeklyResetsAt;
      if (samePrev && sameNext && (cur.ts - prev.ts < 15 * 60 * 1000)) {
        continue;
      }
    }
    if (prev && cur.ts === prev.ts) {
      compacted[compacted.length - 1] = cur;
    } else {
      compacted.push(cur);
    }
  }

  let startMs = 0;
  if (range === 'cycle') {
    const resetsMs = weeklyResetsAt ? weeklyResetsAt * 1000 : 0;
    const anchor = resetsMs > now ? resetsMs : now;
    startMs = anchor - SEVEN_DAYS_MS;
  } else if (range === '7d') {
    startMs = now - SEVEN_DAYS_MS;
  } else if (range === '30d') {
    startMs = now - 30 * 86400_000;
  }

  const windowed = startMs > 0 ? compacted.filter(p => p.ts >= startMs && p.ts <= now + 60_000) : compacted;
  if (windowed.length <= maxPoints) return windowed;

  // Smart feature-preserving downsample: always keep extrema, transitions, resets, first & last
  const keepIdx = new Set([0, windowed.length - 1]);
  const stride = (windowed.length - 1) / Math.max(1, maxPoints - 1);
  for (let s = 1; s < maxPoints - 1; s++) {
    keepIdx.add(Math.round(s * stride));
  }
  for (let i = 1; i < windowed.length - 1; i++) {
    const prev = windowed[i - 1];
    const cur = windowed[i];
    const next = windowed[i + 1];
    const isStep = cur.weeklyUsed !== prev.weeklyUsed || cur.fiveHourUsed !== prev.fiveHourUsed || cur.weeklyResetsAt !== prev.weeklyResetsAt;
    const isReset = prev.weeklyUsed != null && cur.weeklyUsed != null && (prev.weeklyUsed - cur.weeklyUsed >= 5);
    const isLocalPeak = (cur.weeklyUsed ?? -1) > (prev.weeklyUsed ?? -1) && (cur.weeklyUsed ?? -1) >= (next.weeklyUsed ?? -1);
    if (isReset || isLocalPeak || (isStep && keepIdx.size < maxPoints * 1.35)) {
      keepIdx.add(i);
    }
  }
  return [...keepIdx].sort((a, b) => a - b).map(i => windowed[i]);
}

export function computeSevenDayPace(weeklyWindow, now = Date.now()) {
  if (!weeklyWindow || !Number.isFinite(weeklyWindow.usedPercent)) return null;
  const resetsAtMs = weeklyWindow.resetsAt ? weeklyWindow.resetsAt * 1000 : null;
  if (!resetsAtMs || resetsAtMs <= now) return null;

  const windowStartMs = resetsAtMs - SEVEN_DAYS_MS;
  const elapsedMs = Math.max(0, Math.min(SEVEN_DAYS_MS, now - windowStartMs));
  const elapsedPercent = Number(((elapsedMs / SEVEN_DAYS_MS) * 100).toFixed(1));
  const usedPercent = Number(weeklyWindow.usedPercent);
  const paceDelta = Number((usedPercent - elapsedPercent).toFixed(1));

  let paceStatus = 'on-track';
  if (paceDelta >= 12) paceStatus = 'fast';
  else if (paceDelta >= 4) paceStatus = 'slightly-fast';
  else if (paceDelta <= -10) paceStatus = 'under-budget';

  let projectedExhaustAt = null;
  if (usedPercent > 0 && elapsedMs > 5 * 60 * 1000) {
    const ratePerMs = usedPercent / elapsedMs;
    const remaining = 100 - usedPercent;
    if (remaining > 0 && ratePerMs > 0) {
      projectedExhaustAt = Math.round(now + remaining / ratePerMs);
    } else if (remaining <= 0) {
      projectedExhaustAt = now;
    }
  }

  return {
    windowStartMs,
    resetsAtMs,
    elapsedPercent,
    usedPercent,
    paceDelta,
    paceStatus,
    projectedExhaustAt
  };
}

export function createQuotaTracker({ paths, scanner, queryRpc = queryAppServer, profiler = null }) {
  let history = readJsonSafe(paths.quotaHistoryFile, []);
  if (!Array.isArray(history)) history = [];
  let cachedRpc = null;
  let lastRpcAt = 0;
  let inFlight = null;
  const mergedCacheMap = new Map();

  function resolveMergedTimeline(parsedSessions = null, { range = 'all', weeklyResetsAt = null } = {}) {
    const now = Date.now();
    const lastLive = history[history.length - 1];
    const stamp = `${history.length}:${lastLive?.ts || 0}`;
    const cacheKey = `${range}:${weeklyResetsAt || 0}`;
    const cached = !parsedSessions ? mergedCacheMap.get(cacheKey) : null;
    if (cached && cached.stamp === stamp && now - cached.ts <= BACKFILL_CACHE_TTL_MS) {
      profiler?.recordCache?.('quota', true);
      return cached.items;
    }
    profiler?.recordCache?.('quota', false);
    const sessions = parsedSessions || scanner?.scanAll?.({ includeArchived: true }) || [];
    const items = buildBackfilledHistory({
      parsedSessions: sessions,
      liveHistory: history,
      range,
      weeklyResetsAt,
      now
    });
    if (!parsedSessions) {
      mergedCacheMap.set(cacheKey, { ts: now, stamp, items });
      if (mergedCacheMap.size > 8) {
        const oldest = mergedCacheMap.keys().next().value;
        if (oldest) mergedCacheMap.delete(oldest);
      }
    }
    return items;
  }

  function appendSample(snapshot) {
    if (!snapshot || (!snapshot.fiveHour && !snapshot.weekly)) return;
    const fiveExpired = !snapshot.fiveHour || Boolean(snapshot.fiveHour.expired);
    const weekExpired = !snapshot.weekly || Boolean(snapshot.weekly.expired);
    if (fiveExpired && weekExpired) return;
    const now = snapshot.observedAt || Date.now();
    const last = history[history.length - 1];
    if (last) {
      if (now < (last.ts || 0)) return;
      const sameFive = (last.fiveHourUsed ?? null) === (snapshot.fiveHour?.usedPercent ?? null)
        && (last.fiveHourResetsAt ?? null) === (snapshot.fiveHour?.resetsAt ?? null);
      const sameWeek = (last.weeklyUsed ?? null) === (snapshot.weekly?.usedPercent ?? null)
        && (last.weeklyResetsAt ?? null) === (snapshot.weekly?.resetsAt ?? null);
      if (sameFive && sameWeek && now - (last.ts || 0) < 15 * 60 * 1000) return;
    }
    history.push({
      ts: now,
      fiveHourUsed: snapshot.fiveHour?.expired ? null : (snapshot.fiveHour?.usedPercent ?? null),
      fiveHourResetsAt: snapshot.fiveHour?.expired ? null : (snapshot.fiveHour?.resetsAt ?? null),
      weeklyUsed: snapshot.weekly?.expired ? null : (snapshot.weekly?.usedPercent ?? null),
      weeklyResetsAt: snapshot.weekly?.expired ? null : (snapshot.weekly?.resetsAt ?? null),
      source: snapshot.source || 'unknown'
    });
    if (history.length > MAX_HISTORY_SAMPLES) {
      history = history.slice(history.length - MAX_HISTORY_SAMPLES);
    }
    try {
      atomicWriteJson(paths.quotaHistoryFile, history, { mode: 0o600 });
    } catch {}
  }

  function readLatestRolloutSnapshot(parsedSessions) {
    const sessions = parsedSessions || scanner.scanAll({ includeArchived: false, maxFiles: 25 });
    let best = null;
    for (const s of sessions) {
      if (s?.latestRateLimits && s.latestRateLimitsObservedAt > (best?.observedAt ?? 0)) {
        best = {
          ...s.latestRateLimits,
          observedAt: s.latestRateLimitsObservedAt,
          source: 'rollout'
        };
      }
    }
    return best;
  }

  async function readQuota({ force = false, parsedSessions = null, range = 'all' } = {}) {
    const now = Date.now();
    let rpcFresh = false;
    let rolloutSample = null;

    if ((force || !cachedRpc || now - lastRpcAt >= RPC_CACHE_TTL_MS) && paths.codexBinary) {
      if (!inFlight) {
        inFlight = queryRpc({
          codexBinary: paths.codexBinary,
          methods: ['account/rateLimits/read']
        }).then(res => {
          lastRpcAt = Date.now();
          const data = res?.results?.['account/rateLimits/read'];
          if (data && !data.error) {
            const raw = data.rateLimitsByLimitId?.codex ?? data.rateLimits;
            const norm = normalizeRateLimits(raw);
            if (norm) {
              cachedRpc = {
                ...norm,
                resetCreditsAvailable: Number(data.rateLimitResetCredits?.availableCount) || 0,
                creditsBalance: raw?.credits?.balance ?? data.rateLimits?.credits?.balance ?? null,
                ordinaryUsageAllowed: data.ordinaryUsageAllowed !== false,
                observedAt: lastRpcAt,
                source: 'app-server'
              };
              return { updated: true, value: cachedRpc };
            }
          }
          return { updated: false, value: cachedRpc };
        }).catch(() => ({ updated: false, value: cachedRpc })).finally(() => {
          inFlight = null;
        });
      }
      const rpcRes = await inFlight;
      rpcFresh = Boolean(rpcRes?.updated);
    }

    if (parsedSessions || !rpcFresh) {
      rolloutSample = readLatestRolloutSnapshot(parsedSessions);
    }

    // Choose freshest valid sample (only treat RPC as fresh when this call actually refreshed it)
    let active = null;
    if (cachedRpc && rolloutSample) {
      active = (rpcFresh || cachedRpc.observedAt >= rolloutSample.observedAt) ? cachedRpc : {
        ...rolloutSample,
        resetCreditsAvailable: cachedRpc.resetCreditsAvailable ?? 0,
        creditsBalance: cachedRpc.creditsBalance ?? null,
        ordinaryUsageAllowed: cachedRpc.ordinaryUsageAllowed ?? true
      };
    } else {
      active = cachedRpc || rolloutSample;
    }

    if (active) {
      // Filter expired windows
      const clean = { ...active };
      if (clean.fiveHour?.resetsAt && clean.fiveHour.resetsAt * 1000 <= now) {
        clean.fiveHour = { ...clean.fiveHour, expired: true };
      }
      if (clean.weekly?.resetsAt && clean.weekly.resetsAt * 1000 <= now) {
        clean.weekly = { ...clean.weekly, expired: true };
      }
      clean.sevenDayPace = computeSevenDayPace(clean.weekly, now);
      clean.fiveHourElapsedPercent = (clean.fiveHour?.resetsAt && !clean.fiveHour.expired)
        ? Number((Math.max(0, Math.min(FIVE_HOURS_MS, now - (clean.fiveHour.resetsAt * 1000 - FIVE_HOURS_MS))) / FIVE_HOURS_MS * 100).toFixed(1))
        : null;
      appendSample(clean);
      return {
        quota: clean,
        history: resolveMergedTimeline(parsedSessions, { range, weeklyResetsAt: clean.weekly?.resetsAt ?? null })
      };
    }

    return {
      quota: null,
      history: resolveMergedTimeline(parsedSessions, { range })
    };
  }

  return {
    readQuota,
    getHistory(range = 'all', weeklyResetsAt = null) {
      return resolveMergedTimeline(null, { range, weeklyResetsAt });
    }
  };
}
