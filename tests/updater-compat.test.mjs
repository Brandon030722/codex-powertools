import test from 'node:test';
import assert from 'node:assert/strict';
import { clearClientVersionCache, createCompatGuard, detectClientVersions } from '../plugins/codex-powertools/lib/compat-guard.mjs';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { compareVersions, createUpdater, normalizeUpdateChannel, selectCandidateRelease } from '../plugins/codex-powertools/lib/updater.mjs';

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
