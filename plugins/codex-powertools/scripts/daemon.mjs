import { closeSync, existsSync, linkSync, mkdirSync, openSync, readFileSync, realpathSync, unlinkSync, writeSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { createAnalyticsCache } from '../lib/analytics.mjs';
import { readJsonSafe } from '../lib/atomic-fs.mjs';
import { createCdpHost } from '../lib/cdp-host.mjs';
import { createCompatGuard } from '../lib/compat-guard.mjs';
import { createLiveStateStore } from '../lib/live-state.mjs';
import { createColdStartRelaunchCoordinator } from '../lib/mac-lifecycle.mjs';
import { createThemeStore } from '../lib/native-themes.mjs';
import { createNotifier } from '../lib/notifier.mjs';
import { getCodexPaths } from '../lib/paths.mjs';
import { createExchangeRateStore } from '../lib/pricing.mjs';
import { createProfiler } from '../lib/profiler.mjs';
import { createPromptStore } from '../lib/prompts.mjs';
import { createQuotaTracker } from '../lib/quota.mjs';
import { createRolloutScanner } from '../lib/rollout-parser.mjs';
import { startPowertoolsServer } from '../lib/server.mjs';
import { createSettingsStore } from '../lib/settings.mjs';
import { createSharpnessProbe } from '../lib/sharpness-probe.mjs';
import { createWebdavSync } from '../lib/sync-manager.mjs';
import { createTranslator } from '../lib/translator.mjs';
import { createUpdater } from '../lib/updater.mjs';

export function isPidAlive(pid) {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

function acquireDaemonLock(dataDir) {
  mkdirSync(dataDir, { recursive: true, mode: 0o700 });
  const lockPath = join(dataDir, 'daemon.lock');
  for (let attempt = 0; attempt < 3; attempt++) {
    const tmpLock = join(dataDir, `daemon.lock.${process.pid}.${attempt}.tmp`);
    try {
      const fd = openSync(tmpLock, 'wx', 0o600);
      writeSync(fd, String(process.pid));
      closeSync(fd);
      linkSync(tmpLock, lockPath);
      try { unlinkSync(tmpLock); } catch {}
      return lockPath;
    } catch (err) {
      try { if (existsSync(tmpLock)) unlinkSync(tmpLock); } catch {}
      if (err?.code !== 'EEXIST') return null;
      try {
        const holder = Number(readFileSync(lockPath, 'utf8').trim());
        if (isPidAlive(holder) && holder !== process.pid) return null;
      } catch {}
      try { unlinkSync(lockPath); } catch {}
    }
  }
  return null;
}

function releaseDaemonLock(lockPath) {
  if (!lockPath) return;
  try {
    const holder = Number(readFileSync(lockPath, 'utf8').trim());
    if (holder === process.pid) unlinkSync(lockPath);
  } catch {}
}

export async function runDaemon() {
  const paths = getCodexPaths();
  const existing = readJsonSafe(paths.runtimeFile, null);
  if (existing?.pid && existing.pid !== process.pid && isPidAlive(existing.pid) && existing.origin) {
    try {
      const res = await fetch(`${existing.origin}/api/status`, { signal: AbortSignal.timeout(1500) });
      if (res.ok) {
        const body = await res.json().catch(() => null);
        if (body?.ok && body?.pid === existing.pid) {
          console.log(JSON.stringify({ alreadyRunning: true, origin: existing.origin, pid: existing.pid }));
          return;
        }
      }
    } catch {}
  }

  const lockPath = acquireDaemonLock(paths.dataDir);
  if (lockPath === null) {
    console.log(JSON.stringify({ alreadyRunning: true, locked: true }));
    return;
  }

  const pkg = JSON.parse(readFileSync(join(paths.pluginRoot, '.codex-plugin', 'plugin.json'), 'utf8'));
  const settingsStore = createSettingsStore(paths.settingsFile);
  const scanner = createRolloutScanner(paths);
  const fxStore = createExchangeRateStore(paths.fxCacheFile);
  const profiler = createProfiler();
  const quotaTracker = createQuotaTracker({ paths, scanner, profiler });
  const themeStore = createThemeStore(paths.dataDir);
  const compatGuard = createCompatGuard({ threshold: 3 });
  let cdpHost = null;
  const updater = createUpdater({
    paths,
    settingsStore,
    onChange() {
      cdpHost?.notifyUpdateStatusChanged?.();
    }
  });
  const translator = createTranslator({ dataDir: paths.dataDir, settingsStore });
  const webdavSync = createWebdavSync({ dataDir: paths.dataDir, settingsStore, themeStore });
  const promptStore = createPromptStore(paths.promptsFile);
  const notifier = createNotifier({ settingsStore });
  const analyticsCache = createAnalyticsCache({ ttlMs: 3000 });

  const sharpnessProbe = createSharpnessProbe({
    paths,
    onChange() {
      cdpHost?.notifySharpnessUpdated?.();
    }
  });
  const liveState = createLiveStateStore({
    onUpdate(snap) {
      cdpHost?.pushLiveUpdate?.(snap);
    }
  });
  const coldStartCoordinator = createColdStartRelaunchCoordinator({ dataDir: paths.dataDir, liveState });

  let serverOrigin = '';
  cdpHost = createCdpHost({
    paths,
    settingsStore,
    quotaTracker,
    fxStore,
    liveState,
    scanner,
    themeStore,
    compatGuard,
    updater,
    translator,
    webdavSync,
    coldStartCoordinator,
    profiler,
    promptStore,
    notifier,
    analyticsCache,
    sharpnessProbe,
    getServerOrigin: () => serverOrigin,
    version: pkg.version
  });

  const srv = await startPowertoolsServer({
    paths,
    settingsStore,
    scanner,
    quotaTracker,
    fxStore,
    liveState,
    cdpHost,
    themeStore,
    compatGuard,
    updater,
    translator,
    webdavSync,
    profiler,
    promptStore,
    notifier,
    analyticsCache,
    sharpnessProbe,
    version: pkg.version
  });
  serverOrigin = srv.origin;
  cdpHost.start();

  // Warm quota + FX + update check quietly
  void quotaTracker.readQuota({ force: false }).catch(() => {});
  const cur = settingsStore.get().currency;
  if (cur && cur !== 'USD') void fxStore.refresh().catch(() => {});

  const updateCheckTimer = setTimeout(() => {
    if (settingsStore.get().autoCheckUpdates) {
      void updater.checkForUpdates().catch(() => {});
    }
  }, 8_000);
  updateCheckTimer.unref?.();

  const periodicUpdateTimer = setInterval(() => {
    if (settingsStore.get().autoCheckUpdates) {
      void updater.checkForUpdates().catch(() => {});
    }
  }, 2 * 60 * 60 * 1000);
  periodicUpdateTimer.unref?.();

  let shuttingDown = false;
  const shutdown = async () => {
    if (shuttingDown) return;
    shuttingDown = true;
    clearTimeout(updateCheckTimer);
    clearInterval(periodicUpdateTimer);
    try {
      sharpnessProbe?.dispose?.();
      profiler.dispose();
      await cdpHost.dispose?.();
      await srv.close();
    } catch {} finally {
      try {
        const curRt = readJsonSafe(paths.runtimeFile, null);
        if (curRt?.pid === process.pid) unlinkSync(paths.runtimeFile);
      } catch {}
      releaseDaemonLock(lockPath);
      process.exit(0);
    }
  };
  process.once('SIGINT', shutdown);
  process.once('SIGTERM', shutdown);

  console.log(JSON.stringify({ started: true, origin: srv.origin, pid: process.pid }));
}

function isMainEntry(metaUrl, argv1) {
  if (!argv1) return false;
  try {
    return pathToFileURL(realpathSync(resolve(argv1))).href === metaUrl;
  } catch {
    return pathToFileURL(resolve(argv1)).href === metaUrl;
  }
}

if (isMainEntry(import.meta.url, process.argv[1])) {
  await runDaemon();
}
