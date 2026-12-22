import test from 'node:test';
import assert from 'node:assert/strict';
import { clearClientVersionCache, createCompatGuard, detectClientVersions } from '../plugins/codex-powertools/lib/compat-guard.mjs';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  compareVersions,
  createUpdater,
  fetchSafeHttps,
  normalizeUpdateChannel,
  selectCandidateRelease,
  validateTarEntries
} from '../plugins/codex-powertools/lib/updater.mjs';

test('updater semver comparison and channel selection work cleanly', () => {
  assert.equal(compareVersions('0.2.0', '0.1.0'), 1);
  assert.equal(compareVersions('0.2.0-beta.1', '0.2.0'), -1);
  assert.equal(compareVersions('0.2.0-beta.2', '0.2.0-beta.1'), 1);
  assert.equal(normalizeUpdateChannel('beta'), 'beta');
  assert.equal(normalizeUpdateChannel('other'), 'stable');

  const releases = [
    { tag_name: 'v0.3.0-beta.1', prerelease: true },
    { tag_name: 'v0.2.1', prerelease: false }
  ];
  const stablePick = selectCandidateRelease(releases, { currentVersion: '0.2.0', channel: 'stable' });
  assert.equal(stablePick.version, '0.2.1');
  const betaPick = selectCandidateRelease(releases, { currentVersion: '0.2.0', channel: 'beta' });
  assert.equal(betaPick.version, '0.3.0-beta.1');
  // Switching beta -> stable never force-downgrades
  const backToStable = selectCandidateRelease(releases, { currentVersion: '0.3.0-beta.1', channel: 'stable' });
  assert.equal(backToStable, null);
});

test('compatGuard opens circuit after threshold failures and resets on version change', () => {
  const guard = createCompatGuard({ threshold: 3 });
  assert.equal(guard.isCircuitOpen(), false);
  guard.recordFailure('t1', 'err1', { clientVersion: '26.1', scriptHash: 'aaa' });
  guard.recordFailure('t1', 'err2', { clientVersion: '26.1', scriptHash: 'aaa' });
  assert.equal(guard.isCircuitOpen(), false);
  guard.recordFailure('t1', 'err3', { clientVersion: '26.1', scriptHash: 'aaa' });
  assert.equal(guard.isCircuitOpen(), true);

  // Client upgrade resets circuit automatically
  guard.syncContext({ clientVersion: '26.2', scriptHash: 'aaa' });
  assert.equal(guard.isCircuitOpen(), false);
});

test('detectClientVersions caches results across repeated calls', () => {
  clearClientVersionCache();
  const a = detectClientVersions({ appPath: '/nonexistent-app-path', codexBinary: '' });
  const b = detectClientVersions({ appPath: '/nonexistent-app-path', codexBinary: '' });
  assert.strictEqual(a, b);
  const c = detectClientVersions({ appPath: '/nonexistent-app-path', codexBinary: '', force: true });
  assert.notStrictEqual(a, c);
});

test('updater extracts SHA-256 from GitHub Release .sha256 asset', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'pt-upd-'));
  try {
    writeFileSync(join(dir, 'project.json'), JSON.stringify({
      version: '0.4.0',
      githubUrl: 'https://github.com/Brandon030722/codex-powertools'
    }), 'utf8');
    const expectedHash = 'a'.repeat(64);
    const updater = createUpdater({
      paths: { dataDir: dir, pluginRoot: dir },
      settingsStore: { get: () => ({ updateChannel: 'stable', updateManifestUrl: '' }) },
      fetchImpl: async url => {
        if (String(url).includes('api.github.com/repos/')) {
          return {
            ok: true,
            json: async () => ([{
              tag_name: 'v0.5.0',
              prerelease: false,
              body: 'Release notes',
              html_url: 'https://github.com/Brandon030722/codex-powertools/releases/tag/v0.5.0',
              assets: [
                { name: 'codex-powertools-v0.5.0.tar.gz', browser_download_url: 'https://github.com/Brandon030722/codex-powertools/releases/download/v0.5.0/codex-powertools-v0.5.0.tar.gz' },
                { name: 'codex-powertools-v0.5.0.tar.gz.sha256', browser_download_url: 'https://github.com/Brandon030722/codex-powertools/releases/download/v0.5.0/codex-powertools-v0.5.0.tar.gz.sha256' }
              ]
            }])
          };
        }
        return {
          ok: true,
          text: async () => `${expectedHash}  codex-powertools-v0.5.0.tar.gz\n`
        };
      }
    });
    const res = await updater.checkForUpdates();
    assert.equal(res.ok, true);
    assert.equal(res.mode, 'github');
    assert.equal(res.updateAvailable, true);
    assert.equal(res.latestVersion, '0.5.0');
    assert.equal(res.sha256, expectedHash);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('fetchSafeHttps follows safe HTTPS redirects and blocks unsafe targets', async () => {
  const seen = [];
  const res = await fetchSafeHttps('https://github.com/org/repo/releases/download/v1.0.0/pkg.tar.gz', {
    fetchImpl: async url => {
      seen.push(String(url));
      if (seen.length === 1) {
        return {
          status: 302,
          ok: false,
          headers: new Map([['location', 'https://objects.githubusercontent.com/pkg.tar.gz']])
        };
      }
      return { status: 200, ok: true, text: async () => 'ok' };
    }
  });
  assert.equal(res.ok, true);
  assert.equal(seen.length, 2);

  await assert.rejects(
    () => fetchSafeHttps('https://github.com/org/repo/pkg.tar.gz', {
      fetchImpl: async () => ({
        status: 302,
        ok: false,
        headers: new Map([['location', 'http://127.0.0.1:8080/evil.tar.gz']])
      })
    }),
    /public HTTPS URL/i
  );

  await assert.rejects(
    () => fetchSafeHttps('https://example.com/loop', {
      maxRedirects: 2,
      fetchImpl: async () => ({
        status: 302,
        ok: false,
        headers: new Map([['location', 'https://example.com/loop']])
      })
    }),
    /Too many redirects/i
  );
});

test('validateTarEntries rejects traversal, absolute, backslash, and empty archives', () => {
  assert.equal(validateTarEntries([]).ok, false);
  assert.equal(validateTarEntries(['codex-powertools/plugins/codex-powertools/scripts/install.mjs']).ok, true);
  assert.equal(validateTarEntries(['/etc/passwd']).ok, false);
  assert.equal(validateTarEntries(['foo/../../bar']).ok, false);
  assert.equal(validateTarEntries(['foo\\bar']).ok, false);
  assert.equal(validateTarEntries(['C:\\windows\\system32']).ok, false);
  assert.equal(validateTarEntries(['foo/\0bar']).ok, false);
});

test('updater applyUpdate verifies SHA-256, extracts tarball across redirect, spawns installer with relaunch flags, and emits onChange', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'pt-apply-'));
  const srcRoot = join(dir, 'src-archive');
  const pkgRoot = join(srcRoot, 'codex-powertools-v0.5.0', 'plugins', 'codex-powertools', 'scripts');
  const dataDir = join(dir, 'data');
  const pluginDir = join(dir, 'plugin');
  mkdirSync(pkgRoot, { recursive: true });
  mkdirSync(dataDir, { recursive: true });
  mkdirSync(pluginDir, { recursive: true });

  try {
    writeFileSync(join(pluginDir, 'project.json'), JSON.stringify({
      version: '0.4.2',
      githubUrl: 'https://github.com/Brandon030722/codex-powertools'
    }), 'utf8');
    writeFileSync(join(pkgRoot, 'install.mjs'), '// test installer v0.5.0\n', 'utf8');

    const tarPath = join(dir, 'bundle.tar.gz');
    execFileSync('tar', ['-czf', tarPath, '-C', srcRoot, 'codex-powertools-v0.5.0']);
    const tarBuf = readFileSync(tarPath);
    const sha256 = createHash('sha256').update(tarBuf).digest('hex');

    const events = [];
    const spawnCalls = [];
    const updater = createUpdater({
      paths: { dataDir, pluginRoot: pluginDir },
      settingsStore: { get: () => ({ updateChannel: 'stable', updateManifestUrl: '' }) },
      onChange: st => events.push(st.status),
      spawnFn: (bin, args, opts) => {
        spawnCalls.push({ bin, args, opts });
        return { unref() {} };
      },
      fetchImpl: async url => {
        const u = String(url);
        if (u.includes('api.github.com')) {
          return {
            status: 200,
            ok: true,
            json: async () => ([{
              tag_name: 'v0.5.0',
              prerelease: false,
              body: `sha256: ${sha256}`,
              assets: [{
                name: 'codex-powertools-v0.5.0.tar.gz',
                browser_download_url: 'https://github.com/Brandon030722/codex-powertools/releases/download/v0.5.0/codex-powertools-v0.5.0.tar.gz'
              }]
            }])
          };
        }
        if (u.startsWith('https://github.com/')) {
          return {
            status: 302,
            ok: false,
            headers: new Map([['location', 'https://objects.githubusercontent.com/codex-powertools-v0.5.0.tar.gz']])
          };
        }
        return {
          status: 200,
          ok: true,
          headers: new Map([['content-length', String(tarBuf.length)]]),
          arrayBuffer: async () => tarBuf.buffer.slice(tarBuf.byteOffset, tarBuf.byteOffset + tarBuf.byteLength)
        };
      }
    });

    const check = await updater.checkForUpdates();
    assert.equal(check.updateAvailable, true);
    assert.equal(check.sha256, sha256);

    const res = await updater.applyUpdate({ autoRelaunch: true });
    assert.equal(res.status, 'relaunching');
    assert.equal(spawnCalls.length, 1);
    const call = spawnCalls[0];
    assert.ok(existsSync(call.args[0]), 'extracted installer should exist on disk');
    assert.ok(call.args[0].startsWith(join(dataDir, 'releases')), 'installer must come from extracted release dir');
    assert.ok(call.args.includes('--refresh-hooks-if-installed'));
    assert.ok(call.args.includes('--replace-marketplace'));
    assert.ok(call.args.includes('--relaunch-codex'));
    assert.equal(call.opts.detached, true);
    assert.ok(events.includes('downloading'));
    assert.ok(events.includes('verifying'));
    assert.ok(events.includes('staged'));
    assert.ok(events.includes('relaunching'));

    // Mismatched SHA-256 must roll back without spawning installer
    const badRes = await updater.applyUpdate({
      downloadUrl: 'https://github.com/Brandon030722/codex-powertools/releases/download/v0.5.0/codex-powertools-v0.5.0.tar.gz',
      expectedSha256: 'b'.repeat(64),
      autoRelaunch: true
    });
    assert.equal(badRes.status, 'rolled-back');
    assert.match(badRes.error, /SHA-256 mismatch/);
    assert.equal(spawnCalls.length, 1);

    // Untrusted download origin must be rejected outright
    const untrustedRes = await updater.applyUpdate({
      downloadUrl: 'https://evil.example/payload.tar.gz',
      expectedSha256: 'a'.repeat(64),
      autoRelaunch: true
    });
    assert.equal(untrustedRes.status, 'failed');
    assert.equal(spawnCalls.length, 1);

    // Stale updateAvailable clears automatically once currentVersion >= latestVersion
    const statusAfterUpgrade = updater.getUpdateStatus('0.5.0');
    assert.equal(statusAfterUpgrade.lastCheck.updateAvailable, false);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
