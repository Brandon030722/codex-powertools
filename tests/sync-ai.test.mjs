import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { redactSensitiveText } from '../plugins/codex-powertools/lib/ai-provider.mjs';
import { exportPortableSettings, importPortableSettings } from '../plugins/codex-powertools/lib/settings.mjs';
import { syncUsageDirectory } from '../plugins/codex-powertools/lib/sync-manager.mjs';

test('redactSensitiveText strips API keys and bearer tokens', () => {
  const input = 'Authorization: Bearer mysecrettoken12345 and sk-proj-abcdef1234567890xyz';
  const out = redactSensitiveText(input);
  assert.ok(!out.includes('mysecrettoken12345'));
  assert.ok(!out.includes('sk-proj-abcdef1234567890xyz'));
});

test('exportPortableSettings strips sensitive and machine-local fields', () => {
  const exported = exportPortableSettings({
    currency: 'CNY',
    compactLayout: true,
    proxyUrl: 'http://user:pass@127.0.0.1:7890',
    externalProviders: [{ id: 'p1', apiKey: 'sk-secret' }],
    webdavUrl: 'https://dav.test'
  });
  assert.equal(exported.settings.currency, 'CNY');
  assert.equal(exported.settings.compactLayout, true);
  assert.equal(exported.settings.proxyUrl, undefined);
  assert.equal(exported.settings.externalProviders, undefined);

  const imported = importPortableSettings({ settings: { currency: 'JPY', proxyUrl: 'http://evil' } });
  assert.equal(imported.currency, 'JPY');
  assert.equal(imported.proxyUrl, undefined);
});

test('syncUsageDirectory merges stats across devices without chat content', () => {
  const dir = mkdtempSync(join(tmpdir(), 'pt-sync-'));
  try {
    const r1 = syncUsageDirectory({
      syncDir: dir,
      deviceName: 'mac-mini',
      analyticsSnapshot: { summary: { requestCount: 10, totalTokens: 5000, costUsd: 0.25 }, heatmap: [] }
    });
    assert.equal(r1.ok, true);
    const r2 = syncUsageDirectory({
      syncDir: dir,
      deviceName: 'macbook-pro',
      analyticsSnapshot: { summary: { requestCount: 20, totalTokens: 15000, costUsd: 0.75 }, heatmap: [] }
    });
    assert.equal(r2.combined.devices, 2);
    assert.equal(r2.combined.requests, 30);
    assert.equal(r2.combined.totalTokens, 20000);
    assert.equal(r2.combined.costUsd, 1);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
