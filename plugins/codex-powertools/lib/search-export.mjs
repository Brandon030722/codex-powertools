import { existsSync } from 'node:fs';
import { redactSensitiveText } from './ai-provider.mjs';
import { getSubagentTree, getThreadMeta, listThreads } from './codex-db.mjs';

function safeStr(v) {
  if (typeof v === 'string') return v;
  if (typeof v === 'number' || typeof v === 'boolean') return String(v);
  return '';
}

function makeSnippet(text, needle, radius = 90) {
  const safeText = redactSensitiveText(text);
  const lower = safeText.toLowerCase();
  const idx = lower.indexOf(needle.toLowerCase());
  const anchor = idx >= 0 ? idx : 0;
  const start = Math.max(0, anchor - radius);
  const end = Math.min(safeText.length, anchor + needle.length + radius);
  const prefix = start > 0 ? '…' : '';
  const suffix = end < safeText.length ? '…' : '';
  return `${prefix}${safeText.slice(start, end).replace(/\s+/g, ' ').trim()}${suffix}`;
}

function fenceFor(content) {
  const runs = String(content || '').match(/`+/g) || [];
  const maxRun = runs.reduce((m, r) => Math.max(m, r.length), 0);
  return '`'.repeat(Math.max(3, maxRun + 1));
}

export function searchSessions({ paths, scanner, query, projectFilter = '', limit = 30, cache = null, profiler = null }) {
  const needle = safeStr(query).trim();
  if (!needle) return [];
  const safeProject = safeStr(projectFilter).trim();
  const safeLimit = Math.max(1, Math.min(100, Number(limit) || 30));
  const lowerNeedle = needle.toLowerCase();
  const lowerProject = safeProject.toLowerCase();

  const cacheKey = cache ? `search:${lowerNeedle}|${lowerProject}|${safeLimit}` : '';
  if (cache && cacheKey) {
    const cached = cache.get(cacheKey, paths);
    if (cached) {
      profiler?.recordCache?.('search', true);
      return cached;
    }
    profiler?.recordCache?.('search', false);
  }

  const threads = listThreads(paths, { limit: 2000, includeArchived: true });
  const threadById = new Map(threads.map(t => [t.id, t]));
  const parsed = scanner.scanAll({ includeArchived: true });
  const matches = [];

  for (const session of parsed) {
    const tid = session.meta.threadId;
    const dbMeta = threadById.get(tid);
    const title = dbMeta?.title || tid;
    const cwd = dbMeta?.cwd || session.meta.cwd || '';
    if (lowerProject && !cwd.toLowerCase().includes(lowerProject)) continue;

    const hits = [];
    const safeTitle = redactSensitiveText(title);
    if (title.toLowerCase().includes(lowerNeedle)) {
      hits.push({ kind: 'title', turnId: '', snippet: safeTitle });
    }

    for (const turn of session.turns) {
      for (const msg of turn.userMessages) {
        if (msg && msg.toLowerCase().includes(lowerNeedle)) {
          hits.push({ kind: 'user', turnId: turn.turnId, snippet: makeSnippet(msg, needle) });
        }
      }
      for (const msg of turn.assistantMessages) {
        if (msg && msg.toLowerCase().includes(lowerNeedle)) {
          hits.push({ kind: 'assistant', turnId: turn.turnId, snippet: makeSnippet(msg, needle) });
        }
      }
      for (const r of turn.reasoningSummaries) {
        if (r && r.toLowerCase().includes(lowerNeedle)) {
          hits.push({ kind: 'thinking', turnId: turn.turnId, snippet: makeSnippet(r, needle) });
        }
      }
      for (const tc of turn.toolCalls) {
        let matchedField = '';
        if (tc.name && tc.name.toLowerCase().includes(lowerNeedle)) matchedField = tc.name;
        else if (tc.input && tc.input.toLowerCase().includes(lowerNeedle)) matchedField = tc.input;
        else if (tc.output && tc.output.toLowerCase().includes(lowerNeedle)) matchedField = tc.output;
        if (matchedField) {
          hits.push({
            kind: `tool:${tc.name}`,
            turnId: turn.turnId,
            snippet: makeSnippet(matchedField, needle)
          });
        }
      }
      if (hits.length >= 6) break;
    }

    if (hits.length) {
      matches.push({
        threadId: tid,
        title: safeTitle,
        cwd,
        sourceKind: dbMeta?.sourceKind || 'unknown',
        model: dbMeta?.model || session.requests[session.requests.length - 1]?.model || '',
        updatedAtMs: session.meta.updatedAtMs || dbMeta?.updatedAtMs || 0,
        hitCount: hits.length,
        hits: hits.slice(0, 4)
      });
    }
  }

  matches.sort((a, b) => b.updatedAtMs - a.updatedAtMs);
  const result = matches.slice(0, safeLimit);
  if (cache && cacheKey) cache.set(cacheKey, result, paths);
  return result;
}

export function resolveSessionDetail({ paths, scanner, threadId }) {
  const safeTid = safeStr(threadId).trim();
  if (!safeTid) return null;
  const dbMeta = getThreadMeta(paths, safeTid);
  let rolloutPath = dbMeta?.rolloutPath || '';
  if (!rolloutPath || !existsSync(rolloutPath)) {
    const all = scanner.scanAll({ includeArchived: true });
    const found = all.find(s => s.meta.threadId === safeTid);
    if (!found) return dbMeta ? { meta: dbMeta, parsed: null, subagents: getSubagentTree(paths, safeTid) } : null;
    rolloutPath = found.filePath;
  }
  const parsed = scanner.parseFileCached(rolloutPath);
  const subagents = getSubagentTree(paths, safeTid).map(child => {
    const childParsed = child.rolloutPath && existsSync(child.rolloutPath)
      ? scanner.parseFileCached(child.rolloutPath)
      : null;
    const reqs = childParsed?.requests || [];
    const totalTokens = reqs.reduce((acc, r) => acc + r.totalTokens, 0) || child.tokensUsed;
    return {
      ...child,
      requestCount: reqs.length,
      totalTokens,
      latestContext: childParsed?.latestContext || null
    };
  });

  return {
    meta: dbMeta || parsed?.meta || { id: safeTid, title: safeTid },
    parsed,
    subagents,
    forkCommand: `codex fork ${safeTid}`,
    resumeCommand: `codex resume ${safeTid}`
  };
}

export function exportSessionMarkdown(detail, { includeTools = true, includeThinking = false, redact = true } = {}) {
  if (!detail?.parsed) return '';
  const mask = s => (redact ? redactSensitiveText(s) : String(s ?? ''));
  const { meta, parsed, subagents = [] } = detail;
  const title = mask(meta?.title || parsed.meta.threadId);
  const lines = [];
  lines.push(`# ${title}`);
  lines.push('');
  lines.push(`- **Thread ID**: \`${parsed.meta.threadId}\``);
  if (meta?.cwd || parsed.meta.cwd) lines.push(`- **Workspace**: \`${meta?.cwd || parsed.meta.cwd}\``);
  if (meta?.model) lines.push(`- **Model**: \`${meta.model}\``);
  if (parsed.meta.startedAtMs) lines.push(`- **Started**: ${new Date(parsed.meta.startedAtMs).toISOString()}`);
  if (parsed.meta.updatedAtMs) lines.push(`- **Updated**: ${new Date(parsed.meta.updatedAtMs).toISOString()}`);
  lines.push(`- **Turns**: ${parsed.turns.length} | **Requests**: ${parsed.requests.length}`);
  lines.push('');

  for (let i = 0; i < parsed.turns.length; i++) {
    const turn = parsed.turns[i];
    lines.push(`---`);
    lines.push('');
    lines.push(`## Turn ${i + 1}${turn.model ? ` (${turn.model}${turn.effort ? ` · ${turn.effort}` : ''})` : ''}`);
    lines.push('');
    if (turn.userMessages.length) {
      lines.push('### User');
      lines.push('');
      lines.push(turn.userMessages.map(mask).join('\n\n'));
      lines.push('');
    }
    if (includeThinking && turn.reasoningSummaries.length) {
      lines.push('### Thinking Summary');
      lines.push('');
      for (const s of turn.reasoningSummaries) lines.push(`> ${mask(s).replace(/\n/g, '\n> ')}`);
      lines.push('');
    }
    if (includeTools && turn.toolCalls.length) {
      lines.push(`### Tool Calls (${turn.toolCalls.length})`);
      lines.push('');
      for (const tc of turn.toolCalls) {
        lines.push(`- \`${tc.name}\` (${tc.status})`);
        if (tc.input) {
          const clipped = mask(tc.input).slice(0, 1200);
          const fence = fenceFor(clipped);
          lines.push(`  ${fence}text`);
          lines.push('  ' + clipped.replace(/\n/g, '\n  '));
          lines.push(`  ${fence}`);
        }
      }
      lines.push('');
    }
    if (turn.assistantMessages.length) {
      lines.push('### Assistant');
      lines.push('');
      lines.push(turn.assistantMessages.map(mask).join('\n\n'));
      lines.push('');
    }
  }

  if (subagents.length) {
    lines.push('---');
    lines.push('');
    lines.push(`## Subagents (${subagents.length})`);
    lines.push('');
    for (const sub of subagents) {
      lines.push(`- **${sub.agentNickname || sub.title}** (\`${sub.threadId}\`) — status: ${sub.status}, model: ${sub.model || 'n/a'}, tokens: ${sub.totalTokens}`);
    }
    lines.push('');
  }

  return lines.join('\n');
}
