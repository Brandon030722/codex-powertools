import { existsSync } from 'node:fs';
import { parseDevToolsPortFile } from '../lib/cdp-host.mjs';
import { getCodexPaths } from '../lib/paths.mjs';

async function main() {
  const paths = getCodexPaths();
  const portInfo = parseDevToolsPortFile(paths.devToolsPortFile);
  let targets = [];
  let reachable = false;

  if (portInfo) {
    try {
      const res = await fetch(`http://127.0.0.1:${portInfo.port}/json/list`);
      if (res.ok) {
        reachable = true;
        targets = await res.json();
      }
    } catch {}
  }

  const out = {
    portFile: paths.devToolsPortFile,
    portFileExists: existsSync(paths.devToolsPortFile),
    portInfo,
    reachable,
    pageTargets: Array.isArray(targets)
      ? targets.filter(t => t.type === 'page').map(t => ({ id: t.id, title: t.title, url: t.url }))
      : [],
    manualRelaunchCommand: 'open -na /Applications/ChatGPT.app --args --remote-debugging-port=0'
  };
  console.log(JSON.stringify(out, null, 2));
}

await main();
