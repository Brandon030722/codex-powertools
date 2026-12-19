import { createMacLauncher, inspectMacLauncher, removeMacLauncher } from '../lib/mac-launcher.mjs';

const args = new Set(process.argv.slice(2));
if (args.has('--remove')) {
  console.log(JSON.stringify(removeMacLauncher(), null, 2));
} else if (args.has('--status')) {
  console.log(JSON.stringify(inspectMacLauncher(), null, 2));
} else {
  console.log(JSON.stringify(createMacLauncher(), null, 2));
}
