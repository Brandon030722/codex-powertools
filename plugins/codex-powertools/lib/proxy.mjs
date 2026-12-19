import { execFile } from 'node:child_process';
import { createConnection } from 'node:net';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);
const COMMON_PROXY_PORTS = [
  { port: 7890, label: 'Clash / Mihomo (7890)' },
  { port: 7897, label: 'Clash Verge (7897)' },
  { port: 10808, label: 'v2rayN / Xray SOCKS (10808)' },
  { port: 10809, label: 'v2rayN / Xray HTTP (10809)' },
  { port: 1087, label: 'ShadowsocksX HTTP (1087)' },
  { port: 6152, label: 'Surge HTTP (6152)' },
  { port: 20171, label: 'v2rayA HTTP (20171)' },
  { port: 8080, label: 'Local HTTP (8080)' }
];

export function isValidProxyUrl(value) {
  if (typeof value !== 'string' || !value.trim()) return false;
  try {
    const u = new URL(value.trim());
    if (!['http:', 'https:', 'socks5:', 'socks5h:', 'socks4:'].includes(u.protocol)) return false;
    const p = Number(u.port);
    return Boolean(u.hostname) && Number.isInteger(p) && p >= 1 && p <= 65535;
  } catch {
    return false;
  }
}

export function maskProxyUrl(value) {
  if (!value) return '';
  return String(value).replace(/((?:https?|socks5h?|socks4):\/\/)[^/?#\s]*@/gi, '$1***@');
}

export function checkTcpPort(host, port, timeoutMs = 450) {
  return new Promise(resolve => {
    const started = Date.now();
    const sock = createConnection({ host, port });
    let done = false;
    const finish = ok => {
      if (done) return;
      done = true;
      try { sock.destroy(); } catch {}
      resolve({ ok, latencyMs: ok ? Date.now() - started : null });
    };
    sock.setTimeout(timeoutMs);
    sock.once('connect', () => finish(true));
    sock.once('timeout', () => finish(false));
    sock.once('error', () => finish(false));
  });
}

export async function detectLocalProxies() {
  const candidates = [];
  const seen = new Set();

  if (process.platform === 'darwin') {
    try {
      const { stdout } = await execFileAsync('/usr/sbin/scutil', ['--proxy'], { timeout: 1000 });
      const bracketHost = h => (h.includes(':') && !h.startsWith('[') ? `[${h}]` : h);
      const httpOn = /HTTPEnable\s*:\s*1/.test(stdout);
      const httpHost = stdout.match(/HTTPProxy\s*:\s*(\S+)/)?.[1];
      const httpPort = Number(stdout.match(/HTTPPort\s*:\s*(\d+)/)?.[1]);
      if (httpOn && httpHost && httpPort) {
        const url = `http://${bracketHost(httpHost)}:${httpPort}`;
        seen.add(url);
        candidates.push({ url, label: `macOS 系统 HTTP (${httpPort})`, source: 'system' });
      }
      const socksOn = /SOCKSEnable\s*:\s*1/.test(stdout);
      const socksHost = stdout.match(/SOCKSProxy\s*:\s*(\S+)/)?.[1];
      const socksPort = Number(stdout.match(/SOCKSPort\s*:\s*(\d+)/)?.[1]);
      if (socksOn && socksHost && socksPort) {
        const url = `socks5h://${bracketHost(socksHost)}:${socksPort}`;
        seen.add(url);
        candidates.push({ url, label: `macOS 系统 SOCKS5 (${socksPort})`, source: 'system' });
      }
    } catch {}
  }

  const probes = await Promise.all(
    COMMON_PROXY_PORTS.map(async item => {
      const res = await checkTcpPort('127.0.0.1', item.port, 350);
      return res.ok ? { ...item, latencyMs: res.latencyMs } : null;
    })
  );
  for (const hit of probes) {
    if (!hit) continue;
    const scheme = hit.port === 10808 ? 'socks5h' : 'http';
    const url = `${scheme}://127.0.0.1:${hit.port}`;
    if (!seen.has(url)) {
      seen.add(url);
      candidates.push({ url, label: hit.label, latencyMs: hit.latencyMs, source: 'probe' });
    }
  }
  return candidates;
}

export async function testProxyConnectivity(proxyUrl) {
  if (!isValidProxyUrl(proxyUrl)) {
    return { ok: false, error: '代理地址格式无效（示例：http://127.0.0.1:7890 或 socks5h://127.0.0.1:7897）' };
  }
  const u = new URL(proxyUrl.trim());
  const rawHost = u.hostname.replace(/^\[|\]$/g, '');
  const tcp = await checkTcpPort(rawHost, Number(u.port), 1500);
  if (!tcp.ok) {
    return { ok: false, error: `无法连接到代理端口 ${u.hostname}:${u.port}` };
  }
  return {
    ok: true,
    maskedUrl: maskProxyUrl(proxyUrl),
    latencyMs: tcp.latencyMs
  };
}

export function buildProxyLaunchArgs(settings = {}) {
  if (!settings?.proxyEnabled || !isValidProxyUrl(settings?.proxyUrl)) {
    return { args: [], env: {} };
  }
  const url = settings.proxyUrl.trim();
  const bypass = String(settings.proxyBypass || '127.0.0.1,localhost,::1').trim();
  const args = [`--proxy-server=${url}`];
  if (bypass) args.push(`--proxy-bypass-list=${bypass}`);
  const env = {
    HTTP_PROXY: url,
    HTTPS_PROXY: url,
    ALL_PROXY: url,
    http_proxy: url,
    https_proxy: url,
    all_proxy: url,
    NO_PROXY: bypass,
    no_proxy: bypass,
    ...(settings.proxyForceHttp1 ? { GODEBUG: 'http2client=0' } : {})
  };
  return { args, env };
}
