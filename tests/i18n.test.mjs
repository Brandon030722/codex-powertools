import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import {
  UI_LANGUAGES,
  SUPPORTED_LANGUAGES,
  LANGUAGE_META,
  TRANSLATIONS,
  normalizeLanguage,
  resolveLanguage,
  t,
  buildDesktopI18nBootstrap
} from '../plugins/codex-powertools/lib/i18n-data.mjs';
import { sanitizeSettingsPatch, DEFAULT_SETTINGS, createSettingsStore } from '../plugins/codex-powertools/lib/settings.mjs';
import { createTranslator } from '../plugins/codex-powertools/lib/translator.mjs';
import { startPowertoolsServer } from '../plugins/codex-powertools/lib/server.mjs';
import { createLiveStateStore } from '../plugins/codex-powertools/lib/live-state.mjs';
import { createProfiler } from '../plugins/codex-powertools/lib/profiler.mjs';
import { createThemeStore } from '../plugins/codex-powertools/lib/native-themes.mjs';
import { createWebdavSync } from '../plugins/codex-powertools/lib/sync-manager.mjs';

const getVars = str => [...String(str).matchAll(/\{([a-zA-Z0-9_]+)\}/g)].map(m => m[1]).sort();

test('i18n language ordering, exact key parity, placeholder parity, and coverage >= 90%', () => {
  assert.deepEqual(UI_LANGUAGES, ['en', 'zh-CN', 'zh-TW', 'fr', 'ja', 'de', 'pt', 'es']);
  assert.deepEqual(SUPPORTED_LANGUAGES, ['auto', 'en', 'zh-CN', 'zh-TW', 'fr', 'ja', 'de', 'pt', 'es']);

  const en = TRANSLATIONS.en;
  const enKeys = Object.keys(en);
  assert.ok(enKeys.length >= 500, `expected >= 500 keys, got ${enKeys.length}`);

  for (const lang of UI_LANGUAGES) {
    const dict = TRANSLATIONS[lang];
    assert.ok(dict, `missing dict for ${lang}`);
    assert.deepEqual(Object.keys(dict).sort(), [...enKeys].sort(), `key mismatch in ${lang}`);

    for (const k of enKeys) {
      assert.deepEqual(getVars(dict[k]), getVars(en[k]), `placeholder mismatch for ${lang}.${k}`);
    }

    if (lang !== 'en') {
      const diff = enKeys.filter(k => dict[k] !== en[k]).length;
      const ratio = diff / enKeys.length;
      assert.ok(ratio >= 0.9, `${lang} translation coverage too low: ${(ratio * 100).toFixed(1)}%`);
    }
  }

  assert.equal(LANGUAGE_META['zh-TW'].label, '繁體中文');
  assert.equal(TRANSLATIONS['zh-TW'].navOverview, '總覽');
  assert.equal(TRANSLATIONS['zh-TW'].navSettings, '設定');
  assert.equal(TRANSLATIONS['zh-TW'].btnBackToChat, '返回對話');
});

test('resolveLanguage handles auto system locales, Traditional variants, and fallback', () => {
  assert.equal(resolveLanguage('auto', 'en-US'), 'en');
  assert.equal(resolveLanguage('auto', 'zh-CN'), 'zh-CN');
  assert.equal(resolveLanguage('auto', 'zh-SG'), 'zh-CN');
  assert.equal(resolveLanguage('auto', 'zh-Hans-CN'), 'zh-CN');
  assert.equal(resolveLanguage('auto', 'zh-TW'), 'zh-TW');
  assert.equal(resolveLanguage('auto', 'zh-HK'), 'zh-TW');
  assert.equal(resolveLanguage('auto', 'zh-MO'), 'zh-TW');
  assert.equal(resolveLanguage('auto', 'zh-Hant'), 'zh-TW');
  assert.equal(resolveLanguage('auto', 'fr-CA'), 'fr');
  assert.equal(resolveLanguage('auto', 'ja-JP'), 'ja');
  assert.equal(resolveLanguage('auto', 'de-AT'), 'de');
  assert.equal(resolveLanguage('auto', 'pt-BR'), 'pt');
  assert.equal(resolveLanguage('auto', 'es-MX'), 'es');
  assert.equal(resolveLanguage('auto', 'ko-KR'), 'en');
  assert.equal(normalizeLanguage('zh_HK'), 'zh-TW');
  assert.equal(t('ja', 'monRunning', { n: 3 }), '実行中 (3)');
});

test('settings accepts auto + 8 languages and validates betaTranslateTargetLang', () => {
  assert.equal(DEFAULT_SETTINGS.language, 'auto');
  assert.equal(DEFAULT_SETTINGS.betaTranslateTargetLang, 'en');

  for (const lang of SUPPORTED_LANGUAGES) {
    assert.equal(sanitizeSettingsPatch({ language: lang }).language, lang);
  }
  for (const lang of UI_LANGUAGES) {
    assert.equal(sanitizeSettingsPatch({ betaTranslateTargetLang: lang }).betaTranslateTargetLang, lang);
  }
  assert.equal(sanitizeSettingsPatch({ language: 'invalid-xx' }).language, undefined);
  assert.equal(sanitizeSettingsPatch({ betaTranslateTargetLang: 'invalid-xx' }).betaTranslateTargetLang, undefined);
});

test('translator sends accurate gtxCode and aiName for all 8 languages', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'pt-i18n-tr-'));
  const settingsStore = createSettingsStore(join(dir, 'settings.json'));
  const origFetch = globalThis.fetch;
  const seenUrls = [];
  const seenPrompts = [];

  globalThis.fetch = async (url, init) => {
    const sUrl = String(url);
    seenUrls.push(sUrl);
    if (sUrl.includes('translate.googleapis.com')) {
      return new Response(JSON.stringify([[['ok', 'hello']]]), { status: 200, headers: { 'Content-Type': 'application/json' } });
    }
    seenPrompts.push(init?.body ? String(init.body) : '');
    return new Response(JSON.stringify({ choices: [{ message: { content: 'translated' } }] }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' }
    });
  };

  try {
    const translator = createTranslator({ dataDir: dir, settingsStore });

    // Free engine across all 8 languages
    settingsStore.set({ betaTranslateEngine: 'free' });
    for (const lang of UI_LANGUAGES) {
      const res = await translator.translate('hello world', { targetLang: lang });
      assert.equal(res.ok, true, `free translate failed for ${lang}: ${res.error}`);
      const lastUrl = seenUrls[seenUrls.length - 1];
      assert.ok(lastUrl.includes(`tl=${encodeURIComponent(LANGUAGE_META[lang].gtxCode)}`), `expected gtxCode for ${lang} in ${lastUrl}`);
    }

    // Custom AI engine across all 8 languages
    translator.clearCache();
    settingsStore.set({
      betaTranslateEngine: 'ai',
      betaAiProviderId: 'test-prov',
      betaAiModel: 'gpt-test',
      externalProviders: [{
        id: 'test-prov',
        name: 'Test',
        protocol: 'openai',
        baseUrl: 'https://example.test/v1',
        apiKey: 'sk-test-key',
        defaultModel: 'gpt-test'
      }]
    });
    for (const lang of UI_LANGUAGES) {
      const res = await translator.translate('hello world', { targetLang: lang });
      assert.equal(res.ok, true, `ai translate failed for ${lang}: ${res.error}`);
      const lastBody = seenPrompts[seenPrompts.length - 1];
      assert.ok(lastBody.includes(LANGUAGE_META[lang].aiName), `expected aiName ${LANGUAGE_META[lang].aiName} in ${lastBody}`);
    }
  } finally {
    globalThis.fetch = origFetch;
    rmSync(dir, { recursive: true, force: true });
  }
});

test('buildDesktopI18nBootstrap runs cleanly inside an isolated VM context', () => {
  const code = buildDesktopI18nBootstrap();
  const ctx = { navigator: { language: 'zh-HK' } };
  ctx.globalThis = ctx;
  vm.runInNewContext(code, ctx);
  const api = ctx.__codexPowertoolsI18n;
  assert.ok(api);
  assert.deepEqual([...api.UI_LANGUAGES], UI_LANGUAGES);
  assert.equal(api.resolveLanguage('auto'), 'zh-TW');
  assert.equal(api.t('auto', 'navSettings'), '設定');
  assert.equal(api.t('fr', 'navOverview'), 'Aperçu');
  assert.equal(api.t('de', 'navSettings'), 'Einstellungen');
});

test('server serves /lib/i18n-data.mjs cleanly and blocks traversal', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'pt-i18n-srv-'));
  const pluginRoot = resolve(import.meta.dirname, '../plugins/codex-powertools');
  const settingsStore = createSettingsStore(join(dir, 'settings.json'));
  const themeStore = createThemeStore(dir);
  const srv = await startPowertoolsServer({
    paths: { pluginRoot, dataDir: dir, codexHome: dir, sessionsDir: dir, archivedSessionsDir: dir, runtimeFile: join(dir, 'runtime.json') },
    settingsStore,
    scanner: { scanAll: () => [], getThread: () => null },
    quotaTracker: { getCached: () => null, refresh: async () => null, getHistory: () => [] },
    fxStore: { getRates: () => ({ USD: 1 }), refresh: async () => ({ USD: 1 }) },
    liveState: createLiveStateStore(),
    cdpHost: { getStatus: () => ({ mode: 'idle', attachedTargets: 0 }), notifySettingsUpdated: () => {} },
    themeStore,
    compatGuard: { getStatus: () => ({ circuitOpen: false }), retry: () => {} },
    updater: { getStatus: () => ({ status: 'idle' }), checkUpdate: async () => ({ ok: true }), applyUpdate: async () => ({ status: 'idle' }) },
    translator: { translate: async () => ({ ok: false, error: 'disabled' }) },
    webdavSync: createWebdavSync({ dataDir: dir, settingsStore, themeStore }),
    profiler: createProfiler(),
    promptStore: { list: () => [], save: () => ({ ok: true }), remove: () => ({ ok: true }) },
    notifier: { notify: async () => ({ ok: true }), test: async () => ({ ok: true }) },
    analyticsCache: new Map(),
    port: 0
  });
  try {
    const base = `http://127.0.0.1:${srv.port}`;
    const res = await fetch(`${base}/lib/i18n-data.mjs`);
    assert.equal(res.status, 200);
    const ct = res.headers.get('content-type') || '';
    assert.match(ct, /javascript/i);
    const body = await res.text();
    assert.ok(body.includes('export const UI_LANGUAGES'));

    const bad = await fetch(`${base}/lib/../package.json`);
    assert.ok(bad.status === 400 || bad.status === 403 || bad.status === 404, `unexpected status ${bad.status}`);
  } finally {
    await srv.close();
    rmSync(dir, { recursive: true, force: true });
  }
});
