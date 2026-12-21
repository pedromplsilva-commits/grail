// Spike: does a continente product page carry machine-readable stock + price?
// Answer decides whether restock detection needs a headless browser or just a GET.
// Throwaway code. Not production.
import { readFileSync, writeFileSync } from 'node:fs';

const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36';
const live = JSON.parse(readFileSync('data/liveness.json', 'utf8')).filter((o) => o.live);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const out = [];
for (const p of live) {
  const html = await (await fetch(p.url, { headers: { 'user-agent': UA } })).text();
  const block = (html.match(/<script[^>]*application\/ld\+json[^>]*>([\s\S]*?)<\/script>/i) || [])[1];
  let ld = null;
  try { ld = JSON.parse(block); } catch {}
  const rec = {
    url: p.url,
    slugTitle: p.title,
    name: ld?.name ?? null,
    sku: ld?.sku ?? null,
    price: ld?.offers?.price ?? null,
    availability: (ld?.offers?.availability ?? '').replace('http://schema.org/', '') || null,
    hasImage: Boolean(ld?.image?.length),
  };
  out.push(rec);
  console.log(`${(rec.availability ?? 'NO-LD').padEnd(12)} ${String(rec.price ?? '-').padStart(7)}  ${rec.name}`);
  await sleep(1500);
}

writeFileSync('data/jsonld.json', JSON.stringify(out, null, 2));
const n = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const drift = out.filter((r) => r.name && n(r.name) !== r.slugTitle);
console.log(`\nJSON-LD present   : ${out.filter((r) => r.name).length}/${out.length}`);
console.log(`availability set  : ${out.filter((r) => r.availability).length}/${out.length}`);
console.log(`price set         : ${out.filter((r) => r.price).length}/${out.length}`);
console.log(`slug != real title: ${drift.length}/${out.length}`);
for (const d of drift) console.log(`  slug: ${d.slugTitle}\n  real: ${n(d.name)}`);
