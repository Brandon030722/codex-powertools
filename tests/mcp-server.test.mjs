import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { resolve } from 'node:path';

const MCP_PATH = resolve('plugins/codex-powertools/scripts/mcp-server.mjs');

test('MCP stdio server handles initialize and tools/list cleanly', async () => {
  const child = spawn(process.execPath, [MCP_PATH], {
    stdio: ['pipe', 'pipe', 'pipe']
  });

  const replies = [];
  let buf = '';
  child.stdout.setEncoding('utf8');
  child.stdout.on('data', chunk => {
    buf += chunk;
    const lines = buf.split('\n');
    buf = lines.pop() ?? '';
    for (const l of lines) {
      if (l.trim()) replies.push(JSON.parse(l));
    }
  });

  child.stdin.write(JSON.stringify({
    jsonrpc: '2.0',
    id: 1,
    method: 'initialize',
    params: { protocolVersion: '2024-11-05', capabilities: {}, clientInfo: { name: 'test', version: '1.0' } }
  }) + '\n');
  child.stdin.write(JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized', params: {} }) + '\n');
  child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id: 2, method: 'tools/list' }) + '\n');

  for (let i = 0; i < 30; i++) {
    if (replies.length >= 2) break;
    await new Promise(r => setTimeout(r, 100));
  }

  child.kill('SIGTERM');

  const init = replies.find(r => r.id === 1);
  const toolsList = replies.find(r => r.id === 2);
  assert.ok(init?.result?.serverInfo?.name === 'codex_powertools');
  assert.ok(Array.isArray(toolsList?.result?.tools));
  assert.ok(toolsList.result.tools.some(t => t.name === 'powertools_quota_status'));
  assert.ok(toolsList.result.tools.some(t => t.name === 'powertools_usage_overview'));
  assert.ok(toolsList.result.tools.some(t => t.name === 'powertools_daily_standup'));
  assert.ok(toolsList.result.tools.some(t => t.name === 'powertools_cache_doctor'));
  assert.ok(toolsList.result.tools.some(t => t.name === 'powertools_wrapped'));
  assert.ok(toolsList.result.tools.some(t => t.name === 'powertools_whatif_simulator'));
  assert.ok(toolsList.result.tools.some(t => t.name === 'powertools_security_radar'));
  assert.ok(toolsList.result.tools.some(t => t.name === 'powertools_worktrees'));
  assert.equal(toolsList.result.tools.length, 13);
});
