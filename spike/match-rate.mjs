// Spike: how many continente.pt Pokemon TCG products can be mapped to a TCGdex set
// from the product title alone, using strict normalisation only (no fuzzy matching)?
//
// This is the load-bearing assumption behind the set-grouped IA in EXPERIENCE.md.
// Throwaway code. Not production.

import { readFileSync, writeFileSync } from 'node:fs';

const sets = JSON.parse(readFileSync('data/tcgdex-sets-en.json', 'utf8'));
const urls = readFileSync('data/cont-pokemon-urls.txt', 'utf8').split('\n').filter(Boolean);

// Accent-fold, lowercase, collapse separators. The same normalisation both sides.
const norm = (s) =>
  decodeURIComponent(s)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();

// Title proxy: the slug, minus the trailing numeric SKU and .html
const titleFromUrl = (u) =>
  norm(u.split('/produto/')[1].replace(/-\d+\.html$/, ''));

// TCG products only. This app watches trading cards, not plush toys.
const isTcg = (t) => /\btcg\b|\bcartas\b|booster|blister|elite trainer|etb\b/.test(t);

const candidates = urls
  .map((u) => ({ url: u, title: titleFromUrl(u) }))
  .filter((p) => isTcg(p.title));

// Longest set name first, so "Mega Evolution Phantasmal Flames" beats "Mega Evolution".
const setIndex = sets
  .map((s) => ({ id: s.id, name: s.name, n: norm(s.name) }))
  .filter((s) => s.n.length >= 4)
  .sort((a, b) => b.n.length - a.n.length);

// Set codes as they appear in retailer titles: "me03 sleeved booster".
const codeIndex = sets
  .map((s) => ({ id: s.id, name: s.name, n: norm(s.id) }))
  .filter((s) => /^[a-z]{2,4} ?\d{1,3}$/.test(s.n));

const results = candidates.map((p) => {
  const byName = setIndex.find((s) => p.title.includes(s.n));
  if (byName) return { ...p, set: byName.name, setId: byName.id, via: 'name' };
  const byCode = codeIndex.find((s) => new RegExp(`\\b${s.n}\\b`).test(p.title));
  if (byCode) return { ...p, set: byCode.name, setId: byCode.id, via: 'code' };
  return { ...p, set: null, setId: null, via: null };
});

const matched = results.filter((r) => r.set);
const unmatched = results.filter((r) => !r.set);
const rate = ((matched.length / results.length) * 100).toFixed(1);

// Why did the misses miss? The answer changes what we build.
const jp = unmatched.filter((r) => /versao japonesa/.test(r.title));
const setless = unmatched.filter((r) => !/versao japonesa/.test(r.title));

console.log(`TCG products found : ${results.length}`);
console.log(`matched to a set   : ${matched.length}  (${rate}%)`);
console.log(`  via set name     : ${matched.filter((m) => m.via === 'name').length}`);
console.log(`  via set code     : ${matched.filter((m) => m.via === 'code').length}`);
console.log(`unmatched          : ${unmatched.length}`);
console.log(`  JP-version sets  : ${jp.length}  (named, but TCGdex has no Latin-script name)`);
console.log(`  genuinely setless: ${setless.length}  (title names no expansion at all)`);
const addressable = results.length - jp.length;
console.log(
  `\nmatch rate excluding JP-version product: ` +
    `${matched.length}/${addressable} = ${((matched.length / addressable) * 100).toFixed(1)}%`
);

const bySet = {};
for (const m of matched) (bySet[m.set] ??= []).push(m.title);
console.log(`\ndistinct sets hit  : ${Object.keys(bySet).length}`);
for (const [s, items] of Object.entries(bySet).sort((a, b) => b[1].length - a[1].length))
  console.log(`  ${String(items.length).padStart(2)}  ${s}`);

console.log('\n--- UNMATCHED: Japanese-version product ---');
for (const u of jp) console.log('  ' + u.title);
console.log('\n--- UNMATCHED: genuinely setless (the real Unmatched bucket) ---');
for (const u of setless) console.log('  ' + u.title);

writeFileSync('data/match-results.json', JSON.stringify({ rate, results }, null, 2));
