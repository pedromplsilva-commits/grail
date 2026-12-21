# Card centering checker

The app is `index.html` plus `centering-core.js` (the measuring engine). Keep them in the same folder. There's no build step and nothing to install: open `index.html` in a browser, or host the folder anywhere static (GitHub Pages, Netlify, Cloudflare Pages).

To build the engine into another app (such as a TCG watcher), see `INTEGRATION.md`.

Upload, paste and drop already work. Importing from an eBay or Vinted link needs the small proxy in `worker.js`, because browsers block one site from reading another site's pages and images.

## Set up link import (about 5 minutes, free)

1. Create a free Cloudflare account and open **Workers & Pages → Create → Create Worker**.
2. Name it, e.g. `centering-proxy`, then **Deploy**.
3. Click **Edit code**, replace everything with the contents of `worker.js`, then **Deploy**.
4. Copy the worker's address, e.g. `https://centering-proxy.yourname.workers.dev`.
5. In the app, open **Link import setup**, paste the address and press **Save**. It's remembered in that browser.
6. Optional: in the worker's **Settings → Variables**, add `ALLOW_ORIGIN` set to your app's address (e.g. `https://yourname.github.io`) so only your copy can use it.

Then paste a listing link and press **Import**. The first photo goes to Front and the second to Back. Tap any thumbnail's Front/Back to reassign.

**Note:** link import only works from your self-hosted copy. The copy hosted inside Claude can't make outside requests.

## Camera scanning

**Scan with camera** opens a live view with a card-shaped frame. Hold the card inside it: the frame turns yellow when the card is found and green while it's held still. After about half a second it captures automatically, asks you to flip the card, then captures the back. On Chrome for Android it takes a full-resolution still photo instead of a video frame, for sharper borders.

Live scanning needs the page on **HTTPS** (GitHub Pages, Netlify or Cloudflare Pages all are). Inside Claude, the browser doesn't allow live camera access, so the button opens your phone's camera app instead.

## Card identification (Pokémon)

As soon as the front is scanned or uploaded, the card is identified automatically from its name, collector number and set symbol, and shown as a card-details panel. If it's wrong, tap **Not correct? Fix it** and type the name, set and number. On your own copy, the worker then looks up the corrected card (`GET /lookup`).
- **Inside Claude** it uses your Claude account. The first time, Claude asks you to allow the page to send it images.
- **On your own copy** it goes through the worker: add the secret `ANTHROPIC_API_KEY` in the worker's settings (Settings → Variables → add as *Secret*). Optional: `POKEMONTCG_API_KEY` (free from dev.pokemontcg.io, raises the daily limit) and `MODEL`. The worker then checks the result against the Pokémon TCG API and adds the official set, number and TCGplayer market price.

## Fixing corners

In Corners mode, drag a corner and it's held above your finger (joined by a dotted line), so your finger never covers it. The view zooms in 3× and follows you. When you let go, the checker re-detects the card inside the area you outlined and snaps your corners onto the real edges, so they only need to be roughly right. Then it re-measures every border.

## Graded slabs

If the photo shows a graded slab (PSA, BGS, CGC…), the checker finds the slab first, then the card inside it, and measures the card's own edges rather than the plastic.

## Stamps

Identification also looks for stamps on the card: Pokémon Center (including city versions like Tokyo or New York), Prerelease, Staff, Winner, League, 1st Edition and event stamps. A stamp shows as its own line in the card details and is added to the saved card name. You can correct it with Not correct? Fix it.

## AI border check

After each side is detected, Claude is shown a magnified strip of each border with the detector's candidate edges numbered, and picks the one on the real printed border. Lines you've already moved by hand are never overridden. Inside Claude this uses your Claude account; on your own copy it goes through the worker's `POST /vision` (same `ANTHROPIC_API_KEY`).

## Real grades → a model that improves

In **My checked cards**, tap **Add real grade** when a card comes back from grading. Each saved check keeps its measurements, identity and real grade. **Copy dataset** exports them all as training data. See `AI-GRADING-PLAN.md` for how to turn this into corner, edge and surface grading.

## Things to know

- eBay and Vinted sometimes block requests from cloud servers (403 errors). If that happens, save or copy the photo from the listing and paste it in. Vinted is stricter than eBay.
- The worker only fetches eBay/Vinted pages and their image servers, so it can't be used as an open proxy.
- eBay photos are fetched at their largest size (1600 px). This usually gives 12–20 px per mm on the card, enough to tell 55/45 from 60/40.

## How detection works (and what improved over EdgeGrading)

1. **Card edges.** The background colour is learned from the photo's outer frame, and the card is separated from it. A second, gentler pass catches light cards on light surfaces. Each cut edge gets a straight-line fit with sub-pixel refinement, ignoring rounded corners. Tightly cropped scans are recognised automatically.
2. **Perspective.** The four corners are mapped to a true 63 × 88 mm rectangle, which corrects tilt and keystone distortion. EdgeGrading doesn't straighten photos.
3. **Printed frame.** For each side, colour changes are summed along hundreds of lines across the border. An edge only counts if it shows in at least 4 of 5 stretches of the side *and* is a real colour step, which rejects JPEG ringing and art texture. Opposite sides are chosen together.
4. **Worst point.** Each border is measured at 5 points to catch prints that aren't parallel to the cut. PSA says it measures the most off-centre point.
5. **Uncertainty.** The ± margin comes from the photo's resolution. Results near a grade boundary are marked "borderline".

Grader figures (PSA, BGS, SGC, CGC, TAG, ACE, Edge) are in the `GRADERS` table in `centering-core.js`, so they're easy to update.
