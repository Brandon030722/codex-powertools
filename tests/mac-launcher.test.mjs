import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createMacLauncher, inspectMacLauncher, removeMacLauncher } from '../plugins/codex-powertools/lib/mac-launcher.mjs';
import { createColdStartRelaunchCoordinator } from '../plugins/codex-powertools/lib/mac-lifecycle.mjs';

test('mac-launcher creates and removes ~/Applications/Codex (Powertools).app cleanly', () => {
  if (process.platform !== 'darwin') return;
  const fakeHome = mkdtempSync(join(tmpdir(), 'pt-launcher-test-'));
  try {
    const before = inspectMacLauncher({ home: fakeHome });
    assert.equal(before.installed, false);

    const created = createMacLauncher({ home: fakeHome });
    assert.equal(created.installed, true);
    assert.ok(existsSync(join(created.appPath, 'Contents', 'Info.plist')));
    const script = readFileSync(join(created.appPath, 'Contents', 'MacOS', 'launcher'), 'utf8');
    assert.ok(script.includes('--remote-debugging-port=0'));
    assert.ok(script.includes('/Applications/ChatGPT.app'));

    const removed = removeMacLauncher({ home: fakeHome });
    assert.equal(removed.installed, false);
  } finally {
    rmSync(fakeHome, { recursive: true, force: true });
  }
});

test('createColdStartRelaunchCoordinator recovers on stale portFile and guards live CDP or running turns', async () => {
  if (process.platform !== 'darwin') return;
  const dataDir = mkdtempSync(join(tmpdir(), 'pt-relaunch-test-'));
  try {
    let relaunchedCount = 0;
    let fakePid = 4242;
    let hasCdpFlag = false;
    let isRunning = false;

    const coord = createColdStartRelaunchCoordinator({
      dataDir,
      liveState: {
        snapshot: () => ({ activeThreads: isRunning ? [{ id: 't1', status: 'running' }] : [] })
      },
      findPid: async () => fakePid,
      checkPidCdp: async () => hasCdpFlag,
      relaunch: async () => {
        relaunchedCount += 1;
        return { ok: true, relaunched: true };
      }
    });

    const baseSettings = { enabled: true, cdpEnabled: true, macAutoRelaunch: true };

    // 1. Live reachable CDP skips relaunch
    const liveRes = await coord.maybeRelaunch({
      settings: baseSettings,
      cdpStatus: { portFileExists: true, portReachable: true, activePort: 64307, attachedTargets: 0 }
    });
    assert.equal(liveRes.attempted, false);
    assert.equal(liveRes.reason, 'cdp-present-or-busy');

    // 2. Active turn running blocks relaunch
    isRunning = true;
    const busyRes = await coord.maybeRelaunch({
      settings: baseSettings,
      cdpStatus: { portFileExists: true, portReachable: false, activePort: null, attachedTargets: 0 }
    });
    assert.equal(busyRes.attempted, false);
    assert.equal(busyRes.reason, 'active-turn-running');
    isRunning = false;

    // 3. Process already launched with --remote-debugging-port skips relaunch
    hasCdpFlag = true;
    const argRes = await coord.maybeRelaunch({
      settings: baseSettings,
      cdpStatus: { portFileExists: false, portReachable: false, activePort: null, attachedTargets: 0 }
    });
    assert.equal(argRes.attempted, false);
    assert.equal(argRes.reason, 'already-launched-with-cdp');
    hasCdpFlag = false;

    // 4. Stale DevToolsActivePort file (portFileExists: true, portReachable: false) STILL recovers!
    const staleRes = await coord.maybeRelaunch({
      settings: baseSettings,
      cdpStatus: { portFileExists: true, portReachable: false, activePort: null, attachedTargets: 0 }
    });
    assert.equal(staleRes.attempted, true);
    assert.equal(staleRes.ok, true);
    assert.equal(relaunchedCount, 1);

    // 5. Same PID is guarded against retry loops
    const repeatRes = await coord.maybeRelaunch({
      settings: baseSettings,
      cdpStatus: { portFileExists: true, portReachable: false, activePort: null, attachedTargets: 0 }
    });
    assert.equal(repeatRes.attempted, false);
    assert.equal(repeatRes.reason, 'already-attempted-pid');
  } finally {
    rmSync(dataDir, { recursive: true, force: true });
  }
});
