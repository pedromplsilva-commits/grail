// Spike: are the Pokemon TCG URLs in continente's sitemap still live?
// A 302 to the homepage is how this SFCC install signals a delisted SKU.
// Throwaway code. Not production.
import { readFileSync, writeFileSync } from 'node:fs';

const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36';
const results = JSON.parse(readFileSync('data/match-results.json', 'utf8')).results;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const out = [];
for (const p of results) {
  const res = await fetch(p.url, { method: 'HEAD', redirect: 'manual', headers: { 'user-agent': UA } });
  const loc = res.headers.get('location') || '';
  const live = res.status === 200;
  out.push({ ...p, status: res.status, live, loc });
  console.log(`${res.status} ${live ? 'LIVE' : 'DEAD'}  ${p.title}`);
  await sleep(1500);
}

const live = out.filter((o) => o.live);
console.log(`\nlive: ${live.length}/${out.length}`);
console.log(`live AND set-matched: ${live.filter((o) => o.set).length}`);
writeFileSync('data/liveness.json', JSON.stringify(out, null, 2));
