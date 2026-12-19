import { basename } from 'node:path';
import { redactSensitiveText } from './ai-provider.mjs';
import { getSubagentTree, getThreadMeta, listProjects, listThreads, parseSourceKind } from './codex-db.mjs';
import { estimateRequestCost } from './pricing.mjs';
import { resolveSessionDetail } from './search-export.mjs';

const NOISE_PREFIXES = new Set([
  'for', 'if', 'then', 'elif', 'else', 'fi', 'while', 'until', 'do', 'done',
  'case', 'esac', 'set', 'export', 'unset', 'local', 'return', 'function',
  'const', 'let', 'var', 'import', 'from', 'async', 'await', 'try', 'catch'
]);

export function cleanSessionTitle(raw, fallback = '', maxLen = 72) {
  let s = typeof raw === 'string' ? raw : '';
  if (!s) return typeof fallback === 'string' ? fallback : '';
  // Strip known instruction/context wrapper BLOCKS BEFORE stripping residual XML tags
  s = s
    .replace(/<(INSTRUCTIONS|environment_context|permissions|user_instructions|AGENTS)(?:\s+[^>]*)?>[\s\S]*?<\/\1>/gi, ' ')
    .replace(/^#\s*AGENTS\.md\b[\s\S]{0,4000}?(?=\n\n|$)/im, ' ')
    .replace(/<\/?[a-zA-Z0-9_:-]+(?:\s+[^>]*)?>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!s) return typeof fallback === 'string' ? fallback : '';
  const limit = Number.isInteger(maxLen) && maxLen > 0 ? maxLen : 72;
  return s.slice(0, limit);
}

const escXml = s => String(s ?? '')
  .replaceAll('&', '&amp;')
  .replaceAll('<', '&lt;')
  .replaceAll('>', '&gt;')
  .replaceAll('"', '&quot;')
  .replaceAll("'", '&#39;');

function fmtCompact(n) {
  const v = Number(n) || 0;
  if (v >= 1e9) return `${(v / 1e9).toFixed(2)}B`;
  if (v >= 1e6) return `${(v / 1e6).toFixed(2)}M`;
  if (v >= 1e3) return `${(v / 1e3).toFixed(1)}K`;
  return String(Math.round(v));
}

function resolveWindowBounds(range, quota, now = Date.now()) {
  const d0 = new Date(now);
  d0.setHours(0, 0, 0, 0);
  const startToday = d0.getTime();
  switch (range) {
    case 'today': return { startMs: startToday, endMs: now };
    case 'yesterday': return { startMs: startToday - 86400_000, endMs: startToday };
    case '7d': return { startMs: now - 7 * 86400_000, endMs: now };
    case '30d': return { startMs: now - 30 * 86400_000, endMs: now };
    case 'weeklyQuota': {
      const rMs = quota?.weekly?.resetsAt ? quota.weekly.resetsAt * 1000 : 0;
      if (rMs > now) return { startMs: rMs - 7 * 86400_000, endMs: now };
      return { startMs: now - 7 * 86400_000, endMs: now };
    }
    case 'all':
    default:
      return { startMs: 0, endMs: now };
  }
}

export function buildWrappedInsights({ analytics, parsedSessions = null, scanner = null, quota = null, range = 'all', cache = null, paths = null, profiler = null, now = Date.now() } = {}) {
  const cacheKey = cache && paths ? `ins:wrapped:${range}:${quota?.weekly?.resetsAt || 0}:${analytics?.summary?.requestCount || 0}` : '';
  if (cacheKey) {
    const hit = cache.get(cacheKey, paths);
    if (hit) {
      profiler?.recordCache?.('insights', true);
      return hit;
    }
    profiler?.recordCache?.('insights', false);
  }
  const sessions = Array.isArray(parsedSessions) ? parsedSessions : (scanner ? scanner.scanAll({ includeArchived: true }) : []);
  const win = resolveWindowBounds(range, quota, now);
  const sum = analytics?.summary || {};
  const hourly = Array.from({ length: 24 }, (_, h) => ({ hour: h, requests: 0, tokens: 0 }));
  let toolTotal = 0;
  let compactionTotal = 0;
  let subagentTotal = 0;
  let maxSingleTurnTokens = 0;

  for (const sess of sessions) {
    const inWinReqs = (sess.requests || []).filter(r => r.timestampMs >= win.startMs && r.timestampMs <= win.endMs);
    if (range !== 'all' && !inWinReqs.length) continue;
    compactionTotal += inWinReqs.filter(r => r.compacted).length || (range === 'all' ? (sess.compactionCount || 0) : 0);
    if (String(sess.meta?.source || '').includes('subagent')) subagentTotal += 1;
    for (const turn of sess.turns || []) {
      const tTs = turn.startedAtMs || 0;
      if (win.startMs > 0 && (tTs <= 0 || tTs < win.startMs || tTs > win.endMs)) continue;
      toolTotal += turn.toolCalls?.length || 0;
    }
    for (const req of inWinReqs) {
      maxSingleTurnTokens = Math.max(maxSingleTurnTokens, req.totalTokens || 0);
      if (req.timestampMs > 0) {
        const hr = new Date(req.timestampMs).getHours();
        hourly[hr].requests += 1;
        hourly[hr].tokens += req.totalTokens || 0;
      }
    }
  }

  const totalReqsRaw = hourly.reduce((s, h) => s + h.requests, 0);
  let peakHour = null;
  if (totalReqsRaw > 0) {
    peakHour = 0;
    for (let i = 1; i < 24; i++) {
      if (hourly[i].requests > hourly[peakHour].requests) peakHour = i;
    }
  }
  const nightRequests = hourly.filter(h => h.hour >= 22 || h.hour <= 4).reduce((s, h) => s + h.requests, 0);
  const nightRatio = totalReqsRaw > 0 ? nightRequests / totalReqsRaw : 0;
  const hitPct = sum.cacheHitPercent ?? 0;

  let persona;
  if (totalReqsRaw === 0 && (sum.requestCount || 0) === 0) {
    persona = { id: 'starter', name: '整装待发', tagline: '暂无该时间窗口内的请求记录，随时开启第一轮对话', icon: 'compass' };
  } else {
    persona = { id: 'architect', name: '稳健架构师', tagline: '白天稳定输出，缓存与预算均衡推进', icon: 'compass' };
    if (totalReqsRaw > 0 && (nightRatio >= 0.35 || (peakHour != null && hourly[peakHour].requests > 0 && (peakHour >= 23 || peakHour <= 3)))) {
      persona = { id: 'night-owl', name: '深夜炼丹猫头鹰', tagline: `高峰活跃 ${String(peakHour).padStart(2, '0')}:00，月色与终端光标一起发光`, icon: 'moon' };
    } else if (hitPct >= 95 && (sum.requestCount || 0) >= 50) {
      persona = { id: 'cache-wizard', name: '缓存炼金术士', tagline: `上下文命中率高达 ${hitPct}%，Token 省出半片算力云`, icon: 'sparkles' };
    } else if (toolTotal >= 300 || subagentTotal >= 5) {
      persona = { id: 'swarm-commander', name: '蜂群指挥官', tagline: `累计调度 ${toolTotal} 次工具调用与 ${subagentTotal} 个子智能体`, icon: 'cpu' };
    } else if ((sum.avgTps || 0) >= 90) {
      persona = { id: 'speed-runner', name: '极速流光猎手', tagline: `平均输出 ${sum.avgTps} tok/s，思路和生成速度双在线`, icon: 'bolt' };
    }
  }

  const activeDays = (analytics?.heatmap || []).filter(d => d.requests > 0).length;
  const topModel = analytics?.models?.[0]?.name || '--';
  const topProject = analytics?.projects?.[0]?.name || '--';

  const badges = [
    { id: 'first-spark', label: '初燃星火', desc: '完成至少 10 次模型请求', progress: sum.requestCount || 0, target: 10 },
    { id: 'century-reqs', label: '百步穿杨', desc: '累计达成 100 次请求', progress: sum.requestCount || 0, target: 100 },
    { id: 'thousand-reqs', label: '千帆竞发', desc: '累计达成 1,000 次请求', progress: sum.requestCount || 0, target: 1000 },
    { id: 'million-tok', label: '百万吞吐', desc: '窗口内消耗突破 10M Tokens', progress: sum.totalTokens || 0, target: 10_000_000 },
    { id: 'hundred-m-tok', label: '亿级航母', desc: '累计吞吐突破 100M Tokens', progress: sum.totalTokens || 0, target: 100_000_000 },
    { id: 'cache-95', label: '缓存神盾', desc: '平均缓存命中率 >= 95%', progress: Math.round(hitPct), target: 95 },
    { id: 'saver-100', label: '省钱大师', desc: '靠 Prompt Cache 节省 \$100+', progress: Math.round(sum.cacheSavingsUsd || 0), target: 100 },
    { id: 'night-shift', label: '深夜守护者', desc: '夜间 (22:00-04:00) 完成 30+ 次请求', progress: nightRequests, target: 30 },
    { id: 'tool-smith', label: '百工巧匠', desc: '累计发起 200 次工具调用', progress: toolTotal, target: 200 },
    { id: 'swarm-lead', label: '多体协同', desc: '孵化至少 3 个 Subagent', progress: subagentTotal, target: 3 },
    { id: 'streak-7', label: '每周常驻', desc: '90 天内活跃 >= 7 天', progress: activeDays, target: 7 },
    { id: 'context-surfer', label: '上下文冲浪', desc: '单次请求吞吐 >= 100K Tokens', progress: maxSingleTurnTokens, target: 100_000 }
  ].map(b => ({ ...b, unlocked: b.progress >= b.target, pct: Math.min(100, Math.round((b.progress / Math.max(1, b.target)) * 100)) }));

  const result = {
    generatedAt: now,
    persona,
    peakHour,
    activeDays,
    topModel,
    topProject,
    toolTotal,
    subagentTotal,
    compactionTotal,
    unlockedCount: badges.filter(b => b.unlocked).length,
    totalBadges: badges.length,
    badges,
    hourly,
    summary: {
      requests: sum.requestCount || 0,
      sessions: sum.sessionCount || 0,
      totalTokens: sum.totalTokens || 0,
      cacheHitPercent: sum.cacheHitPercent ?? null,
      costUsd: sum.costUsd || 0,
      cacheSavingsUsd: sum.cacheSavingsUsd || 0,
      avgTps: sum.avgTps ?? null,
      planType: quota?.planType || '--'
    }
  };
  if (cacheKey) cache.set(cacheKey, result, paths);
  return result;
}

export function renderWrappedSvgCard(wrapped, { dark = false } = {}) {
  const bg = dark ? '#111318' : '#ffffff';
  const card = dark ? '#181b22' : '#f8f9fc';
  const fg = dark ? '#eef2f8' : '#1a1c1f';
  const muted = dark ? '#98a2b3' : '#667085';
  const border = dark ? 'rgba(255,255,255,0.12)' : 'rgba(26,28,31,0.1)';
  const accent = dark ? '#7c6ff9' : '#5b5bd6';
  const s = wrapped?.summary || {};
  const p = wrapped?.persona || {};
  const unlocked = (wrapped?.badges || []).filter(b => b.unlocked).slice(0, 6);

  return `<svg xmlns="http://www.w3.org/2000/svg" width="760" height="420" viewBox="0 0 760 420">
  <defs>
    <linearGradient id="ptCardGrad" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="${accent}" stop-opacity="0.16"/>
      <stop offset="100%" stop-color="#14b8a6" stop-opacity="0.06"/>
    </linearGradient>
  </defs>
  <rect width="760" height="420" rx="18" fill="${bg}"/>
  <rect x="20" y="20" width="720" height="380" rx="14" fill="url(#ptCardGrad)" stroke="${border}"/>
  <text x="44" y="58" font-family="-apple-system,BlinkMacSystemFont,sans-serif" font-size="13" font-weight="600" fill="${accent}">CODEX POWERTOOLS · WRAPPED</text>
  <text x="44" y="96" font-family="-apple-system,BlinkMacSystemFont,sans-serif" font-size="28" font-weight="700" fill="${fg}">${escXml(p.name || 'Codex Builder')}</text>
  <text x="44" y="122" font-family="-apple-system,BlinkMacSystemFont,sans-serif" font-size="13.5" fill="${muted}">${escXml(p.tagline || '')}</text>
  <g transform="translate(44,148)">
    <rect width="212" height="92" rx="10" fill="${card}" stroke="${border}"/>
    <text x="16" y="28" font-family="-apple-system,sans-serif" font-size="12" fill="${muted}">总吞吐 Token</text>
    <text x="16" y="64" font-family="-apple-system,sans-serif" font-size="26" font-weight="700" fill="${fg}">${escXml(fmtCompact(s.totalTokens))}</text>
  </g>
  <g transform="translate(274,148)">
    <rect width="212" height="92" rx="10" fill="${card}" stroke="${border}"/>
    <text x="16" y="28" font-family="-apple-system,sans-serif" font-size="12" fill="${muted}">缓存命中 / 节省</text>
    <text x="16" y="64" font-family="-apple-system,sans-serif" font-size="24" font-weight="700" fill="#10b981">${escXml(s.cacheHitPercent ?? '--')}% · \$${escXml((s.cacheSavingsUsd || 0).toFixed(0))}</text>
  </g>
  <g transform="translate(504,148)">
    <rect width="212" height="92" rx="10" fill="${card}" stroke="${border}"/>
    <text x="16" y="28" font-family="-apple-system,sans-serif" font-size="12" fill="${muted}">请求数 / 成就解锁</text>
    <text x="16" y="64" font-family="-apple-system,sans-serif" font-size="24" font-weight="700" fill="${fg}">${escXml(s.requests || 0)} · ${escXml(wrapped?.unlockedCount || 0)}/${escXml(wrapped?.totalBadges || 12)}</text>
  </g>
  <text x="44" y="274" font-family="-apple-system,sans-serif" font-size="12.5" font-weight="600" fill="${muted}">主力模型: ${escXml(wrapped?.topModel || '--')}   ·   高频项目: ${escXml(wrapped?.topProject || '--')}   ·   高峰时段: ${escXml(String(wrapped?.peakHour ?? 0).padStart(2, '0'))}:00</text>
  ${unlocked.map((b, i) => `<g transform="translate(${44 + (i % 3) * 228},${294 + Math.floor(i / 3) * 40})">
    <rect width="214" height="30" rx="8" fill="${card}" stroke="${border}"/>
    <circle cx="16" cy="15" r="4" fill="${accent}"/>
    <text x="28" y="19" font-family="-apple-system,sans-serif" font-size="12" font-weight="500" fill="${fg}">${escXml(b.label)}</text>
  </g>`).join('\n  ')}
</svg>`;
}

export function buildCacheDoctor({ analytics, parsedSessions = null, scanner = null, customPricing = {}, quota = null, range = 'weeklyQuota', cache = null, paths = null, profiler = null, now = Date.now() } = {}) {
  const pricingSig = customPricing && typeof customPricing === 'object'
    ? Object.keys(customPricing).sort().map(k => `${k}:${customPricing[k]?.input}:${customPricing[k]?.cache}:${customPricing[k]?.output}`).join(',')
    : '';
  const cacheKey = cache && paths ? `ins:doctor:${range}:${quota?.weekly?.resetsAt || 0}:${analytics?.summary?.requestCount || 0}:${pricingSig}` : '';
  if (cacheKey) {
    const hit = cache.get(cacheKey, paths);
    if (hit) {
      profiler?.recordCache?.('insights', true);
      return hit;
    }
    profiler?.recordCache?.('insights', false);
  }
  const sessions = Array.isArray(parsedSessions) ? parsedSessions : (scanner ? scanner.scanAll({ includeArchived: true }) : []);
  const win = resolveWindowBounds(range, quota, now);
  const causes = { modelChanged: 0, compacted: 0, idleGap5m: 0, unknown: 0 };
  let totalReqs = 0;
  let cacheDropCount = 0;
  let totalInput = 0;
  let totalCacheRead = 0;
  let wastedTokens = 0;
  let wastedUsd = 0;
  const sessionWaste = [];

  for (const sess of sessions) {
    const reqs = (sess.requests || []).filter(r => r.timestampMs >= win.startMs && r.timestampMs <= win.endMs);
    if (!reqs.length) continue;
    let sessWasteTok = 0;
    let sessWasteUsd = 0;
    let sessDrops = 0;
    let prev = null;
    for (const r of reqs) {
      totalReqs += 1;
      totalInput += r.totalInputTokens || 0;
      totalCacheRead += r.cacheReadTokens || 0;
      if (r.cacheDrop) {
        cacheDropCount += 1;
        sessDrops += 1;
        const gapMs = r.gapMs != null ? r.gapMs : (prev ? Math.max(0, r.timestampMs - prev.timestampMs) : 0);
        if (r.modelChanged) causes.modelChanged += 1;
        else if (r.compacted) causes.compacted += 1;
        else if (gapMs >= 4.5 * 60 * 1000) causes.idleGap5m += 1;
        else causes.unknown += 1;

        const expectedCached = Math.round((r.totalInputTokens || 0) * 0.9);
        const lostCached = Math.max(0, expectedCached - (r.cacheReadTokens || 0));
        if (lostCached > 0) {
          wastedTokens += lostCached;
          sessWasteTok += lostCached;
          const actualCost = estimateRequestCost(r, customPricing) || 0;
          const baselineReq = {
            ...r,
            newInputTokens: Math.max(0, (r.totalInputTokens || 0) - expectedCached),
            cacheReadTokens: expectedCached,
            cacheWriteTokens: 0
          };
          const baseCost = estimateRequestCost(baselineReq, customPricing) || 0;
          const diffUsd = Math.max(0, actualCost - baseCost);
          wastedUsd += diffUsd;
          sessWasteUsd += diffUsd;
        }
      }
      prev = r;
    }
    if (sessDrops > 0) {
      const title = cleanSessionTitle(redactSensitiveText(sess.turns?.[0]?.userMessages?.[0] || ''), sess.meta?.threadId || 'untitled');
      sessionWaste.push({
        threadId: sess.meta?.threadId,
        title,
        drops: sessDrops,
        wastedTokens: sessWasteTok,
        wastedUsd: Number(sessWasteUsd.toFixed(4))
      });
    }
  }

  const avgHit = totalInput > 0 ? Number(((totalCacheRead / totalInput) * 100).toFixed(1)) : (analytics?.summary?.cacheHitPercent ?? 100);
  const dropRate = totalReqs > 0 ? cacheDropCount / totalReqs : 0;
  let score = Math.round(Math.max(0, Math.min(100, avgHit * 0.72 + Math.max(0, 28 - dropRate * 280))));
  if (totalReqs === 0) score = 100;
  const grade = score >= 92 ? 'S' : score >= 82 ? 'A' : score >= 70 ? 'B' : score >= 55 ? 'C' : 'D';

  const tips = [];
  if (causes.idleGap5m > 0) tips.push(`检测到 ${causes.idleGap5m} 次约 5 分钟静默后掉缓存，建议长任务连续追问减少超过 5 分钟中断。`);
  if (causes.modelChanged > 0) tips.push(`单会话内切换模型触发了 ${causes.modelChanged} 次前缀缓存失效，建议同主题会话固定模型。`);
  if (causes.compacted > 0) tips.push(`上下文压缩前后发生了 ${causes.compacted} 次掉缓存，建议话题独立开新会话以免反复压缩。`);
  if (!tips.length) tips.push('当前 Prompt Cache 命中十分健康，前缀复用几乎零浪费！');

  sessionWaste.sort((a, b) => b.wastedTokens - a.wastedTokens);

  const result = {
    range,
    score,
    grade,
    totalRequests: totalReqs,
    avgCacheHitPercent: avgHit,
    cacheDropCount,
    wastedTokens,
    wastedUsd: Number(wastedUsd.toFixed(4)),
    causes,
    topOffenders: sessionWaste.slice(0, 8),
    tips
  };
  if (cacheKey) cache.set(cacheKey, result, paths);
  return result;
}

export function extractShellCommandPrefix(rawInput) {
  if (!rawInput) return '';
  let cmd = '';
  if (typeof rawInput === 'string') {
    const trimmed = rawInput.trim();
    if (trimmed.startsWith('{')) {
      try {
        const obj = JSON.parse(trimmed);
        cmd = typeof obj?.cmd === 'string' ? obj.cmd : (typeof obj?.command === 'string' ? obj.command : (typeof obj?.CommandLine === 'string' ? obj.CommandLine : ''));
      } catch {
        cmd = trimmed;
      }
    } else {
      cmd = trimmed;
    }
  }
  const clean = cmd.replace(/^(?:cd\s+[^\n;&|]+&&\s*|env\s+[A-Z0-9_]+=[^\s]+\s+)*/i, '').trim();
  const tok = clean.split(/\s+/)[0] || '';
  const stripped = basename(tok).replace(/^['"`]|['"`]$/g, '');
  if (!stripped || stripped.length > 24 || stripped.startsWith('-')) return '';
  if (/[();=,'"{}[\]<>|`$:]/.test(stripped)) return '';
  if (!/^[a-zA-Z0-9_.+-]+$/.test(stripped) || !/[a-zA-Z0-9]/.test(stripped)) return '';
  if (NOISE_PREFIXES.has(stripped.toLowerCase())) return '';
  return stripped;
}

export function buildToolTelemetry({ parsedSessions = null, scanner = null, range = 'all', quota = null, cache = null, paths = null, profiler = null, now = Date.now() } = {}) {
  const cacheKey = cache && paths ? `ins:tools:${range}:${quota?.weekly?.resetsAt || 0}` : '';
  if (cacheKey) {
    const hit = cache.get(cacheKey, paths);
    if (hit) {
      profiler?.recordCache?.('insights', true);
      return hit;
    }
    profiler?.recordCache?.('insights', false);
  }
  const sessions = Array.isArray(parsedSessions) ? parsedSessions : (scanner ? scanner.scanAll({ includeArchived: true }) : []);
  const win = resolveWindowBounds(range, quota, now);
  const toolMap = new Map();
  const cmdPrefixMap = new Map();
  const recent = [];
  let minRecentTs = -1;
  let minRecentIdx = -1;
  let totalCalls = 0;

  for (const sess of sessions) {
    const tid = sess.meta?.threadId || '';
    for (const turn of sess.turns || []) {
      for (const tc of turn.toolCalls || []) {
        const ts = tc.timestampMs || 0;
        if (win.startMs > 0 && (ts <= 0 || ts < win.startMs || ts > win.endMs)) continue;
        totalCalls += 1;
        const name = tc.name || 'tool';
        let g = toolMap.get(name);
        if (!g) {
          g = { name, count: 0, completed: 0 };
          toolMap.set(name, g);
        }
        g.count += 1;
        if (tc.status === 'completed') g.completed += 1;

        if (/exec|shell|command|bash|zsh/i.test(name)) {
          const prefix = extractShellCommandPrefix(tc.input);
          if (prefix) cmdPrefixMap.set(prefix, (cmdPrefixMap.get(prefix) || 0) + 1);
        }

        if (recent.length < 30 || ts > minRecentTs) {
          const item = {
            threadId: tid,
            name,
            status: tc.status || 'called',
            timestampMs: ts,
            preview: typeof tc.input === 'string' ? redactSensitiveText(tc.input).slice(0, 120) : ''
          };
          if (recent.length < 30) {
            recent.push(item);
            if (recent.length === 30) {
              minRecentIdx = 0;
              minRecentTs = recent[0].timestampMs;
              for (let k = 1; k < recent.length; k++) {
                if (recent[k].timestampMs < minRecentTs) {
                  minRecentTs = recent[k].timestampMs;
                  minRecentIdx = k;
                }
              }
            }
          } else {
            recent[minRecentIdx] = item;
            minRecentIdx = 0;
            minRecentTs = recent[0].timestampMs;
            for (let k = 1; k < recent.length; k++) {
              if (recent[k].timestampMs < minRecentTs) {
                minRecentTs = recent[k].timestampMs;
                minRecentIdx = k;
              }
            }
          }
        }
      }
    }
  }

  recent.sort((a, b) => b.timestampMs - a.timestampMs);
  const tools = [...toolMap.values()]
    .map(t => ({
      name: t.name,
      count: t.count,
      sharePercent: totalCalls > 0 ? Number(((t.count / totalCalls) * 100).toFixed(1)) : 0,
      completionRate: t.count > 0 ? Math.round((t.completed / t.count) * 100) : 100
    }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 20);

  const commandPrefixes = [...cmdPrefixMap.entries()]
    .map(([prefix, count]) => ({ prefix, count }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 14);

  const result = {
    totalCalls,
    uniqueTools: toolMap.size,
    tools,
    commandPrefixes,
    recent
  };
  if (cacheKey) cache.set(cacheKey, result, paths);
  return result;
}

export function buildQuotaForecast({ quota = null, quotaHistory = [], analytics = null, now = Date.now() } = {}) {
  const wk = quota?.weekly || null;
  if (!wk || !Number.isFinite(wk.usedPercent)) {
    return { available: false, status: 'unknown', weeklyPctPerHour: null, fiveHourPctPerHour: null, projectedHoursLeft: null, hoursUntilReset: null, safeHourlyPct: null, trajectory: [] };
  }

  const resetsAtMs = wk.resetsAt ? wk.resetsAt * 1000 : null;
  if (wk.expired || (resetsAtMs != null && resetsAtMs <= now)) {
    return { available: false, status: 'expired', weeklyPctPerHour: null, fiveHourPctPerHour: null, projectedHoursLeft: null, hoursUntilReset: 0, safeHourlyPct: null, trajectory: [] };
  }

  const usedPercent = Math.max(0, Math.min(100, Number(wk.usedPercent)));
  const remainingPercent = Number.isFinite(wk.remainingPercent)
    ? Math.max(0, Math.min(100, Number(wk.remainingPercent)))
    : Math.max(0, Number((100 - usedPercent).toFixed(1)));
  const hoursUntilReset = resetsAtMs != null ? Math.max(0, (resetsAtMs - now) / 3600_000) : null;
  let weeklyRateRaw = null;
  let fiveHourPctPerHour = null;

  const sortedHist = (quotaHistory || [])
    .filter(p => Number.isFinite(p?.ts) && Number.isFinite(p?.weeklyUsed))
    .sort((a, b) => a.ts - b.ts);
  const activeWkHist = wk.resetsAt
    ? sortedHist.filter(p => p.weeklyResetsAt == null || p.weeklyResetsAt === wk.resetsAt)
    : sortedHist;
  if (activeWkHist.length >= 2) {
    const recent = activeWkHist.slice(-16);
    const first = recent[0];
    const last = recent[recent.length - 1];
    const dtH = (last.ts - first.ts) / 3600_000;
    const dUsed = last.weeklyUsed - first.weeklyUsed;
    if (dtH >= 0.05 && dUsed >= 0) {
      weeklyRateRaw = dUsed / dtH;
    }
  }
  const fh = quota?.fiveHour || null;
  if (fh && !fh.expired && fh.resetsAt) {
    const activeFhHist = sortedHist.filter(p => Number.isFinite(p.fiveHourUsed) && p.fiveHourResetsAt === fh.resetsAt);
    if (activeFhHist.length >= 2) {
      const first = activeFhHist[0];
      const last = activeFhHist[activeFhHist.length - 1];
      const dtH = (last.ts - first.ts) / 3600_000;
      if (dtH >= 0.05 && last.fiveHourUsed >= first.fiveHourUsed) {
        fiveHourPctPerHour = Number(((last.fiveHourUsed - first.fiveHourUsed) / dtH).toFixed(2));
      }
    }
  }

  // Fallback to 7-day elapsed rate if live history delta is too small or resets occurred
  if ((weeklyRateRaw == null || weeklyRateRaw <= 0) && quota?.sevenDayPace && usedPercent > 0) {
    const elapsedHours = Math.max(1, (quota.sevenDayPace.elapsedPercent / 100) * 168);
    weeklyRateRaw = usedPercent / elapsedHours;
  }

  const weeklyPctPerHour = weeklyRateRaw != null ? Number(weeklyRateRaw.toFixed(2)) : null;
  const projectedHoursLeft = remainingPercent <= 0
    ? 0
    : ((weeklyRateRaw != null && weeklyRateRaw > 0) ? Number((remainingPercent / weeklyRateRaw).toFixed(1)) : null);
  const safeHourlyPct = (hoursUntilReset != null && hoursUntilReset > 0)
    ? Number((remainingPercent / hoursUntilReset).toFixed(2))
    : null;

  let status = 'safe';
  if (remainingPercent <= 0) {
    status = 'critical';
  } else if (projectedHoursLeft != null && hoursUntilReset != null) {
    if (projectedHoursLeft < hoursUntilReset * 0.7) status = 'critical';
    else if (projectedHoursLeft < hoursUntilReset * 1.05) status = 'tight';
  }

  const elapsedCycleHours = (hoursUntilReset != null && hoursUntilReset <= 168)
    ? Math.max(1, 168 - hoursUntilReset)
    : null;
  const tokensPerHour = (elapsedCycleHours != null && analytics?.summary?.totalTokens)
    ? Math.round(analytics.summary.totalTokens / elapsedCycleHours)
    : null;

  // Build 25 smooth trajectory points from now until min(reset, +72h), plus 7d pace baseline
  const horizonH = hoursUntilReset != null
    ? Math.min(72, Math.max(1, Math.ceil(hoursUntilReset)))
    : 24;
  const offsets = new Set([0, horizonH]);
  for (let i = 1; i < 24; i++) {
    offsets.add(Number(((horizonH / 24) * i).toFixed(2)));
  }
  const exhaustInHorizon = projectedHoursLeft != null && projectedHoursLeft > 0 && projectedHoursLeft <= horizonH;
  if (exhaustInHorizon) {
    offsets.add(Number(projectedHoursLeft.toFixed(2)));
  }
  const sortedOffsets = [...offsets].sort((a, b) => a - b);
  const paceRatePerHour = quota?.sevenDayPace
    ? Number((usedPercent / Math.max(1, (quota.sevenDayPace.elapsedPercent / 100) * 168)).toFixed(2))
    : weeklyPctPerHour || 0;

  const trajectory = sortedOffsets.map(h => {
    const projUsed = Math.min(100, Number((usedPercent + (weeklyRateRaw || 0) * h).toFixed(1)));
    return { hourOffset: h, projectedUsedPercent: projUsed, projectedRemainingPercent: Number((100 - projUsed).toFixed(1)) };
  });
  const paceTrajectory = sortedOffsets.map(h => {
    const projUsed = Math.min(100, Number((usedPercent + paceRatePerHour * h).toFixed(1)));
    return { hourOffset: h, projectedUsedPercent: projUsed, projectedRemainingPercent: Number((100 - projUsed).toFixed(1)) };
  });

  return {
    available: true,
    status,
    usedPercent,
    remainingPercent,
    weeklyPctPerHour,
    fiveHourPctPerHour,
    paceRatePerHour,
    tokensPerHour,
    projectedHoursLeft,
    projectedExhaustAtMs: projectedHoursLeft != null ? Math.round(now + projectedHoursLeft * 3600_000) : null,
    hoursUntilReset: hoursUntilReset != null ? Number(hoursUntilReset.toFixed(1)) : null,
    safeHourlyPct,
    exhaustMarker: exhaustInHorizon ? { hourOffset: projectedHoursLeft, label: `+${projectedHoursLeft}h 撞顶` } : null,
    horizonH,
    trajectory,
    paceTrajectory
  };
}

export function generateWorklog({ paths, scanner, settings = {}, range = 'today', format = 'markdown', cache = null, profiler = null, now = Date.now() } = {}) {
  const safeRange = ['today', 'yesterday', '7d'].includes(range) ? range : 'today';
  const safeFormat = ['markdown', 'slack', 'bullets'].includes(format) ? format : 'markdown';
  const cacheKey = cache && paths ? `ins:worklog:${safeRange}:${safeFormat}` : '';
  if (cacheKey) {
    const hit = cache.get(cacheKey, paths);
    if (hit) {
      profiler?.recordCache?.('insights', true);
      return hit;
    }
    profiler?.recordCache?.('insights', false);
  }

  const win = resolveWindowBounds(safeRange, null, now);
  const threads = listThreads(paths, { limit: 400, includeArchived: true });
  const projects = listProjects(paths);
  const projectMap = new Map(projects.map(p => [p.id, p.name]));
  const threadMap = new Map(threads.map(t => [t.id, t]));
  const sessions = scanner.scanAll({ includeArchived: true });

  const customPricing = settings?.customPricing || {};
  const byProject = new Map();
  let totalSessions = 0;
  let totalRequests = 0;
  let totalTokens = 0;
  let totalCostUsd = 0;

  for (const s of sessions) {
    const activeReqs = (s.requests || []).filter(r => r.timestampMs >= win.startMs && r.timestampMs <= win.endMs);
    if (!activeReqs.length) continue;
    const tid = s.meta?.threadId;
    const db = threadMap.get(tid);
    const sourceKind = db?.sourceKind || parseSourceKind(s.meta?.source, s.meta?.originator);
    if (sourceKind === 'subagent') continue;

    totalSessions += 1;
    const cwd = db?.cwd || s.meta?.cwd || '';
    const projName = (db?.projectId && projectMap.get(db.projectId)) || (cwd ? basename(cwd) : '未归档项目');
    const title = cleanSessionTitle(redactSensitiveText(db?.title || s.turns?.[0]?.userMessages?.[0] || ''), tid || 'session');
    const branch = db?.gitBranch || s.meta?.gitBranch || '';

    let sessCost = 0;
    let sessTok = 0;
    for (const r of activeReqs) {
      totalRequests += 1;
      sessTok += r.totalTokens || 0;
      const c = estimateRequestCost(r, customPricing);
      if (c != null) sessCost += c;
    }
    totalTokens += sessTok;
    totalCostUsd += sessCost;

    const inWinTurns = (s.turns || []).filter(t => {
      const tTs = t.startedAtMs || t.requests?.[0]?.timestampMs || 0;
      return win.startMs === 0 || (tTs >= win.startMs && tTs <= win.endMs);
    });
    const toolCalls = inWinTurns.reduce((acc, t) => acc + (t.toolCalls?.length || 0), 0);
    const lastReplyTurn = [...inWinTurns].reverse().find(t => t.assistantMessages?.length);
    const lastReplyRaw = lastReplyTurn ? lastReplyTurn.assistantMessages[lastReplyTurn.assistantMessages.length - 1] : '';
    const lastReply = redactSensitiveText(lastReplyRaw).replace(/\s+/g, ' ').trim().slice(0, 120);
    let grp = byProject.get(projName);
    if (!grp) { grp = []; byProject.set(projName, grp); }
    grp.push({ threadId: tid, title, branch, requests: activeReqs.length, tokens: sessTok, toolCalls, lastReply });
  }

  const label = safeRange === 'yesterday' ? '昨日' : safeRange === '7d' ? '近 7 天' : '今日';
  const lines = [];
  if (safeFormat === 'slack') {
    lines.push(`*Codex ${label}工作日报* — ${totalSessions} 个会话 · ${totalRequests} 次请求 · ${fmtCompact(totalTokens)} tokens (\$${totalCostUsd.toFixed(2)})`);
    for (const [proj, items] of byProject) {
      lines.push(`\n*${proj}*`);
      for (const it of items) {
        lines.push(`• ${it.title}${it.branch ? ` \`${it.branch}\`` : ''} (${it.requests} reqs, ${it.toolCalls} tools)`);
      }
    }
  } else if (safeFormat === 'bullets') {
    for (const [proj, items] of byProject) {
      for (const it of items) {
        lines.push(`- [${proj}] ${it.title}${it.branch ? ` (${it.branch})` : ''} — ${it.requests} 次交互 / ${fmtCompact(it.tokens)} tokens`);
      }
    }
  } else {
    lines.push(`# Codex ${label}工作日报`, '', `- 活跃会话：**${totalSessions}** | 请求次数：**${totalRequests}** | 吞吐：**${fmtCompact(totalTokens)} tokens** | 参考费用：**\$${totalCostUsd.toFixed(2)}**`, '');
    for (const [proj, items] of byProject) {
      lines.push(`## ${proj}`);
      for (const it of items) {
        lines.push(`- **${it.title}**${it.branch ? ` · 分支 \`${it.branch}\`` : ''}（${it.requests} 次请求，${it.toolCalls} 次工具，${fmtCompact(it.tokens)} tokens）`);
        if (it.lastReply) lines.push(`  - 最新进展：${it.lastReply}`);
      }
      lines.push('');
    }
  }

  if (totalSessions === 0) {
    lines.push(`> ${label}暂无本地 Codex 会话活动记录。`);
  }

  const result = {
    range: safeRange,
    format: safeFormat,
    stats: { sessions: totalSessions, requests: totalRequests, totalTokens, costUsd: Number(totalCostUsd.toFixed(2)), projectCount: byProject.size },
    projects: [...byProject.entries()].map(([name, items]) => ({ name, items })),
    text: lines.join('\n').trim()
  };
  if (cacheKey) cache.set(cacheKey, result, paths);
  return result;
}

export function buildSwarmGraph({ paths, scanner, settings = {}, threadId }) {
  if (!threadId) return { nodes: [], edges: [], totalTokens: 0, totalSubagents: 0 };
  const visited = new Set();
  const nodes = [];
  const edges = [];
  const customPricing = settings?.customPricing || {};

  function visit(tid, depth, parentId = null, edgeStatus = null) {
    if (!tid || visited.has(tid) || depth > 3) return;
    visited.add(tid);

    const meta = getThreadMeta(paths, tid);
    const detail = resolveSessionDetail({ paths, scanner, threadId: tid });
    const reqs = detail?.parsed?.requests || [];
    let tok = 0;
    let costUsd = 0;
    for (const r of reqs) {
      tok += r.totalTokens || 0;
      const c = estimateRequestCost(r, customPricing);
      if (c != null) costUsd += c;
    }
    if (!tok && meta?.tokensUsed) tok = meta.tokensUsed;

    nodes.push({
      id: tid,
      parentId,
      depth,
      label: meta?.agentNickname || cleanSessionTitle(meta?.title || '', tid.slice(0, 8)),
      role: meta?.agentRole || (depth === 0 ? 'coordinator' : 'subagent'),
      model: meta?.model || reqs[reqs.length - 1]?.model || '',
      status: depth === 0 ? 'root' : (edgeStatus && edgeStatus !== 'unknown' ? edgeStatus : (reqs.length ? 'completed' : 'idle')),
      tokens: tok,
      costUsd: Number(costUsd.toFixed(4)),
      requestCount: reqs.length
    });
    if (parentId) edges.push({ from: parentId, to: tid });

    const children = getSubagentTree(paths, tid);
    for (const ch of children) {
      visit(ch.threadId, depth + 1, tid, ch.status);
    }
  }

  visit(threadId, 0, null);
  const totalTokens = nodes.reduce((s, n) => s + n.tokens, 0);
  for (const n of nodes) {
    n.sharePercent = totalTokens > 0 ? Number(((n.tokens / totalTokens) * 100).toFixed(1)) : 0;
  }

  return {
    rootId: threadId,
    totalTokens,
    totalSubagents: Math.max(0, nodes.length - 1),
    nodes,
    edges
  };
}

export function buildSessionXray({ parsed, customPricing = {} } = {}) {
  const reqs = parsed?.requests || [];
  const ctxMax = parsed?.latestContext?.maxTokens || 258400;
  let peakContextTokens = 0;
  let peakContextPercent = 0;
  let compactionCount = 0;
  let cacheDropCount = 0;
  let totalInputSum = 0;
  let cacheReadSum = 0;

  const points = reqs.map((r, i) => {
    const prev = i > 0 ? reqs[i - 1] : null;
    const implicitReset = Boolean(
      !r.modelChanged &&
      prev && (prev.totalInputTokens || 0) >= 60_000 &&
      (r.totalInputTokens || 0) > 0 &&
      (r.totalInputTokens || 0) <= (prev.totalInputTokens || 0) * 0.45
    );
    const compacted = Boolean(r.compacted || implicitReset);
    const cacheDrop = Boolean(r.cacheDrop);
    const ctxTok = r.totalInputTokens || 0;
    const ctxPct = ctxMax > 0 ? Math.min(100, Number(((ctxTok / ctxMax) * 100).toFixed(1))) : 0;
    if (ctxTok > peakContextTokens) peakContextTokens = ctxTok;
    if (ctxPct > peakContextPercent) peakContextPercent = ctxPct;
    if (compacted) compactionCount += 1;
    if (cacheDrop) cacheDropCount += 1;
    totalInputSum += ctxTok;
    cacheReadSum += r.cacheReadTokens || 0;

    let eventNote = '';
    if (implicitReset && prev) {
      eventNote = `记忆自动压缩瘦身：${fmtCompact(prev.totalInputTokens)} → ${fmtCompact(ctxTok)}`;
    } else if (compacted) {
      eventNote = `触发记忆压缩 (${ctxPct}%)`;
    } else if (cacheDrop) {
      eventNote = `第 ${i + 1} 次请求触发缓存重算 (命中 ${r.cacheHitPercent ?? '--'}%)`;
    }

    return {
      idx: i + 1,
      timestampMs: r.timestampMs,
      model: r.model,
      contextTokens: ctxTok,
      contextPercent: ctxPct,
      newInputTokens: r.newInputTokens,
      cacheReadTokens: r.cacheReadTokens,
      outputTokens: r.outputTokens,
      cacheHitPercent: r.cacheHitPercent,
      tps: r.tps,
      ttftMs: r.ttftMs,
      costUsd: estimateRequestCost(r, customPricing) || 0,
      cacheDrop,
      compacted,
      contextReset: implicitReset,
      modelChanged: Boolean(r.modelChanged),
      eventNote
    };
  });

  const avgCacheHitPercent = totalInputSum > 0 ? Number(Math.min(100, (cacheReadSum / totalInputSum) * 100).toFixed(1)) : null;
  const headlineParts = [`共 ${points.length} 次模型请求`];
  if (points.length) headlineParts.push(`记忆峰值 ${peakContextPercent}%`);
  if (compactionCount > 0) headlineParts.push(`触发 ${compactionCount} 次记忆压缩`);
  if (cacheDropCount > 0) headlineParts.push(`${cacheDropCount} 次缓存重算`);
  else if (avgCacheHitPercent != null) headlineParts.push(`平均缓存命中 ${avgCacheHitPercent}%`);

  return {
    maxContextTokens: ctxMax,
    count: points.length,
    summary: {
      peakContextTokens,
      peakContextPercent,
      compactionCount,
      cacheDropCount,
      avgCacheHitPercent,
      headline: headlineParts.join(' · ')
    },
    points
  };
}
