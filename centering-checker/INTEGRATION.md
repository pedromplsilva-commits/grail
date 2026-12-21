# Using centering-core.js in your TCG watcher app

`centering-core.js` is the whole measuring engine: one file with no dependencies. It runs in a browser page, a Web Worker, React Native (with a pixel buffer) or Node. The checker page (`index.html`) is just a UI on top of it.

## 1. The model

Each side of the card has **two lines**:

| Line | Meaning | Colour in the UI |
|---|---|---|
| `o` (outer) | the card's cut edge | cyan |
| `i` (inner) | the printed border / frame | pink |

**Border width = distance between `o` and `i`.** The ratio for an axis is the wider border's share of the two opposite borders, e.g. L 3.0 mm / R 2.2 mm = 58/42.

All positions are in the straightened image `r.rect`: the card plus a 3.5 mm margin, at `r.ppm` pixels per mm. L/R lines are x values; T/B lines are y values.

## 2. API

```js
const CC = require('./centering-core.js');          // Node / bundlers
// or <script src="centering-core.js"></script>  -> window.CenteringCore

const r = CC.analyze(imageData, { size: 'std' });    // 'std' 63×88 | 'small' 59×86 | [w,h] mm
const m = CC.measure(r, 'worst');                    // 'worst' (default) | 'avg'
const grades = CC.grade(mFront, mBack, { cardType: 'tcg', graders: ['psa','bgs','tag'] });
const record = CC.summary(r, m);                     // small JSON to store (no pixels)
```

| Function | What it does |
|---|---|
| `analyze(img, opts)` | Finds the card, straightens it, places all 8 lines. `opts.corners` = 4 points `[TL,TR,BR,BL]` to skip auto-detection (e.g. user-corrected). |
| `measure(r, method)` | `{ mm:{L,R,T,B}, pl, pt, lr, tb, wl, wt, u, tilt, ax, warn }`. `pl`/`pt` = left/top share in %, `wl`/`wt` = worst-point shares, `u` = ± margin in ratio points from photo resolution, `ax` = the two values used for grading. |
| `grade(mf, mb, opts)` | Per grader: `{ id, name, front, back, best, top, withLeeway, borderlineUp, borderlineDown, limitedBy }`. Either side may be `null`. |
| `zones(id, side, cardType)` | Grade boundaries for drawing gauges: `[{ grade, short, max }]`. |
| `setLine(r, side, 'o'|'i', pos)` | Apply a user's drag. |
| `nextEdge(r, side)` | Jump the inner line to the next candidate edge. |
| `rotate(img, r)`, `wholeImage(img)` | Rotate 90°, or treat the full photo as the card (cropped scans). |
| `GRADERS` | The standards table (PSA, BGS, SGC, CGC, TAG, ACE, Edge). Edit here when a grader changes its rules. |

`img` is any `{ width, height, data }` with RGBA bytes. Downscale big photos to about 2400 px on the long side first; eBay's 1600 px images are fine as they are.

## 3. Watcher pipeline (suggested)

```
new listing found
   → fetch photos (worker.js /listing + /img, or your own scraper)
   → decode to RGBA (browser: createImageBitmap + canvas; Node: sharp(buf).ensureAlpha().raw())
   → photo 1 = front, photo 2 = back (eBay/Vinted sellers usually post in that order)
   → analyze + measure each side
   → grade(front, back)
   → store CC.summary(...) + grades with the listing
   → alert if e.g. PSA best === '10 Gem Mint' and uncertainty < 1.5
```

Node example:

```js
const sharp = require('sharp');
const CC = require('./centering-core.js');

async function checkPhoto(buffer) {
  const { data, info } = await sharp(buffer)
    .resize({ width: 2400, height: 2400, fit: 'inside', withoutEnlargement: true })
    .ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const r = CC.analyze({ width: info.width, height: info.height, data });
  return { r, m: CC.measure(r) };
}

const f = await checkPhoto(frontBuf), b = await checkPhoto(backBuf);
const grades = CC.grade(f.m, b.m, { cardType: 'tcg' });
const psa = grades.find(g => g.id === 'psa');
if (psa.top && f.m.u < 1.5) notify(`Possible PSA 10 centering: ${psa.front} front, ${psa.back} back`);
```

Speed: about 50–170 ms per photo in Node on one CPU core. In the browser, run it in a Web Worker for batches.

## 4. Things to handle in the app

- **Confidence.** Check `m.warn` (low resolution, odd shape, no clear border) and `m.u`. Treat a result as "needs review" when there are warnings or `u > 2`.
- **Which photo is which.** Not every seller posts front then back. A cheap check: the back of a Pokémon card is mostly blue. Or let the user tap to swap.
- **Toploaders and slabs.** Auto-detection finds the holder, not the card. Flag photos whose detected card shape is off, and let the user correct the corners (`analyze(img, { corners })`).
- **Full-art / borderless cards.** There's no printed border to measure; `warn` says so.
- **Store user corrections.** `summary()` includes `corners`, `lines` and `segs`. Re-measuring needs the original photo, so keep the photo URL with it.

## 5. UI patterns used in the page

- **Grab tabs, not lines.** Each line has its own tab. Outer tabs sit outside their line and inner tabs inside it, offset along the side, so two close lines can never be grabbed together. A line itself can only be grabbed when no other line is near.
- **Relative dragging.** A line moves by how far your finger moves and never jumps to the touch point.
- **No long-press surprises.** `touch-action:none`, `user-select:none` and `-webkit-touch-callout:none` on the canvas, and the context menu is blocked, so iOS doesn't open its magnifier or callout.
- **Tap to zoom.** Tapping a border measurement zooms into that border with an arrow between the two lines. Tap it again to zoom out. −/+ nudge the selected line by a quarter pixel.
- **Results first.** The page shows the L/R and T/B ratios for front and back, then one row per grading service with its best possible grade (green = top grade, amber = one or two below, red = lower).
