import { existsSync, statSync } from 'node:fs';
import { basename } from 'node:path';
import { getAllSpawnEdges, listProjects, listThreads, parseSourceKind } from './codex-db.mjs';
import { estimateCacheSavingsUsd, estimateRequestCost } from './pricing.mjs';

export function createAnalyticsCache({ ttlMs = 3000 } = {}) {
  const store = new Map();

  function dbStamp(paths) {
    const parts = [];
    try {
      if (paths?.stateDb && existsSync(paths.stateDb)) {
        const st = statSync(paths.stateDb);
        parts.push(`${st.size}:${Math.floor(st.mtimeMs)}`);
        const wal = `${paths.stateDb}-wal`;
        if (existsSync(wal)) {
          const wst = statSync(wal);
          parts.push(`w${wst.size}:${Math.floor(wst.mtimeMs)}`);
        }
      }
    } catch {}
    return parts.join('|') || '0';
  }

  function get(key, paths) {
    const entry = store.get(key);
    if (!entry) return null;
    if (Date.now() - entry.ts > ttlMs || entry.dbStamp !== dbStamp(paths)) {
      store.delete(key);
      return null;
    }
    return entry.value;
  }

  function set(key, value, paths) {
    store.set(key, { ts: Date.now(), dbStamp: dbStamp(paths), value });
    if (store.size > 64) {
      const oldest = store.keys().next().value;
      if (oldest) store.delete(oldest);
    }
    return value;
  }

  function clear() {
    store.clear();
  }

  return { get, set, clear };
}

export function resolveRangeWindow(range = 'weeklyQuota', quota = null, now = Date.now()) {
  const startOfToday = (() => {
    const d = new Date(now);
    d.setHours(0, 0, 0, 0);
    return d.getTime();
  })();

  switch (range) {
    case 'weeklyQuota': {
      const resetsAtMs = quota?.weekly?.resetsAt ? quota.weekly.resetsAt * 1000 : null;
      if (resetsAtMs && resetsAtMs > now) {
        return { startMs: resetsAtMs - 7 * 24 * 60 * 60 * 1000, endMs: now, range: 'weeklyQuota' };
      }
      return { startMs: now - 7 * 24 * 60 * 60 * 1000, endMs: now, range: 'weeklyQuota' };
    }
    case 'today':
      return { startMs: startOfToday, endMs: now, range: 'today' };
    case '24h':
      return { startMs: now - 24 * 60 * 60 * 1000, endMs: now, range: '24h' };
    case 'yesterday': {
      const y = new Date(startOfToday);
      y.setDate(y.getDate() - 1);
      return { startMs: y.getTime(), endMs: startOfToday - 1, range: 'yesterday' };
    }
    case '7d':
      return { startMs: now - 7 * 24 * 60 * 60 * 1000, endMs: now, range: '7d' };
    case '30d':
      return { startMs: now - 30 * 24 * 60 * 60 * 1000, endMs: now, range: '30d' };
    case 'all':
    default:
      return { startMs: 0, endMs: now, range: 'all' };
  }
}

function localDayKey(ms) {
  const d = new Date(ms);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function buildAnalyticsSnapshot({
  paths,
  scanner,
  settings,
  quota,
  range = 'weeklyQuota',
  sourceFilter = 'all',
  modelFilter = 'all',
  projectFilter = 'all',
  anomalyFilter = 'all',
  cache = null,
  profiler = null,
  now = Date.now()
}) {
  const cp = settings?.customPricing && typeof settings.customPricing === 'object' ? settings.customPricing : {};
  const pricingSig = Object.keys(cp).sort().map(k => `${k}:${cp[k]?.input}:${cp[k]?.cache}:${cp[k]?.output}`).join(',');
  const cacheKey = cache
    ? `${range}|${sourceFilter}|${modelFilter}|${projectFilter}|${anomalyFilter}|${settings?.currency || 'USD'}|${quota?.weekly?.resetsAt || 0}|${pricingSig}`
    : '';
  if (cache && cacheKey) {
    const hit = cache.get(cacheKey, paths);
    if (hit) {
      profiler?.recordCache?.('analytics', true);
      return hit;
    }
    profiler?.recordCache?.('analytics', false);
  }
  const threads = listThreads(paths, { limit: 2000, includeArchived: true });
  const projects = listProjects(paths);
  const spawnEdges = getAllSpawnEdges(paths);
  const parsedSessions = scanner.scanAll({ includeArchived: true });

  const threadById = new Map(threads.map(t => [t.id, t]));
  const projectById = new Map(projects.map(p => [p.id, p]));
  const parentByChild = new Map(spawnEdges.map(e => [e.child_thread_id, e.parent_thread_id]));

  const window = resolveRangeWindow(range, quota, now);
  const customPricing = settings?.customPricing || {};

  // Collect all requests enriched with thread/project/source metadata
  const allRequests = [];
  const sessionSummaries = [];
  const heatmapMap = new Map();

  for (const session of parsedSessions) {
    const tid = session.meta.threadId;
    const dbThread = threadById.get(tid);
    const parentThreadId = parentByChild.get(tid) || null;
    const sourceKind = parentThreadId ? 'subagent' : (dbThread?.sourceKind || parseSourceKind(session.meta.source, session.meta.originator));

    const cwd = dbThread?.cwd || session.meta.cwd || '';
    const dbProject = dbThread?.projectId ? projectById.get(dbThread.projectId) : null;
    const projectName = dbProject?.name || (cwd ? basename(cwd) : 'Unassigned');
    const title = dbThread?.title || session.turns[0]?.userMessages?.[0]?.slice(0, 80) || tid;

    let sessIn = 0;
    let sessCached = 0;
    let sessCacheWrite = 0;
    let sessOut = 0;
    let sessCost = 0;

    for (const req of session.requests) {
      const costUsd = estimateRequestCost(req, customPricing);
      const enriched = {
        ...req,
        threadTitle: title,
        sourceKind,
        projectName,
        cwd: req.cwd || cwd,
        parentThreadId,
        costUsd
      };
      allRequests.push(enriched);

      if (enriched.timestampMs > 0) {
        const day = localDayKey(enriched.timestampMs);
        let h = heatmapMap.get(day);
        if (!h) {
          h = { day, requests: 0, tokens: 0, costUsd: 0 };
          heatmapMap.set(day, h);
        }
        h.requests += 1;
        h.tokens += enriched.totalTokens;
        if (costUsd != null) h.costUsd += costUsd;
      }

      if (enriched.timestampMs >= window.startMs && enriched.timestampMs <= window.endMs) {
        sessIn += enriched.newInputTokens;
        sessCached += enriched.cacheReadTokens;
        sessCacheWrite += enriched.cacheWriteTokens || 0;
        sessOut += enriched.outputTokens;
        if (costUsd != null) sessCost += costUsd;
      }
    }

    const totalTurnTime = session.meta.updatedAtMs || dbThread?.updatedAtMs || session.meta.startedAtMs || 0;
    sessionSummaries.push({
      threadId: tid,
      title,
      sourceKind,
      projectName,
      cwd,
      model: dbThread?.model || session.requests[session.requests.length - 1]?.model || '',
      reasoningEffort: dbThread?.reasoningEffort || session.turns[session.turns.length - 1]?.effort || '',
      parentThreadId,
      archived: Boolean(dbThread?.archived),
      gitBranch: dbThread?.gitBranch || session.meta.gitBranch || '',
      startedAtMs: session.meta.startedAtMs || dbThread?.createdAtMs || 0,
      updatedAtMs: totalTurnTime,
      turnCount: session.turns.length,
      requestCount: session.requests.length,
      compactionCount: session.compactionCount,
      latestContext: session.latestContext,
      windowTokens: sessIn + sessCached + sessCacheWrite + sessOut,
      windowCostUsd: Number(sessCost.toFixed(4))
    });
  }

  // Available filter options across range
  const inWindow = allRequests.filter(r => r.timestampMs >= window.startMs && r.timestampMs <= window.endMs);
  const availableSources = [...new Set(inWindow.map(r => r.sourceKind))].sort();
  const availableModels = [...new Set(inWindow.map(r => r.model))].sort();
  const availableProjects = [...new Set(inWindow.map(r => r.projectName))].sort();

  const filtered = inWindow.filter(r => {
    if (sourceFilter !== 'all' && r.sourceKind !== sourceFilter) return false;
    if (modelFilter !== 'all' && r.model !== modelFilter) return false;
    if (projectFilter !== 'all' && r.projectName !== projectFilter) return false;
    if (anomalyFilter === 'cacheDrop' && !r.cacheDrop) return false;
    if (anomalyFilter === 'compacted' && !r.compacted) return false;
    if (anomalyFilter === 'modelChanged' && !r.modelChanged) return false;
    return true;
  }).sort((a, b) => b.timestampMs - a.timestampMs);

  let totalInputTokens = 0;
  let newInputTokens = 0;
  let cacheReadTokens = 0;
  let cacheWriteTokens = 0;
  let outputTokens = 0;
  let reasoningTokens = 0;
  let totalCostUsd = 0;
  let ttftSum = 0;
  let ttftCount = 0;
  let tpsSum = 0;
  let tpsCount = 0;
  let cacheDropCount = 0;
  let compactedCount = 0;
  let modelChangedCount = 0;

  const modelGroups = new Map();
  const projectGroups = new Map();
  const sourceGroups = new Map();
  const activeSessionIds = new Set();

  for (const r of filtered) {
    activeSessionIds.add(r.threadId);
    totalInputTokens += r.totalInputTokens;
    newInputTokens += r.newInputTokens;
    cacheReadTokens += r.cacheReadTokens;
    cacheWriteTokens += r.cacheWriteTokens;
    outputTokens += r.outputTokens;
    reasoningTokens += r.reasoningTokens;
    if (r.costUsd != null) totalCostUsd += r.costUsd;
    if (r.ttftMs != null) { ttftSum += r.ttftMs; ttftCount++; }
    if (r.tps != null) { tpsSum += r.tps; tpsCount++; }
    if (r.cacheDrop) cacheDropCount++;
    if (r.compacted) compactedCount++;
    if (r.modelChanged) modelChangedCount++;

    const accumulate = (map, key) => {
      let g = map.get(key);
      if (!g) {
        g = {
          key,
          requests: 0,
          totalTokens: 0,
          totalInputTokens: 0,
          newInputTokens: 0,
          cacheReadTokens: 0,
          outputTokens: 0,
          costUsd: 0,
          ttftSum: 0,
          ttftCount: 0,
          tpsSum: 0,
          tpsCount: 0
        };
        map.set(key, g);
      }
      g.requests += 1;
      g.totalTokens += r.totalTokens;
      g.totalInputTokens += r.totalInputTokens;
      g.newInputTokens += r.newInputTokens;
      g.cacheReadTokens += r.cacheReadTokens;
      g.outputTokens += r.outputTokens;
      if (r.costUsd != null) g.costUsd += r.costUsd;
      if (r.ttftMs != null) { g.ttftSum += r.ttftMs; g.ttftCount++; }
      if (r.tps != null) { g.tpsSum += r.tps; g.tpsCount++; }
    };

    accumulate(modelGroups, r.model);
    accumulate(projectGroups, r.projectName);
    accumulate(sourceGroups, r.sourceKind);
  }

  const finalizeGroups = map => [...map.values()]
    .map(g => ({
      name: g.key,
      requests: g.requests,
      totalTokens: g.totalTokens,
      newInputTokens: g.newInputTokens,
      cacheReadTokens: g.cacheReadTokens,
      outputTokens: g.outputTokens,
      cacheHitPercent: g.totalInputTokens > 0 ? Number(((g.cacheReadTokens / g.totalInputTokens) * 100).toFixed(1)) : null,
      costUsd: Number(g.costUsd.toFixed(4)),
      avgTtftMs: g.ttftCount > 0 ? Math.round(g.ttftSum / g.ttftCount) : null,
      avgTps: g.tpsCount > 0 ? Number((g.tpsSum / g.tpsCount).toFixed(1)) : null
    }))
    .sort((a, b) => b.totalTokens - a.totalTokens);

  const cacheSavingsUsd = estimateCacheSavingsUsd(filtered, customPricing);

  // 90-day heatmap array
  const heatmap = [];
  const startDay = new Date(now);
  startDay.setHours(0, 0, 0, 0);
  startDay.setDate(startDay.getDate() - 89);
  for (let i = 0; i < 90; i++) {
    const d = new Date(startDay);
    d.setDate(startDay.getDate() + i);
    const key = localDayKey(d.getTime());
    const found = heatmapMap.get(key);
    heatmap.push(found || { day: key, requests: 0, tokens: 0, costUsd: 0 });
  }

  // Recent speed & cache series (chronological last 24 requests)
  const speedSeries = filtered
    .slice(0, 24)
    .reverse()
    .map(r => ({
      ts: r.timestampMs,
      model: r.model,
      tps: r.tps,
      ttftMs: r.ttftMs,
      cacheHitPercent: r.cacheHitPercent,
      totalTokens: r.totalTokens
    }));

  sessionSummaries.sort((a, b) => b.updatedAtMs - a.updatedAtMs);

  const result = {
    window,
    summary: {
      sessionCount: activeSessionIds.size,
      totalSessionsIndexed: parsedSessions.length,
      totalThreadsDb: threads.length,
      requestCount: filtered.length,
      totalTokens: totalInputTokens + outputTokens,
      totalInputTokens,
      newInputTokens,
      cacheReadTokens,
      cacheWriteTokens,
      outputTokens,
      reasoningTokens,
      cacheHitPercent: totalInputTokens > 0 ? Number(((cacheReadTokens / totalInputTokens) * 100).toFixed(1)) : null,
      costUsd: Number(totalCostUsd.toFixed(4)),
      cacheSavingsUsd: Number(cacheSavingsUsd.toFixed(4)),
      avgTtftMs: ttftCount > 0 ? Math.round(ttftSum / ttftCount) : null,
      avgTps: tpsCount > 0 ? Number((tpsSum / tpsCount).toFixed(1)) : null,
      anomalies: {
        cacheDrop: cacheDropCount,
        compacted: compactedCount,
        modelChanged: modelChangedCount
      }
    },
    filters: {
      sources: availableSources,
      models: availableModels,
      projects: availableProjects
    },
    models: finalizeGroups(modelGroups),
    projects: finalizeGroups(projectGroups),
    sources: finalizeGroups(sourceGroups),
    heatmap,
    speedSeries,
    recentRequests: filtered.slice(0, 200),
    latestSession: sessionSummaries[0] || null
  };
  if (cache && cacheKey) cache.set(cacheKey, result, paths);
  return result;
}
