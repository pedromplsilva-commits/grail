/**
 * The handset register, from the command line.
 *
 *   node scripts/devices.ts list
 *   node scripts/devices.ts add ExpoPushToken[xxxxxxxxxxxxxxxxxxxxxx]
 *   node scripts/devices.ts remove ExpoPushToken[xxxxxxxxxxxxxxxxxxxxxx]
 *
 * Registration is operator-side in v1 so the API can stay read-only — see `src/notify/devices.ts`
 * for why. The token comes from the app's Preferences screen.
 */

import { addDevice, readDevices, removeDevices } from '../src/notify/devices.ts';

const [command, ...args] = process.argv.slice(2);

switch (command) {
  case 'list': {
    const devices = readDevices();
    if (devices.length === 0) {
      console.log('no handsets registered — a watch pass will find nothing to notify');
      break;
    }
    for (const d of devices) console.log(`  ${d.addedAt}  ${d.token}`);
    console.log(`\n${devices.length} handset(s)`);
    break;
  }

  case 'add': {
    const at = new Date().toISOString();
    for (const token of args) {
      console.log(addDevice(token, at) ? `added    ${token}` : `skipped  ${token} (malformed or already registered)`);
    }
    break;
  }

  case 'remove': {
    console.log(`removed ${removeDevices(args)} of ${args.length}`);
    break;
  }

  default:
    console.log('usage: node scripts/devices.ts <list|add|remove> [token...]');
    process.exitCode = 1;
}
