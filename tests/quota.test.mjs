import test from 'node:test';
import assert from 'node:assert/strict';
import { buildBackfilledHistory, computeSevenDayPace } from '../plugins/codex-powertools/lib/quota.mjs';

test('computeSevenDayPace computes elapsed fraction, delta, and status accurately', () => {
  const now = Date.UTC(2026, 11, 17, 0, 0, 0);
  const sevenDaysMs = 7 * 24 * 60 * 60 * 1000;
  // Exactly 3.5 days elapsed => 50% elapsed
  const resetsAtSec = Math.floor((now + sevenDaysMs * 0.5) / 1000);

  const onTrack = computeSevenDayPace({ usedPercent: 51, resetsAt: resetsAtSec }, now);
  assert.equal(onTrack.elapsedPercent, 50);
  assert.equal(onTrack.paceDelta, 1);
  assert.equal(onTrack.paceStatus, 'on-track');

  const fast = computeSevenDayPace({ usedPercent: 75, resetsAt: resetsAtSec }, now);
  assert.equal(fast.paceStatus, 'fast');
  assert.ok(fast.projectedExhaustAt > now);
});

test('buildBackfilledHistory merges rollout samples, preserves null 5h and reset transitions', () => {
  const base = Date.UTC(2026, 11, 10, 0, 0, 0);
  const parsedSessions = [
    {
      rateLimitSamples: [
        { ts: base, weeklyUsed: 12, fiveHourUsed: null, weeklyResetsAt: 2000, source: 'rollout' },
        { ts: base + 60_000, weeklyUsed: 12, fiveHourUsed: null, weeklyResetsAt: 2000, source: 'rollout' },
        { ts: base + 120_000, weeklyUsed: 12, fiveHourUsed: null, weeklyResetsAt: 2000, source: 'rollout' },
        { ts: base + 3600_000, weeklyUsed: 48, fiveHourUsed: null, weeklyResetsAt: 2000, source: 'rollout' },
        { ts: base + 7200_000, weeklyUsed: 5, fiveHourUsed: null, weeklyResetsAt: 3000, source: 'rollout' }
      ]
    }
  ];
  const liveHistory = [
    { ts: base + 10_800_000, weeklyUsed: 22, fiveHourUsed: null, weeklyResetsAt: 3000, source: 'app-server' }
  ];
  const out = buildBackfilledHistory({ parsedSessions, liveHistory, range: 'all', now: base + 12_000_000 });
  assert.ok(out.length >= 4);
  assert.equal(out[0].weeklyUsed, 12);
  assert.equal(out.some(p => p.weeklyUsed === 48), true);
  assert.equal(out.some(p => p.weeklyUsed === 5), true);
  assert.equal(out[out.length - 1].weeklyUsed, 22);
  for (const pt of out) {
    assert.equal(pt.fiveHourUsed, null);
  }
});
