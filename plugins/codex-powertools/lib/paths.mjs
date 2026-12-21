import { existsSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const PLUGIN_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
export const DEFAULT_PORT = 18421;

export function resolveCodexHome({ home = homedir(), env = process.env } = {}) {
  const fromEnv = typeof env?.CODEX_HOME === 'string' ? env.CODEX_HOME.trim() : '';
  return fromEnv ? resolve(fromEnv) : join(home, '.codex');
}

export function resolvePluginDataDir({ home = homedir(), env = process.env } = {}) {
  const override = typeof env?.CODEX_POWERTOOLS_DATA_DIR === 'string' ? env.CODEX_POWERTOOLS_DATA_DIR.trim() : '';
  if (override) return resolve(override);
  return join(resolveCodexHome({ home, env }), 'plugin_data', 'codex-powertools');
}

export function resolveCodexAppDataDir({ home = homedir(), env = process.env, platform = process.platform } = {}) {
  const override = typeof env?.CODEX_DESKTOP_USER_DATA_DIR === 'string' ? env.CODEX_DESKTOP_USER_DATA_DIR.trim() : '';
  if (override) return resolve(override);
  if (platform === 'darwin') {
    return join(home, 'Library', 'Application Support', 'Codex');
  }
  if (platform === 'win32') {
    const appData = env?.APPDATA || join(home, 'AppData', 'Roaming');
    return join(appData, 'Codex');
  }
  const configHome = env?.XDG_CONFIG_HOME || join(home, '.config');
  return join(configHome, 'Codex');
}

export function resolveDevToolsPortFile({ home = homedir(), env = process.env, platform = process.platform } = {}) {
  const explicit = typeof env?.CODEX_CDP_PORT_FILE === 'string' ? env.CODEX_CDP_PORT_FILE.trim() : '';
  if (explicit) return resolve(explicit);
  return join(resolveCodexAppDataDir({ home, env, platform }), 'DevToolsActivePort');
}

export function resolveCodexBinary({ env = process.env, platform = process.platform } = {}) {
  const explicit = typeof env?.CODEX_BIN === 'string' ? env.CODEX_BIN.trim() : '';
  if (explicit && existsSync(explicit)) return explicit;

  const pathSep = platform === 'win32' ? ';' : ':';
  const exeName = platform === 'win32' ? 'codex.exe' : 'codex';
  const pathDirs = String(env?.PATH || env?.Path || '').split(pathSep).filter(Boolean);
  for (const dir of pathDirs) {
    const candidate = join(dir, exeName);
    try {
      if (existsSync(candidate) && statSync(candidate).isFile()) return candidate;
    } catch {}
  }

  if (platform === 'darwin') {
    const bundled = [
      '/Applications/ChatGPT.app/Contents/Resources/codex-cli/CodexCLI.app/Contents/MacOS/codex',
      '/Applications/ChatGPT.app/Contents/Resources/codex-cli/bin/codex',
      '/Applications/Codex.app/Contents/Resources/codex-cli/CodexCLI.app/Contents/MacOS/codex',
      '/opt/homebrew/bin/codex',
      '/usr/local/bin/codex'
    ];
    for (const candidate of bundled) {
      if (existsSync(candidate)) return candidate;
    }
  }
  return '';
}

export function getCodexPaths(opts = {}) {
  const codexHome = resolveCodexHome(opts);
  const dataDir = resolvePluginDataDir(opts);
  return {
    pluginRoot: PLUGIN_ROOT,
    codexHome,
    dataDir,
    stateDb: join(codexHome, 'state_5.sqlite'),
    threadHistoryDb: join(codexHome, 'thread_history_1.sqlite'),
    turnMetadataDb: join(codexHome, 'turn_metadata_1.sqlite'),
    logsDb: join(codexHome, 'logs_2.sqlite'),
    sessionsDir: join(codexHome, 'sessions'),
    archivedSessionsDir: join(codexHome, 'archived_sessions'),
    sessionIndexFile: join(codexHome, 'session_index.jsonl'),
    modelsCacheFile: join(codexHome, 'models_cache.json'),
    magpieModelsFile: join(codexHome, 'magpie-desktop-models.json'),
    configToml: join(codexHome, 'config.toml'),
    hooksJson: join(codexHome, 'hooks.json'),
    settingsFile: join(dataDir, 'settings.json'),
    promptsFile: join(dataDir, 'prompts.json'),
    quotaHistoryFile: join(dataDir, 'quota-history.json'),
    sharpnessHistoryFile: join(dataDir, 'sharpness-history.json'),
    fxCacheFile: join(dataDir, 'fx-cache.json'),
    runtimeFile: join(dataDir, 'runtime.json'),
    devToolsPortFile: resolveDevToolsPortFile(opts),
    codexBinary: resolveCodexBinary(opts)
  };
}
