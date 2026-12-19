import { existsSync, mkdirSync, readdirSync, realpathSync, statSync } from 'node:fs';
import { homedir, hostname } from 'node:os';
import { isAbsolute, join, resolve } from 'node:path';
import { atomicWriteJson, readJsonSafe } from './atomic-fs.mjs';
import { exportPortableSettings, importPortableSettings } from './settings.mjs';

export function sanitizeDeviceName(raw) {
  return String(raw || hostname())
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 32) || 'device';
}

function isUnsafeSyncDir(dir) {
  const abs = resolve(dir);
  let real = abs;
  try { real = realpathSync(abs); } catch {}
  const home = resolve(homedir());
  let realHome = home;
  try { realHome = realpathSync(home); } catch {}
  const codexDir = join(home, '.codex');
  let realCodex = codexDir;
  try { realCodex = realpathSync(codexDir); } catch {}
  const blocked = new Set(['/', '/etc', '/usr', '/var', '/bin', '/sbin', '/System', '/Library', '/Applications', home, realHome, codexDir, realCodex]);
  return blocked.has(abs) || blocked.has(real) || real.startsWith(realCodex + '/');
}

export function syncUsageDirectory({ syncDir, deviceName, analyticsSnapshot }) {
  const dir = String(syncDir || '').trim();
  if (!dir) return { ok: false, error: '未配置共享目录路径' };
  if (!isAbsolute(dir) || isUnsafeSyncDir(dir)) {
    return { ok: false, error: '同步目录必须是独立的专用绝对路径（不能为系统目录、主目录或 ~/.codex）' };
  }
  mkdirSync(dir, { recursive: true, mode: 0o700 });

  const dev = sanitizeDeviceName(deviceName);
  const myPayload = {
    schemaVersion: 1,
    device: dev,
    updatedAt: Date.now(),
    summary: analyticsSnapshot?.summary || {},
    heatmap: (analyticsSnapshot?.heatmap || []).slice(-30)
  };
  atomicWriteJson(join(dir, `pt-usage-${dev}.json`), myPayload, { mode: 0o600 });

  const peers = [];
  let combinedTokens = 0;
  let combinedRequests = 0;
  let combinedCostUsd = 0;

  let entries = [];
  try {
    entries = readdirSync(dir).filter(n => n.endsWith('.json') && n.startsWith('pt-usage-')).slice(0, 64);
  } catch {}
  for (const name of entries) {
    const fp = join(dir, name);
    try {
      const st = statSync(fp);
      if (!st.isFile() || st.size > 512 * 1024) continue;
    } catch { continue; }
    const data = readJsonSafe(fp, null);
    if (!data?.device || !data?.summary || typeof data.summary !== 'object') continue;
    peers.push({
      device: String(data.device).slice(0, 48),
      updatedAt: Number(data.updatedAt) || 0,
      requests: Number(data.summary.requestCount) || 0,
      totalTokens: Number(data.summary.totalTokens) || 0,
      costUsd: Number(data.summary.costUsd) || 0
    });
    combinedTokens += Number(data.summary.totalTokens) || 0;
    combinedRequests += Number(data.summary.requestCount) || 0;
    combinedCostUsd += Number(data.summary.costUsd) || 0;
  }

  return {
    ok: true,
    device: dev,
    peers,
    combined: {
      devices: peers.length,
      requests: combinedRequests,
      totalTokens: combinedTokens,
      costUsd: Number(combinedCostUsd.toFixed(4))
    }
  };
}

function validateHttpUrl(raw) {
  try {
    const u = new URL(String(raw || '').trim());
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return null;
    return u;
  } catch {
    return null;
  }
}

export function createWebdavSync({ dataDir, settingsStore, themeStore }) {
  const secretPath = join(dataDir, 'webdav-secret.json');

  function getPassword() {
    return readJsonSafe(secretPath, { password: '' })?.password || '';
  }

  function setPassword(password) {
    if (typeof password === 'string') {
      atomicWriteJson(secretPath, { password }, { mode: 0o600 });
    }
  }

  function buildAuthHeader(username, password) {
    return `Basic ${Buffer.from(`${username}:${password}`).toString('base64')}`;
  }

  function resolveRemoteFileUrl(settings) {
    const parsedBase = validateHttpUrl(settings.webdavUrl);
    if (!parsedBase) throw new Error('WebDAV URL 必须为有效的 http/https 地址');
    const base = String(settings.webdavUrl || '').trim().replace(/[?#].*$/, '').replace(/\/+$/, '');
    const rawDir = String(settings.webdavRemoteDir || 'codex-powertools').trim().replace(/\\/g, '/').replace(/^\/+|\/+$/g, '');
    const segments = rawDir.split('/').filter(Boolean);
    if (!segments.length || segments.some(seg => seg === '.' || seg === '..' || !/^[a-zA-Z0-9._-]+$/.test(seg))) {
      throw new Error('WebDAV 远端目录名无效（禁止 .. 或特殊字符）');
    }
    const dir = segments.join('/');
    return {
      dirUrl: `${base}/${dir}`,
      fileUrl: `${base}/${dir}/snapshot.json`
    };
  }

  async function webdavTest({ url, username, password } = {}) {
    const s = settingsStore.get();
    const targetUrl = String(url || s.webdavUrl || '').trim();
    if (!targetUrl) return { ok: false, error: 'WebDAV URL 不能为空' };
    const parsedTarget = validateHttpUrl(targetUrl);
    if (!parsedTarget) return { ok: false, error: 'WebDAV URL 必须为有效的 http/https 地址' };

    const parsedSaved = validateHttpUrl(s.webdavUrl);
    const sameOriginAsSaved = Boolean(parsedSaved && parsedTarget.origin === parsedSaved.origin);
    if (password === undefined && url && !sameOriginAsSaved) {
      return { ok: false, error: '测试不同源 WebDAV 地址时必须显式提供密码（已阻止自动携带已存凭证）' };
    }
    const user = String(username ?? (sameOriginAsSaved ? s.webdavUsername : '') ?? '');
    const pass = password !== undefined ? String(password) : (sameOriginAsSaved ? getPassword() : '');

    try {
      const res = await fetch(parsedTarget.href, {
        method: 'OPTIONS',
        headers: user ? { Authorization: buildAuthHeader(user, pass) } : {},
        redirect: 'manual',
        signal: AbortSignal.timeout(6000)
      });
      if (!res.ok && res.status !== 204 && res.status !== 405) {
        return { ok: false, error: `HTTP ${res.status}` };
      }
      return { ok: true, status: res.status };
    } catch (err) {
      return { ok: false, error: err?.message || String(err) };
    }
  }

  async function webdavPush({ password } = {}) {
    if (password !== undefined) setPassword(password);
    const s = settingsStore.get();
    if (!s.webdavUrl) return { ok: false, error: '请先填写 WebDAV URL' };
    let dirUrl;
    let fileUrl;
    try {
      ({ dirUrl, fileUrl } = resolveRemoteFileUrl(s));
    } catch (err) {
      return { ok: false, error: err?.message || String(err) };
    }
    const auth = buildAuthHeader(s.webdavUsername || '', getPassword());

    try {
      await fetch(dirUrl, { method: 'MKCOL', headers: { Authorization: auth }, redirect: 'manual', signal: AbortSignal.timeout(5000) }).catch(() => {});
      const snapshot = {
        format: 'codex-powertools-webdav',
        version: 1,
        pushedAt: Date.now(),
        settings: exportPortableSettings(s),
        themes: themeStore.listThemes().filter(t => !t.builtin)
      };
      const res = await fetch(fileUrl, {
        method: 'PUT',
        headers: {
          Authorization: auth,
          'Content-Type': 'application/json; charset=utf-8'
        },
        body: JSON.stringify(snapshot, null, 2),
        redirect: 'manual',
        signal: AbortSignal.timeout(10_000)
      });
      if (!res.ok) return { ok: false, error: `HTTP ${res.status}` };
      return { ok: true, pushedAt: snapshot.pushedAt };
    } catch (err) {
      return { ok: false, error: err?.message || String(err) };
    }
  }

  async function webdavPull({ password } = {}) {
    if (password !== undefined) setPassword(password);
    const s = settingsStore.get();
    if (!s.webdavUrl) return { ok: false, error: '请先填写 WebDAV URL' };
    let fileUrl;
    try {
      ({ fileUrl } = resolveRemoteFileUrl(s));
    } catch (err) {
      return { ok: false, error: err?.message || String(err) };
    }
    const auth = buildAuthHeader(s.webdavUsername || '', getPassword());

    try {
      const res = await fetch(fileUrl, {
        method: 'GET',
        headers: { Authorization: auth },
        redirect: 'manual',
        signal: AbortSignal.timeout(10_000)
      });
      if (!res.ok) return { ok: false, error: `HTTP ${res.status}` };
      const snapshot = await res.json();
      if (snapshot?.format !== 'codex-powertools-webdav') {
        return { ok: false, error: '远端快照格式无效' };
      }
      if (snapshot.settings) {
        settingsStore.set(importPortableSettings(snapshot.settings));
      }
      if (Array.isArray(snapshot.themes)) {
        for (const t of snapshot.themes) {
          if (t?.id && typeof t.css === 'string') {
            try { themeStore.saveTheme(t); } catch {}
          }
        }
      }
      return { ok: true, pushedAt: snapshot.pushedAt, settings: settingsStore.get() };
    } catch (err) {
      return { ok: false, error: err?.message || String(err) };
    }
  }

  return {
    getHasPassword: () => Boolean(getPassword()),
    setPassword,
    webdavTest,
    webdavPush,
    webdavPull
  };
}
