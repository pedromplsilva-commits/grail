/**
 * The operator's side of rung 4.
 *
 *   npm run confirm                                  # show the queue
 *   npm run confirm -- --key continente:123          # show one product and its candidates
 *   npm run confirm -- --key continente:123 --set M5 # write the alias
 *   npm run confirm -- --list                        # show every alias already recorded
 *
 * Writing is the irreversible step, so it prints what the alias will capture *before* it writes and
 * refuses anything it cannot check. Aliases outrank every other rung and have no migration path.
 */

import { normalise } from '../src/matching/normalise.ts';
import { resolve } from '../src/matching/resolve.ts';
import { loadResolver } from '../src/reference/load.ts';
import { appendAlias, readAliases } from '../src/operator/alias-store.ts';
import { buildQueue } from '../src/operator/queue.ts';
import { readSnapshot } from '../src/watch/store.ts';

const arg = (name: string): string | undefined => {
  const i = process.argv.indexOf(`--${name}`);
  return i === -1 ? undefined : process.argv[i + 1];
};

const resolver = loadResolver();
const snapshot = readSnapshot();
if (!snapshot) {
  console.error('no snapshot yet — run `npm run watch-once` first');
  process.exit(1);
}

if (process.argv.includes('--list')) {
  const aliases = readAliases();
  if (aliases.length === 0) console.log('no aliases recorded yet');
  for (const a of aliases) {
    console.log(`${a.printRun} ${a.setId.padEnd(8)} "${a.fragment}"  (${a.source}, ${a.at.slice(0, 10)})`);
  }
  process.exit(0);
}

const queue = buildQueue(snapshot, resolver);
const key = arg('key');

if (!key) {
  console.log(`${queue.length} product(s) awaiting a decision\n`);
  for (const item of queue) {
    console.log(`  ${item.key.padEnd(22)} ${item.printRun}  ${item.title}`);
  }
  console.log('\ninspect one with:  npm run confirm -- --key <key>');
  process.exit(0);
}

const item = queue.find((i) => i.key === key);
if (!item) {
  console.error(`"${key}" is not in the queue — it is either matched already or not a live product`);
  process.exit(1);
}

const setId = arg('set');

if (!setId) {
  console.log(`${item.title}\n  ${item.url}\n  print run: ${item.printRun}   reason: ${item.reason}`);
  if (item.seriesName) console.log(`  names series: ${item.seriesName}`);
  console.log('\ncandidates:');
  for (const c of item.candidates) {
    console.log(`  ${c.setId.padEnd(8)} ${(c.releaseDate ?? '          ').padEnd(10)}  ${c.setName}`);
  }
  console.log(`\nwrite one with:  npm run confirm -- --key ${key} --set <setId>`);
  console.log('the fragment is taken from the product title; override with --fragment "..."');
  process.exit(0);
}

/**
 * What the alias will match on.
 *
 * Defaults to the set name the operator chose, not the product title: a title like "Pokémon -
 * Cartas TCG Abyss Eye - Versão Japonesa" is one SKU, whereas "Abyss Eye" captures the booster, the
 * ETB and next month's blister too. That is the point of an alias — the operator answers once for a
 * product family, not once per SKU.
 */
const chosen = resolver.indexes[item.printRun].setById(setId);
const fragment = arg('fragment') ?? chosen?.name ?? '';

if (!chosen) {
  console.error(`no set "${setId}" in the ${item.printRun} index`);
  process.exit(1);
}

// Show the blast radius before writing. An alias is permanent, so "what else does this capture?"
// is the question the operator most needs answered and least wants to compute by hand.
const normalised = normalise(fragment);
const captured = Object.values(snapshot.products).filter((p) => {
  const m = resolve({ retailer: p.retailer, sku: p.sku, url: p.url, title: p.title }, resolver);
  return m.printRun === item.printRun && normalise(p.title).includes(normalised);
});

console.log(`alias:    "${fragment}"  →  ${item.printRun} ${chosen.id} (${chosen.name})`);
console.log(`captures: ${captured.length} product(s) in the current snapshot`);
for (const p of captured) console.log(`  ${p.title}`);

const written = appendAlias(
  { fragment, printRun: item.printRun, setId: chosen.id, source: 'operator', observedTitle: item.title },
  resolver
);

if (!written.ok) {
  console.error(`\nrefused: ${written.reason}`);
  process.exit(1);
}

console.log(`\nwritten. ${queue.length - captured.length} product(s) still awaiting a decision.`);
