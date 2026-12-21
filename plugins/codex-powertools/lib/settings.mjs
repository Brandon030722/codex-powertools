import { statSync } from 'node:fs';
import { readJsonSafe, atomicWriteJson } from './atomic-fs.mjs';
import { DEFAULT_PORT } from './paths.mjs';
import { CURRENCY_META } from './pricing.mjs';
import { CUSTOM_CSS_THEME_ID_RE } from './native-themes.mjs';
import { SUPPORTED_LANGUAGES, UI_LANGUAGES } from './i18n-data.mjs';

export { SUPPORTED_LANGUAGES, UI_LANGUAGES };
export const THEME_MODES = Object.freeze(['auto', 'light', 'dark']);
export const CURRENCIES = Object.freeze(Object.keys(CURRENCY_META));
export const TOKEN_UNITS = Object.freeze(['compact', 'zh']);
export const OVERVIEW_RANGES = Object.freeze(['weeklyQuota', 'today', '24h', 'yesterday', '7d', '30d', 'all']);
export const USER_BUBBLE_PRESETS = Object.freeze(['accent', 'slate', 'ocean', 'sage', 'sand', 'plum', 'custom']);
export const WORKING_BEAM_PALETTES = Object.freeze(['indigo', 'aurora', 'colorful', 'neon', 'accent', 'quota']);
export const SIDEBAR_BEAM_STYLES = Object.freeze(['sweep', 'pulse-inner', 'pulse-outside']);
export const COMPOSER_QUOTA_MODES = Object.freeze(['auto', '5h', 'weekly', 'dual']);
export const UPDATE_CHANNELS = Object.freeze(['stable', 'beta']);
export const SOUND_PRESETS = Object.freeze(['chime', 'warm', 'retro', 'subtle']);

export const DEFAULT_SETTINGS = Object.freeze({
  // 1. 常规与外观
  enabled: true,
  language: 'auto',
  theme: 'auto',
  customFont: '',
  customFontWeight: 0,
  compactLayout: false,
  userBubbleTint: false,
  userBubblePreset: 'accent',
  userBubbleCustomColor: '#6d5ef8',
  userBubbleStrength: 16,
  customCssEnabled: false,
  activeThemeId: 'default',
  customCss: '',

  // 2. 动效与侧栏
  workingComposerBeam: false,
  workingBeamPalette: 'indigo',
  workingBeamSpeed: 1.0,
  composerQuotaHalo: false,
  composerQuotaHaloTone: 'semantic',
  sidebarRunningGlow: true,
  sidebarBeamStyle: 'sweep',
  sidebarMonitorGroup: true,
  sidebarDatePrefix: false,
  hooksUnreadBadge: true,
  rightOverviewPanel: true,
  soundAlerts: true,
  soundPreset: 'chime',
  desktopNotifications: false,
  notifyMinDurationSec: 15,
  conversationOutline: true,
  zenMode: false,

  // 3. 统计与增强
  currency: 'USD',
  tokenUnit: 'compact',
  overviewRange: 'weeklyQuota',
  composerTelemetry: true,
  composerIndicatorTone: 'semantic',
  composerQuotaMode: 'dual',
  composerGitPill: true,
  composerSharpnessPill: true,
  overviewSharpnessCard: true,
  pasteCollapseWarning: false,
  customPricing: {},

  // 4. 网络与代理
  proxyEnabled: false,
  proxyUrl: '',
  proxyBypass: '127.0.0.1,localhost,::1',
  proxyForceHttp1: false,

  // 5. 系统、更新与同步
  port: DEFAULT_PORT,
  cdpEnabled: true,
  macAutoRelaunch: true,
  updateChannel: 'stable',
  autoCheckUpdates: true,
  updateManifestUrl: '',
  syncEnabled: false,
  syncDir: '',
  syncDeviceName: '',
  webdavEnabled: false,
  webdavUrl: '',
  webdavUsername: '',
  webdavRemoteDir: 'codex-powertools',

  // 6. 高级功能 (Beta，默认关闭)
  betaThinkingTranslate: false,
  betaTranslateEngine: 'free',
  betaTranslateMode: 'bilingual',
  betaTranslateTargetLang: 'en',
  betaPromptEnhance: false,
  betaPromptEnhanceHotkey: 'Alt+Shift+E',
  betaPromptEnhanceInstructions: '',
  betaAiProviderId: '',
  betaAiModel: '',
  externalWorkerEnabled: false,
  externalProviders: []
});

const NON_PORTABLE_KEYS = new Set([
  'enabled', 'port', 'cdpEnabled', 'macAutoRelaunch', 'updateManifestUrl', 'proxyEnabled', 'proxyUrl', 'proxyBypass', 'proxyForceHttp1',
  'syncEnabled', 'syncDir', 'syncDeviceName', 'webdavEnabled', 'webdavUrl', 'webdavUsername', 'webdavRemoteDir',
  'externalWorkerEnabled', 'externalProviders', 'betaAiProviderId'
]);

const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

const HEX_RE = /^#[0-9a-fA-F]{6}$/;

export function sanitizeSettingsPatch(patch) {
  if (!patch || typeof patch !== 'object' || Array.isArray(patch)) return {};
  const out = {};

  const boolKeys = [
    'enabled', 'compactLayout', 'userBubbleTint', 'customCssEnabled', 'workingComposerBeam',
    'composerQuotaHalo', 'sidebarRunningGlow', 'sidebarMonitorGroup', 'sidebarDatePrefix',
    'hooksUnreadBadge', 'rightOverviewPanel', 'soundAlerts', 'desktopNotifications',
    'conversationOutline', 'zenMode', 'composerTelemetry', 'composerGitPill',
    'composerSharpnessPill', 'overviewSharpnessCard',
    'pasteCollapseWarning', 'proxyEnabled', 'proxyForceHttp1', 'cdpEnabled', 'macAutoRelaunch',
    'autoCheckUpdates', 'syncEnabled', 'webdavEnabled', 'betaThinkingTranslate',
    'betaPromptEnhance', 'externalWorkerEnabled'
  ];
  for (const k of boolKeys) {
    if (typeof patch[k] === 'boolean') out[k] = patch[k];
  }

  if (SUPPORTED_LANGUAGES.includes(patch.language)) out.language = patch.language;
  if (THEME_MODES.includes(patch.theme)) out.theme = patch.theme;
  if (CURRENCIES.includes(patch.currency)) out.currency = patch.currency;
  if (TOKEN_UNITS.includes(patch.tokenUnit)) out.tokenUnit = patch.tokenUnit;
  if (OVERVIEW_RANGES.includes(patch.overviewRange)) out.overviewRange = patch.overviewRange;
  if (USER_BUBBLE_PRESETS.includes(patch.userBubblePreset)) out.userBubblePreset = patch.userBubblePreset;
  if (WORKING_BEAM_PALETTES.includes(patch.workingBeamPalette)) out.workingBeamPalette = patch.workingBeamPalette;
  if (SIDEBAR_BEAM_STYLES.includes(patch.sidebarBeamStyle)) out.sidebarBeamStyle = patch.sidebarBeamStyle;
  if (COMPOSER_QUOTA_MODES.includes(patch.composerQuotaMode)) out.composerQuotaMode = patch.composerQuotaMode;
  if (UPDATE_CHANNELS.includes(patch.updateChannel)) out.updateChannel = patch.updateChannel;
  if (SOUND_PRESETS.includes(patch.soundPreset)) out.soundPreset = patch.soundPreset;
  if (Number.isInteger(patch.notifyMinDurationSec) && patch.notifyMinDurationSec >= 0 && patch.notifyMinDurationSec <= 600) {
    out.notifyMinDurationSec = patch.notifyMinDurationSec;
  }
  if (['semantic', 'muted'].includes(patch.composerIndicatorTone)) out.composerIndicatorTone = patch.composerIndicatorTone;
  if (['semantic', 'monochrome'].includes(patch.composerQuotaHaloTone)) out.composerQuotaHaloTone = patch.composerQuotaHaloTone;
  if (['free', 'ai'].includes(patch.betaTranslateEngine)) out.betaTranslateEngine = patch.betaTranslateEngine;
  if (['bilingual', 'replace'].includes(patch.betaTranslateMode)) out.betaTranslateMode = patch.betaTranslateMode;
  if (UI_LANGUAGES.includes(patch.betaTranslateTargetLang)) out.betaTranslateTargetLang = patch.betaTranslateTargetLang;

  if (Number.isInteger(patch.port) && patch.port >= 1024 && patch.port <= 65535) out.port = patch.port;
  if (Number.isInteger(patch.customFontWeight) && [0, 300, 400, 500, 600, 700].includes(patch.customFontWeight)) {
    out.customFontWeight = patch.customFontWeight;
  }
  if (typeof patch.userBubbleStrength === 'number' && Number.isFinite(patch.userBubbleStrength)) {
    out.userBubbleStrength = Math.max(8, Math.min(45, Math.round(patch.userBubbleStrength)));
  }
  if (typeof patch.workingBeamSpeed === 'number' && Number.isFinite(patch.workingBeamSpeed)) {
    out.workingBeamSpeed = Math.max(0.25, Math.min(2.0, Number(patch.workingBeamSpeed.toFixed(2))));
  }
  if (typeof patch.userBubbleCustomColor === 'string' && HEX_RE.test(patch.userBubbleCustomColor.trim())) {
    out.userBubbleCustomColor = patch.userBubbleCustomColor.trim();
  }
  if (typeof patch.customFont === 'string') out.customFont = patch.customFont.trim().slice(0, 120);
  if (typeof patch.activeThemeId === 'string' && CUSTOM_CSS_THEME_ID_RE.test(patch.activeThemeId.trim())) {
    out.activeThemeId = patch.activeThemeId.trim();
  }
  if (typeof patch.customCss === 'string') out.customCss = patch.customCss.slice(0, 256 * 1024);
  if (typeof patch.proxyUrl === 'string') {
    const cleanProxy = patch.proxyUrl.trim().slice(0, 512);
    if (!cleanProxy || !/[\s\x00-\x1f\x7f]/.test(cleanProxy)) out.proxyUrl = cleanProxy;
  }
  if (typeof patch.proxyBypass === 'string') {
    const cleanBypass = patch.proxyBypass.trim().slice(0, 512);
    if (!/[\r\n\x00-\x1f\x7f]/.test(cleanBypass)) out.proxyBypass = cleanBypass;
  }
  if (typeof patch.updateManifestUrl === 'string') out.updateManifestUrl = patch.updateManifestUrl.trim().slice(0, 512);
  if (typeof patch.syncDir === 'string') out.syncDir = patch.syncDir.trim().slice(0, 512);
  if (typeof patch.syncDeviceName === 'string') out.syncDeviceName = patch.syncDeviceName.trim().slice(0, 48);
  if (typeof patch.webdavUrl === 'string') out.webdavUrl = patch.webdavUrl.trim().slice(0, 512);
  if (typeof patch.webdavUsername === 'string') out.webdavUsername = patch.webdavUsername.trim().slice(0, 120);
  if (typeof patch.webdavRemoteDir === 'string') out.webdavRemoteDir = patch.webdavRemoteDir.trim().slice(0, 120);
  if (typeof patch.betaPromptEnhanceHotkey === 'string') out.betaPromptEnhanceHotkey = patch.betaPromptEnhanceHotkey.trim().slice(0, 40) || 'Alt+Shift+E';
  if (typeof patch.betaPromptEnhanceInstructions === 'string') out.betaPromptEnhanceInstructions = patch.betaPromptEnhanceInstructions.slice(0, 1000);
  if (typeof patch.betaAiProviderId === 'string') out.betaAiProviderId = patch.betaAiProviderId.trim().slice(0, 64);
  if (typeof patch.betaAiModel === 'string') out.betaAiModel = patch.betaAiModel.trim().slice(0, 128);

  if (patch.customPricing && typeof patch.customPricing === 'object' && !Array.isArray(patch.customPricing)) {
    const cleanPricing = Object.create(null);
    let count = 0;
    for (const [k, v] of Object.entries(patch.customPricing)) {
      if (count >= 64) break;
      if (typeof k !== 'string' || !v || typeof v !== 'object') continue;
      const cleanKey = k.trim().slice(0, 128);
      if (!cleanKey || FORBIDDEN_KEYS.has(cleanKey) || FORBIDDEN_KEYS.has(cleanKey.toLowerCase())) continue;
      const input = Number(v.input);
      const cache = Number(v.cache);
      const output = Number(v.output);
      if (Number.isFinite(input) && input >= 0 && Number.isFinite(output) && output >= 0) {
        cleanPricing[cleanKey] = {
          input,
          cache: Number.isFinite(cache) && cache >= 0 ? cache : input * 0.1,
          output
        };
        count += 1;
      }
    }
    out.customPricing = cleanPricing;
  }

  if (Array.isArray(patch.externalProviders)) {
    out.externalProviders = patch.externalProviders
      .filter(p => p && typeof p.id === 'string' && p.id.trim() && typeof p.protocol === 'string' && typeof p.baseUrl === 'string')
      .slice(0, 16)
      .map(p => ({
        id: p.id.trim().slice(0, 64),
        name: typeof p.name === 'string' ? p.name.trim().slice(0, 80) : p.id.trim(),
        protocol: ['openai', 'openai-responses', 'anthropic', 'gemini'].includes(p.protocol) ? p.protocol : 'openai',
        baseUrl: p.baseUrl.trim().slice(0, 512),
        apiKey: typeof p.apiKey === 'string' ? p.apiKey.trim().slice(0, 512) : '',
        defaultModel: typeof p.defaultModel === 'string' ? p.defaultModel.trim().slice(0, 128) : ''
      }));
  }

  return out;
}

export function maskProxyUrlForClient(raw) {
  const s = typeof raw === 'string' ? raw.trim() : '';
  if (!s) return '';
  try {
    const u = new URL(s);
    if (u.password) {
      u.password = '***';
      return u.href;
    }
    return s;
  } catch {
    return s.replace(/:\/\/([^:\s/@]+):([^@\s/]+)@/, '://$1:***@');
  }
}

export function sanitizeSettingsForClient(settings) {
  const clone = structuredClone(settings || DEFAULT_SETTINGS);
  clone.proxyUrl = maskProxyUrlForClient(clone.proxyUrl);
  if (Array.isArray(clone.externalProviders)) {
    clone.externalProviders = clone.externalProviders.map(p => ({
      ...p,
      hasApiKey: Boolean(p?.apiKey),
      apiKey: ''
    }));
  }
  return clone;
}

function preserveSecretFields(current, patch) {
  if (!patch || typeof patch !== 'object') return patch;
  const next = { ...patch };
  if (typeof next.proxyUrl === 'string' && /:\/\/[^:\s/@]+:\*\*\*@/.test(next.proxyUrl) && current?.proxyUrl) {
    next.proxyUrl = current.proxyUrl;
  }
  if (Array.isArray(next.externalProviders) && Array.isArray(current?.externalProviders)) {
    const byId = new Map(current.externalProviders.map(p => [p.id, p]));
    next.externalProviders = next.externalProviders.map(p => {
      if (!p || typeof p !== 'object') return p;
      const existing = byId.get(String(p.id || '').trim());
      if (existing && (!p.apiKey || p.apiKey === '')) {
        return { ...p, apiKey: existing.apiKey || '' };
      }
      return p;
    });
  }
  return next;
}

export function exportPortableSettings(settings) {
  const out = {};
  for (const [k, v] of Object.entries(settings || {})) {
    if (!NON_PORTABLE_KEYS.has(k)) out[k] = structuredClone(v);
  }
  return {
    format: 'codex-powertools-settings',
    schemaVersion: 2,
    exportedAt: Date.now(),
    settings: out
  };
}

export function importPortableSettings(payload) {
  const raw = payload?.settings && typeof payload.settings === 'object' ? payload.settings : payload;
  const sanitized = sanitizeSettingsPatch(raw);
  for (const k of NON_PORTABLE_KEYS) delete sanitized[k];
  return sanitized;
}

export function createSettingsStore(settingsFile) {
  let cache = null;
  let lastMtimeMs = -1;

  function readMtime() {
    try { return statSync(settingsFile).mtimeMs; } catch { return -1; }
  }

  function load() {
    const raw = readJsonSafe(settingsFile, {});
    const clean = sanitizeSettingsPatch(raw);
    cache = { ...structuredClone(DEFAULT_SETTINGS), ...clean };
    lastMtimeMs = readMtime();
    return cache;
  }

  function ensureFresh() {
    if (!cache || readMtime() !== lastMtimeMs) return load();
    return cache;
  }

  return {
    get() {
      return structuredClone(ensureFresh());
    },
    reload() {
      return structuredClone(load());
    },
    set(patch) {
      const current = ensureFresh();
      const mergedPatch = preserveSecretFields(current, patch);
      const sanitized = sanitizeSettingsPatch(mergedPatch);
      const next = { ...structuredClone(current), ...sanitized };
      atomicWriteJson(settingsFile, next, { mode: 0o600 });
      cache = next;
      lastMtimeMs = readMtime();
      return structuredClone(cache);
    },
    reset() {
      const next = structuredClone(DEFAULT_SETTINGS);
      atomicWriteJson(settingsFile, next, { mode: 0o600 });
      cache = next;
      lastMtimeMs = readMtime();
      return structuredClone(cache);
    }
  };
}
