/**
 * What to type into Expo Go, right now.
 *
 * Three times in a row the answer to "the watcher can't be found" was not a bug in the app: the
 * API had stopped, or Metro had, or the router had handed this machine a different address since
 * the last time anyone looked. Each of those fails in the same shape — the phone shows nothing —
 * and each needs a different fix. Guessing between them from the phone is miserable.
 *
 * So this prints the state of both halves and the exact URL for whatever is actually up. It starts
 * the API when that is the only thing missing, because that is the half with no terminal UI to
 * lose; Metro is left alone, since its QR code belongs in a terminal you can see.
 *
 * Deliberately no dependencies and no build step, like everything else here.
 */
import { execFileSync, spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { networkInterfaces } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const API_PORT = 4317;
/** Metro's default, the port it offers when that one is taken, and the one `--web` uses here. */
const METRO_PORTS = [8081, 8082, 8083];

/**
 * The address a phone can reach. `localhost` is the one answer that is always wrong here — on the
 * phone it means the phone — so an interface that only offers that is treated as no answer.
 */
function lanAddress(): string | null {
  for (const addresses of Object.values(networkInterfaces())) {
    for (const address of addresses ?? []) {
      if (address.family === 'IPv4' && !address.internal) return address.address;
    }
  }
  return null;
}

async function alive(port: number, path = '/'): Promise<boolean> {
  try {
    const response = await fetch(`http://127.0.0.1:${port}${path}`, {
      signal: AbortSignal.timeout(2000),
    });
    return response.ok;
  } catch {
    return false;
  }
}

/** A Metro dev server answers the manifest request an Expo Go client would make; a plain web server does not. */
async function isMetro(port: number): Promise<boolean> {
  try {
    const response = await fetch(`http://127.0.0.1:${port}/`, {
      headers: { 'expo-platform': 'ios', accept: 'application/expo+json,application/json' },
      signal: AbortSignal.timeout(3000),
    });
    return response.ok;
  } catch {
    return false;
  }
}

async function startApi(): Promise<boolean> {
  // Detached, so it outlives the shell that ran this. Its own log is the server's banner; losing
  // it here is fine, because the health check below is what we actually care about.
  const child = spawn(process.execPath, [join(ROOT, 'scripts', 'serve.ts')], {
    cwd: ROOT,
    detached: true,
    stdio: 'ignore',
  });
  child.unref();
  for (let attempt = 0; attempt < 20; attempt++) {
    await new Promise((resolve) => setTimeout(resolve, 250));
    if (await alive(API_PORT, '/health')) return true;
  }
  return false;
}

/**
 * How old the data is, and whether anything is keeping it fresh.
 *
 * A fourth way to be "broken" that looks like none of the others: both servers up, the phone
 * connecting happily, and every price a month out of date because nothing has crawled. The app
 * says "21 d ago" in small grey text, which is easy to read past.
 */
function freshness(): { hours: number | null; crawling: boolean } {
  let hours: number | null = null;
  try {
    const snapshot = JSON.parse(readFileSync(join(ROOT, 'data', 'snapshot.json'), 'utf8')) as {
      takenAt?: string;
    };
    if (snapshot.takenAt) hours = (Date.now() - Date.parse(snapshot.takenAt)) / 3_600_000;
  } catch {
    hours = null;
  }
  // `pgrep -f` matches this process's own command line too when run from here, so match the
  // script path and exclude ourselves by checking for the watch script specifically.
  let crawling = false;
  try {
    const out = execFileSync('/bin/ps', ['-eo', 'pid,command'], { encoding: 'utf8' });
    crawling = out.split('\n').some((line) => line.includes('scripts/watch.ts'));
  } catch {
    crawling = false;
  }
  return { hours, crawling };
}

function age(hours: number | null): string {
  if (hours === null) return 'no snapshot yet — nothing has crawled';
  if (hours < 1) return `${Math.round(hours * 60)} min old`;
  if (hours < 48) return `${hours.toFixed(1)} hours old`;
  return `${(hours / 24).toFixed(1)} DAYS old`;
}

const ip = lanAddress();
let api = await alive(API_PORT, '/health');

if (!api) {
  process.stdout.write('API was down — starting it.\n');
  api = await startApi();
}

const metro: number[] = [];
for (const port of METRO_PORTS) {
  if (await isMetro(port)) metro.push(port);
}

const lines: string[] = [''];
lines.push(`  API    ${api ? `up on ${API_PORT}` : 'DOWN — could not start it; run `npm run dev` and read the error'}`);
lines.push(`  Metro  ${metro.length > 0 ? `up on ${metro.join(', ')}` : 'not running'}`);
lines.push(`  This machine  ${ip ?? 'not on a network — a phone cannot reach it at all'}`);
lines.push('');

const { hours, crawling } = freshness();
lines.push(`  Data   ${age(hours)}`);
lines.push(`  Crawler  ${crawling ? 'running' : 'NOT running — prices will not change'}`);
if (!crawling) lines.push('      npm run watch        # keeps it fresh: refresh 10 min, discover 6 h');
if (hours !== null && hours > 24 && !crawling) {
  lines.push('      npm run watch-once   # one pass now, if you just want today’s numbers');
}
lines.push('');

if (ip && api && metro.length > 0) {
  lines.push('  In Expo Go, "Enter URL manually":');
  for (const port of metro) lines.push(`      exp://${ip}:${port}`);
  lines.push('');
  lines.push(`  Building a standalone app today?  EXPO_PUBLIC_API_URL=http://${ip}:${API_PORT}`);
  lines.push('  That address changes when the router reissues the lease, so read it here each time.');
} else if (metro.length === 0) {
  lines.push('  Start Metro, then run this again:');
  lines.push('      cd mobile && npx expo start');
}
lines.push('');

process.stdout.write(lines.join('\n'));
