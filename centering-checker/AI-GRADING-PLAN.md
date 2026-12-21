# Making the grade accurate: an AI grading plan (Pokémon first)

## Where things stand

| Part of the grade | How it's done now | Accuracy |
|---|---|---|
| Centering | Measured (`centering-core.js`): straightened card, 8 lines, mm borders | Within ~0.1 mm on clean test photos. Limited by photo resolution and flatness. |
| Card identity | Claude reads name, number and set symbol; the worker checks it against the Pokémon TCG API | Good when the collector number is legible |
| Corners, edges, surface | **Not graded yet** | Needs a trained model (below) |

Centering is geometry, so measuring beats learning there. Corners, edges and surface are judgement calls that graders make under a loupe and angled light. Those are where a trained model is needed.

## What Guardian TCG says it does

- Its marketing describes a full condition report: centering, corners, edges and surface, with BGS-style subgrades, a PSA grade estimate and a shareable "Lab ID".
- It claims LiDAR depth measurement (centering in mm, corner lift above the table), an on-device model, and training on "500,000+ professionally certified cards".
- None of this is independently verified. The app has a 4.0★ rating from 138 ratings, and the visible reviews talk about scanning and prices, not grading accuracy.

**Takeaway:** the structure is right (identify → measure → per-pillar model → per-company estimate → evidence). The edge they claim is data: hundreds of thousands of images paired with real grades.

## Three ways to get corners, edges and surface

### Option A: rent it now (fastest)
**Ximilar Card Grader API**: `POST /card-grader/v2/grade` returns per-corner and per-edge grades, plus surface, centering and an overall grade, with visualisations. There's also a cheaper `/v2/condition` endpoint (Near Mint / Played / Damaged).
- Cost: credits per call (their blog lists 100 credits for a grade, 50 for condition, 10 for an identification).
- Use it from the worker, never from the browser (keep the API key secret).
- Also useful as a **teacher**: store its outputs next to the real grades you collect, to bootstrap your own model.

### Option B: train your own (best long-term, "gets better each time")
The pipeline already produces the hard part: a **straightened, mm-scaled card** with known edge positions. From it you can cut standard crops:

| Crop | Size (at 16 px/mm) | Model |
|---|---|---|
| 4 corners × 2 sides | 8 × 8 mm | Corner wear/whitening classifier → corner subgrade |
| 4 edges × 2 sides | strips 3 mm deep | Edge chipping/whitening classifier → edge subgrade |
| Whole front, tiled | 16 × 16 mm tiles | Surface defects (scratch, print line, dent, crease) detector |

A small CNN or a fine-tuned vision transformer per crop type works well. Combine the subgrades with your measured centering in a small model (gradient boosting) that predicts the **final grade per company**, because PSA, BGS and CGC weigh things differently.

### Option C: hybrid
Ship A now. Log every A prediction with its photos. Train B as labelled data accumulates, and switch over pillar by pillar once B beats A on held-out real grades.

## The data flywheel (how it improves each time)

```
user scans card ──► measurements + crops + identity saved
        │
        ▼
card comes back from PSA/BGS/CGC ──► user adds real grade + cert no.  (already in the page: "Add real grade")
        │
        ▼
cert verified (PSA Public API: cert lookup) ──► trusted label
        │
        ▼
weekly retrain ──► evaluate on held-out cards ──► ship if better ──► predictions improve
        │
        └─► ask users first about the cards the model is least sure of (active learning)
```

### Where labels come from

1. **Your users.** "Add real grade" (built) captures service, grade and cert number against the stored measurements. Export: *Copy dataset* (format `centering-dataset/1`).
2. **Your watcher app.** Graded listings on eBay show the slab label (company, grade, cert number) plus photos. Verify certs via the **PSA Public API** (`/cert/GetByCertNumber/{cert}`; free account, bearer token). Slab photos are harder (glare, plastic), so weight them lower.
3. **Subgrade labels.** PSA gives only an overall grade. BGS and TAG publish subgrades (TAG also maps defects), which make far better training targets for corners, edges and surface.
4. **Paid image datasets.** GemRate's API offers cert images on its higher plans. Check the licence before training on them.

### Keeping it honest

- Hold out ~15% of cards, never trained on. Report **exact-grade accuracy**, **within ±1 grade**, and mean absolute error, per company.
- Calibrate the confidence shown to users (temperature scaling), so "90% likely a 9" is true 90% of the time.
- Always show *why*: the crop that cost the grade (e.g. "top-left corner whitening, back").
- Capture quality is half the accuracy: the scanner already enforces flat, framed and still. Next steps: a glare check, and a second photo under angled light for surface.

## Card identification (Pokémon only)

- **Now:** Claude reads the name, collector number (e.g. 4/102) and set symbol from the straightened front → the worker queries the Pokémon TCG API (`api.pokemontcg.io/v2/cards`, `name:"…" number:…`) and picks the set whose printed total matches → returns the official id, set, rarity, image and TCGplayer market price.
- **pokemontcg.io** is still free (1,000 requests/day without a key, 20,000 with a free key). Its team now pushes **Scrydex** as the paid successor. Plan to switch for production.
- **Later (fully on-device):** compute an image embedding of each official card image once (all English Pokémon cards ≈ 20k), then match the scan by nearest neighbour. Ximilar reports 94%+ exact-match accuracy with this approach for Pokémon, MTG and Yu-Gi-Oh!. Use the collector-number read to break ties between reprints.

## Suggested order

1. Ship identification + centering (done) and start collecting real grades (done).
2. Add Ximilar `/v2/grade` to the worker for corners, edges and surface, and log everything.
3. After ~1–2k verified grades: train corner and edge models on your crops. Compare with Ximilar on the held-out set.
4. Add a surface model once you have angled-light captures.
5. Move identification on-device with embeddings when request volume makes API calls costly.
