import { existsSync, readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { pathToFileURL } from 'node:url';

/**
 * Open a SQLite database strictly read-only.
 * Tries standard readOnly first (sees active -wal when -shm exists), then falls back
 * to `?mode=ro&immutable=1` when WAL header is present without an active -shm file.
 */
export function openReadOnlyDb(dbPath) {
  if (!dbPath || !existsSync(dbPath)) return null;
  const applyPragma = db => {
    try { db.exec('PRAGMA busy_timeout = 1000'); } catch {}
    return db;
  };
  try {
    return applyPragma(new DatabaseSync(dbPath, { readOnly: true }));
  } catch (err) {
    const msg = String(err?.message || '');
    if (
      msg.includes('unable to open database file') ||
      msg.includes('SQLITE_CANTOPEN') ||
      msg.includes('SQLITE_READONLY') ||
      msg.includes('readonly')
    ) {
      try {
        return applyPragma(new DatabaseSync(`${pathToFileURL(dbPath).href}?mode=ro&immutable=1`, { readOnly: true }));
      } catch {
        return null;
      }
    }
    return null;
  }
}

export function readSessionIndex(indexPath) {
  const map = new Map();
  if (!indexPath || !existsSync(indexPath)) return map;
  try {
    const raw = readFileSync(indexPath, 'utf8');
    for (const line of raw.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed) continue;
      try {
        const item = JSON.parse(trimmed);
        if (item?.id) {
          map.set(item.id, {
            id: item.id,
            threadName: item.thread_name || '',
            updatedAt: item.updated_at || ''
          });
        }
      } catch {}
    }
  } catch {}
  return map;
}

export function parseSourceKind(source, originator) {
  const src = String(source || '').trim();
  const orig = String(originator || '').trim();
  if (src.startsWith('{')) {
    try {
      const parsed = JSON.parse(src);
      if (parsed?.subagent != null) {
        if (parsed.subagent?.other && typeof parsed.subagent.other === 'string') return String(parsed.subagent.other);
        return 'subagent';
      }
      if (parsed?.custom) return String(parsed.custom);
    } catch {}
  }
  if (/codex desktop/i.test(orig) || orig === 'codex_work_desktop') return 'desktop';
  if (orig === 'codex_vscode' || src === 'vscode') return 'vscode';
  if (src === 'cli' || orig === 'codex_cli_rs') return 'cli';
  if (src === 'exec' || orig === 'codex_exec') return 'exec';
  return src || orig || 'unknown';
}

export function listProjects(paths) {
  const db = openReadOnlyDb(paths.stateDb);
  if (!db) return [];
  try {
    return db.prepare('SELECT id, name, metadata, position, created_at_ms, updated_at_ms FROM projects ORDER BY position ASC, created_at_ms DESC').all().map(row => {
      let meta = {};
      try { meta = JSON.parse(row.metadata || '{}'); } catch {}
      return {
        id: row.id,
        name: row.name,
        rootPath: meta.root || meta.path || '',
        position: row.position,
        createdAtMs: row.created_at_ms,
        updatedAtMs: row.updated_at_ms
      };
    });
  } catch {
    return [];
  } finally {
    try { db.close(); } catch {}
  }
}

export function listThreads(paths, { limit = 500, includeArchived = true } = {}) {
  const indexMap = readSessionIndex(paths.sessionIndexFile);
  const db = openReadOnlyDb(paths.stateDb);
  if (!db) return [];
  try {
    const whereClause = includeArchived ? '' : 'WHERE archived = 0';
    const rows = db.prepare(`
      SELECT
        id, rollout_path, created_at, updated_at, created_at_ms, updated_at_ms,
        source, originator, thread_source, model_provider, model, reasoning_effort,
        cwd, title, name, first_user_message, tokens_used, archived, git_branch,
        agent_nickname, agent_role, project_id, cli_version
      FROM threads
      ${whereClause}
      ORDER BY COALESCE(updated_at_ms, updated_at * 1000) DESC
      LIMIT ?
    `).all(limit);

    return rows.map(r => {
      const idx = indexMap.get(r.id);
      const displayTitle = idx?.threadName || r.name || r.title || r.first_user_message?.slice(0, 80) || r.id;
      return {
        id: r.id,
        rolloutPath: r.rollout_path || '',
        createdAtMs: r.created_at_ms ?? (r.created_at ? r.created_at * 1000 : 0),
        updatedAtMs: r.updated_at_ms ?? (r.updated_at ? r.updated_at * 1000 : 0),
        source: r.source || '',
        originator: r.originator || '',
        sourceKind: parseSourceKind(r.source, r.originator),
        modelProvider: r.model_provider || 'openai',
        model: r.model || '',
        reasoningEffort: r.reasoning_effort || '',
        cwd: r.cwd || '',
        title: displayTitle,
        firstUserMessage: r.first_user_message || '',
        tokensUsed: Number(r.tokens_used) || 0,
        archived: Boolean(r.archived),
        gitBranch: r.git_branch || '',
        agentNickname: r.agent_nickname || '',
        agentRole: r.agent_role || '',
        projectId: r.project_id || '',
        cliVersion: r.cli_version || ''
      };
    });
  } catch {
    return [];
  } finally {
    try { db.close(); } catch {}
  }
}

export function getThreadMeta(paths, threadId) {
  if (!threadId) return null;
  const indexMap = readSessionIndex(paths.sessionIndexFile);
  const db = openReadOnlyDb(paths.stateDb);
  if (!db) return null;
  try {
    const r = db.prepare(`
      SELECT
        id, rollout_path, created_at, updated_at, created_at_ms, updated_at_ms,
        source, originator, thread_source, model_provider, model, reasoning_effort,
        cwd, title, name, first_user_message, tokens_used, archived, git_branch,
        agent_nickname, agent_role, project_id, cli_version
      FROM threads WHERE id = ?
    `).get(threadId);
    if (!r) return null;
    const idx = indexMap.get(r.id);
    return {
      id: r.id,
      rolloutPath: r.rollout_path || '',
      createdAtMs: r.created_at_ms ?? (r.created_at ? r.created_at * 1000 : 0),
      updatedAtMs: r.updated_at_ms ?? (r.updated_at ? r.updated_at * 1000 : 0),
      source: r.source || '',
      originator: r.originator || '',
      sourceKind: parseSourceKind(r.source, r.originator),
      model: r.model || '',
      reasoningEffort: r.reasoning_effort || '',
      cwd: r.cwd || '',
      title: idx?.threadName || r.name || r.title || r.id,
      tokensUsed: Number(r.tokens_used) || 0,
      archived: Boolean(r.archived),
      gitBranch: r.git_branch || '',
      agentNickname: r.agent_nickname || '',
      agentRole: r.agent_role || '',
      projectId: r.project_id || '',
      cliVersion: r.cli_version || ''
    };
  } catch {
    return null;
  } finally {
    try { db.close(); } catch {}
  }
}

export function getSubagentTree(paths, parentThreadId) {
  if (!parentThreadId) return [];
  const db = openReadOnlyDb(paths.stateDb);
  if (!db) return [];
  try {
    const rows = db.prepare(`
      SELECT
        e.parent_thread_id, e.child_thread_id, e.status,
        t.title, t.name, t.model, t.reasoning_effort, t.tokens_used,
        t.agent_nickname, t.agent_role, t.agent_path, t.rollout_path,
        t.created_at_ms, t.updated_at_ms, t.created_at, t.updated_at
      FROM thread_spawn_edges e
      LEFT JOIN threads t ON t.id = e.child_thread_id
      WHERE e.parent_thread_id = ?
      ORDER BY COALESCE(t.created_at_ms, t.created_at * 1000, 0) ASC
    `).all(parentThreadId);
    return rows.map(r => ({
      parentThreadId: r.parent_thread_id,
      threadId: r.child_thread_id,
      status: r.status || 'unknown',
      title: r.name || r.title || r.agent_nickname || r.child_thread_id,
      model: r.model || '',
      reasoningEffort: r.reasoning_effort || '',
      tokensUsed: Number(r.tokens_used) || 0,
      agentNickname: r.agent_nickname || '',
      agentRole: r.agent_role || '',
      agentPath: r.agent_path || '',
      rolloutPath: r.rollout_path || '',
      createdAtMs: r.created_at_ms ?? (r.created_at ? r.created_at * 1000 : 0),
      updatedAtMs: r.updated_at_ms ?? (r.updated_at ? r.updated_at * 1000 : 0)
    }));
  } catch {
    return [];
  } finally {
    try { db.close(); } catch {}
  }
}

export function getAllSpawnEdges(paths) {
  const db = openReadOnlyDb(paths.stateDb);
  if (!db) return [];
  try {
    return db.prepare('SELECT parent_thread_id, child_thread_id, status FROM thread_spawn_edges').all();
  } catch {
    return [];
  } finally {
    try { db.close(); } catch {}
  }
}

export function getThreadTurnsFromDb(paths, threadId) {
  if (!threadId) return [];
  const db = openReadOnlyDb(paths.threadHistoryDb);
  if (!db) return [];
  try {
    return db.prepare(`
      SELECT turn_id, rollout_ordinal, status, started_at, completed_at, duration_ms
      FROM thread_turns
      WHERE thread_id = ?
      ORDER BY rollout_ordinal ASC
    `).all(threadId);
  } catch {
    return [];
  } finally {
    try { db.close(); } catch {}
  }
}
