import { spawn } from 'node:child_process';
import { readFileSync, realpathSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { buildAnalyticsSnapshot } from '../lib/analytics.mjs';
import { readJsonSafe } from '../lib/atomic-fs.mjs';
import { runExternalWorker } from '../lib/external-worker.mjs';
import { buildCacheDoctor, buildWrappedInsights, generateWorklog } from '../lib/insights.mjs';
import { getCodexPaths } from '../lib/paths.mjs';
import { buildSecurityRadar, buildWhatIfSimulation, inspectAllWorktrees } from '../lib/power-features.mjs';
import { createQuotaTracker } from '../lib/quota.mjs';
import { createRolloutScanner } from '../lib/rollout-parser.mjs';
import { exportSessionMarkdown, resolveSessionDetail, searchSessions } from '../lib/search-export.mjs';
import { createSettingsStore } from '../lib/settings.mjs';

const SCRIPT_DIR = dirname(fileURLToPath(import.meta.url));
const DAEMON_SCRIPT = resolve(SCRIPT_DIR, 'daemon.mjs');

const paths = getCodexPaths();
const pluginMeta = JSON.parse(readFileSync(join(paths.pluginRoot, '.codex-plugin', 'plugin.json'), 'utf8'));
const settingsStore = createSettingsStore(paths.settingsFile);
const scanner = createRolloutScanner(paths);
const quotaTracker = createQuotaTracker({ paths, scanner });

let daemonStartInFlight = null;

async function ensureDaemonRunning() {
  if (daemonStartInFlight) return await daemonStartInFlight;
  daemonStartInFlight = (async () => {
    const existing = readJsonSafe(paths.runtimeFile, null);
    if (existing?.origin) {
      try {
        const u = new URL(existing.origin);
        if (u.protocol === 'http:' && (u.hostname === '127.0.0.1' || u.hostname === 'localhost')) {
          const res = await fetch(`${existing.origin}/api/status`, { signal: AbortSignal.timeout(700) });
          if (res.ok) return existing.origin;
        }
      } catch {}
    }

    try {
      const child = spawn(process.execPath, [DAEMON_SCRIPT], {
        detached: true,
        stdio: 'ignore',
        windowsHide: true
      });
      child.unref();
    } catch {}

    for (let i = 0; i < 15; i++) {
      await new Promise(r => setTimeout(r, 200));
      const rt = readJsonSafe(paths.runtimeFile, null);
      if (rt?.origin) {
        try {
          const res = await fetch(`${rt.origin}/api/status`, { signal: AbortSignal.timeout(700) });
          if (res.ok) return rt.origin;
        } catch {}
      }
    }
    return `http://127.0.0.1:${settingsStore.get().port || 18421}`;
  })();
  try {
    return await daemonStartInFlight;
  } finally {
    daemonStartInFlight = null;
  }
}

export const MCP_TOOLS = [
  {
    name: 'powertools_dashboard_info',
    description: 'Ensure the local Codex Powertools daemon is running and return the Web Dashboard URL, compact HUD URL, live hooks status, and CDP overlay status.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false }
  },
  {
    name: 'powertools_quota_status',
    description: 'Read current Codex 5h & weekly rate limits, reset countdowns, 7-day steady pace delta, and available reset credits.',
    inputSchema: {
      type: 'object',
      properties: {
        refresh: { type: 'boolean', description: 'Force a live refresh via codex app-server RPC.' }
      },
      additionalProperties: false
    }
  },
  {
    name: 'powertools_usage_overview',
    description: 'Summarize Codex token usage (uncached input, cached input, cache write, output, reasoning), cache hit rate, reference cost, cache savings, TTFT, TPS, and model/project breakdowns.',
    inputSchema: {
      type: 'object',
      properties: {
        range: {
          type: 'string',
          enum: ['weeklyQuota', 'today', '24h', 'yesterday', '7d', '30d', 'all'],
          description: 'Aggregation window.'
        },
        source: { type: 'string', description: 'Filter by sourceKind (e.g. desktop, cli, vscode, subagent, all).' },
        model: { type: 'string', description: 'Filter by model name or "all".' },
        project: { type: 'string', description: 'Filter by project name or "all".' }
      },
      additionalProperties: false
    }
  },
  {
    name: 'powertools_session_inspect',
    description: 'Inspect a specific Codex session/thread: turn metrics, requests, subagent tree, and ready-to-run codex fork / resume commands.',
    inputSchema: {
      type: 'object',
      properties: {
        threadId: { type: 'string', description: 'Codex thread UUID.' }
      },
      required: ['threadId'],
      additionalProperties: false
    }
  },
  {
    name: 'powertools_search_history',
    description: 'Full-text search across historical Codex rollout sessions (titles, user prompts, assistant replies, reasoning summaries, tool calls and outputs).',
    inputSchema: {
      type: 'object',
      properties: {
        query: { type: 'string', description: 'Search keyword or phrase.' },
        project: { type: 'string', description: 'Optional workspace substring filter.' },
        limit: { type: 'integer', minimum: 1, maximum: 50, description: 'Max matching sessions to return.' }
      },
      required: ['query'],
      additionalProperties: false
    }
  },
  {
    name: 'powertools_export_markdown',
    description: 'Export a historical Codex session to structured Markdown (turns, tool calls, optional thinking summaries, and subagents).',
    inputSchema: {
      type: 'object',
      properties: {
        threadId: { type: 'string', description: 'Codex thread UUID.' },
        includeTools: { type: 'boolean', description: 'Include tool calls in output (default true).' },
        includeThinking: { type: 'boolean', description: 'Include reasoning summaries (default false).' }
      },
      required: ['threadId'],
      additionalProperties: false
    }
  },
  {
    name: 'powertools_external_worker',
    description: 'Opt-in external subagent delegation to local claude CLI, agy CLI, or a configured custom provider in Powertools Settings.',
    inputSchema: {
      type: 'object',
      properties: {
        target: { type: 'string', description: '"claude", "agy", or a custom provider ID.' },
        prompt: { type: 'string', description: 'Task prompt for the external worker.' },
        model: { type: 'string', description: 'Optional model override.' },
        cwd: { type: 'string', description: 'Working directory.' },
        readOnly: { type: 'boolean', description: 'Keep worker read-only (default true).' }
      },
      required: ['prompt'],
      additionalProperties: false
    }
  },
  {
    name: 'powertools_daily_standup',
    description: 'Generate a ready-to-share daily/weekly engineering standup worklog grouped by project and Git branch from local Codex sessions.',
    inputSchema: {
      type: 'object',
      properties: {
        range: { type: 'string', enum: ['today', 'yesterday', '7d'], description: 'Time window for standup summary.' },
        format: { type: 'string', enum: ['markdown', 'slack', 'bullets'], description: 'Output format.' }
      },
      additionalProperties: false
    }
  },
  {
    name: 'powertools_cache_doctor',
    description: 'Diagnose prompt cache health score (S/A/B/C/D), wasted tokens/USD, root-cause classification (model change, compaction, 5m gap), and top offending sessions.',
    inputSchema: {
      type: 'object',
      properties: {
        range: { type: 'string', enum: ['weeklyQuota', 'today', '24h', 'yesterday', '7d', '30d', 'all'], description: 'Analysis window.' }
      },
      additionalProperties: false
    }
  },
  {
    name: 'powertools_wrapped',
    description: 'Compute AI Coding Wrapped persona, 12 achievement badges, 24-hour circadian distribution, and peak records from local Codex history.',
    inputSchema: {
      type: 'object',
      properties: {
        range: { type: 'string', enum: ['all', '30d', '7d', 'weeklyQuota'], description: 'Aggregation window.' }
      },
      additionalProperties: false
    }
  },
  {
    name: 'powertools_whatif_simulator',
    description: 'Simulate historical Codex token usage cost across OpenAI, Anthropic, Google, and DeepSeek models with optional target cache-hit override.',
    inputSchema: {
      type: 'object',
      properties: {
        range: { type: 'string', enum: ['weeklyQuota', 'today', '24h', 'yesterday', '7d', '30d', 'all'], description: 'Aggregation window.' },
        targetCacheHit: { type: 'number', minimum: 0, maximum: 99.5, description: 'Optional hypothetical cache hit percentage (0-99.5).' }
      },
      additionalProperties: false
    }
  },
  {
    name: 'powertools_security_radar',
    description: 'Scan local Codex rollout transcripts for exposed secrets (strictly redacted) and risky shell commands.',
    inputSchema: {
      type: 'object',
      properties: {
        range: { type: 'string', enum: ['weeklyQuota', 'today', '24h', 'yesterday', '7d', '30d', 'all'], description: 'Scan window.' }
      },
      additionalProperties: false
    }
  },
  {
    name: 'powertools_worktrees',
    description: 'Inspect git status, branch, HEAD, and dirty file counts across Codex worktrees and active project repositories.',
    inputSchema: {
      type: 'object',
      properties: {
        refresh: { type: 'boolean', description: 'Bypass 15s cache and inspect git repos fresh.' }
      },
      additionalProperties: false
    }
  }
];

function safeStr(v, fallback = '') {
  if (typeof v === 'string') return v;
  if (typeof v === 'number' || typeof v === 'boolean') return String(v);
  return fallback;
}

export async function executeTool(name, args = {}) {
  switch (name) {
    case 'powertools_dashboard_info': {
      const origin = await ensureDaemonRunning();
      let status = null;
      try {
        const res = await fetch(`${origin}/api/status`, { signal: AbortSignal.timeout(1500) });
        if (res.ok) status = await res.json();
      } catch {}
      return {
        url: origin,
        hudUrl: `${origin}/hud`,
        version: pluginMeta.version,
        cdp: status?.cdp || { mode: 'unknown' },
        hooks: status?.hooks || { installed: false },
        live: status?.live || null
      };
    }
    case 'powertools_quota_status': {
      const data = await quotaTracker.readQuota({ force: Boolean(args.refresh) });
      return data.quota || { message: 'No Codex quota samples found yet.' };
    }
    case 'powertools_usage_overview': {
      const settings = settingsStore.reload();
      const quotaData = await quotaTracker.readQuota({ force: false });
      const snap = buildAnalyticsSnapshot({
        paths,
        scanner,
        settings,
        quota: quotaData.quota,
        range: args.range || settings.overviewRange || 'weeklyQuota',
        sourceFilter: args.source || 'all',
        modelFilter: args.model || 'all',
        projectFilter: args.project || 'all'
      });
      return {
        window: snap.window,
        summary: snap.summary,
        models: snap.models.slice(0, 12),
        projects: snap.projects.slice(0, 12),
        sources: snap.sources,
        quota: quotaData.quota
      };
    }
    case 'powertools_session_inspect': {
      const tid = safeStr(args.threadId);
      const detail = resolveSessionDetail({ paths, scanner, threadId: tid });
      if (!detail) return { error: `Session not found: ${tid}` };
      return {
        meta: detail.meta,
        turnCount: detail.parsed?.turns?.length || 0,
        requestCount: detail.parsed?.requests?.length || 0,
        compactionCount: detail.parsed?.compactionCount || 0,
        latestContext: detail.parsed?.latestContext || null,
        subagents: detail.subagents,
        forkCommand: detail.forkCommand,
        resumeCommand: detail.resumeCommand
      };
    }
    case 'powertools_search_history': {
      const q = typeof args.query === 'string' ? args.query : '';
      const proj = typeof args.project === 'string' ? args.project : '';
      const results = searchSessions({
        paths,
        scanner,
        query: q,
        projectFilter: proj,
        limit: args.limit || 20
      });
      return { query: q, count: results.length, results };
    }
    case 'powertools_export_markdown': {
      const tid = safeStr(args.threadId);
      const detail = resolveSessionDetail({ paths, scanner, threadId: tid });
      if (!detail?.parsed) return { error: `Rollout not found for thread: ${tid}` };
      const markdown = exportSessionMarkdown(detail, {
        includeTools: args.includeTools !== false,
        includeThinking: Boolean(args.includeThinking)
      });
      return { threadId: tid, length: markdown.length, markdown };
    }
    case 'powertools_external_worker': {
      const settings = settingsStore.reload();
      return await runExternalWorker({
        settings,
        target: args.target || 'claude',
        prompt: args.prompt,
        model: args.model || '',
        cwd: args.cwd || process.cwd(),
        readOnly: args.readOnly !== false
      });
    }
    case 'powertools_daily_standup': {
      const settings = settingsStore.reload();
      return generateWorklog({
        paths,
        scanner,
        settings,
        range: args.range || 'today',
        format: args.format || 'markdown'
      });
    }
    case 'powertools_cache_doctor': {
      const settings = settingsStore.reload();
      const quotaData = await quotaTracker.readQuota({ force: false });
      const range = args.range || settings.overviewRange || 'weeklyQuota';
      const analytics = buildAnalyticsSnapshot({ paths, scanner, settings, quota: quotaData.quota, range });
      return buildCacheDoctor({ analytics, scanner, customPricing: settings.customPricing, quota: quotaData.quota, range });
    }
    case 'powertools_wrapped': {
      const settings = settingsStore.reload();
      const quotaData = await quotaTracker.readQuota({ force: false });
      const range = typeof args.range === 'string' ? args.range : 'all';
      const analytics = buildAnalyticsSnapshot({ paths, scanner, settings, quota: quotaData.quota, range });
      return buildWrappedInsights({ analytics, scanner, quota: quotaData.quota, range });
    }
    case 'powertools_whatif_simulator': {
      const settings = settingsStore.reload();
      const quotaData = await quotaTracker.readQuota({ force: false });
      const range = typeof args.range === 'string' ? args.range : (settings.overviewRange || 'weeklyQuota');
      return buildWhatIfSimulation({
        scanner,
        customPricing: settings.customPricing,
        quota: quotaData.quota,
        range,
        targetCacheHit: args.targetCacheHit
      });
    }
    case 'powertools_security_radar': {
      const quotaData = await quotaTracker.readQuota({ force: false });
      const range = typeof args.range === 'string' ? args.range : 'all';
      return buildSecurityRadar({ scanner, quota: quotaData.quota, range });
    }
    case 'powertools_worktrees':
      return await inspectAllWorktrees({ paths, force: Boolean(args.refresh) });
    default:
      throw new Error(`Unknown tool: ${name}`);
  }
}

export function startMcpStdio() {
  let buf = '';
  const write = obj => {
    process.stdout.write(`${JSON.stringify(obj)}\n`);
  };

  const handleMessage = async msg => {
    if (!msg || typeof msg !== 'object') return;
    const { id, method, params } = msg;

    // Notifications (no id) require no response
    if (id === undefined) return;

    try {
      if (method === 'initialize') {
        write({
          jsonrpc: '2.0',
          id,
          result: {
            protocolVersion: params?.protocolVersion || '2024-11-05',
            capabilities: { tools: {}, resources: {} },
            serverInfo: { name: 'codex_powertools', version: pluginMeta.version }
          }
        });
        return;
      }
      if (method === 'ping') {
        write({ jsonrpc: '2.0', id, result: {} });
        return;
      }
      if (method === 'tools/list') {
        write({ jsonrpc: '2.0', id, result: { tools: MCP_TOOLS } });
        return;
      }
      if (method === 'tools/call') {
        const result = await executeTool(params?.name, params?.arguments || {});
        write({
          jsonrpc: '2.0',
          id,
          result: {
            content: [{ type: 'text', text: JSON.stringify(result, null, 2) }],
            isError: Boolean((result?.ok === false || result?.error) && !result?.disabled)
          }
        });
        return;
      }
      if (method === 'resources/list') {
        write({
          jsonrpc: '2.0',
          id,
          result: {
            resources: [
              {
                uri: 'powertools://status',
                name: 'Codex Powertools Status & Quota',
                mimeType: 'application/json'
              }
            ]
          }
        });
        return;
      }
      if (method === 'resources/read') {
        if (params?.uri === 'powertools://status') {
          const info = await executeTool('powertools_dashboard_info', {});
          const quota = await executeTool('powertools_quota_status', {});
          write({
            jsonrpc: '2.0',
            id,
            result: {
              contents: [{ uri: params.uri, mimeType: 'application/json', text: JSON.stringify({ info, quota }, null, 2) }]
            }
          });
          return;
        }
        write({ jsonrpc: '2.0', id, error: { code: -32602, message: 'Resource not found' } });
        return;
      }

      write({ jsonrpc: '2.0', id, error: { code: -32601, message: `Method not found: ${method}` } });
    } catch (err) {
      write({ jsonrpc: '2.0', id, error: { code: -32000, message: err?.message || 'Server error' } });
    }
  };

  const MAX_STDIN_BUF = 2 * 1024 * 1024;
  process.stdout.on('error', () => {});
  process.stdin.setEncoding('utf8');
  const processLine = line => {
    const trimmed = line.trim();
    if (!trimmed) return;
    let parsed;
    try {
      parsed = JSON.parse(trimmed);
    } catch {
      write({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } });
      return;
    }
    void handleMessage(parsed);
  };
  process.stdin.on('data', chunk => {
    buf += chunk;
    if (buf.length > MAX_STDIN_BUF) {
      buf = '';
      write({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Input line too large' } });
      return;
    }
    const lines = buf.split(/\r?\n/);
    buf = lines.pop() ?? '';
    for (const line of lines) processLine(line);
  });
  process.stdin.on('end', () => {
    if (buf.trim()) processLine(buf);
    buf = '';
  });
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
  // Warm daemon quietly in background on MCP startup without blocking initialize
  void ensureDaemonRunning().catch(() => {});
  startMcpStdio();
}
