import test from 'node:test';
import assert from 'node:assert/strict';
import {
  HOOK_EVENTS,
  mergeHooksConfig,
  removePowertoolsHooks
} from '../plugins/codex-powertools/lib/hooks-manager.mjs';

test('mergeHooksConfig preserves existing CrossPet hooks and uninstall removes only powertools', () => {
  const existing = {
    hooks: {
      SessionStart: [
        { hooks: [{ type: 'command', command: 'python3 "$HOME/Library/Application Support/CrossPet/crosspet-hook.py" gpt', timeout: 5 }] }
      ],
      PreToolUse: [
        { matcher: '.*', hooks: [{ type: 'command', command: 'python3 "$HOME/Library/Application Support/CrossPet/crosspet-hook.py" gpt', timeout: 5 }] }
      ]
    }
  };

  const cmd = '"/opt/homebrew/bin/node" "/Users/test/.codex/plugins/cache/codex-powertools/scripts/hook-reporter.mjs"';
  const merged = mergeHooksConfig(existing, cmd);

  for (const ev of HOOK_EVENTS) {
    assert.ok(Array.isArray(merged.hooks[ev]));
    assert.ok(merged.hooks[ev].some(e => e.hooks?.[0]?.command?.includes('hook-reporter.mjs')));
  }
  assert.equal(merged.hooks.SessionStart.length, 2);
  assert.ok(merged.hooks.SessionStart[0].hooks[0].command.includes('crosspet-hook.py'));
  assert.equal(merged.hooks.PreToolUse.length, 2);

  // Idempotent re-merge
  const mergedTwice = mergeHooksConfig(merged, cmd);
  assert.equal(mergedTwice.hooks.SessionStart.length, 2);

  // Clean uninstall
  const removed = removePowertoolsHooks(mergedTwice);
  assert.equal(removed.hooks.SessionStart.length, 1);
  assert.ok(removed.hooks.SessionStart[0].hooks[0].command.includes('crosspet-hook.py'));
  assert.equal(removed.hooks.Stop, undefined);
});
