import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { parseWorktreePorcelain } from '../plugins/codex-powertools/lib/git-context.mjs';
import { createThemeStore } from '../plugins/codex-powertools/lib/native-themes.mjs';
import { isValidProxyUrl, maskProxyUrl } from '../plugins/codex-powertools/lib/proxy.mjs';

test('parseWorktreePorcelain extracts branch and path mappings', () => {
  const raw = `
worktree /repo/main
HEAD abc123
branch refs/heads/main

worktree /repo/wt-feat
HEAD def456
branch refs/heads/feat/ui
`;
  const parsed = parseWorktreePorcelain(raw);
  assert.equal(parsed.length, 2);
  assert.equal(parsed[1].branch, 'feat/ui');
});

test('proxy validates protocols and redacts credentials', () => {
  assert.equal(isValidProxyUrl('http://127.0.0.1:7890'), true);
  assert.equal(isValidProxyUrl('socks5h://user:secret@127.0.0.1:10808'), true);
  assert.equal(isValidProxyUrl('ftp://127.0.0.1:21'), false);
  assert.equal(maskProxyUrl('http://alice:hunter2@127.0.0.1:7890'), 'http://***@127.0.0.1:7890');
});

test('themeStore lists 4 built-in presets and manages custom themes cleanly', () => {
  const dir = mkdtempSync(join(tmpdir(), 'pt-themes-'));
  try {
    const store = createThemeStore(dir);
    const list = store.listThemes();
    assert.equal(list.length, 4);
    assert.ok(list.some(t => t.id === 'warm-paper'));
    assert.ok(list.some(t => t.id === 'pixel-mascots'));

    const afterSave = store.saveTheme({ id: 'my-ocean', name: 'My Ocean', css: 'body{--x:1;}' });
    assert.equal(afterSave.length, 5);
    const afterDel = store.deleteTheme('my-ocean');
    assert.equal(afterDel.length, 4);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
