import { readJsonSafe } from '../lib/atomic-fs.mjs';
import { getCodexPaths } from '../lib/paths.mjs';

const MAX_STDIN_BYTES = 256 * 1024;

function isLoopbackOrigin(origin) {
  try {
    const u = new URL(String(origin || ''));
    return u.protocol === 'http:' && (u.hostname === '127.0.0.1' || u.hostname === 'localhost' || u.hostname === '::1' || u.hostname === '[::1]');
  } catch {
    return false;
  }
}

async function readBoundedStdin(maxBytes = MAX_STDIN_BYTES, timeoutMs = 1000) {
  if (process.stdin.isTTY) return '';
  return new Promise(resolve => {
    const chunks = [];
    let total = 0;
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      try { process.stdin.destroy(); } catch {}
      resolve(Buffer.concat(chunks).toString('utf8').trim());
    };
    const timer = setTimeout(finish, timeoutMs);
    timer.unref?.();
    process.stdin.on('data', chunk => {
      const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk));
      total += buf.length;
      if (total > maxBytes) {
        finish();
        return;
      }
      chunks.push(buf);
    });
    process.stdin.once('end', finish);
    process.stdin.once('error', finish);
  });
}

function extractMetadataOnly(rawObj) {
  if (!rawObj || typeof rawObj !== 'object' || Array.isArray(rawObj)) return null;
  const pick = v => (typeof v === 'string' ? v.slice(0, 256) : (typeof v === 'number' || typeof v === 'boolean' ? String(v) : ''));
  return {
    hook_event_name: pick(rawObj.hook_event_name || rawObj.event),
    session_id: pick(rawObj.session_id || rawObj.thread_id),
    agent_id: pick(rawObj.agent_id),
    tool_name: pick(rawObj.tool_name),
    cwd: pick(rawObj.cwd)
  };
}

async function main() {
  const raw = await readBoundedStdin();
  if (!raw) return;

  let payload;
  try {
    payload = extractMetadataOnly(JSON.parse(raw));
  } catch {
    return;
  }
  if (!payload || (!payload.hook_event_name && !payload.session_id)) return;

  const paths = getCodexPaths();
  const rt = readJsonSafe(paths.runtimeFile, null);
  const settings = readJsonSafe(paths.settingsFile, {});
  const customPort = Number.isInteger(settings?.port) && settings.port >= 1024 && settings.port <= 65535 ? settings.port : 18421;
  const candidates = [];
  if (rt?.origin && isLoopbackOrigin(rt.origin)) candidates.push(rt.origin);
  const cfgOrigin = `http://127.0.0.1:${customPort}`;
  if (!candidates.includes(cfgOrigin)) candidates.push(cfgOrigin);
  if (!candidates.includes('http://127.0.0.1:18421')) candidates.push('http://127.0.0.1:18421');

  for (const origin of candidates) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 700);
    try {
      const res = await fetch(`${origin}/api/live/event`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
        signal: controller.signal
      });
      if (res.ok) return;
    } catch {
      // Try next fallback candidate
    } finally {
      clearTimeout(timer);
    }
  }
}

await main().catch(() => {});
