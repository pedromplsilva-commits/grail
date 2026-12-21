// Builds the TCGdex reference snapshot the matcher runs against.
//
// Two things TCGdex will not give us in one call, so this script is slower than it looks:
//
//   1. The flat /sets endpoint does not say which series a set belongs to, and the matcher needs
//      that for the "a set beats a series" tie-break (EXPERIENCE.md, Expansion Matching). So we
//      walk the series endpoints and invert the mapping.
//   2. Neither /sets nor /series/{id} carries a release date — only /sets/{id} does, and that
//      response also inlines every card in the set. The feed is ordered newest release first, so
//      we pay for ~400 extra requests here, once, rather than at read time.
//
// Run: npm run build-reference

import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { PrintRun, ReferenceData, ReferenceSeries, ReferenceSet } from '../src/domain/types.ts';

const API = 'https://api.tcgdex.net/v2';
const OUT = join(dirname(fileURLToPath(import.meta.url)), '..', 'src', 'reference');

/** TCGdex locales we snapshot, mapped to the print run each one describes. */
const LOCALES: ReadonlyArray<{ locale: string; printRun: PrintRun }> = [
  { locale: 'en', printRun: 'EN' },
  { locale: 'ja', printRun: 'JA' },
];

type SeriesStub = { id: string; name: string };
type SeriesDetail = { id: string; name: string; sets?: Array<{ id: string; name: string }> };
type SetDetail = { releaseDate?: string };

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function getJson<T>(url: string): Promise<T> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${res.status} ${res.statusText} for ${url}`);
  return (await res.json()) as T;
}

async function snapshot(locale: string, printRun: PrintRun): Promise<ReferenceData> {
  const seriesStubs = await getJson<SeriesStub[]>(`${API}/${locale}/series`);

  const series: ReferenceSeries[] = [];
  const sets: ReferenceSet[] = [];

  for (const stub of seriesStubs) {
    const detail = await getJson<SeriesDetail>(`${API}/${locale}/series/${stub.id}`);
    series.push({ id: detail.id, name: detail.name, printRun });
    for (const s of detail.sets ?? []) {
      sets.push({ id: s.id, name: s.name, seriesId: detail.id, printRun });
    }
    await sleep(200);
  }

  // Release dates, one request per set. A set with no published date keeps the field absent rather
  // than getting a made-up one; the feed sorts those last instead of pretending they are ancient.
  let dated = 0;
  for (const set of sets) {
    try {
      const detail = await getJson<SetDetail>(`${API}/${locale}/sets/${set.id}`);
      if (detail.releaseDate) {
        set.releaseDate = detail.releaseDate;
        dated += 1;
      }
    } catch {
      // A set that 404s or times out is not worth failing the whole snapshot over. It loses only
      // its position in the ordering, and the previous snapshot stays valid until this one writes.
    }
    await sleep(200);
  }
  console.log(`${locale}: ${dated}/${sets.length} sets have a release date`);

  return { printRun, locale, fetchedAt: new Date().toISOString(), series, sets };
}

await mkdir(OUT, { recursive: true });

for (const { locale, printRun } of LOCALES) {
  const data = await snapshot(locale, printRun);
  const path = join(OUT, `tcgdex-${locale}.json`);
  await writeFile(path, `${JSON.stringify(data, null, 2)}\n`);
  console.log(`${locale}: ${data.series.length} series, ${data.sets.length} sets -> ${path}`);
}
