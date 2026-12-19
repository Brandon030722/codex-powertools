import { execFile, execFileSync, spawn } from 'node:child_process';
import { existsSync, mkdirSync, rmSync, unlinkSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { atomicWriteJson, readJsonSafe } from './atomic-fs.mjs';
import { DEFAULT_SOURCE_APP } from './mac-launcher.mjs';
import { buildProxyLaunchArgs } from './proxy.mjs';

const execFileAsync = promisify(execFile);

export const LAUNCH_AGENT_LABEL = 'com.codex.powertools.daemon';
const RELAUNCH_COOLDOWN_MS = 10 * 60 * 1000;

export function resolveLaunchAgentPath({ home = homedir() } = {}) {
  return join(home, 'Library', 'LaunchAgents', `${LAUNCH_AGENT_LABEL}.plist`);
}

function xmlEscape(str) {
  return String(str)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;');
}

export function buildLaunchAgentPlist({ nodeBin, daemonScript, dataDir, env = process.env }) {
  const logOut = join(dataDir, 'daemon.out.log');
  const logErr = join(dataDir, 'daemon.err.log');
  const pathVal = env.PATH || '/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin';
  const envEntries = [
    ['PATH', pathVal.includes('/opt/homebrew/bin') ? pathVal : `/opt/homebrew/bin:/usr/local/bin:${pathVal}`]
  ];
  if (env.CODEX_HOME) envEntries.push(['CODEX_HOME', env.CODEX_HOME]);
  if (env.CODEX_POWERTOOLS_DATA_DIR) envEntries.push(['CODEX_POWERTOOLS_DATA_DIR', env.CODEX_POWERTOOLS_DATA_DIR]);
  if (env.CODEX_BIN) envEntries.push(['CODEX_BIN', env.CODEX_BIN]);
  const envXml = envEntries
    .map(([k, v]) => `    <key>${xmlEscape(k)}</key>\n    <string>${xmlEscape(v)}</string>`)
    .join('\n');
  return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key>
  <string>${LAUNCH_AGENT_LABEL}</string>
  <key>ProgramArguments</key>
  <array>
    <string>${xmlEscape(nodeBin)}</string>
    <string>${xmlEscape(daemonScript)}</string>
  </array>
  <key>EnvironmentVariables</key>
  <dict>
${envXml}
  </dict>
  <key>RunAtLoad</key>
  <true/>
  <key>KeepAlive</key>
  <dict>
    <key>SuccessfulExit</key>
    <false/>
  </dict>
  <key>StandardOutPath</key>
  <string>${xmlEscape(logOut)}</string>
  <key>StandardErrorPath</key>
  <string>${xmlEscape(logErr)}</string>
</dict>
</plist>
`;
}

export function inspectLaunchAgent({ home = homedir() } = {}) {
  const plistPath = resolveLaunchAgentPath({ home });
  return {
    supported: process.platform === 'darwin',
    label: LAUNCH_AGENT_LABEL,
    plistPath,
    installed: existsSync(plistPath)
  };
}

export function installLaunchAgent({ home = homedir(), nodeBin = process.execPath, daemonScript, dataDir } = {}) {
  if (process.platform !== 'darwin') {
    throw new Error('LaunchAgent is only supported on macOS.');
  }
  const plistPath = resolveLaunchAgentPath({ home });
  mkdirSync(join(home, 'Library', 'LaunchAgents'), { recursive: true, mode: 0o755 });
  mkdirSync(dataDir, { recursive: true, mode: 0o700 });
  writeFileSync(plistPath, buildLaunchAgentPlist({ nodeBin, daemonScript, dataDir }), 'utf8');
  const uid = process.getuid?.();
  if (uid != null) {
    try { execFileSync('/bin/launchctl', ['bootout', `gui/${uid}`, plistPath], { stdio: 'ignore' }); } catch {}
    let loaded = false;
    for (let i = 0; i < 4; i++) {
      try {
        execFileSync('/bin/launchctl', ['bootstrap', `gui/${uid}`, plistPath], { stdio: 'ignore' });
        loaded = true;
        break;
      } catch {
        // Brief synchronous backoff while launchd finishes unloading prior instance
        Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 200);
      }
    }
    if (!loaded) {
      try { execFileSync('/bin/launchctl', ['load', '-w', plistPath], { stdio: 'ignore' }); } catch {}
    }
  } else {
    try { execFileSync('/bin/launchctl', ['load', '-w', plistPath], { stdio: 'ignore' }); } catch {}
  }
  return inspectLaunchAgent({ home });
}

export function removeLaunchAgent({ home = homedir(), deferred = false } = {}) {
  const plistPath = resolveLaunchAgentPath({ home });
  if (existsSync(plistPath)) {
    const uid = process.getuid?.();
    if (deferred) {
      // Unlink first so reboot won't reload, then detach bootout to avoid self-kill deadlock inside daemon
      try { unlinkSync(plistPath); } catch {}
      const args = uid != null ? ['bootout', `gui/${uid}/${LAUNCH_AGENT_LABEL}`] : ['unload', '-w', plistPath];
      try {
        const child = spawn('/bin/launchctl', args, { detached: true, stdio: 'ignore' });
        child.unref();
      } catch {}
    } else {
      try {
        if (uid != null) {
          execFileSync('/bin/launchctl', ['bootout', `gui/${uid}`, plistPath], { stdio: 'ignore' });
        } else {
          execFileSync('/bin/launchctl', ['unload', '-w', plistPath], { stdio: 'ignore' });
        }
      } catch {}
      try { unlinkSync(plistPath); } catch {}
    }
  }
  return inspectLaunchAgent({ home });
}

export async function findRunningCodexDesktopPid({ sourceApp = DEFAULT_SOURCE_APP } = {}) {
  if (process.platform !== 'darwin') return null;
  try {
    const uid = process.getuid?.();
    const psArgs = uid != null ? ['-u', String(uid), '-o', 'pid=,command='] : ['-ax', '-o', 'pid=,command='];
    const { stdout } = await execFileAsync('/bin/ps', psArgs, { timeout: 1500 });
    const exactPrefix = `${sourceApp}/Contents/MacOS/`;
    for (const line of stdout.split(/\r?\n/)) {
      const m = line.trim().match(/^(\d+)\s+(.*)$/);
      if (!m) continue;
      const pid = Number(m[1]);
      const cmd = m[2];
      if (Number.isInteger(pid) && pid > 0 && cmd.startsWith(exactPrefix)) {
        return pid;
      }
    }
    return null;
  } catch {
    return null;
  }
}

export async function isPidLaunchedWithCdp(pid) {
  if (process.platform !== 'darwin' || !Number.isInteger(pid) || pid <= 0) return false;
  try {
    const { stdout } = await execFileAsync('/bin/ps', ['-p', String(pid), '-o', 'command='], { timeout: 1500 });
    return /--remote-debugging-port(?:=|\s+)\d+/i.test(stdout);
  } catch {
    return false;
  }
}

async function waitForCodexExit(timeoutMs, sourceApp = DEFAULT_SOURCE_APP) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const pid = await findRunningCodexDesktopPid({ sourceApp });
    if (!pid) return true;
    await new Promise(r => setTimeout(r, 250));
  }
  return !(await findRunningCodexDesktopPid({ sourceApp }));
}

export async function relaunchCodexWithCdp({ settings = {}, sourceApp = DEFAULT_SOURCE_APP } = {}) {
  if (process.platform !== 'darwin') {
    return { ok: false, reason: 'unsupported-platform' };
  }
  if (!existsSync(sourceApp)) {
    return { ok: false, reason: 'app-not-found' };
  }

  const runningPid = await findRunningCodexDesktopPid({ sourceApp });
  if (runningPid) {
    let quitRequested = false;
    try {
      await execFileAsync('/usr/bin/osascript', ['-e', 'tell application id "com.openai.codex" to quit'], { timeout: 3000 });
      quitRequested = true;
    } catch {}

    let exited = quitRequested ? await waitForCodexExit(4000, sourceApp) : false;
    if (!exited) {
      const remainingPid = await findRunningCodexDesktopPid({ sourceApp });
      if (remainingPid) {
        try { process.kill(remainingPid, 'SIGTERM'); } catch {}
        exited = await waitForCodexExit(3500, sourceApp);
      }
    }
    if (!exited) {
      return { ok: false, reason: 'quit-timeout' };
    }
  }

  const proxySpec = buildProxyLaunchArgs(settings);
  const openArgs = ['-a', sourceApp, '--args', '--remote-debugging-port=0', ...proxySpec.args];
  const child = spawn('/usr/bin/open', openArgs, {
    detached: true,
    stdio: 'ignore',
    env: { ...process.env, ...proxySpec.env }
  });
  child.unref();
  return { ok: true, relaunched: true };
}

export function createColdStartRelaunchCoordinator({
  dataDir,
  liveState,
  findPid = findRunningCodexDesktopPid,
  checkPidCdp = isPidLaunchedWithCdp,
  relaunch = relaunchCodexWithCdp
} = {}) {
  const statePath = join(dataDir, 'relaunch-state.json');
  let inFlight = false;

  async function maybeRelaunch({ settings, cdpStatus }) {
    if (process.platform !== 'darwin' || !settings?.enabled || !settings?.cdpEnabled || !settings?.macAutoRelaunch) {
      return { attempted: false, reason: 'disabled' };
    }
    // Only skip when CDP is actually reachable (or targets are attached); a stale DevToolsActivePort file must not block recovery.
    const hasLiveCdp = Boolean(cdpStatus?.portReachable ?? (cdpStatus?.activePort > 0));
    if (inFlight || hasLiveCdp || cdpStatus?.attachedTargets > 0) {
      return { attempted: false, reason: 'cdp-present-or-busy' };
    }
    const nowCheck = Date.now();
    const running = (liveState?.snapshot?.()?.activeThreads || []).some(t =>
      (t.status === 'running' || t.status === 'compacting') && (!t.updatedAt || nowCheck - t.updatedAt < 15 * 60 * 1000)
    );
    if (running) {
      return { attempted: false, reason: 'active-turn-running' };
    }

    // Set inFlight synchronously BEFORE the first await to eliminate TOCTOU races
    inFlight = true;
    try {
      const pid = await findPid();
      if (!pid) {
        return { attempted: false, reason: 'app-not-running' };
      }
      if (await checkPidCdp(pid)) {
        return { attempted: false, reason: 'already-launched-with-cdp' };
      }

      const rawPrev = readJsonSafe(statePath, {});
      const prev = (rawPrev && typeof rawPrev === 'object' && !Array.isArray(rawPrev)) ? rawPrev : {};
      const now = Date.now();
      if (prev.lastPid === pid) {
        return { attempted: false, reason: 'already-attempted-pid' };
      }
      if (prev.lastAttemptAt && now - prev.lastAttemptAt < RELAUNCH_COOLDOWN_MS) {
        return { attempted: false, reason: 'cooldown' };
      }

      atomicWriteJson(statePath, { lastPid: pid, lastAttemptAt: now }, { mode: 0o600 });
      const res = await relaunch({ settings });
      if (!res?.ok) {
        // Short backoff instead of permanent per-PID lockout on transient quit failures
        atomicWriteJson(statePath, { lastPid: 0, lastAttemptAt: now - RELAUNCH_COOLDOWN_MS + 60_000 }, { mode: 0o600 });
      }
      return { attempted: true, ...res };
    } finally {
      inFlight = false;
    }
  }

  return { maybeRelaunch };
}
