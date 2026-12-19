import { monitorEventLoopDelay, performance } from 'node:perf_hooks';

export function computePercentiles(samples = []) {
  if (!samples.length) {
    return { count: 0, minMs: 0, avgMs: 0, p50Ms: 0, p95Ms: 0, p99Ms: 0, maxMs: 0 };
  }
  const sorted = [...samples].sort((a, b) => a - b);
  const sum = sorted.reduce((acc, v) => acc + v, 0);
  const pick = q => sorted[Math.min(sorted.length - 1, Math.max(0, Math.ceil(q * sorted.length) - 1))];
  return {
    count: sorted.length,
    minMs: Number(sorted[0].toFixed(2)),
    avgMs: Number((sum / sorted.length).toFixed(2)),
    p50Ms: Number(pick(0.5).toFixed(2)),
    p95Ms: Number(pick(0.95).toFixed(2)),
    p99Ms: Number(pick(0.99).toFixed(2)),
    maxMs: Number(sorted[sorted.length - 1].toFixed(2))
  };
}

export function createProfiler({ maxSamples = 400, enableEventLoopMonitor = true } = {}) {
  const startedAt = Date.now();
  const buckets = new Map();
  const caches = new Map();
  let loopMonitor = null;

  if (enableEventLoopMonitor && typeof monitorEventLoopDelay === 'function') {
    try {
      loopMonitor = monitorEventLoopDelay({ resolution: 20 });
      loopMonitor.enable();
    } catch {
      loopMonitor = null;
    }
  }

  function record(bucket, durationMs) {
    const key = String(bucket || 'unknown').slice(0, 80);
    const val = Math.max(0, Number(durationMs) || 0);
    let entry = buckets.get(key);
    if (!entry) {
      if (buckets.size >= 128) {
        const oldest = buckets.keys().next().value;
        if (oldest) buckets.delete(oldest);
      }
      entry = { totalCount: 0, samples: [] };
      buckets.set(key, entry);
    }
    entry.totalCount += 1;
    entry.samples.push(val);
    if (entry.samples.length > maxSamples) {
      entry.samples.splice(0, entry.samples.length - maxSamples);
    }
  }

  async function measure(bucket, fn) {
    const t0 = performance.now();
    try {
      return await fn();
    } finally {
      record(bucket, performance.now() - t0);
    }
  }

  function recordCache(name, hit) {
    const key = String(name || 'default').slice(0, 48);
    let c = caches.get(key);
    if (!c) {
      c = { hits: 0, misses: 0 };
      caches.set(key, c);
    }
    if (hit) c.hits += 1;
    else c.misses += 1;
  }

  function snapshot() {
    const mem = process.memoryUsage();
    const bucketRows = [...buckets.entries()]
      .map(([name, entry]) => ({
        name,
        totalCount: entry.totalCount,
        ...computePercentiles(entry.samples)
      }))
      .sort((a, b) => b.totalCount - a.totalCount || b.p95Ms - a.p95Ms);

    const cacheRows = [...caches.entries()].map(([name, c]) => {
      const total = c.hits + c.misses;
      return {
        name,
        hits: c.hits,
        misses: c.misses,
        hitRatePercent: total > 0 ? Number(((c.hits / total) * 100).toFixed(1)) : null
      };
    });

    let eventLoop = { p50Ms: 0, p95Ms: 0, p99Ms: 0, maxMs: 0, meanMs: 0 };
    if (loopMonitor) {
      const nsToMs = ns => (Number.isFinite(ns) && ns > 0 ? Number((ns / 1e6).toFixed(2)) : 0);
      eventLoop = {
        p50Ms: nsToMs(loopMonitor.percentile(50)),
        p95Ms: nsToMs(loopMonitor.percentile(95)),
        p99Ms: nsToMs(loopMonitor.percentile(99)),
        maxMs: nsToMs(loopMonitor.max),
        meanMs: nsToMs(loopMonitor.mean)
      };
    }

    return {
      uptimeSec: Math.round((Date.now() - startedAt) / 1000),
      memory: {
        rssMb: Number((mem.rss / (1024 * 1024)).toFixed(1)),
        heapUsedMb: Number((mem.heapUsed / (1024 * 1024)).toFixed(1)),
        heapTotalMb: Number((mem.heapTotal / (1024 * 1024)).toFixed(1)),
        externalMb: Number((mem.external / (1024 * 1024)).toFixed(1))
      },
      eventLoop,
      caches: cacheRows,
      buckets: bucketRows
    };
  }

  function dispose() {
    try { loopMonitor?.disable?.(); } catch {}
  }

  return {
    record,
    measure,
    recordCache,
    snapshot,
    dispose
  };
}
