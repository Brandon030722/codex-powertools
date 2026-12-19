const MAX_TRACKED_THREADS = 200;
const MAX_TRACKED_SUBAGENTS = 200;
const MAX_SSE_CLIENTS = 64;
const MAX_FIELD_LEN = 256;
const STALE_TTL_MS = 12 * 60 * 60 * 1000;

export function createLiveStateStore({ onUpdate } = {}) {
  const activeThreads = new Map();
  const activeSubagents = new Map();
  const recentEvents = [];
  const sseClients = new Set();
  let unreadFinished = 0;
  let finishedSeq = 0;
  let lastFinishedEvent = null;

  function snapshot() {
    return {
      unreadFinished,
      finishedSeq,
      lastFinishedEvent,
      activeThreads: [...activeThreads.values()].sort((a, b) => b.updatedAt - a.updatedAt),
      activeSubagents: [...activeSubagents.values()].sort((a, b) => b.updatedAt - a.updatedAt),
      recentEvents: recentEvents.slice(-50).reverse()
    };
  }

  function broadcast(type, payload) {
    const chunk = `event: ${type}\ndata: ${JSON.stringify(payload)}\n\n`;
    for (const res of sseClients) {
      if (res.destroyed || res.writableEnded) {
        sseClients.delete(res);
        continue;
      }
      try {
        res.write(chunk);
      } catch {
        sseClients.delete(res);
      }
    }
  }

  function safeStr(v, fallback = '') {
    let s = fallback;
    if (typeof v === 'string') s = v;
    else if (typeof v === 'number' || typeof v === 'boolean') s = String(v);
    return s.length > MAX_FIELD_LEN ? s.slice(0, MAX_FIELD_LEN) : s;
  }

  function pruneMap(map, now, maxSize) {
    for (const [id, entry] of map) {
      if (now - entry.updatedAt > STALE_TTL_MS) map.delete(id);
    }
    if (map.size > maxSize) {
      const oldest = [...map.entries()].sort((a, b) => a[1].updatedAt - b[1].updatedAt);
      for (const [id] of oldest.slice(0, map.size - maxSize)) map.delete(id);
    }
  }

  function ingestEvent(raw) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return snapshot();
    const now = Date.now();
    const eventName = safeStr(raw.hook_event_name || raw.event, 'Unknown') || 'Unknown';
    const threadId = safeStr(raw.session_id || raw.thread_id);
    const agentId = safeStr(raw.agent_id);
    const toolName = safeStr(raw.tool_name);
    const cwd = safeStr(raw.cwd);

    const record = {
      ts: now,
      event: eventName,
      threadId,
      agentId,
      toolName,
      cwd
    };
    recentEvents.push(record);
    if (recentEvents.length > 200) recentEvents.shift();

    if (threadId) {
      let thread = activeThreads.get(threadId);
      if (!thread) {
        thread = {
          threadId,
          cwd,
          status: 'idle',
          currentTool: '',
          toolCount: 0,
          compactions: 0,
          startedAt: now,
          turnStartedAt: now,
          updatedAt: now
        };
        activeThreads.set(threadId, thread);
      }
      thread.updatedAt = now;
      if (cwd) thread.cwd = cwd;

      switch (eventName) {
        case 'SessionStart':
          thread.status = 'idle';
          break;
        case 'UserPromptSubmit':
          thread.status = 'running';
          thread.currentTool = '';
          thread.turnStartedAt = now;
          break;
        case 'PreToolUse':
          thread.status = 'running';
          thread.currentTool = toolName || 'tool';
          thread.toolCount += 1;
          break;
        case 'PostToolUse':
          thread.status = 'running';
          thread.currentTool = '';
          break;
        case 'PreCompact':
          thread.status = 'compacting';
          thread.compactions += 1;
          break;
        case 'PostCompact':
          thread.status = 'running';
          break;
        case 'Stop':
          thread.status = 'completed';
          thread.currentTool = '';
          unreadFinished += 1;
          finishedSeq += 1;
          lastFinishedEvent = {
            seq: finishedSeq,
            threadId,
            durationMs: Math.max(0, now - (thread.turnStartedAt || thread.startedAt || now)),
            toolCount: thread.toolCount || 0,
            ts: now
          };
          break;
        case 'Interrupt':
          thread.status = 'interrupted';
          thread.currentTool = '';
          break;
        default:
          break;
      }
    }

    if (eventName === 'SubagentStart' && (agentId || threadId)) {
      const id = agentId || threadId;
      activeSubagents.set(id, {
        agentId: id,
        parentThreadId: threadId,
        status: 'running',
        startedAt: now,
        updatedAt: now
      });
    } else if (eventName === 'SubagentStop' && (agentId || threadId)) {
      const id = agentId || threadId;
      const existing = activeSubagents.get(id);
      if (existing) {
        existing.status = 'completed';
        existing.updatedAt = now;
      }
    }

    pruneMap(activeThreads, now, MAX_TRACKED_THREADS);
    pruneMap(activeSubagents, now, MAX_TRACKED_SUBAGENTS);

    const snap = snapshot();
    broadcast('live', snap);
    try { onUpdate?.(snap); } catch {}
    return snap;
  }

  function clearUnread() {
    unreadFinished = 0;
    const snap = snapshot();
    broadcast('live', snap);
    try { onUpdate?.(snap); } catch {}
    return snap;
  }

  function addSseClient(res) {
    if (sseClients.size >= MAX_SSE_CLIENTS) {
      const oldest = sseClients.values().next().value;
      if (oldest) {
        sseClients.delete(oldest);
        try { oldest.end(); } catch {}
      }
    }
    sseClients.add(res);
    const cleanup = () => sseClients.delete(res);
    res.once?.('close', cleanup);
    res.once?.('error', cleanup);
    try {
      res.write(`event: live\ndata: ${JSON.stringify(snapshot())}\n\n`);
    } catch {
      cleanup();
    }
    return cleanup;
  }

  function closeAllSseClients() {
    for (const res of sseClients) {
      try { res.end(); } catch {}
    }
    sseClients.clear();
  }

  return {
    ingestEvent,
    clearUnread,
    snapshot,
    addSseClient,
    closeAllSseClients,
    broadcast
  };
}
