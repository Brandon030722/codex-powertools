import { atomicWriteJson, readJsonSafe } from './atomic-fs.mjs';

export const MAX_CUSTOM_PROMPTS = 100;
const PROMPT_ID_RE = /^[a-z0-9][a-z0-9_-]{0,63}$/i;

export const BUILTIN_PROMPTS = Object.freeze([
  {
    id: 'builtin-strict-review',
    title: '严格代码审查 (Strict Review)',
    category: 'review',
    builtin: true,
    tags: ['review', 'security', 'diff'],
    content: '请对当前分支 {{branch}}（仓库 {{project}}）的改动做一次高标准的资深工程师 Code Review：\n1. 逐项检查正确性、边界条件、竞态、错误吞没和资源泄漏；\n2. 检查安全隐患（路径穿越、命令注入、XSS、密钥泄露）；\n3. 给出按严重程度分级（Critical / Major / Minor）的精简修复建议。'
  },
  {
    id: 'builtin-plan-first',
    title: '先出方案再动手 (Plan Before Edit)',
    category: 'architecture',
    builtin: true,
    tags: ['plan', 'design'],
    content: '请先只读调研 {{cwd}} 中的相关模块，不要直接改文件。输出一份简洁的执行方案：\n- 根因与影响范围\n- 拟修改的文件与接口契约\n- 需要同步补充的测试与验收方式\n待我确认后再开始编码。'
  },
  {
    id: 'builtin-edge-tests',
    title: '补齐边界单元测试 (Edge-Case Tests)',
    category: 'testing',
    builtin: true,
    tags: ['test', 'edge'],
    content: '请针对当前 {{project}}（分支 {{branch}}）的核心逻辑补齐高质量单元测试，重点覆盖：空输入/超长输入、并发竞争、非法字符与路径、异常回滚以及缓存失效边界，并在最后跑通全部测试。'
  },
  {
    id: 'builtin-root-cause',
    title: '根因定位排查 (Root-Cause Hunt)',
    category: 'debug',
    builtin: true,
    tags: ['debug', 'trace'],
    content: '请用证据链定位当前问题的根本原因（不要猜或打补丁掩盖）：\n1. 先复现问题或从日志/状态数据库核实症状；\n2. 沿着调用栈追到最早出错的状态源头；\n3. 修复根因并补一条能复现旧 Bug 的回归测试。'
  },
  {
    id: 'builtin-perf-audit',
    title: '延迟与性能瓶颈审计 (Perf Audit)',
    category: 'performance',
    builtin: true,
    tags: ['perf', 'latency', 'memory'],
    content: '请审计 {{project}} 的延迟与内存热点：检查冷启动/热路径耗时、重复 I/O 与同步阻塞、无界缓存泄漏以及事件循环抖动，并附上优化前后的量化对比基准。'
  },
  {
    id: 'builtin-pr-summary',
    title: '生成 PR 变更摘要 (PR Summary)',
    category: 'git',
    builtin: true,
    tags: ['git', 'pr', 'summary'],
    content: '请基于当前分支 {{branch}} 相对主干的 diff 与提交记录，生成一份结构化 PR 说明（背景动机、核心改动清单、风险与兼容性说明、测试验证结果）。'
  },
  {
    id: 'builtin-refactor-clean',
    title: '去重重构与可读性打磨 (Clean Refactor)',
    category: 'refactor',
    builtin: true,
    tags: ['clean', 'refactor'],
    content: '请在保持对外行为和已有注释 100% 不变的前提下，重构刚才修改的模块：消除重复逻辑、拆分过长函数、统一分支映射表，确保达到零冗余、可直接合入的质量。'
  },
  {
    id: 'builtin-zh-doc',
    title: '中文技术文档 / README 润色',
    category: 'docs',
    builtin: true,
    tags: ['docs', 'zh'],
    content: '请为 {{project}} 编写清晰、克制、工程化的中文使用说明与架构概览（{{date}}），附真实路径、配置项说明、常用命令与故障排查表。'
  }
]);

export function renderPromptTemplate(template, vars = {}) {
  const now = new Date();
  const dateStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  const map = {
    branch: String(vars.branch || 'main'),
    cwd: String(vars.cwd || ''),
    project: String(vars.project || (vars.cwd ? vars.cwd.split('/').filter(Boolean).pop() : 'workspace')),
    model: String(vars.model || 'codex'),
    date: String(vars.date || dateStr)
  };
  return String(template || '').replace(/\{\{\s*(branch|cwd|project|model|date)\s*\}\}/g, (_, k) => map[k] ?? '');
}

export function createPromptStore(promptsFile) {
  function readCustom() {
    const raw = readJsonSafe(promptsFile, []);
    if (!Array.isArray(raw)) return [];
    return raw.filter(p => p && typeof p.id === 'string' && typeof p.title === 'string' && typeof p.content === 'string');
  }

  function list() {
    const custom = readCustom().map(p => ({ ...p, builtin: false }));
    return [...BUILTIN_PROMPTS, ...custom];
  }

  function safeStr(v, fallback = '') {
    if (typeof v === 'string') return v;
    if (typeof v === 'number' || typeof v === 'boolean') return String(v);
    return fallback;
  }

  function save(input = {}) {
    if (!input || typeof input !== 'object' || Array.isArray(input)) {
      throw new Error('无效的提示词数据');
    }
    const title = safeStr(input.title).trim().slice(0, 80);
    const content = safeStr(input.content).trim().slice(0, 16000);
    if (!title) throw new Error('提示词标题不能为空');
    if (!content) throw new Error('提示词内容不能为空');
    const category = safeStr(input.category, 'custom').trim().slice(0, 32) || 'custom';
    const tags = Array.isArray(input.tags)
      ? input.tags.map(t => safeStr(t).trim().slice(0, 24)).filter(Boolean).slice(0, 8)
      : [];

    let id = safeStr(input.id).trim();
    if (!id) {
      id = `custom-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
    }
    if (!PROMPT_ID_RE.test(id)) throw new Error('非法的提示词 ID');
    if (BUILTIN_PROMPTS.some(b => b.id === id)) throw new Error('内置提示词不可覆盖，请另存为新条目');

    const current = readCustom();
    const idx = current.findIndex(p => p.id === id);
    if (idx === -1 && current.length >= MAX_CUSTOM_PROMPTS) {
      throw new Error(`最多保存 ${MAX_CUSTOM_PROMPTS} 条自定义提示词`);
    }
    const item = {
      id,
      title,
      category,
      tags,
      content,
      updatedAt: Date.now()
    };
    if (idx >= 0) current[idx] = item;
    else current.unshift(item);

    atomicWriteJson(promptsFile, current, { mode: 0o600 });
    return { ok: true, prompt: { ...item, builtin: false }, prompts: list() };
  }

  function remove(id) {
    const cleanId = safeStr(id).trim();
    if (!cleanId) throw new Error('缺少提示词 ID');
    if (BUILTIN_PROMPTS.some(b => b.id === cleanId)) {
      throw new Error('内置提示词不可删除');
    }
    const current = readCustom();
    const next = current.filter(p => p.id !== cleanId);
    if (next.length === current.length) {
      throw new Error('提示词不存在');
    }
    atomicWriteJson(promptsFile, next, { mode: 0o600 });
    return { ok: true, prompts: list() };
  }

  return { list, save, remove };
}
