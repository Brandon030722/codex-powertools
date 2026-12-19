import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeUsageNumbers, parseRolloutText } from '../plugins/codex-powertools/lib/rollout-parser.mjs';

test('normalizeUsageNumbers separates cached from uncached input without double counting', () => {
  const res = normalizeUsageNumbers({
    input_tokens: 21860,
    cached_input_tokens: 11008,
    cache_write_input_tokens: 0,
    output_tokens: 134,
    reasoning_output_tokens: 40,
    total_tokens: 21994
  });
  assert.equal(res.totalInputTokens, 21860);
  assert.equal(res.cacheReadTokens, 11008);
  assert.equal(res.newInputTokens, 10852);
  assert.equal(res.outputTokens, 134);
  assert.equal(res.reasoningTokens, 40);
  assert.equal(res.totalTokens, 21994);
  assert.equal(res.cacheHitPercent, 50.4);
});

test('parseRolloutText prefers token_usage_record over event_msg:token_count and detects anomalies', () => {
  const lines = [
    JSON.stringify({
      timestamp: '2026-12-16T15:00:00.000Z',
      type: 'session_meta',
      payload: { id: '01a27f60-e026-7072-9c37-b2a9636129c6', cwd: '/tmp/proj', originator: 'Codex Desktop' }
    }),
    JSON.stringify({
      timestamp: '2026-12-16T15:00:01.000Z',
      type: 'turn_context',
      payload: { turn_id: 'turn-1', model: 'gpt-6.3-astra', effort: 'low' }
    }),
    JSON.stringify({
      timestamp: '2026-12-16T15:00:02.000Z',
      type: 'token_usage_record',
      payload: {
        turn_id: 'turn-1',
        response_id: 'resp-1',
        model: 'gpt-6.3-astra',
        usage: { input_tokens: 10000, cached_input_tokens: 8000, output_tokens: 200, total_tokens: 10200 }
      }
    }),
    JSON.stringify({
      timestamp: '2026-12-16T15:00:03.000Z',
      type: 'event_msg',
      payload: {
        type: 'token_count',
        info: {
          model_context_window: 258400,
          last_token_usage: { input_tokens: 10000, cached_input_tokens: 8000, output_tokens: 200, total_tokens: 10200 }
        },
        rate_limits: {
          limit_id: 'codex',
          primary: { used_percent: 25, window_minutes: 10080, resets_at: 1800000000 },
          plan_type: 'prolite'
        }
      }
    }),
    JSON.stringify({
      timestamp: '2026-12-16T15:00:05.000Z',
      type: 'event_msg',
      payload: { type: 'task_complete', turn_id: 'turn-1', duration_ms: 4000, time_to_first_token_ms: 1000 }
    }),
    JSON.stringify({
      timestamp: '2026-12-16T15:01:00.000Z',
      type: 'turn_context',
      payload: { turn_id: 'turn-2', model: 'gpt-6.2-sol', effort: 'medium' }
    }),
    JSON.stringify({
      timestamp: '2026-12-16T15:01:02.000Z',
      type: 'token_usage_record',
      payload: {
        turn_id: 'turn-2',
        response_id: 'resp-2',
        model: 'gpt-6.2-sol',
        usage: { input_tokens: 12000, cached_input_tokens: 1200, output_tokens: 300, total_tokens: 12300 }
      }
    })
  ].join('\n');

  const parsed = parseRolloutText(lines);
  assert.equal(parsed.requests.length, 2);
  assert.equal(parsed.requests[0].ttftMs, 1000);
  assert.equal(parsed.requests[0].tps, 66.7);
  assert.equal(parsed.requests[1].cacheDrop, true);
  assert.equal(parsed.requests[1].modelChanged, true);
  assert.equal(parsed.latestRateLimits.weekly.usedPercent, 25);
  assert.equal(parsed.latestContext.maxTokens, 258400);
});

test('parseRolloutText computes accurate TPS and durationMs for multi-request tool-use turns', () => {
  const lines = [
    JSON.stringify({
      timestamp: '2026-12-16T16:00:00.000Z',
      type: 'session_meta',
      payload: { id: '01a27f60-e026-7072-9c37-b2a9636129c9', cwd: '/tmp/proj' }
    }),
    JSON.stringify({
      timestamp: '2026-12-16T16:00:00.100Z',
      type: 'turn_context',
      payload: { turn_id: 'turn-multi', model: 'gpt-6.3-astra', effort: 'low' }
    }),
    JSON.stringify({
      timestamp: '2026-12-16T16:00:00.100Z',
      type: 'event_msg',
      payload: { type: 'task_started', turn_id: 'turn-multi' }
    }),
    JSON.stringify({
      timestamp: '2026-12-16T16:00:01.100Z',
      type: 'response_item',
      payload: { type: 'function_call', call_id: 'c1', name: 'shell', arguments: '{"cmd":"ls"}' }
    }),
    JSON.stringify({
      timestamp: '2026-12-16T16:00:03.100Z',
      type: 'token_usage_record',
      payload: {
        turn_id: 'turn-multi',
        response_id: 'r-1',
        usage: { input_tokens: 5000, cached_input_tokens: 4000, output_tokens: 150, total_tokens: 5150 }
      }
    }),
    JSON.stringify({
      timestamp: '2026-12-16T16:00:04.000Z',
      type: 'response_item',
      payload: { type: 'function_call_output', call_id: 'c1', output: 'ok' }
    }),
    JSON.stringify({
      timestamp: '2026-12-16T16:00:05.000Z',
      type: 'response_item',
      payload: { type: 'message', role: 'assistant', content: [{ type: 'output_text', text: 'Done!' }] }
    }),
    JSON.stringify({
      timestamp: '2026-12-16T16:00:07.000Z',
      type: 'token_usage_record',
      payload: {
        turn_id: 'turn-multi',
        response_id: 'r-2',
        usage: { input_tokens: 6000, cached_input_tokens: 5500, output_tokens: 200, total_tokens: 6200 }
      }
    })
  ].join('\n');

  const parsed = parseRolloutText(lines);
  assert.equal(parsed.requests.length, 2);
  // Completion response_item timestamps are NOT used as first-token TTFT (prevents fake TPS inflation)
  assert.equal(parsed.requests[0].ttftMs, null);
  assert.equal(parsed.requests[0].durationMs, 3000);
  assert.equal(parsed.requests[0].tps, 50.0);
  assert.equal(parsed.requests[1].ttftMs, null);
  assert.equal(parsed.requests[1].durationMs, 3000);
  assert.equal(parsed.requests[1].tps, 66.7);
});
