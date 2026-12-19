export const AI_PROTOCOLS = Object.freeze(['openai', 'openai-responses', 'anthropic', 'gemini']);

function isLikelySkKey(token) {
  if (/^sk-ssh-/i.test(token)) return false;
  if (/^sk-(?:proj|ant|live|test|svcacct|admin)-/i.test(token)) return true;
  const body = token.slice(3);
  // Reject pure lowercase hyphenated prose/identifiers like "sk-skeleton-loading-placeholder"
  if (/^[a-z]+(?:-[a-z]+)+$/.test(body)) return false;
  return /[A-Z0-9]/.test(body) || body.length >= 24;
}

export function redactSensitiveText(text) {
  let out = String(text || '');
  // Full or truncated PEM private key blocks (EOF-terminated when footer is clipped)
  out = out.replace(/-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----[\s\S]*?(?:-----END [A-Z0-9 ]*PRIVATE KEY-----|$)/g, '[REDACTED_PRIVATE_KEY]');
  // Database / HTTP / AMQP URIs with embedded credentials (redacts password even when user:pass@ is present)
  out = out.replace(/((?:postgres(?:ql)?|mysql|mongodb(?:\+srv)?|redis(?:s)?|amqp|https?):\/\/[^:\s/@"']+:)(?:[^@\s/"']+)(@)/gi, '$1[REDACTED_PASS]$2');
  // Bearer tokens (allow +, /, = for Base64/JWT-like tokens)
  out = out.replace(/(Bearer\s+)[A-Za-z0-9._+/=-]{12,}/gi, '$1[REDACTED_TOKEN]');
  // Known provider API keys & tokens
  out = out.replace(/\b((?:AKIA|ASIA)[0-9A-Z]{16}|AIza[0-9A-Za-z_-]{20,}|gh[pousr]_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,}|xox[baprs]-[A-Za-z0-9-]{10,})\b/g, '[REDACTED_KEY]');
  // OpenAI / Anthropic sk-* keys (avoiding sk-ssh-* and pure lowercase hyphenated CSS/JS identifiers)
  out = out.replace(/\bsk-[A-Za-z0-9_-]{16,}/g, m => (isLikelySkKey(m) ? '[REDACTED_KEY]' : m));
  return out;
}

function validateAiBaseUrl(raw) {
  if (typeof raw !== 'string' || !raw.trim()) return { ok: false, error: 'Base URL is required' };
  const clean = raw.trim().replace(/\/+$/, '');
  try {
    const u = new URL(clean);
    if (u.protocol !== 'http:' && u.protocol !== 'https:') {
      return { ok: false, error: 'Base URL must use http or https' };
    }
  } catch {
    return { ok: false, error: 'Invalid Base URL' };
  }
  return { ok: true, base: clean };
}

function buildAnthropicEndpoint(base, suffix) {
  if (base.endsWith(`/${suffix}`)) return base;
  return base.endsWith('/v1') ? `${base}/${suffix}` : `${base}/v1/${suffix}`;
}

export async function testAiProvider(provider) {
  const models = await listAiModels(provider);
  if (models.ok) return { ok: true, modelCount: models.models.length, models: models.models.slice(0, 30) };
  return models;
}

export async function listAiModels(provider) {
  const checked = validateAiBaseUrl(provider?.baseUrl);
  if (!checked.ok) return { ok: false, error: checked.error, models: [] };
  const base = checked.base;
  const headers = {};
  let url = '';

  if (provider.protocol === 'anthropic') {
    url = buildAnthropicEndpoint(base, 'models');
    if (provider.apiKey) headers['x-api-key'] = provider.apiKey;
    headers['anthropic-version'] = '2023-06-01';
  } else if (provider.protocol === 'gemini') {
    url = `${base}/models`;
    if (provider.apiKey) headers['x-goog-api-key'] = provider.apiKey;
  } else {
    url = `${base}/models`;
    if (provider.apiKey) headers.Authorization = `Bearer ${provider.apiKey}`;
  }

  try {
    const res = await fetch(url, { headers, signal: AbortSignal.timeout(8000) });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) return { ok: false, error: redactSensitiveText(data?.error?.message || `HTTP ${res.status}`), models: [] };
    const list = Array.isArray(data?.data)
      ? data.data.map(m => m.id).filter(Boolean)
      : (Array.isArray(data?.models) ? data.models.map(m => String(m.name || m.id || '').replace(/^models\//, '')).filter(Boolean) : []);
    return { ok: true, models: list };
  } catch (err) {
    return { ok: false, error: redactSensitiveText(err?.message || String(err)), models: [] };
  }
}

export async function completeText(provider, { model, systemPrompt = '', userPrompt = '', maxTokens = 2048, timeoutMs = 30_000 } = {}) {
  const chosenModel = model || provider?.defaultModel;
  const checked = validateAiBaseUrl(provider?.baseUrl);
  if (!checked.ok || !chosenModel) {
    throw new Error(!checked.ok ? checked.error : '请先配置自定义 AI 供应商与模型');
  }
  const base = checked.base;
  const headers = { 'Content-Type': 'application/json' };
  let url = '';
  let body = {};

  if (provider.protocol === 'anthropic') {
    url = buildAnthropicEndpoint(base, 'messages');
    if (provider.apiKey) headers['x-api-key'] = provider.apiKey;
    headers['anthropic-version'] = '2023-06-01';
    body = {
      model: chosenModel,
      max_tokens: maxTokens,
      ...(systemPrompt ? { system: systemPrompt } : {}),
      messages: [{ role: 'user', content: userPrompt }]
    };
  } else if (provider.protocol === 'gemini') {
    url = `${base}/models/${encodeURIComponent(chosenModel)}:generateContent`;
    if (provider.apiKey) headers['x-goog-api-key'] = provider.apiKey;
    body = {
      ...(systemPrompt ? { systemInstruction: { parts: [{ text: systemPrompt }] } } : {}),
      contents: [{ role: 'user', parts: [{ text: userPrompt }] }],
      generationConfig: { maxOutputTokens: maxTokens }
    };
  } else if (provider.protocol === 'openai-responses') {
    url = base.endsWith('/responses') ? base : `${base}/responses`;
    if (provider.apiKey) headers.Authorization = `Bearer ${provider.apiKey}`;
    body = {
      model: chosenModel,
      ...(systemPrompt ? { instructions: systemPrompt } : {}),
      input: userPrompt
    };
  } else {
    url = base.endsWith('/chat/completions') ? base : `${base}/chat/completions`;
    if (provider.apiKey) headers.Authorization = `Bearer ${provider.apiKey}`;
    body = {
      model: chosenModel,
      max_tokens: maxTokens,
      messages: [
        ...(systemPrompt ? [{ role: 'system', content: systemPrompt }] : []),
        { role: 'user', content: userPrompt }
      ]
    };
  }

  const res = await fetch(url, {
    method: 'POST',
    headers,
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(timeoutMs)
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(redactSensitiveText(data?.error?.message || `HTTP ${res.status}`));
  }

  if (provider.protocol === 'anthropic') {
    return (data.content || []).map(c => c.text || '').join('\n').trim();
  }
  if (provider.protocol === 'gemini') {
    return (data.candidates?.[0]?.content?.parts || []).map(p => p.text || '').join('\n').trim();
  }
  if (provider.protocol === 'openai-responses') {
    return (data.output_text || (data.output || []).flatMap(o => o.content || []).map(c => c.text || '').join('\n')).trim();
  }
  return String(data.choices?.[0]?.message?.content || '').trim();
}
