import { atomicWriteJson, readJsonSafe } from './atomic-fs.mjs';

export const CURRENCY_META = Object.freeze({
  USD: { symbol: '$', decimals: 2 },
  CNY: { symbol: '¥', decimals: 2 },
  HKD: { symbol: 'HK$', decimals: 2 },
  TWD: { symbol: 'NT$', decimals: 0 },
  EUR: { symbol: '€', decimals: 2 },
  GBP: { symbol: '£', decimals: 2 },
  JPY: { symbol: '¥', decimals: 0 },
  KRW: { symbol: '₩', decimals: 0 },
  THB: { symbol: '฿', decimals: 2 },
  SGD: { symbol: 'S$', decimals: 2 },
  CAD: { symbol: 'C$', decimals: 2 },
  AUD: { symbol: 'A$', decimals: 2 },
  BRL: { symbol: 'R$', decimals: 2 },
  TRY: { symbol: '₺', decimals: 2 },
  VND: { symbol: '₫', decimals: 0 },
  RUB: { symbol: '₽', decimals: 2 }
});

export const DEFAULT_FX_RATES = Object.freeze({
  USD: 1,
  CNY: 7.25,
  HKD: 7.8,
  TWD: 32.2,
  EUR: 0.92,
  GBP: 0.79,
  JPY: 152,
  KRW: 1380,
  THB: 34.5,
  SGD: 1.34,
  CAD: 1.38,
  AUD: 1.54,
  BRL: 5.8,
  TRY: 34.5,
  VND: 25400,
  RUB: 96
});

// Reference API prices in USD per 1M tokens.
// `input` = uncached input, `cache` = cached input read, `output` = output (incl. reasoning).
export const BASELINE_RATES = Object.freeze([
  { model: 'gpt-6.3-astra', input: 3.0, cache: 0.30, output: 15.0 },
  { model: 'gpt-6.2-astra', input: 2.5, cache: 0.25, output: 12.5 },
  { model: 'gpt-6.2-sol', input: 1.5, cache: 0.15, output: 7.5 },
  { model: 'gpt-6.1-sol', input: 1.5, cache: 0.15, output: 7.5 },
  { model: 'codex-auto-review', input: 1.5, cache: 0.15, output: 7.5 },
  { model: 'gpt-5.4', input: 2.5, cache: 0.25, output: 15.0 },
  { model: 'gpt-5.3-codex', input: 1.75, cache: 0.175, output: 14.0 },
  { model: 'gpt-5.2-codex', input: 1.75, cache: 0.175, output: 14.0 },
  { model: 'gpt-5.2', input: 1.75, cache: 0.175, output: 14.0 },
  { model: 'gpt-5.1-codex-max', input: 1.25, cache: 0.125, output: 10.0 },
  { model: 'gpt-5.1-codex-mini', input: 0.25, cache: 0.025, output: 2.0 },
  { model: 'gpt-5.1-codex', input: 1.25, cache: 0.125, output: 10.0 },
  { model: 'gpt-5-codex', input: 1.25, cache: 0.125, output: 10.0 },
  { model: 'gpt-5-mini', input: 0.25, cache: 0.025, output: 2.0 },
  { model: 'gpt-5-nano', input: 0.05, cache: 0.005, output: 0.4 },
  { model: 'gpt-5', input: 1.25, cache: 0.125, output: 10.0 },
  { model: 'gpt-4.1-mini', input: 0.4, cache: 0.1, output: 1.6 },
  { model: 'gpt-4.1-nano', input: 0.1, cache: 0.025, output: 0.4 },
  { model: 'gpt-4.1', input: 2.0, cache: 0.5, output: 8.0 },
  { model: 'o3-pro', input: 20.0, cache: 5.0, output: 80.0 },
  { model: 'o3', input: 2.0, cache: 0.5, output: 8.0 },
  { model: 'o4-mini', input: 1.1, cache: 0.275, output: 4.4 },
  { model: 'codex-mini-latest', input: 1.5, cache: 0.375, output: 6.0 }
]);

export function normalizeModelKey(modelName) {
  return String(modelName || '')
    .toLowerCase()
    .replace(/\([^)]*\)/g, '')
    .trim()
    .replace(/\s+/g, '-');
}

export function resolveModelRate(modelName, customPricing = {}) {
  const key = normalizeModelKey(modelName);
  if (!key) return null;

  if (customPricing && typeof customPricing === 'object') {
    const normMap = new Map();
    for (const [k, rate] of Object.entries(customPricing)) {
      if (!rate || typeof rate !== 'object') continue;
      const nk = normalizeModelKey(k);
      if (nk) normMap.set(nk, rate);
    }
    if (normMap.has(key)) return normMap.get(key);
    let bestCustom = null;
    let bestCustomLen = 0;
    for (const [nk, rate] of normMap) {
      if (key.startsWith(`${nk}-`) && nk.length > bestCustomLen) {
        bestCustom = rate;
        bestCustomLen = nk.length;
      }
    }
    if (bestCustom) return bestCustom;
  }

  let best = BASELINE_RATES.find(r => r.model === key) || null;
  if (!best) {
    for (const candidate of BASELINE_RATES) {
      if (key.startsWith(`${candidate.model}-`) && (!best || candidate.model.length > best.model.length)) {
        best = candidate;
      }
    }
  }
  return best;
}

export function estimateRequestCost(req, customPricing = {}) {
  if (!req) return null;
  const rate = resolveModelRate(req.model, customPricing);
  if (!rate) return null;
  const uncached = Math.max(0, Number(req.newInputTokens) || 0);
  const cached = Math.max(0, Number(req.cacheReadTokens) || 0);
  const cacheWrite = Math.max(0, Number(req.cacheWriteTokens) || 0);
  const output = Math.max(0, Number(req.outputTokens) || 0);
  const cost = (
    uncached * rate.input +
    cached * rate.cache +
    cacheWrite * (rate.cacheWrite ?? rate.input * 1.25) +
    output * rate.output
  ) / 1e6;
  return Number.isFinite(cost) ? cost : null;
}

export function estimateCacheSavingsUsd(requests = [], customPricing = {}) {
  let savings = 0;
  for (const req of requests) {
    const cached = Math.max(0, Number(req?.cacheReadTokens) || 0);
    if (!cached) continue;
    const rate = resolveModelRate(req.model, customPricing);
    if (!rate) continue;
    const inputRate = Number(rate.input);
    const cacheRate = Number.isFinite(Number(rate.cache)) ? Number(rate.cache) : inputRate * 0.1;
    if (!Number.isFinite(inputRate) || !Number.isFinite(cacheRate)) continue;
    const delta = Math.max(0, inputRate - cacheRate);
    savings += (cached * delta) / 1e6;
  }
  return Number.isFinite(savings) ? savings : 0;
}

export function createExchangeRateStore(fxCacheFile) {
  let state = readJsonSafe(fxCacheFile, { rates: { ...DEFAULT_FX_RATES }, updatedAt: 0 });

  async function refresh() {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 4000);
    try {
      const res = await fetch('https://open.er-api.com/v6/latest/USD', { signal: controller.signal });
      if (!res.ok) return state;
      const data = await res.json();
      if (data?.rates && typeof data.rates === 'object') {
        const nextRates = { USD: 1 };
        for (const code of Object.keys(CURRENCY_META)) {
          const val = Number(data.rates[code]);
          nextRates[code] = Number.isFinite(val) && val > 0 ? val : DEFAULT_FX_RATES[code];
        }
        state = { rates: nextRates, updatedAt: Date.now() };
        atomicWriteJson(fxCacheFile, state, { mode: 0o600 });
      }
    } catch {} finally {
      clearTimeout(timer);
    }
    return state;
  }

  return {
    getRates() {
      return { ...DEFAULT_FX_RATES, ...(state?.rates || {}) };
    },
    getRate(currency = 'USD') {
      const rates = this.getRates();
      return rates[currency] ?? 1;
    },
    refresh
  };
}
