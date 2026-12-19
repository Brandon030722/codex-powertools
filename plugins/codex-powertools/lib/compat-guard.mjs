import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const VERSION_CACHE_TTL_MS = 60_000;
const clientVersionCache = new Map();

export function clearClientVersionCache() {
  clientVersionCache.clear();
}

export function detectClientVersions({
  appPath = '/Applications/ChatGPT.app',
  codexBinary = '',
  force = false
} = {}) {
  const safeAppPath = typeof appPath === 'string' ? appPath : '/Applications/ChatGPT.app';
  const safeBin = typeof codexBinary === 'string' ? codexBinary : '';
  const cacheKey = `${safeAppPath}|${safeBin}`;
  const cached = !force ? clientVersionCache.get(cacheKey) : null;
  if (cached && Date.now() - cached.ts <= VERSION_CACHE_TTL_MS) {
    return cached.value;
  }

  let desktopVersion = '';
  let desktopBuild = '';
  const plistPath = join(safeAppPath, 'Contents', 'Info.plist');
  if (existsSync(plistPath)) {
    try {
      const jsonText = execFileSync('/usr/bin/plutil', ['-convert', 'json', '-o', '-', plistPath], {
        encoding: 'utf8',
        timeout: 1500
      });
      const parsed = JSON.parse(jsonText);
      desktopVersion = String(parsed.CFBundleShortVersionString || '').trim();
      desktopBuild = String(parsed.CFBundleVersion || '').trim();
    } catch {
      try {
        const xml = readFileSync(plistPath, 'utf8');
        desktopVersion = xml.match(/<key>CFBundleShortVersionString<\/key>\s*<string>([^<]+)<\/string>/)?.[1]?.trim() || '';
        desktopBuild = xml.match(/<key>CFBundleVersion<\/key>\s*<string>([^<]+)<\/string>/)?.[1]?.trim() || '';
      } catch {}
    }
  }

  let cliVersion = '';
  if (safeBin && existsSync(safeBin)) {
    try {
      const out = execFileSync(safeBin, ['--version'], { encoding: 'utf8', timeout: 1500 }).trim();
      cliVersion = out.match(/\b\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?\b/)?.[0] || out.slice(0, 64);
    } catch {}
  }

  const value = {
    desktopVersion,
    desktopBuild,
    cliVersion
  };
  clientVersionCache.set(cacheKey, { ts: Date.now(), value });
  if (clientVersionCache.size > 16) {
    const oldest = clientVersionCache.keys().next().value;
    if (oldest) clientVersionCache.delete(oldest);
  }
  return value;
}

const TRANSIENT_ERROR_RE = /\b(?:CDP disconnected|CDP closed|timeout|Execution context was destroyed|Target closed|Cannot find context)\b/i;
const FAILURE_DECAY_MS = 15 * 60 * 1000;

export function createCompatGuard({ threshold = 3 } = {}) {
  const failuresByTarget = new Map();
  let lastClientVersion = '';
  let lastScriptHash = '';
  let circuitOpen = false;
  let compatibilityError = '';

  function reset() {
    failuresByTarget.clear();
    circuitOpen = false;
    compatibilityError = '';
  }

  function clearTarget(targetId) {
    failuresByTarget.delete(targetId);
    if (failuresByTarget.size === 0) {
      circuitOpen = false;
      compatibilityError = '';
    }
  }

  function syncContext({ clientVersion = '', scriptHash = '' } = {}) {
    if ((clientVersion && lastClientVersion && clientVersion !== lastClientVersion) ||
        (scriptHash && lastScriptHash && scriptHash !== lastScriptHash)) {
      reset();
    }
    if (clientVersion) lastClientVersion = clientVersion;
    if (scriptHash) lastScriptHash = scriptHash;
  }

  function recordSuccess(targetId) {
    clearTarget(targetId);
  }

  function recordFailure(targetId, reason = 'Inject or runtime error', { clientVersion = '', scriptHash = '' } = {}) {
    syncContext({ clientVersion, scriptHash });
    const msg = String(reason || 'Compatibility circuit open');
    if (TRANSIENT_ERROR_RE.test(msg)) {
      return { count: failuresByTarget.get(targetId)?.count || 0, circuitOpen, ignoredTransient: true };
    }
    const now = Date.now();
    const prev = failuresByTarget.get(targetId);
    const count = (prev && now - prev.lastAt <= FAILURE_DECAY_MS ? prev.count : 0) + 1;
    failuresByTarget.set(targetId, { count, lastAt: now });
    if (count >= threshold) {
      circuitOpen = true;
      compatibilityError = msg;
    }
    return { count, circuitOpen };
  }

  return {
    syncContext,
    recordSuccess,
    recordFailure,
    clearTarget,
    reset,
    isCircuitOpen() {
      return circuitOpen;
    },
    getState() {
      return {
        circuitOpen,
        compatibilityError,
        clientVersion: lastClientVersion,
        scriptHash: lastScriptHash,
        failingTargets: failuresByTarget.size
      };
    }
  };
}
