import { spawn } from 'node:child_process';

const DEFAULT_TIMEOUT_MS = 6000;

/**
 * Queries `codex app-server --listen stdio://` via JSON-RPC 2.0.
 * Strictly passes clean args, enforces timeout, drains stderr, and cleans up child.
 */
export function queryAppServer({
  codexBinary,
  methods = ['account/rateLimits/read'],
  timeoutMs = DEFAULT_TIMEOUT_MS,
  spawnFn = spawn,
  env = process.env
} = {}) {
  return new Promise(resolve => {
    if (!codexBinary) {
      resolve({ ok: false, error: 'Codex binary not found' });
      return;
    }

    let settled = false;
    let buf = '';
    let child;
    let timer;
    const pendingIds = new Map();
    const results = {};

    const finish = payload => {
      if (settled) return;
      settled = true;
      if (timer) clearTimeout(timer);
      try { child?.stdin?.end?.(); } catch {}
      try {
        if (child && child.exitCode === null && !child.killed) {
          child.kill('SIGTERM');
          const killTimer = setTimeout(() => {
            try { if (child.exitCode === null) child.kill('SIGKILL'); } catch {}
          }, 1500);
          killTimer.unref?.();
        }
      } catch {}
      resolve(payload);
    };

    try {
      child = spawnFn(codexBinary, ['app-server', '--listen', 'stdio://'], {
        env,
        stdio: ['pipe', 'pipe', 'pipe'],
        windowsHide: true,
        shell: false
      });
    } catch (err) {
      finish({ ok: false, error: err?.message || String(err) });
      return;
    }

    const send = obj => {
      try {
        if (child?.stdin && !child.stdin.destroyed && child.stdin.writable) {
          child.stdin.write(`${JSON.stringify(obj)}\n`);
        }
      } catch {}
    };

    child.stdin?.on('error', () => {});
    child.stderr?.on('data', () => {});

    timer = setTimeout(() => {
      finish({ ok: Object.keys(results).length > 0, partial: true, results, error: 'timeout' });
    }, timeoutMs);
    timer.unref?.();

    const handleLine = line => {
      if (!line || settled) return;
      let msg;
      try {
        msg = JSON.parse(line);
      } catch {
        return;
      }
      if (!msg || typeof msg !== 'object') return;

      if (msg.method || !('result' in msg || 'error' in msg)) return;

      if (msg.id === 1) {
        if (msg.error) {
          finish({ ok: false, error: msg.error.message || 'initialize failed' });
          return;
        }
        send({ jsonrpc: '2.0', method: 'notifications/initialized', params: {} });
        let nextId = 2;
        for (const item of methods) {
          const method = typeof item === 'string' ? item : item.method;
          const params = typeof item === 'string' ? undefined : item.params;
          const reqId = nextId++;
          pendingIds.set(reqId, method);
          send({ jsonrpc: '2.0', id: reqId, method, ...(params !== undefined ? { params } : {}) });
        }
        if (pendingIds.size === 0) finish({ ok: true, results });
        return;
      }

      if (msg.id != null && pendingIds.has(msg.id)) {
        const method = pendingIds.get(msg.id);
        pendingIds.delete(msg.id);
        results[method] = msg.error ? { error: msg.error.message || 'rpc error' } : msg.result;
        if (pendingIds.size === 0) {
          const hasSuccess = Object.values(results).some(v => v && !v.error);
          finish({ ok: hasSuccess, results });
        }
      }
    };

    child.stdout?.setEncoding('utf8');
    child.stdout?.on('data', chunk => {
      buf += chunk;
      const lines = buf.split(/\r?\n/);
      buf = lines.pop() ?? '';
      for (const line of lines) handleLine(line.trim());
    });

    child.once('error', err => {
      finish({ ok: false, error: err?.message || String(err) });
    });
    child.once('close', () => {
      if (buf.trim()) handleLine(buf.trim());
      const hasSuccess = Object.values(results).some(v => v && !v.error);
      finish({ ok: hasSuccess, ...(pendingIds.size > 0 ? { partial: true } : {}), results });
    });

    send({
      jsonrpc: '2.0',
      id: 1,
      method: 'initialize',
      params: {
        clientInfo: { name: 'codex-powertools', version: '0.1.0' },
        capabilities: { experimentalApi: true }
      }
    });
  });
}
