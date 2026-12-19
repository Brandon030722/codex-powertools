import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_SETTINGS, sanitizeSettingsPatch } from '../plugins/codex-powertools/lib/settings.mjs';
import { resolveModelRate } from '../plugins/codex-powertools/lib/pricing.mjs';

test('settings sanitizes native Codex Desktop UI toggles cleanly', () => {
  assert.equal(DEFAULT_SETTINGS.composerTelemetry, true);
  assert.equal(DEFAULT_SETTINGS.compactLayout, false);

  const sanitized = sanitizeSettingsPatch({
    compactLayout: true,
    userBubbleTint: true,
    workingComposerBeam: true,
    sidebarDatePrefix: true,
    composerTelemetry: false,
    unknownField: 'ignored'
  });
  assert.equal(sanitized.compactLayout, true);
  assert.equal(sanitized.userBubbleTint, true);
  assert.equal(sanitized.workingComposerBeam, true);
  assert.equal(sanitized.sidebarDatePrefix, true);
  assert.equal(sanitized.composerTelemetry, false);
  assert.equal(sanitized.unknownField, undefined);
});

test('pricing covers gpt-6.1-sol and codex-auto-review', () => {
  assert.ok(resolveModelRate('gpt-6.1-sol'));
  assert.ok(resolveModelRate('codex-auto-review'));
});
