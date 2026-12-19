import { execFile } from 'node:child_process';
import { statSync } from 'node:fs';
import { basename } from 'node:path';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);
const GIT_TIMEOUT_MS = 1800;
const GIT_CACHE_TTL_MS = 12000;
const SAFE_BRANCH_RE = /^[^\x00-\x1f\x7f ~^:?*\[\\]+$/;
const gitInfoCache = new Map();

function isExistingDir(p) {
  if (!p) return false;
  try {
    return statSync(p).isDirectory();
  } catch {
    return false;
  }
}

function safeStr(v) {
  if (typeof v === 'string') return v;
  if (typeof v === 'number' || typeof v === 'boolean') return String(v);
  return '';
}

export function invalidateGitCache(cwd, root = '') {
  const clean = safeStr(cwd);
  if (!clean && !root) {
    gitInfoCache.clear();
    return;
  }
  if (clean) gitInfoCache.delete(clean);
  if (root) {
    for (const [k, v] of gitInfoCache) {
      if (v?.value?.root === root || k === root) gitInfoCache.delete(k);
    }
  }
}

async function runGit(cwd, args) {
  const { stdout } = await execFileAsync('git', args, {
    cwd,
    timeout: GIT_TIMEOUT_MS,
    maxBuffer: 256 * 1024,
    env: { ...process.env, GIT_TERMINAL_PROMPT: '0' }
  });
  return String(stdout || '');
}

export function parseWorktreePorcelain(raw) {
  const entries = [];
  let cur = null;
  for (const line of String(raw || '').split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed) {
      if (cur) entries.push(cur);
      cur = null;
      continue;
    }
    if (trimmed.startsWith('worktree ')) {
      if (cur) entries.push(cur);
      cur = { path: trimmed.slice('worktree '.length).trim(), branch: '' };
    } else if (cur && trimmed.startsWith('branch refs/heads/')) {
      cur.branch = trimmed.slice('branch refs/heads/'.length).trim();
    }
  }
  if (cur) entries.push(cur);
  return entries;
}

export async function inspectGitWorkspace(cwd, { profiler } = {}) {
  const safeCwd = safeStr(cwd).trim();
  if (!isExistingDir(safeCwd)) return { isRepo: false };
  const cached = gitInfoCache.get(safeCwd);
  if (cached && Date.now() - cached.ts <= GIT_CACHE_TTL_MS) {
    profiler?.recordCache?.('git', true);
    return cached.value;
  }
  profiler?.recordCache?.('git', false);
  try {
    const root = (await runGit(safeCwd, ['rev-parse', '--show-toplevel'])).trim();
    const branch = (await runGit(safeCwd, ['rev-parse', '--abbrev-ref', 'HEAD'])).trim();
    const headSha = (await runGit(safeCwd, ['rev-parse', '--short', 'HEAD'])).trim();
    const statusRaw = await runGit(safeCwd, ['status', '--porcelain']);
    const dirtyCount = statusRaw ? statusRaw.trim().split(/\r?\n/).filter(Boolean).length : 0;
    const value = {
      isRepo: true,
      root,
      repoName: basename(root),
      branch,
      headSha,
      dirtyCount
    };
    gitInfoCache.set(safeCwd, { ts: Date.now(), value });
    if (gitInfoCache.size > 64) {
      const oldest = gitInfoCache.keys().next().value;
      if (oldest) gitInfoCache.delete(oldest);
    }
    return value;
  } catch {
    return { isRepo: false };
  }
}

export async function listGitBranches(cwd) {
  const safeCwd = safeStr(cwd).trim();
  if (!isExistingDir(safeCwd)) return { isRepo: false, branches: [] };
  try {
    const root = (await runGit(safeCwd, ['rev-parse', '--show-toplevel'])).trim();
    const wtRaw = await runGit(safeCwd, ['worktree', 'list', '--porcelain']).catch(() => '');
    const worktrees = parseWorktreePorcelain(wtRaw);
    const currentPathNorm = root;
    const occupiedMap = new Map();
    for (const wt of worktrees) {
      if (wt.branch && wt.path !== currentPathNorm) {
        occupiedMap.set(wt.branch, wt.path);
      }
    }

    const fmt = '%(HEAD)%09%(refname:short)%09%(upstream:short)%09%(committerdate:relative)';
    const raw = await runGit(safeCwd, ['for-each-ref', '--sort=-committerdate', `--format=${fmt}`, 'refs/heads']);
    const branches = raw.split(/\r?\n/).filter(Boolean).map(line => {
      const [head, name, upstream, relDate] = line.split('\t');
      return {
        name,
        current: head === '*',
        upstream: upstream || '',
        relDate: relDate || '',
        occupiedByWorktree: occupiedMap.get(name) || ''
      };
    });
    return {
      isRepo: true,
      root,
      repoName: basename(root),
      branches
    };
  } catch (err) {
    return { isRepo: false, error: err?.message || String(err), branches: [] };
  }
}

export async function switchGitBranch(cwd, branchName) {
  const safeCwd = safeStr(cwd).trim();
  const clean = safeStr(branchName).trim();
  if (!clean || clean.startsWith('-') || !SAFE_BRANCH_RE.test(clean) || clean.includes('..')) {
    return { ok: false, error: '无效的分支名称' };
  }
  const info = await listGitBranches(safeCwd);
  if (!info.isRepo) return { ok: false, error: '当前目录不是 Git 仓库' };
  const target = info.branches.find(b => b.name === clean);
  if (!target) {
    return { ok: false, error: `分支不存在: ${clean}` };
  }
  if (target.occupiedByWorktree) {
    return { ok: false, error: `分支已被其他 Worktree 占用: ${target.occupiedByWorktree}` };
  }
  try {
    await runGit(safeCwd, ['switch', clean]);
    invalidateGitCache(safeCwd, info.root);
    return { ok: true, branch: clean };
  } catch (err) {
    // Only fall back to `git checkout` on older Git lacking `switch`, NEVER `git checkout -- <branch>` (which discards file edits!)
    const msg = String(err?.stderr || err?.message || '');
    if (/is not a git command/i.test(msg)) {
      try {
        await runGit(safeCwd, ['checkout', '--no-guess', clean]);
        invalidateGitCache(safeCwd, info.root);
        return { ok: true, branch: clean };
      } catch (err2) {
        return { ok: false, error: err2?.message || '切换分支失败' };
      }
    }
    return { ok: false, error: err?.message || '切换分支失败' };
  }
}
