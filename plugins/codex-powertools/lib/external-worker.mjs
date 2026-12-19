import { spawn } from 'node:child_process';
import { statSync } from 'node:fs';
import { redactSensitiveText } from './ai-provider.mjs';

const MAX_OUTPUT_CHARS = 32 * 1024;
const DEFAULT_TIMEOUT_MS = 90_000;
const SAFE_MODEL_RE = /^[a-zA-Z0-9._:/@-]{1,128}$/;

function safeCwdDir(cwd) {
  if (typeof cwd !== 'string' || !cwd.trim()) return process.cwd();
  try {
    return statSync(cwd.trim()).isDirectory() ? cwd.trim() : process.cwd();
  } catch {
    return process.cwd();
  }
}

function runCli(bin, args, { cwd, timeoutMs = DEFAULT_TIMEOUT_MS } = {}) {
  return new Promise(resolve => {
    let stdout = '';
    let stderr = '';
    let settled = false;
    let killTimer = null;
    const child = spawn(bin, args, {
      cwd: safeCwdDir(cwd),
      stdio: ['ignore', 'pipe', 'pipe'],
      windowsHide: true,
      shell: false
    });
    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      try { child.kill('SIGTERM'); } catch {}
      killTimer = setTimeout(() => {
        try { child.kill('SIGKILL'); } catch {}
      }, 2000);
      killTimer.unref?.();
      resolve({ ok: false, exitCode: -1, stdout, stderr: `${stderr}\n[timeout after ${timeoutMs}ms]`.trim() });
    }, timeoutMs);
    timer.unref?.();

    child.stdout?.setEncoding('utf8');
    child.stdout?.on('data', d => {
      if (stdout.length < MAX_OUTPUT_CHARS) stdout += d.slice(0, MAX_OUTPUT_CHARS - stdout.length);
    });
    child.stderr?.setEncoding('utf8');
    child.stderr?.on('data', d => {
      if (stderr.length < 8192) stderr += d.slice(0, 8192 - stderr.length);
    });
    child.once('error', err => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (killTimer) clearTimeout(killTimer);
      resolve({ ok: false, exitCode: -1, stdout, stderr: err?.message || String(err) });
    });
    child.once('close', code => {
      if (killTimer) clearTimeout(killTimer);
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve({ ok: code === 0, exitCode: code ?? -1, stdout: stdout.trim(), stderr: stderr.trim() });
    });
  });
}

async function runCustomProvider(provider, { prompt, model, timeoutMs = DEFAULT_TIMEOUT_MS }) {
  const chosenModel = model || provider.defaultModel;
  if (!chosenModel) return { ok: false, error: 'No model specified for external provider' };
  if (typeof provider.baseUrl !== 'string' || !provider.baseUrl.trim()) {
    return { ok: false, error: 'Invalid baseUrl for external provider' };
  }
  const base = provider.baseUrl.trim().replace(/\/+$/, '');
  try {
    const parsed = new URL(base);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return { ok: false, error: 'External provider baseUrl must use http or https' };
    }
  } catch {
    return { ok: false, error: 'Invalid baseUrl for external provider' };
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    let url = '';
    const headers = { 'Content-Type': 'application/json' };
    let body = {};

    if (provider.protocol === 'anthropic') {
      url = base.endsWith('/messages') ? base : (base.endsWith('/v1') ? `${base}/messages` : `${base}/v1/messages`);
      if (provider.apiKey) headers['x-api-key'] = provider.apiKey;
      headers['anthropic-version'] = '2023-06-01';
      body = { model: chosenModel, max_tokens: 4096, messages: [{ role: 'user', content: prompt }] };
    } else if (provider.protocol === 'gemini') {
      url = `${base}/models/${encodeURIComponent(chosenModel)}:generateContent`;
      if (provider.apiKey) headers['x-goog-api-key'] = provider.apiKey;
      body = { contents: [{ role: 'user', parts: [{ text: prompt }] }] };
    } else if (provider.protocol === 'openai-responses') {
      url = base.endsWith('/responses') ? base : `${base}/responses`;
      if (provider.apiKey) headers.Authorization = `Bearer ${provider.apiKey}`;
      body = { model: chosenModel, input: prompt };
    } else {
      url = base.endsWith('/chat/completions') ? base : `${base}/chat/completions`;
      if (provider.apiKey) headers.Authorization = `Bearer ${provider.apiKey}`;
      body = { model: chosenModel, messages: [{ role: 'user', content: prompt }] };
    }

    const res = await fetch(url, { method: 'POST', headers, body: JSON.stringify(body), signal: controller.signal });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      return { ok: false, error: redactSensitiveText(data?.error?.message || `HTTP ${res.status}`) };
    }

    let text = '';
    if (provider.protocol === 'anthropic') {
      text = (data.content || []).map(c => c.text || '').join('\n');
    } else if (provider.protocol === 'gemini') {
      text = (data.candidates?.[0]?.content?.parts || []).map(p => p.text || '').join('\n');
    } else if (provider.protocol === 'openai-responses') {
      text = data.output_text || (data.output || []).flatMap(o => o.content || []).map(c => c.text || '').join('\n');
    } else {
      text = data.choices?.[0]?.message?.content || '';
    }
    return { ok: true, output: String(text).slice(0, MAX_OUTPUT_CHARS), model: chosenModel };
  } catch (err) {
    return { ok: false, error: redactSensitiveText(err?.message || String(err)) };
  } finally {
    clearTimeout(timer);
  }
}

export async function runExternalWorker({ settings, target = 'claude', prompt, model = '', cwd = process.cwd(), readOnly = true }) {
  if (!settings?.externalWorkerEnabled) {
    return {
      ok: false,
      disabled: true,
      error: 'External workers are opt-in and currently disabled. Enable "externalWorkerEnabled" in Powertools Settings.'
    };
  }
  const cleanPrompt = String(prompt || '').trim();
  if (!cleanPrompt) return { ok: false, error: 'Prompt is required' };
  const cleanModel = typeof model === 'string' ? model.trim() : '';
  if (cleanModel && (cleanModel.startsWith('-') || !SAFE_MODEL_RE.test(cleanModel))) {
    return { ok: false, error: 'Invalid model identifier' };
  }

  if (target === 'claude') {
    const args = ['-p', '--output-format', 'text'];
    if (cleanModel) args.push('--model', cleanModel);
    if (readOnly) args.push('--permission-mode', 'plan');
    args.push('--', cleanPrompt);
    const res = await runCli('claude', args, { cwd });
    return { target: 'claude', ...res, output: res.stdout || res.stderr };
  }

  if (target === 'agy') {
    if (readOnly) {
      return {
        ok: false,
        target: 'agy',
        error: 'The "agy" CLI worker does not guarantee a read-only flag; pass readOnly: false explicitly or use "claude".'
      };
    }
    const args = ['run'];
    if (cleanModel) args.push('--model', cleanModel);
    args.push('--', cleanPrompt);
    const res = await runCli('agy', args, { cwd });
    return { target: 'agy', ...res, output: res.stdout || res.stderr };
  }

  const provider = (settings.externalProviders || []).find(p => p.id === target || p.name === target);
  if (!provider) {
    return { ok: false, error: `Unknown external worker target "${target}". Use "claude", "agy", or a configured provider ID.` };
  }
  return { target: provider.id, ...(await runCustomProvider(provider, { prompt: cleanPrompt, model: cleanModel })) };
}
