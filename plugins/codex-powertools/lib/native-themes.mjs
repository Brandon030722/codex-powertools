import { existsSync, mkdirSync, readFileSync, unlinkSync } from 'node:fs';
import { join, resolve, sep } from 'node:path';
import { atomicWriteFile, atomicWriteJson, readJsonSafe } from './atomic-fs.mjs';

export const CUSTOM_CSS_MAX_BYTES = 256 * 1024;
export const CUSTOM_CSS_THEMES_MAX_COUNT = 50;
export const DEFAULT_CSS_THEME_ID = 'default';
export const CUSTOM_CSS_THEME_ID_RE = /^[a-z0-9][a-z0-9_-]{0,47}$/;

const WARM_PAPER_CSS = `
html[data-theme="light"], html[data-theme="light"] body {
  --color-background-primary-surface: rgba(217, 119, 87, 0.08) !important;
  --app-color-background-elevated-secondary: #FAF7F2 !important;
  --app-color-text-secondary: #6E655A !important;
  --color-background-composer-action-bar: #F2EDE4 !important;
  background-color: #FAF7F2 !important;
  color: #2A2520 !important;
}
html[data-theme="light"] aside.app-shell-left-panel {
  background-color: #F2EDE4 !important;
  border-right-color: #DFD5C6 !important;
}
html[data-theme="dark"], html[data-theme="dark"] body {
  --color-background-primary-surface: rgba(217, 138, 99, 0.1) !important;
  --app-color-background-elevated-secondary: #2C2924 !important;
  --app-color-text-secondary: #A69C8F !important;
  --color-background-composer-action-bar: #24221E !important;
  background-color: #24221E !important;
  color: #EFE9DF !important;
}
html[data-theme="dark"] aside.app-shell-left-panel {
  background-color: #1B1916 !important;
  border-right-color: #38332C !important;
}
`;

const MORANDI_CSS = `
html[data-theme="light"], html[data-theme="light"] body {
  --color-background-primary-surface: rgba(90, 125, 124, 0.08) !important;
  --app-color-background-elevated-secondary: #F8FAF9 !important;
  --app-color-text-secondary: #5C6B68 !important;
  --color-background-composer-action-bar: #E3E9E6 !important;
  background-color: #EFF3F1 !important;
  color: #222B2A !important;
}
html[data-theme="light"] aside.app-shell-left-panel {
  background-color: #E3E9E6 !important;
  border-right-color: #CBD6D1 !important;
}
html[data-theme="dark"], html[data-theme="dark"] body {
  --color-background-primary-surface: rgba(123, 166, 168, 0.1) !important;
  --app-color-background-elevated-secondary: #20262A !important;
  --app-color-text-secondary: #8FA0A6 !important;
  --color-background-composer-action-bar: #181D20 !important;
  background-color: #181D20 !important;
  color: #E3EAEB !important;
}
html[data-theme="dark"] aside.app-shell-left-panel {
  background-color: #121619 !important;
  border-right-color: #2B353A !important;
}
`;

const PIXEL_MASCOTS_CSS = `
[class*="ComposerSurface"], [class*="ComposerLayoutBody"] {
  position: relative !important;
}
@keyframes ptMascotBob {
  0%, 100% { transform: translate3d(0, 0, 0); }
  50% { transform: translate3d(0, -2.5px, 0); }
}
@keyframes ptMascotBounce {
  0%, 100% { transform: translate3d(0, 0, 0) scale(1, 1); }
  25% { transform: translate3d(0, -4px, 0) scale(0.96, 1.06); }
  55% { transform: translate3d(0, 1px, 0) scale(1.06, 0.94); }
}
[data-codex-powertools-mascots="1"] {
  position: absolute;
  top: -26px;
  right: 22px;
  display: inline-flex;
  align-items: flex-end;
  gap: 8px;
  pointer-events: none;
  z-index: 5;
}
[data-codex-powertools-mascots="1"] svg {
  width: 24px;
  height: 24px;
  animation: ptMascotBob 2.6s ease-in-out infinite;
}
[data-codex-powertools-mascots="1"][data-running="true"] svg {
  animation: ptMascotBounce 0.72s ease-in-out infinite;
}
[data-codex-powertools-mascots="1"] svg:nth-child(2) { animation-delay: 0.18s; }
[data-codex-powertools-mascots="1"] svg:nth-child(3) { animation-delay: 0.36s; }
`;

export const BUILTIN_THEMES = Object.freeze([
  { id: 'default', name: '默认 (Default)', builtin: true, css: '' },
  { id: 'warm-paper', name: '暖纸书卷 (Warm Paper)', builtin: true, css: WARM_PAPER_CSS.trim() },
  { id: 'morandi', name: '莫兰迪矿物 (Morandi Mineral)', builtin: true, css: MORANDI_CSS.trim() },
  { id: 'pixel-mascots', name: '像素三玩偶 (Pixel Trio)', builtin: true, css: PIXEL_MASCOTS_CSS.trim() }
]);

export function createThemeStore(dataDir) {
  const themesDir = join(dataDir, 'themes');
  const indexPath = join(themesDir, 'index.json');

  function ensure() {
    if (!existsSync(themesDir)) mkdirSync(themesDir, { recursive: true, mode: 0o700 });
  }

  function readCustomMeta() {
    const raw = readJsonSafe(indexPath, []);
    return Array.isArray(raw) ? raw.filter(item => item && CUSTOM_CSS_THEME_ID_RE.test(item.id)) : [];
  }

  function listThemes() {
    const customMeta = readCustomMeta();
    const out = BUILTIN_THEMES.map(t => {
      const overridePath = join(themesDir, `${t.id}.css`);
      let css = t.css;
      let customized = false;
      if (existsSync(overridePath)) {
        try {
          css = readFileSync(overridePath, 'utf8');
          customized = true;
        } catch {}
      }
      return { ...t, css, customized };
    });
    for (const meta of customMeta) {
      if (out.some(x => x.id === meta.id)) continue;
      const p = join(themesDir, `${meta.id}.css`);
      let css = '';
      if (existsSync(p)) {
        try { css = readFileSync(p, 'utf8'); } catch {}
      }
      out.push({ id: meta.id, name: String(meta.name || meta.id).slice(0, 40), builtin: false, css });
    }
    return out;
  }

  function safeStr(v, fallback = '') {
    if (typeof v === 'string') return v;
    if (typeof v === 'number' || typeof v === 'boolean') return String(v);
    return fallback;
  }

  function saveTheme({ id, name, css = '' } = {}) {
    ensure();
    const cleanId = safeStr(id).trim().toLowerCase();
    if (!CUSTOM_CSS_THEME_ID_RE.test(cleanId)) {
      throw new Error('主题 ID 仅支持小写字母、数字、连字符和下划线');
    }
    const cleanCss = safeStr(css).slice(0, CUSTOM_CSS_MAX_BYTES);
    const isBuiltin = BUILTIN_THEMES.some(b => b.id === cleanId);
    const themePath = resolve(themesDir, `${cleanId}.css`);
    const rootDir = resolve(themesDir) + sep;
    if (!themePath.startsWith(rootDir)) {
      throw new Error('非法的主题文件路径');
    }
    atomicWriteFile(themePath, cleanCss, { mode: 0o600 });
    if (!isBuiltin) {
      const list = readCustomMeta();
      if (!list.some(x => x.id === cleanId) && list.length >= CUSTOM_CSS_THEMES_MAX_COUNT) {
        try { unlinkSync(themePath); } catch {}
        throw new Error(`最多保存 ${CUSTOM_CSS_THEMES_MAX_COUNT} 个自定义主题`);
      }
      const nextList = list.filter(x => x.id !== cleanId);
      nextList.push({ id: cleanId, name: safeStr(name, cleanId).trim().slice(0, 40) || cleanId });
      atomicWriteJson(indexPath, nextList, { mode: 0o600 });
    }
    return listThemes();
  }

  function resolveSafeThemeFile(cleanId) {
    if (!CUSTOM_CSS_THEME_ID_RE.test(cleanId)) {
      throw new Error('无效的主题 ID');
    }
    const p = resolve(themesDir, `${cleanId}.css`);
    const rootDir = resolve(themesDir) + sep;
    if (!p.startsWith(rootDir)) {
      throw new Error('非法的主题文件路径');
    }
    return p;
  }

  function deleteTheme(id) {
    const cleanId = safeStr(id).trim().toLowerCase();
    if (BUILTIN_THEMES.some(b => b.id === cleanId)) {
      return resetBuiltinTheme(cleanId);
    }
    const p = resolveSafeThemeFile(cleanId);
    const nextList = readCustomMeta().filter(x => x.id !== cleanId);
    ensure();
    atomicWriteJson(indexPath, nextList, { mode: 0o600 });
    if (existsSync(p)) try { unlinkSync(p); } catch {}
    return listThemes();
  }

  function resetBuiltinTheme(id) {
    const cleanId = safeStr(id).trim().toLowerCase();
    if (!BUILTIN_THEMES.some(b => b.id === cleanId)) {
      throw new Error('仅支持重置内置主题');
    }
    const p = resolveSafeThemeFile(cleanId);
    if (existsSync(p)) try { unlinkSync(p); } catch {}
    return listThemes();
  }

  return {
    listThemes,
    saveTheme,
    deleteTheme,
    resetBuiltinTheme
  };
}
