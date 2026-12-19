import { execFile } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { completeText, redactSensitiveText } from './ai-provider.mjs';

const execFileAsync = promisify(execFile);

function safeStr(v) {
  if (typeof v === 'string') return v;
  if (typeof v === 'number' || typeof v === 'boolean') return String(v);
  return '';
}

export async function buildWorkspaceContext(cwd) {
  const safeCwd = safeStr(cwd).trim();
  if (!safeCwd || !existsSync(safeCwd)) return '';
  const chunks = [];
  try {
    const entries = readdirSync(safeCwd).filter(n => !n.startsWith('.')).slice(0, 25);
    if (entries.length) chunks.push(`Top-level files: ${entries.join(', ')}`);
  } catch {}
  for (const ruleName of ['AGENTS.md', 'CLAUDE.md']) {
    const p = join(safeCwd, ruleName);
    if (existsSync(p)) {
      try {
        const text = redactSensitiveText(readFileSync(p, 'utf8')).slice(0, 1200);
        if (text) chunks.push(`${ruleName}:\n${text}`);
      } catch {}
      break;
    }
  }
  try {
    const { stdout } = await execFileAsync('git', ['status', '--short'], { cwd: safeCwd, timeout: 1000 });
    if (stdout.trim()) chunks.push(`Git changes:\n${stdout.trim().slice(0, 600)}`);
  } catch {}
  return chunks.join('\n\n');
}

export async function enhancePrompt({ settings, draft, cwd = '' } = {}) {
  const cleanDraft = redactSensitiveText(safeStr(draft).trim()).slice(0, 8000);
  if (!cleanDraft) return { ok: false, error: '输入框内容为空' };
  const provider = (settings?.externalProviders || []).find(p => p.id === settings.betaAiProviderId) ||
    (settings?.externalProviders || [])[0];
  if (!provider) {
    return { ok: false, error: '请先在「高级功能 (Beta)」中添加自定义 AI 供应商' };
  }

  const started = Date.now();
  const wsContext = await buildWorkspaceContext(cwd);
  const customHint = String(settings?.betaPromptEnhanceInstructions || '').trim().slice(0, 600);

  const systemPrompt = [
    'You are a prompt-refinement assistant for a coding agent.',
    'Rewrite the user draft so it is clearer, better structured, and actionable while preserving all intent, constraints, and language (Chinese/English).',
    'Output ONLY the improved prompt text without preamble, markdown fences, or meta commentary.',
    customHint ? `Additional user instructions: ${customHint}` : ''
  ].filter(Boolean).join('\n');

  const userPrompt = [
    wsContext ? `<workspace_context>\n${wsContext}\n</workspace_context>` : '',
    `<draft>\n${cleanDraft}\n</draft>`
  ].filter(Boolean).join('\n\n');

  const enhanced = await completeText(provider, {
    model: settings.betaAiModel || provider.defaultModel,
    systemPrompt,
    userPrompt,
    maxTokens: 2048,
    timeoutMs: 30_000
  });

  if (!enhanced) return { ok: false, error: '模型返回为空' };
  return {
    ok: true,
    enhanced,
    model: settings.betaAiModel || provider.defaultModel,
    durationMs: Date.now() - started
  };
}
