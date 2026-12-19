import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildCacheDoctor,
  buildQuotaForecast,
  buildSessionXray,
  buildSwarmGraph,
  buildToolTelemetry,
  buildWrappedInsights,
  cleanSessionTitle,
  extractShellCommandPrefix,
  generateWorklog,
  renderWrappedSvgCard
} from '../plugins/codex-powertools/lib/insights.mjs';

const sampleNow = Date.UTC(2026, 11, 16, 23, 0, 0);

const fakeSessions = [
  {
    meta: { threadId: 't1', cwd: '/tmp/app', source: 'desktop', gitBranch: 'main' },
    compactionCount: 1,
    latestContext: { maxTokens: 200000 },
    turns: [
      {
        userMessages: ['Refactor server cache'],
        assistantMessages: ['Updated server cache'],
        toolCalls: [
          { name: 'exec', input: '{"cmd":"git status"}', status: 'completed', timestampMs: sampleNow - 200000 },
          { name: 'exec', input: '{"cmd":"cd /tmp && node --test"}', status: 'completed', timestampMs: sampleNow - 150000 }
        ]
      }
    ],
    requests: [
      { timestampMs: sampleNow - 700000, model: 'gpt-6.3-astra', totalInputTokens: 20000, newInputTokens: 1000, cacheReadTokens: 19000, outputTokens: 200, totalTokens: 20200, cacheHitPercent: 95, cacheDrop: false, compacted: false, modelChanged: false },
      { timestampMs: sampleNow - 300000, model: 'gpt-6.3-astra', totalInputTokens: 40000, newInputTokens: 32000, cacheReadTokens: 8000, outputTokens: 300, totalTokens: 40300, cacheHitPercent: 20, cacheDrop: true, compacted: false, modelChanged: false },
      { timestampMs: sampleNow - 100000, model: 'gpt-6.2-sol', totalInputTokens: 50000, newInputTokens: 45000, cacheReadTokens: 5000, outputTokens: 150, totalTokens: 50150, cacheHitPercent: 10, cacheDrop: true, compacted: true, modelChanged: true }
    ]
  }
];

const fakeAnalytics = {
  summary: { requestCount: 120, sessionCount: 4, totalTokens: 15000000, cacheHitPercent: 96.2, costUsd: 12, cacheSavingsUsd: 120, avgTps: 95 },
  models: [{ name: 'gpt-6.3-astra' }],
  projects: [{ name: 'app' }],
  heatmap: [{ day: '2026-12-16', requests: 10 }, { day: '2026-12-15', requests: 5 }]
};

test('buildWrappedInsights classifies persona, badges, and renders valid SVG', () => {
  const w = buildWrappedInsights({ analytics: fakeAnalytics, parsedSessions: fakeSessions, quota: { planType: 'prolite' }, now: sampleNow });
  assert.ok(w.persona.id);
  assert.equal(w.totalBadges, 12);
  assert.equal(w.hourly.length, 24);
  assert.ok(w.unlockedCount >= 4);
  const svg = renderWrappedSvgCard(w, { dark: true });
  assert.ok(svg.startsWith('<svg'));
  assert.ok(svg.includes('CODEX POWERTOOLS'));
});

test('buildCacheDoctor grades health, classifies causes, and computes wasted tokens', () => {
  const doc = buildCacheDoctor({ analytics: fakeAnalytics, parsedSessions: fakeSessions, range: 'all', now: sampleNow });
  assert.equal(doc.cacheDropCount, 2);
  assert.equal(doc.causes.modelChanged, 1);
  assert.equal(doc.causes.idleGap5m, 1);
  assert.ok(doc.wastedTokens > 0);
  assert.ok(['S', 'A', 'B', 'C', 'D'].includes(doc.grade));
});

test('extractShellCommandPrefix and buildToolTelemetry aggregate commands cleanly', () => {
  assert.equal(extractShellCommandPrefix('{"cmd":"cd /tmp && env FOO=1 git diff"}'), 'git');
  assert.equal(extractShellCommandPrefix('{"CommandLine":"/usr/bin/node --version"}'), 'node');
  const stats = buildToolTelemetry({ parsedSessions: fakeSessions, range: 'all', now: sampleNow });
  assert.equal(stats.totalCalls, 2);
  assert.equal(stats.tools[0].name, 'exec');
  assert.equal(stats.commandPrefixes.length, 2);
});

test('buildQuotaForecast computes burn velocity and trajectory', () => {
  const now = Date.now();
  const fc = buildQuotaForecast({
    quota: { weekly: { usedPercent: 50, remainingPercent: 50, resetsAt: Math.floor((now + 48 * 3600_000) / 1000) } },
    quotaHistory: [
      { ts: now - 4 * 3600_000, weeklyUsed: 42, fiveHourUsed: 10 },
      { ts: now, weeklyUsed: 50, fiveHourUsed: 30 }
    ],
    analytics: fakeAnalytics,
    now
  });
  assert.equal(fc.available, true);
  assert.equal(fc.weeklyPctPerHour, 2);
  assert.equal(fc.projectedHoursLeft, 25);
  assert.equal(fc.status, 'critical');
  assert.ok(fc.trajectory.length >= 25);
  assert.ok(fc.paceTrajectory.length === fc.trajectory.length);
  assert.equal(fc.exhaustMarker?.hourOffset, 25);
});

test('buildSessionXray and buildSwarmGraph work safely on missing/empty DB paths', () => {
  const xray = buildSessionXray({ parsed: fakeSessions[0] });
  assert.equal(xray.count, 3);
  assert.equal(xray.points[2].compacted, true);
  assert.ok(xray.summary?.headline?.includes('3 次模型请求'));

  const implicitDrop = buildSessionXray({
    parsed: {
      latestContext: { maxTokens: 258400 },
      requests: [
        { timestampMs: 1, totalInputTokens: 400_000, newInputTokens: 100, cacheReadTokens: 399_900, outputTokens: 10 },
        { timestampMs: 2, totalInputTokens: 35_000, newInputTokens: 20_000, cacheReadTokens: 15_000, outputTokens: 10, cacheDrop: true }
      ]
    }
  });
  assert.equal(implicitDrop.points[1].contextReset, true);
  assert.equal(implicitDrop.points[1].compacted, true);
  assert.ok(implicitDrop.points[1].eventNote.includes('记忆自动压缩瘦身'));

  const swarm = buildSwarmGraph({ paths: {}, scanner: { parseFileCached: () => null, scanAll: () => [] }, threadId: 'nonexistent' });
  assert.equal(swarm.nodes.length, 1);
  assert.equal(swarm.totalSubagents, 0);
});

test('cleanSessionTitle strips XML wrappers and extractShellCommandPrefix filters JS/shell noise', () => {
  assert.equal(cleanSessionTitle('<send_user_message_from_orchestrator>Refactor server</send_user_message_from_orchestrator>'), 'Refactor server');
  assert.equal(cleanSessionTitle('# AGENTS.md instructions for repo\nFix tests'), 'Fix tests');
  assert.equal(extractShellCommandPrefix('const foo = bar();'), '');
  assert.equal(extractShellCommandPrefix('});'), '');
  assert.equal(extractShellCommandPrefix('for x in a; do echo hi; done'), '');
  assert.equal(extractShellCommandPrefix('git diff --stat'), 'git');
});
