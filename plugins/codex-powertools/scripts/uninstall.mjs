import { unlinkSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { readJsonSafe } from '../lib/atomic-fs.mjs';
import { uninstallHooksFile } from '../lib/hooks-manager.mjs';
import { removeMacLauncher } from '../lib/mac-launcher.mjs';
import { removeLaunchAgent } from '../lib/mac-lifecycle.mjs';
import { getCodexPaths } from '../lib/paths.mjs';

async function main() {
  const args = new Set(process.argv.slice(2));
  const keepData = args.has('--keep-settings');
  const paths = getCodexPaths();

  console.log('[1/4] Stopping daemon & LaunchAgent if present ...');
  if (process.platform === 'darwin') {
    try { removeLaunchAgent(); } catch {}
    try { removeMacLauncher(); } catch {}
  }
  const rt = readJsonSafe(paths.runtimeFile, null);
  if (rt?.pid) {
    let exited = false;
    try {
      process.kill(rt.pid, 'SIGTERM');
      for (let i = 0; i < 15; i++) {
        await new Promise(r => setTimeout(r, 150));
        try { process.kill(rt.pid, 0); } catch { exited = true; break; }
      }
      if (!exited) {
        try { process.kill(rt.pid, 'SIGKILL'); } catch {}
      }
    } catch {}
    try { unlinkSync(paths.runtimeFile); } catch {}
  }

  console.log('[2/4] Removing Codex Powertools hooks (preserving all other hooks) ...');
  try {
    uninstallHooksFile({ hooksJsonPath: paths.hooksJson });
  } catch (err) {
    console.warn('  Warning: failed to update hooks.json:', err?.message || String(err));
  }

  if (paths.codexBinary) {
    console.log('[3/4] Removing plugin codex-powertools@codex-powertools ...');
    const r1 = spawnSync(paths.codexBinary, ['plugin', 'remove', 'codex-powertools@codex-powertools'], { stdio: 'inherit' });
    const r2 = spawnSync(paths.codexBinary, ['plugin', 'marketplace', 'remove', 'codex-powertools'], { stdio: 'inherit' });
    if (r1.status !== 0 || r2.status !== 0) {
      console.warn('  Warning: one or more codex plugin removal steps returned non-zero status.');
    }
  }

  if (!keepData) {
    console.log('[4/4] Note: personal settings in', paths.dataDir, 'are kept by default; delete manually if not needed.');
  }
  console.log('Codex Powertools uninstalled cleanly.');
}

await main();
