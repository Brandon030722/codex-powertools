import { copyFileSync, existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { atomicWriteJson } from './atomic-fs.mjs';

export const HOOK_EVENTS = Object.freeze([
  'SessionStart',
  'UserPromptSubmit',
  'PreToolUse',
  'PostToolUse',
  'Stop',
  'SubagentStart',
  'SubagentStop',
  'PreCompact',
  'PostCompact',
  'Interrupt'
]);

const TOOL_MATCHED_EVENTS = new Set(['PreToolUse', 'PostToolUse']);
export const HOOK_MARKER = 'hook-reporter.mjs';

export function buildReporterCommand(nodeBin, reporterScriptPath) {
  const sq = s => `'${String(s).replace(/'/g, "'\\''")}'`;
  return `${sq(nodeBin)} ${sq(reporterScriptPath)}`;
}

function isPowertoolsCommand(cmd) {
  return typeof cmd === 'string' && cmd.includes(HOOK_MARKER) && (cmd.includes('codex-powertools') || cmd.includes('scripts/hook-reporter.mjs'));
}

export function isPowertoolsHookEntry(entry) {
  if (!entry || typeof entry !== 'object') return false;
  if (isPowertoolsCommand(entry.command)) return true;
  if (Array.isArray(entry.hooks)) {
    return entry.hooks.some(h => isPowertoolsCommand(h?.command));
  }
  return false;
}

function stripPowertoolsFromEntry(entry) {
  if (!entry || typeof entry !== 'object') return { entry, changed: false };
  if (isPowertoolsCommand(entry.command)) return { entry: null, changed: true };
  if (Array.isArray(entry.hooks)) {
    const remaining = entry.hooks.filter(h => !isPowertoolsCommand(h?.command));
    if (remaining.length === entry.hooks.length) return { entry, changed: false };
    if (remaining.length === 0) return { entry: null, changed: true };
    return { entry: { ...entry, hooks: remaining }, changed: true };
  }
  return { entry, changed: false };
}

function parseHooksJsonStrict(raw) {
  const clean = String(raw || '').replace(/^\uFEFF/, '');
  if (!clean.trim()) return { hooks: {} };
  const parsed = JSON.parse(clean);
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('hooks.json must contain a JSON object');
  }
  return parsed;
}

export function mergeHooksConfig(existingConfig, command) {
  const base = (existingConfig && typeof existingConfig === 'object' && !Array.isArray(existingConfig))
    ? structuredClone(existingConfig)
    : {};
  if (!base.hooks || typeof base.hooks !== 'object' || Array.isArray(base.hooks)) {
    base.hooks = {};
  }

  for (const eventName of HOOK_EVENTS) {
    const existingList = Array.isArray(base.hooks[eventName]) ? base.hooks[eventName] : [];
    // Keep all non-powertools entries (AND co-located user hooks sharing a matcher object) intact
    const preserved = [];
    for (const entry of existingList) {
      const { entry: kept } = stripPowertoolsFromEntry(entry);
      if (kept) preserved.push(kept);
    }
    const newEntry = {
      ...(TOOL_MATCHED_EVENTS.has(eventName) ? { matcher: '.*' } : {}),
      hooks: [
        {
          type: 'command',
          command,
          timeout: 3
        }
      ]
    };
    base.hooks[eventName] = [...preserved, newEntry];
  }
  return base;
}

export function removePowertoolsHooks(existingConfig) {
  if (!existingConfig || typeof existingConfig !== 'object' || Array.isArray(existingConfig)) {
    return existingConfig || { hooks: {} };
  }
  const next = structuredClone(existingConfig);
  if (!next.hooks || typeof next.hooks !== 'object') return next;
  for (const eventName of Object.keys(next.hooks)) {
    const list = next.hooks[eventName];
    if (!Array.isArray(list)) continue;
    const filtered = [];
    for (const entry of list) {
      const { entry: kept } = stripPowertoolsFromEntry(entry);
      if (kept) filtered.push(kept);
    }
    if (filtered.length) next.hooks[eventName] = filtered;
    else delete next.hooks[eventName];
  }
  return next;
}

export function installHooksFile({ hooksJsonPath, nodeBin, reporterScriptPath }) {
  let current = { hooks: {} };
  if (existsSync(hooksJsonPath)) {
    const raw = readFileSync(hooksJsonPath, 'utf8');
    if (raw.replace(/^\uFEFF/, '').trim()) {
      current = parseHooksJsonStrict(raw);
    }
    const backupPath = `${hooksJsonPath}.codex-powertools.bak`;
    if (!existsSync(backupPath)) {
      copyFileSync(hooksJsonPath, backupPath);
    }
  }
  const command = buildReporterCommand(nodeBin, reporterScriptPath);
  const merged = mergeHooksConfig(current, command);
  atomicWriteJson(hooksJsonPath, merged);
  return merged;
}

export function uninstallHooksFile({ hooksJsonPath }) {
  if (!existsSync(hooksJsonPath)) return { changed: false };
  const raw = readFileSync(hooksJsonPath, 'utf8');
  if (!raw.replace(/^\uFEFF/, '').trim()) return { changed: false };
  const current = parseHooksJsonStrict(raw);
  const next = removePowertoolsHooks(current);
  const changed = JSON.stringify(current) !== JSON.stringify(next);
  if (changed) atomicWriteJson(hooksJsonPath, next);
  return { changed };
}

export function inspectHooksStatus(hooksJsonPath) {
  if (!existsSync(hooksJsonPath)) return { installed: false, events: 0, totalOtherEntries: 0 };
  try {
    const parsed = parseHooksJsonStrict(readFileSync(hooksJsonPath, 'utf8'));
    const hooks = parsed?.hooks || {};
    let installedEvents = 0;
    let otherEntries = 0;
    for (const list of Object.values(hooks)) {
      if (!Array.isArray(list)) continue;
      if (list.some(isPowertoolsHookEntry)) installedEvents++;
      for (const e of list) {
        const { entry: kept } = stripPowertoolsFromEntry(e);
        if (kept) otherEntries += 1;
      }
    }
    return {
      installed: installedEvents > 0,
      events: installedEvents,
      totalOtherEntries: otherEntries
    };
  } catch {
    return { installed: false, events: 0, totalOtherEntries: 0 };
  }
}
