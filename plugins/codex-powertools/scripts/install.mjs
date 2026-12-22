import { spawn, spawnSync } from 'node:child_process';
import { existsSync, readFileSync, unlinkSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { atomicWriteJson, readJsonSafe } from '../lib/atomic-fs.mjs';
import { inspectHooksStatus, installHooksFile } from '../lib/hooks-manager.mjs';
import { createMacLauncher } from '../lib/mac-launcher.mjs';
import { installLaunchAgent, relaunchCodexWithCdp, removeLaunchAgent } from '../lib/mac-lifecycle.mjs';
import { getCodexPaths } from '../lib/paths.mjs';
import { createSettingsStore } from '../lib/settings.mjs';

const SCRIPT_DIR = dirname(fileURLToPath(import.meta.url));
const PLUGIN_DIR = resolve(SCRIPT_DIR, '..');
const REPO_ROOT = resolve(PLUGIN_DIR, '..', '..');

function runCodex(codexBin, args) {
  const res = spawnSync(codexBin, args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  return {
    ok: res.status === 0,
    status: res.status,
    stdout: (res.stdout || '').trim(),
    stderr: (res.stderr || '').trim()
  };
}

async function stopDaemon(paths) {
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
        for (let i = 0; i < 10; i++) {
          await new Promise(r => setTimeout(r, 100));
          try { process.kill(rt.pid, 0); } catch { exited = true; break; }
        }
      }
    } catch {}
    try { unlinkSync(paths.runtimeFile); } catch {}
  }
}

async function waitForDaemonReady(paths, attempts = 25) {
  for (let i = 0; i < attempts; i++) {
    await new Promise(r => setTimeout(r, 200));
    const cur = readJsonSafe(paths.runtimeFile, null);
    if (cur?.origin) {
      try {
        const r = await fetch(`${cur.origin}/api/status`, { signal: AbortSignal.timeout(1500) });
        if (r.ok) return { origin: cur.origin, alreadyRunning: false };
      } catch {}
    }
  }
  return { origin: '', alreadyRunning: false };
}

async function restartDaemon(daemonScript, { launchAgentActive = false } = {}) {
  const paths = getCodexPaths();
  if (launchAgentActive) {
    const ready = await waitForDaemonReady(paths, 25);
    if (ready.origin) return ready;
  } else {
    await stopDaemon(paths);
  }
  const child = spawn(process.execPath, [daemonScript], {
    detached: true,
    stdio: 'ignore',
    windowsHide: true
  });
  child.unref();
  return await waitForDaemonReady(paths, 25);
}

async function main() {
  const args = new Set(process.argv.slice(2));
  const skipHooks = args.has('--no-hooks');
  const refreshHooksIfInstalled = args.has('--refresh-hooks-if-installed');
  const replaceMarketplace = args.has('--replace-marketplace');
  const relaunchCodex = args.has('--relaunch-codex');
  const skipAutostart = args.has('--no-autostart');
  const withAutostart = args.has('--autostart') || (process.platform === 'darwin' && !skipAutostart);
  const withLauncher = args.has('--launcher');
  const paths = getCodexPaths();

  if (!paths.codexBinary) {
    console.error('Error: codex CLI binary not found. Please install Codex or ChatGPT Desktop first.');
    process.exit(1);
  }

  const pluginMeta = JSON.parse(readFileSync(join(PLUGIN_DIR, '.codex-plugin', 'plugin.json'), 'utf8'));
  const ver = pluginMeta.version;

  // Stop running daemon before touching plugin cache directory
  await stopDaemon(paths);

  console.log(`[1/4] Registering local marketplace from ${REPO_ROOT} ...`);
  if (replaceMarketplace) {
    runCodex(paths.codexBinary, ['plugin', 'marketplace', 'remove', 'codex-powertools']);
  }
  const mktRes = runCodex(paths.codexBinary, ['plugin', 'marketplace', 'add', REPO_ROOT]);
  if (!mktRes.ok && !/already/i.test(mktRes.stderr + mktRes.stdout)) {
    console.warn('  marketplace add output:', mktRes.stderr || mktRes.stdout);
  } else {
    console.log('  OK:', mktRes.stdout || 'registered');
  }

  console.log(`[2/4] Installing plugin codex-powertools@codex-powertools (v${ver}) ...`);
  let addRes = runCodex(paths.codexBinary, ['plugin', 'add', 'codex-powertools@codex-powertools', '--json']);
  if (!addRes.ok) {
    // Cleanly remove prior version cache before reinstalling if Codex CLI requires upgrade refresh
    runCodex(paths.codexBinary, ['plugin', 'remove', 'codex-powertools@codex-powertools']);
    addRes = runCodex(paths.codexBinary, ['plugin', 'add', 'codex-powertools@codex-powertools', '--json']);
  }
  if (!addRes.ok) {
    const errText = String(addRes.stderr || addRes.stdout || 'codex plugin add failed').slice(0, 240);
    console.error('  Failed to install plugin:', errText);
    const statePath = join(paths.dataDir, 'update-state.json');
    try {
      atomicWriteJson(statePath, {
        status: 'failed',
        currentVersion: ver,
        error: errText,
        updatedAt: Date.now()
      }, { mode: 0o600 });
    } catch {}
    // Attempt to restore previous daemon so user is not left without a running service
    try {
      const prevDaemon = join(SCRIPT_DIR, 'daemon.mjs');
      await restartDaemon(prevDaemon, { launchAgentActive: Boolean(withAutostart && process.platform === 'darwin') });
    } catch {}
    process.exit(1);
  }
  console.log('  OK:', addRes.stdout || 'installed');

  const cachedBase = join(paths.codexHome, 'plugins', 'cache', 'codex-powertools', 'codex-powertools', ver);
  const cachedReporter = join(cachedBase, 'scripts', 'hook-reporter.mjs');
  const cachedDaemon = join(cachedBase, 'scripts', 'daemon.mjs');
  const reporterScriptPath = existsSync(cachedReporter) ? cachedReporter : join(SCRIPT_DIR, 'hook-reporter.mjs');
  const daemonScriptPath = existsSync(cachedDaemon) ? cachedDaemon : join(SCRIPT_DIR, 'daemon.mjs');

  const shouldInstallHooks = !skipHooks && (!refreshHooksIfInstalled || inspectHooksStatus(paths.hooksJson).installed);
  if (shouldInstallHooks) {
    console.log(`[3/4] Merging live telemetry hooks into ${paths.hooksJson} (preserving existing hooks) ...`);
    installHooksFile({
      hooksJsonPath: paths.hooksJson,
      nodeBin: process.execPath,
      reporterScriptPath
    });
    console.log('  OK: hooks merged');
  } else {
    console.log('[3/4] Skipping hooks installation.');
  }

  const launchAgentActive = Boolean(withAutostart && process.platform === 'darwin');
  if (launchAgentActive) {
    const la = installLaunchAgent({ nodeBin: process.execPath, daemonScript: daemonScriptPath, dataDir: paths.dataDir });
    console.log('  LaunchAgent installed:', la.plistPath);
  } else if (skipAutostart && process.platform === 'darwin') {
    removeLaunchAgent();
  }
  if (withLauncher && process.platform === 'darwin') {
    const ml = createMacLauncher();
    console.log('  macOS Direct Launcher:', ml.appPath);
  }

  console.log('[4/4] Starting Codex Powertools background daemon ...');
  const daemonInfo = await restartDaemon(daemonScriptPath, { launchAgentActive });

  const statePath = join(paths.dataDir, 'update-state.json');
  if (relaunchCodex && process.platform === 'darwin') {
    const settings = createSettingsStore(paths.settingsFile).get();
    console.log('  Relaunching Codex Desktop with CDP ...');
    const rel = await relaunchCodexWithCdp({ settings });
    console.log('  Relaunch result:', rel.ok ? 'OK' : (rel.reason || 'failed'));
    atomicWriteJson(statePath, {
      status: rel.ok ? 'completed' : 'failed',
      currentVersion: ver,
      lastCheck: null,
      error: rel.ok ? '' : String(rel.reason || 'relaunch failed'),
      updatedAt: Date.now()
    }, { mode: 0o600 });
  } else {
    atomicWriteJson(statePath, {
      status: 'completed',
      currentVersion: ver,
      lastCheck: null,
      error: '',
      updatedAt: Date.now()
    }, { mode: 0o600 });
  }

  console.log('');
  console.log(`Codex Powertools v${ver} installed successfully!`);
  if (daemonInfo.origin) {
    console.log(`  Dashboard : ${daemonInfo.origin}`);
    console.log(`  Compact HUD: ${daemonInfo.origin}/hud`);
  }
  console.log('  Plugin ID : codex-powertools@codex-powertools');
}

await main();
