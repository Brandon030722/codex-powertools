import { createHash } from 'node:crypto';
import { execFile, spawn } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { promisify } from 'node:util';
import { atomicWriteJson, readJsonSafe } from './atomic-fs.mjs';

const execFileAsync = promisify(execFile);

export function normalizeUpdateChannel(channel) {
  return channel === 'beta' ? 'beta' : 'stable';
}

function parseSemver(value) {
  if (typeof value !== 'string') return null;
  const m = /^v?(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-([0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*))?(?:\+[0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*)?$/.exec(value.trim());
  if (!m) return null;
  if (m[4]?.split('.').some(id => /^0\d+$/.test(id))) return null;
  return {
    major: Number(m[1]),
    minor: Number(m[2]),
    patch: Number(m[3]),
    prerelease: m[4] ? m[4].split('.') : []
  };
}

export function compareVersions(a, b) {
  const x = parseSemver(a);
  const y = parseSemver(b);
  if (!x || !y) return null;
  for (const k of ['major', 'minor', 'patch']) {
    if (x[k] !== y[k]) return x[k] > y[k] ? 1 : -1;
  }
  if (!x.prerelease.length && !y.prerelease.length) return 0;
  if (!x.prerelease.length) return 1;
  if (!y.prerelease.length) return -1;
  const len = Math.max(x.prerelease.length, y.prerelease.length);
  for (let i = 0; i < len; i++) {
    const l = x.prerelease[i];
    const r = y.prerelease[i];
    if (l === undefined) return -1;
    if (r === undefined) return 1;
    if (l === r) continue;
    const ln = /^\d+$/.test(l);
    const rn = /^\d+$/.test(r);
    if (ln && rn) return Number(l) > Number(r) ? 1 : -1;
    if (ln !== rn) return ln ? -1 : 1;
    return l > r ? 1 : -1;
  }
  return 0;
}

const MAX_UPDATE_BYTES = 25 * 1024 * 1024;
const SHA256_RE = /^[a-f0-9]{64}$/i;

function isSafeHttpsUpdateUrl(raw) {
  if (typeof raw !== 'string' || !raw.trim()) return false;
  try {
    const u = new URL(raw.trim());
    if (u.protocol !== 'https:') return false;
    const host = u.hostname.toLowerCase().replace(/^\[|\]$/g, '');
    if (host === 'localhost' || host === '::1' || host.endsWith('.local')) return false;
    if (/^(?:127\.|10\.|0\.|169\.254\.|192\.168\.|172\.(?:1[6-9]|2\d|3[01])\.)/.test(host)) return false;
    return true;
  } catch {
    return false;
  }
}

async function readBoundedResponseBuffer(res, maxBytes = MAX_UPDATE_BYTES) {
  const cl = Number(res.headers?.get?.('content-length') || 0);
  if (cl > maxBytes) throw new Error('Update download exceeds maximum allowed size (25MB)');
  if (!res.body?.getReader) {
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.length > maxBytes) throw new Error('Update download exceeds maximum allowed size (25MB)');
    return buf;
  }
  const reader = res.body.getReader();
  const chunks = [];
  let total = 0;
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      const buf = Buffer.from(value);
      total += buf.length;
      if (total > maxBytes) {
        await reader.cancel().catch(() => {});
        throw new Error('Update download exceeds maximum allowed size (25MB)');
      }
      chunks.push(buf);
    }
  } finally {
    reader.releaseLock?.();
  }
  return Buffer.concat(chunks);
}

export function parseGithubRepo(url) {
  if (!url) return null;
  try {
    const u = new URL(url);
    if (u.hostname !== 'github.com') return null;
    const m = u.pathname.match(/^\/([\w.-]+)\/([\w.-]+?)(?:\.git)?\/?$/);
    if (!m) return null;
    if (m[1] === '.' || m[1] === '..' || m[2] === '.' || m[2] === '..') return null;
    return { owner: m[1], repo: m[2] };
  } catch {
    return null;
  }
}

export function selectCandidateRelease(releases, { currentVersion, channel = 'stable' } = {}) {
  const normChannel = normalizeUpdateChannel(channel);
  let best = null;
  for (const rel of Array.isArray(releases) ? releases : []) {
    const ver = String(rel.version || rel.tag_name || '').replace(/^v/i, '');
    if (!parseSemver(ver)) continue;
    const isPre = Boolean(rel.prerelease || ver.includes('-'));
    if (normChannel === 'stable' && isPre) continue;
    const cmp = compareVersions(ver, currentVersion);
    if (cmp == null || cmp <= 0) continue;
    if (!best || compareVersions(ver, best.version) > 0) {
      best = { ...rel, version: ver, prerelease: isPre };
    }
  }
  return best;
}

export function readProjectMeta(pluginRoot) {
  const p = join(pluginRoot, 'project.json');
  const meta = readJsonSafe(p, {});
  const pkg = readJsonSafe(join(pluginRoot, '.codex-plugin', 'plugin.json'), {});
  return {
    name: typeof meta?.name === 'string' && meta.name ? meta.name : 'Codex Powertools',
    version: (typeof pkg?.version === 'string' && pkg.version) || (typeof meta?.version === 'string' && meta.version) || '0.4.0',
    githubUrl: typeof meta?.githubUrl === 'string' ? meta.githubUrl.trim() : '',
    updateManifestUrl: typeof meta?.updateManifestUrl === 'string' ? meta.updateManifestUrl.trim() : '',
    repoRoot: typeof meta?.repoRoot === 'string' ? meta.repoRoot.trim() : ''
  };
}

export async function fetchSafeHttps(url, { fetchImpl = fetch, headers, timeoutMs = 8000, maxRedirects = 5 } = {}) {
  let cur = String(url || '').trim();
  if (!isSafeHttpsUpdateUrl(cur)) {
    throw new Error('URL must be a public HTTPS URL');
  }
  for (let hop = 0; hop <= maxRedirects; hop++) {
    const res = await fetchImpl(cur, {
      ...(headers ? { headers } : {}),
      redirect: 'manual',
      signal: AbortSignal.timeout(timeoutMs)
    });
    const status = Number(res?.status || 0);
    if (status >= 300 && status < 400) {
      const location = res.headers?.get?.('location');
      if (!location) throw new Error(`Redirect HTTP ${status} missing Location header`);
      if (hop >= maxRedirects) throw new Error('Too many redirects');
      const next = new URL(location, cur).toString();
      if (!isSafeHttpsUpdateUrl(next)) throw new Error('Redirect target must be a public HTTPS URL');
      cur = next;
      continue;
    }
    return res;
  }
  throw new Error('Too many redirects');
}

export function validateTarEntries(entries) {
  const list = (Array.isArray(entries) ? entries : [])
    .map(e => String(e || '').trim())
    .filter(Boolean);
  if (!list.length) return { ok: false, error: 'Archive is empty' };
  for (const entry of list) {
    if (entry.includes('\0')) return { ok: false, error: 'Archive contains null byte in path' };
    if (entry.startsWith('/') || entry.startsWith('\\') || /^[A-Za-z]:/.test(entry)) {
      return { ok: false, error: `Unsafe absolute path in archive: ${entry}` };
    }
    if (entry.includes('\\')) {
      return { ok: false, error: `Unsafe backslash path in archive: ${entry}` };
    }
    const parts = entry.split('/');
    if (parts.some(p => p === '..')) {
      return { ok: false, error: `Unsafe parent traversal in archive: ${entry}` };
    }
  }
  return { ok: true, entries: list };
}

async function extractSafeTarGz(archivePath, destDir) {
  const { stdout: listOut } = await execFileAsync('tar', ['-tzf', archivePath], {
    maxBuffer: 10 * 1024 * 1024,
    timeout: 20_000
  });
  const check = validateTarEntries(listOut.split(/\r?\n/));
  if (!check.ok) throw new Error(check.error);

  const { stdout: verbOut } = await execFileAsync('tar', ['-tvzf', archivePath], {
    maxBuffer: 10 * 1024 * 1024,
    timeout: 20_000
  });
  for (const line of verbOut.split(/\r?\n/)) {
    if (/^[lh]/.test(line.trim())) {
      throw new Error('Archive contains disallowed link entry');
    }
  }

  rmSync(destDir, { recursive: true, force: true });
  mkdirSync(destDir, { recursive: true, mode: 0o700 });
  await execFileAsync('tar', ['-xzf', archivePath, '-C', destDir, '--no-same-owner'], {
    timeout: 30_000
  });

  const direct = join(destDir, 'plugins', 'codex-powertools', 'scripts', 'install.mjs');
  if (existsSync(direct)) return destDir;

  const topDirs = readdirSync(destDir, { withFileTypes: true }).filter(d => d.isDirectory());
  if (topDirs.length === 1) {
    const nested = join(destDir, topDirs[0].name);
    if (existsSync(join(nested, 'plugins', 'codex-powertools', 'scripts', 'install.mjs'))) {
      return nested;
    }
  }
  throw new Error('Extracted archive missing plugins/codex-powertools/scripts/install.mjs');
}

function pruneOldReleases(releasesDir, keep = 2) {
  try {
    if (!existsSync(releasesDir)) return;
    const entries = readdirSync(releasesDir, { withFileTypes: true })
      .filter(d => d.isDirectory())
      .map(d => {
        const full = join(releasesDir, d.name);
        let mtimeMs = 0;
        try { mtimeMs = statSync(full).mtimeMs; } catch {}
        return { full, mtimeMs };
      })
      .sort((a, b) => b.mtimeMs - a.mtimeMs);
    for (const old of entries.slice(keep)) {
      rmSync(old.full, { recursive: true, force: true });
    }
  } catch {}
}

export function createUpdater({ paths, settingsStore, fetchImpl = fetch, spawnFn = spawn, onChange = null } = {}) {
  const statePath = join(paths.dataDir, 'update-state.json');
  let applyInFlight = false;

  function getUpdateStatus(currentVersion = '') {
    const st = readJsonSafe(statePath, { status: 'idle' });
    return {
      ...st,
      currentVersion: currentVersion || readProjectMeta(paths.pluginRoot).version,
      channel: normalizeUpdateChannel(settingsStore.get().updateChannel)
    };
  }

  function saveState(patch) {
    const next = { ...getUpdateStatus(), ...patch, updatedAt: Date.now() };
    atomicWriteJson(statePath, next, { mode: 0o600 });
    try { onChange?.(next); } catch {}
    return next;
  }

  async function checkForUpdates({ channel, manifestUrlOverride } = {}) {
    const settings = settingsStore.get();
    const meta = readProjectMeta(paths.pluginRoot);
    const currentVersion = meta.version;
    const activeChannel = normalizeUpdateChannel(channel || settings.updateChannel);
    const manifestUrl = manifestUrlOverride || settings.updateManifestUrl || meta.updateManifestUrl;

    // 1. Custom JSON manifest check
    if (manifestUrl) {
      if (!isSafeHttpsUpdateUrl(manifestUrl)) {
        return { ok: false, mode: 'manifest', currentVersion, channel: activeChannel, error: '更新清单地址必须为公网 HTTPS URL' };
      }
      try {
        const res = await fetchSafeHttps(manifestUrl, { fetchImpl, timeoutMs: 8000 });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const payload = await res.json();
        const list = Array.isArray(payload?.releases) ? payload.releases : [payload];
        const candidate = selectCandidateRelease(list, { currentVersion, channel: activeChannel });
        const result = {
          mode: 'manifest',
          ok: true,
          currentVersion,
          channel: activeChannel,
          updateAvailable: Boolean(candidate),
          latestVersion: candidate?.version || currentVersion,
          downloadUrl: candidate?.downloadUrl || '',
          sha256: candidate?.sha256 || '',
          notes: candidate?.notes || '',
          checkedAt: Date.now()
        };
        saveState({ lastCheck: result, status: 'checked', error: '' });
        return result;
      } catch (err) {
        return { ok: false, mode: 'manifest', currentVersion, channel: activeChannel, error: err?.message || String(err) };
      }
    }

    // 2. GitHub Releases API check if githubUrl configured
    const gh = parseGithubRepo(meta.githubUrl);
    if (gh) {
      try {
        const res = await fetchSafeHttps(`https://api.github.com/repos/${gh.owner}/${gh.repo}/releases?per_page=10`, {
          fetchImpl,
          headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'codex-powertools' },
          timeoutMs: 8000
        });
        if (!res.ok) throw new Error(`GitHub API HTTP ${res.status}`);
        const releases = await res.json();
        const mapped = (Array.isArray(releases) ? releases : []).map(r => {
          const assets = Array.isArray(r.assets) ? r.assets : [];
          const tgz = assets.find(a => /\.(tar\.gz|tgz|zip)$/i.test(a.name || ''));
          const shaAsset = assets.find(a => {
            const n = String(a.name || '');
            if (tgz && n === `${tgz.name}.sha256`) return true;
            return /\.sha256$/i.test(n) || /^checksums?(\.txt)?$/i.test(n);
          });
          const bodyShaMatch = String(r.body || '').match(/sha256\s*[:=]\s*([a-f0-9]{64})\b/i);
          return {
            version: String(r.tag_name || '').replace(/^v/i, ''),
            prerelease: Boolean(r.prerelease),
            downloadUrl: tgz?.browser_download_url || '',
            assetName: tgz?.name || '',
            sha256Url: shaAsset?.browser_download_url || '',
            sha256: bodyShaMatch ? bodyShaMatch[1].toLowerCase() : '',
            notes: r.body || '',
            htmlUrl: r.html_url || ''
          };
        });
        const candidate = selectCandidateRelease(mapped, { currentVersion, channel: activeChannel });
        let candidateSha = candidate?.sha256 || '';
        if (candidate && !candidateSha && candidate.sha256Url && isSafeHttpsUpdateUrl(candidate.sha256Url)) {
          try {
            const shaRes = await fetchSafeHttps(candidate.sha256Url, { fetchImpl, timeoutMs: 8000 });
            if (shaRes.ok) {
              const shaText = (await shaRes.text()).slice(0, 64 * 1024);
              const lines = shaText.split(/\r?\n/);
              const matchedLine = candidate.assetName
                ? lines.find(l => l.includes(candidate.assetName) && /[a-f0-9]{64}/i.test(l))
                : null;
              const match = (matchedLine || shaText).match(/\b([a-f0-9]{64})\b/i);
              if (match) candidateSha = match[1].toLowerCase();
            }
          } catch {}
        }
        const result = {
          mode: 'github',
          ok: true,
          currentVersion,
          channel: activeChannel,
          updateAvailable: Boolean(candidate),
          latestVersion: candidate?.version || currentVersion,
          downloadUrl: candidate?.downloadUrl || '',
          sha256: candidateSha,
          htmlUrl: candidate?.htmlUrl || meta.githubUrl,
          notes: candidate?.notes || '',
          checkedAt: Date.now()
        };
        saveState({ lastCheck: result, status: 'checked', error: '' });
        return result;
      } catch (err) {
        return { ok: false, mode: 'github', currentVersion, channel: activeChannel, error: err?.message || String(err) };
      }
    }

    // 3. Local repo / workspace sync check
    const repoRoot = meta.repoRoot && existsSync(meta.repoRoot) ? meta.repoRoot : resolve(paths.pluginRoot, '..', '..');
    const localPkg = readJsonSafe(join(repoRoot, 'plugins', 'codex-powertools', '.codex-plugin', 'plugin.json'), null);
    const localVer = localPkg?.version || currentVersion;
    const cmp = compareVersions(localVer, currentVersion);
    let gitInfo = null;
    if (existsSync(join(repoRoot, '.git'))) {
      try {
        const { stdout } = await execFileAsync('git', ['rev-parse', '--short', 'HEAD'], { cwd: repoRoot, timeout: 1500 });
        gitInfo = { commit: stdout.trim(), repoRoot };
      } catch {}
    }

    const result = {
      mode: 'local',
      ok: true,
      currentVersion,
      channel: activeChannel,
      updateAvailable: Boolean(cmp && cmp > 0),
      latestVersion: cmp && cmp > 0 ? localVer : currentVersion,
      repoRoot,
      gitInfo,
      checkedAt: Date.now(),
      note: '本地插件模式：修改或拉取源码后可一键同步到 Codex 插件缓存并重载。'
    };
    saveState({ lastCheck: result, status: 'checked', error: '' });
    return result;
  }

  async function applyUpdate({ downloadUrl = '', expectedSha256 = '', autoRelaunch = false } = {}) {
    if (applyInFlight) {
      return { status: 'busy', error: '更新任务正在进行中，请稍候' };
    }
    applyInFlight = true;
    try {
      const meta = readProjectMeta(paths.pluginRoot);
      const lastCheck = getUpdateStatus(meta.version).lastCheck;
      let targetUrl = String(downloadUrl || '').trim();
      let targetSha = String(expectedSha256 || '').trim().toLowerCase();
      if (!targetUrl && lastCheck?.updateAvailable && lastCheck.downloadUrl) {
        targetUrl = String(lastCheck.downloadUrl).trim();
        if (!targetSha && lastCheck.sha256) {
          targetSha = String(lastCheck.sha256).trim().toLowerCase();
        }
      }

      let installRoot = meta.repoRoot && existsSync(meta.repoRoot) ? meta.repoRoot : resolve(paths.pluginRoot, '..', '..');
      let isRemoteRelease = false;

      // Remote download requires HTTPS public URL, size limit, mandatory 64-hex SHA-256 checksum, and safe tar extraction
      if (targetUrl) {
        if (!isSafeHttpsUpdateUrl(targetUrl)) {
          return saveState({ status: 'failed', error: '更新包下载地址必须为公网 HTTPS URL' });
        }
        if (!SHA256_RE.test(targetSha)) {
          return saveState({ status: 'failed', error: '远程更新包必须提供有效的 64 位 SHA-256 校验值' });
        }
        saveState({ status: 'downloading', error: '' });
        const stageDir = join(paths.dataDir, 'update-stage');
        rmSync(stageDir, { recursive: true, force: true });
        mkdirSync(stageDir, { recursive: true, mode: 0o700 });
        try {
          const res = await fetchSafeHttps(targetUrl, {
            fetchImpl,
            headers: { 'User-Agent': 'codex-powertools' },
            timeoutMs: 30_000
          });
          if (!res.ok) throw new Error(`Download failed: HTTP ${res.status}`);
          const buf = await readBoundedResponseBuffer(res, MAX_UPDATE_BYTES);
          saveState({ status: 'verifying' });
          const actual = createHash('sha256').update(buf).digest('hex').toLowerCase();
          if (actual !== targetSha) {
            throw new Error(`SHA-256 mismatch (expected ${targetSha.slice(0, 12)}, got ${actual.slice(0, 12)})`);
          }
          const archivePath = join(stageDir, 'bundle.tar.gz');
          writeFileSync(archivePath, buf);

          const releasesDir = join(paths.dataDir, 'releases');
          mkdirSync(releasesDir, { recursive: true, mode: 0o700 });
          const rawVer = String(lastCheck?.latestVersion || 'remote').replace(/[^0-9A-Za-z._-]/g, '_');
          const safeVer = `${rawVer && rawVer !== '.' && rawVer !== '..' ? rawVer : 'remote'}-${Date.now()}`;
          const extractDir = join(releasesDir, safeVer);
          installRoot = await extractSafeTarGz(archivePath, extractDir);
          isRemoteRelease = true;
          rmSync(stageDir, { recursive: true, force: true });
          pruneOldReleases(releasesDir, 2);
          saveState({ status: 'staged', archivePath: '', extractDir });
        } catch (err) {
          rmSync(stageDir, { recursive: true, force: true });
          return saveState({ status: 'rolled-back', error: err?.message || String(err) });
        }
      }

      // Run installer from extracted release (or local repo)
      const installer = join(installRoot, 'plugins', 'codex-powertools', 'scripts', 'install.mjs');
      if (!existsSync(installer)) {
        return saveState({ status: 'failed', error: `Installer not found: ${installer}` });
      }
      try {
        const nextStatus = autoRelaunch ? 'relaunching' : 'installing';
        saveState({ status: nextStatus, error: '' });
        const installerArgs = [
          installer,
          '--refresh-hooks-if-installed',
          ...(isRemoteRelease ? ['--replace-marketplace'] : []),
          ...(autoRelaunch ? ['--relaunch-codex'] : [])
        ];
        const child = spawnFn(process.execPath, installerArgs, {
          detached: true,
          stdio: 'ignore',
          windowsHide: true
        });
        child?.unref?.();
        return saveState({ status: autoRelaunch ? 'relaunching' : 'completed', error: '' });
      } catch (err) {
        return saveState({ status: 'rolled-back', error: err?.message || String(err) });
      }
    } finally {
      applyInFlight = false;
    }
  }

  return {
    getUpdateStatus,
    checkForUpdates,
    applyUpdate
  };
}
