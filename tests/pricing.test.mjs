import test from 'node:test';
import assert from 'node:assert/strict';
import { estimateCacheSavingsUsd, estimateRequestCost, resolveModelRate } from '../plugins/codex-powertools/lib/pricing.mjs';

test('pricing computes exact uncached + cached + output cost and savings', () => {
  const rate = resolveModelRate('gpt-6.3-astra');
  assert.ok(rate);
  assert.equal(rate.input, 3.0);
  assert.equal(rate.cache, 0.3);
  assert.equal(rate.output, 15.0);

  const req = {
    model: 'gpt-6.3-astra',
    newInputTokens: 1_000_000,
    cacheReadTokens: 1_000_000,
    cacheWriteTokens: 0,
    outputTokens: 1_000_000
  };
  const cost = estimateRequestCost(req);
  assert.equal(Number(cost.toFixed(4)), 18.3);

  const savings = estimateCacheSavingsUsd([req]);
  assert.equal(Number(savings.toFixed(4)), 2.7);
});

test('pricing supports custom rate overrides', () => {
  const cost = estimateRequestCost(
    { model: 'my-custom-model', newInputTokens: 1_000_000, cacheReadTokens: 0, outputTokens: 0 },
    { 'my-custom-model': { input: 5, cache: 0.5, output: 20 } }
  );
  assert.equal(cost, 5);
});
