import { chmodSync, copyFileSync, existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { resolvePluginDataDir } from './paths.mjs';
import { readJsonSafe } from './atomic-fs.mjs';
import { buildProxyLaunchArgs } from './proxy.mjs';

export const LAUNCHER_APP_NAME = 'Codex (Powertools).app';
export const LAUNCHER_BUNDLE_ID = 'com.codex.powertools.launcher';
export const DEFAULT_SOURCE_APP = '/Applications/ChatGPT.app';

export function resolveMacLauncherPath({ home = homedir() } = {}) {
  return join(home, 'Applications', LAUNCHER_APP_NAME);
}

export function inspectMacLauncher({ home = homedir(), sourceApp = DEFAULT_SOURCE_APP } = {}) {
  const appPath = resolveMacLauncherPath({ home });
  const execPath = join(appPath, 'Contents', 'MacOS', 'launcher');
  const plistPath = join(appPath, 'Contents', 'Info.plist');
  return {
    supported: process.platform === 'darwin',
    appPath,
    installed: existsSync(appPath) && existsSync(execPath) && existsSync(plistPath),
    sourceAppExists: existsSync(sourceApp),
    sourceApp
  };
}

function buildInfoPlist() {
  return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>CFBundleDevelopmentRegion</key>
  <string>en</string>
  <key>CFBundleExecutable</key>
  <string>launcher</string>
  <key>CFBundleIconFile</key>
  <string>electron.icns</string>
  <key>CFBundleIdentifier</key>
  <string>${LAUNCHER_BUNDLE_ID}</string>
  <key>CFBundleInfoDictionaryVersion</key>
  <string>6.0</string>
  <key>CFBundleName</key>
  <string>Codex (Powertools)</string>
  <key>CFBundlePackageType</key>
  <string>APPL</string>
  <key>CFBundleShortVersionString</key>
  <string>0.4.0</string>
  <key>LSUIElement</key>
  <false/>
</dict>
</plist>
`;
}

function buildLauncherScript(sourceApp, { home = homedir() } = {}) {
  const escaped = String(sourceApp).replace(/'/g, "'\\''");
  const dataDir = resolvePluginDataDir({ env: { ...process.env, HOME: home } }).replace(/'/g, "'\\''");
  const nodeBin = String(process.execPath || '/opt/homebrew/bin/node').replace(/'/g, "'\\''");
  return `#!/bin/sh
SETTINGS_FILE='${dataDir}/settings.json'
NODE_BIN='${nodeBin}'
if [ ! -x "$NODE_BIN" ]; then
  for C in "$(command -v node 2>/dev/null || true)" "/opt/homebrew/bin/node" "/usr/local/bin/node"; do
    if [ -n "$C" ] && [ -x "$C" ]; then NODE_BIN="$C"; break; fi
  done
fi
if [ -x "$NODE_BIN" ]; then
  exec "$NODE_BIN" -e '
    const fs = require("fs");
    const { spawnSync } = require("child_process");
    const [appPath, settingsFile, ...extra] = process.argv.slice(1);
    const args = ["-a", appPath, "--args", "--remote-debugging-port=0"];
    const env = { ...process.env };
    try {
      const s = JSON.parse(fs.readFileSync(settingsFile, "utf8"));
      if (s && s.proxyEnabled && typeof s.proxyUrl === "string" && s.proxyUrl.trim() && !/[\\s\\x00-\\x1f\\x7f]/.test(s.proxyUrl)) {
        const u = new URL(s.proxyUrl.trim());
        if (["http:", "https:", "socks5:", "socks5h:", "socks4:"].includes(u.protocol) && u.port) {
          args.push("--proxy-server=" + s.proxyUrl.trim());
          env.HTTP_PROXY = env.HTTPS_PROXY = env.ALL_PROXY = s.proxyUrl.trim();
          const bypass = typeof s.proxyBypass === "string" ? s.proxyBypass.trim() : "";
          if (bypass && !/[\\r\\n\\x00-\\x1f\\x7f]/.test(bypass)) {
            args.push("--proxy-bypass-list=" + bypass);
            env.NO_PROXY = env.no_proxy = bypass;
          }
          if (s.proxyForceHttp1) env.GODEBUG = "http2client=0";
        }
      }
    } catch {}
    args.push(...extra);
    const res = spawnSync("/usr/bin/open", args, { stdio: "inherit", env });
    process.exit(res.status ?? 0);
  ' '${escaped}' "$SETTINGS_FILE" "$@"
fi
exec /usr/bin/open -a '${escaped}' --args --remote-debugging-port=0 "$@"
`;
}

export function createMacLauncher({ home = homedir(), sourceApp = DEFAULT_SOURCE_APP } = {}) {
  if (process.platform !== 'darwin') {
    throw new Error('macOS direct launcher is only supported on darwin.');
  }
  const appPath = resolveMacLauncherPath({ home });
  const contentsDir = join(appPath, 'Contents');
  const macosDir = join(contentsDir, 'MacOS');
  const resDir = join(contentsDir, 'Resources');

  mkdirSync(macosDir, { recursive: true, mode: 0o755 });
  mkdirSync(resDir, { recursive: true, mode: 0o755 });

  writeFileSync(join(contentsDir, 'Info.plist'), buildInfoPlist(), 'utf8');
  const execPath = join(macosDir, 'launcher');
  writeFileSync(execPath, buildLauncherScript(sourceApp, { home }), 'utf8');
  chmodSync(execPath, 0o755);

  const sourceIcon = join(sourceApp, 'Contents', 'Resources', 'electron.icns');
  if (existsSync(sourceIcon)) {
    try {
      copyFileSync(sourceIcon, join(resDir, 'electron.icns'));
    } catch {}
  }

  return inspectMacLauncher({ home, sourceApp });
}

export function removeMacLauncher({ home = homedir(), sourceApp = DEFAULT_SOURCE_APP } = {}) {
  const appPath = resolveMacLauncherPath({ home });
  if (existsSync(appPath)) {
    rmSync(appPath, { recursive: true, force: true });
  }
  return inspectMacLauncher({ home, sourceApp });
}
