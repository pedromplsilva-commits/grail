# Pokémon TCG Watcher — handover

Read this first. It is written for whoever picks the project up next, human or assistant, on a
machine that has never seen it.

---

## What it is

A restock and new-listing alert service for sealed Pokémon TCG product at Portuguese retailers.
It crawls shops, works out which *set* each box belongs to, groups listings into products, and
pushes a notification when something a person asked about changes.

One retailer is live: **continente.pt**, 26 measured SKUs at the time of the spike, 39 products in
the feed today. **toysrus.pt** returns 403 behind Cloudflare and **elcorteingles.pt** behind Akamai;
both are parked, not solved.

Two surfaces: an Expo/React Native app in `mobile/` (iOS, Android, web from one codebase) and a
dependency-free HTML prototype in `web/` that the API serves at `/`.

---

## Getting it running on a new machine

```bash
# 1. Node 24 or newer. Nothing works below it — the project runs TypeScript directly and relies on
#    Node's type stripping. There is no build step and no transpiler to fall back on.
node --version

# 2. The server has ZERO runtime dependencies. `npm install` here fetches only TypeScript, for
#    typechecking. The server itself runs with nothing installed.
npm install

# 3. Prove it before changing anything.
npm test            # expect 263 passing, 66 suites
npx tsc --noEmit

# 4. The app.
cd mobile && npm install && npx tsc --noEmit -p tsconfig.json
```

Then, from the repo root:

```bash
npm run phone
```

That starts the API if it is down and prints what the phone needs. It exists because three
separate failures — API stopped, Metro stopped, the machine's address changed — all look identical
from a phone, and guessing between them is miserable.

| Command | What it does |
|---|---|
| `npm run dev` | the API on :4317, also serves `web/` |
| `npm run watch` | the crawl loop: refresh 10 min, discovery when the catalogue moves |
| `npm run watch-once` / `:dry` | one pass; `:dry` writes nothing |
| `npm run phone` | status, starts the API, prints the `exp://` and API addresses |
| `npm run icons` | regenerates the app icons |
| `npm run confirm` | the operator's alias queue — the one irreversible write, deliberately CLI-only |

---

## The two documents that outrank everything

```
_bmad-output/planning-artifacts/ux-designs/ux-pokemon-tcg-watcher-2026-09-24/
    DESIGN.md        how it looks — components, tokens, sizes
    EXPERIENCE.md    how it behaves — alerts, matching, the reasoning behind each rule
```

**These are the spine and they win over any mock, screenshot or assumption on conflict.** When the
code and the spine disagree, that is a bug in one of them and it gets resolved explicitly, not
quietly. Several entries in the history are corrections to the *spine* after the code turned out
to be right.

`mobile/src/theme.ts` transcribes DESIGN.md's tokens. Do not re-derive values from `web/`.

---

## The decision log

```
_bmad-output/planning-artifacts/briefs/brief-pokemon-tcg-watcher-2026-09-24/.memlog.md
```

132 entries, append-only, typed `decision | change | override | assumption | event`. It is the
record of *why*, including the wrong turns — several entries are `override`s correcting an earlier
entry. Read the last 20 before starting; append as you go:

```bash
W=_bmad-output/planning-artifacts/briefs/brief-pokemon-tcg-watcher-2026-09-24
uv run _bmad/scripts/memlog.py append --workspace $W --type decision --text "..."
```

---

## Hard lines

- **SealedWatch must never be a data source, at any stage.** Not for reference data, not for
  cross-checking, not "just to compare".
- **Affiliate is dropped** (2026-10-02). No commission, no disclosure, and **no redirect
  endpoint** — a `/go/:key` would put this server in the middle of every purchase and log who
  bought what. The API returns each offer's `buyUrl` as data; the app opens it in the system
  browser on a human tap.
- **The server keeps zero runtime dependencies and no build step.** This is why deployment is a
  440 KB folder copy. Adding a dependency is a decision, not a convenience.
- **Price comparison and "best time to buy" are explicitly future**, not quietly out of scope.

---

## Operator decisions you cannot infer from the code

| Date | Decision |
|---|---|
| 2026-10-06 | **Watching filters alerts.** Silence is the default; you hear about products you watched and nothing else. This reversed a broadcast model. |
| 2026-10-06 | **Anyone may file an unmatched product, and it applies for everyone** from the next crawl. Keyed per listing, so the next person's answer replaces a wrong one. |
| 2026-10-06 | **Japanese sets stay their own collections**, labelled with the English/romanised name plus a line naming the English release they correspond to. Never folded into the English set. |
| 2026-10-22 | **Write endpoints stay unauthenticated for now.** Accepted knowingly — see the risk note in `deploy/DEPLOY.md`. Tailscale is what keeps that sound. |
| 2026-10-26 | **New-arrival alerts exist and are not watches.** A product nobody has seen cannot be watched; this is the one subscription that is not product-scoped. Still off by default. |

---

## Architecture, briefly

**Three key spaces, and confusing them is the classic bug here.**

| Space | Key | Where |
|---|---|---|
| Events | `retailer:sku` | `src/watch/changes.ts` |
| Products | `printRun:setId:formatId`, e.g. `EN:me05:etb` | `src/feed/feed.ts` |
| User matches | the *listing* `retailer:sku` | `src/matching/matches.ts` |

Bridged by `productKeyOf()` in `src/feed/feed.ts` and `offerKeys()` in `mobile/src/format.ts`.
**Filing a product renames it** — `retailer:sku` becomes `EN:setId:format` — so both clients
*replace* rather than push, because the screen they are on is addressed by a key about to vanish.

**Matching is a ladder** (`src/matching/resolve.ts`), rungs 0–5: print run, set code, set name with
three tie-breaks, series, operator alias, user match. `EXPERIENCE.md` explains each rung and why
the tie-breaks exist.

**State is six JSON files in `data/`.** No database. `watches.json` and `matches.json` cannot be
regenerated; the snapshot can, by waiting for a crawl.

---

## Traps that have already cost time

- **The test suite must be handed both stores.** `loadResolver()` defaults aliases *and* user
  matches to live files in `data/`. A test that omits either describes today's data rather than
  the code. One real filing from the app turned three suites red while the matcher was untouched.
  Always `loadResolver(new AliasTable(), { get: () => undefined })`.
- **`npm` here enforces a minimum release age.** `npx expo install --fix` fails with `ETARGET` on
  packages published in the last week. **That is a supply-chain guard working, not a bug.** Do not
  override it. A failed run can leave `package.json` asking for versions it cannot fetch — realign
  it to what is actually installed.
- **Node's strip-only mode rejects TypeScript that emits code.** Parameter properties
  (`constructor(readonly x: T)`), enums and namespaces all fail at runtime, not at typecheck.
- **`mobile/` has no Node types.** A Node script belongs in the root `scripts/`, not `mobile/scripts/`.
- **`exactOptionalPropertyTypes` is on.** Omit a key; never assign `undefined` to an optional one.
- **An API restart is required after any `src/` edit** — Node type-strips at startup. Static `web/`
  files are read per request, but browsers cache `app.js`.
- **`src/api/static.ts` has no SPA fallback.** The web prototype routes on a hash: `#/product/<key>`.
- **Nothing here is supervised.** The API and crawler are foreground processes that die on sleep or
  restart, and the machine's LAN address drifts. A 25-day crawl gap is how a whole product launch
  was missed — the alert rules were never the problem.

---

## State of play

**Working and verified:** crawling and change detection; the matching ladder; the feed and
collections; watch and notify-when-available; the watched-products list; the match module on both
surfaces; Japanese naming; new-arrival detection and batching; the API including all write routes.

**Built but never delivered end to end: push.** The chain is sound and tested, and an audit on
2026-10-26 found three defects that would each have caused silent failure — a missing Android
`channelId`, token registration that only ran from the Preferences screen, and a batched-alert deep
link that navigated nowhere. All fixed. **What remains is `eas init`**, which needs an Expo account
login and therefore a human. Until a notification is seen arriving, treat delivery as unproven.

**Not started:** dark mode (DESIGN.md defines the palette; `app.json` pins light deliberately),
Dynamic Type, cold-load skeletons, offline staleness, accounts, the two blocked retailers.

---

## Deployment and devices

- `deploy/DEPLOY.md` — the backend on a Linux server, with systemd units. Recommends Tailscale over
  a public domain, and says why.
- `deploy/Start Watcher.command` + `READ ME FIRST.txt` — the Mac appliance route: a double-click
  that runs both processes under `caffeinate` so the machine cannot sleep through a launch.
- `mobile/README.md` — Expo Go, and the EAS build path for Android and iOS.

There is **no Xcode and no Android SDK** on the machine this was built on, so `expo run:ios` and
`expo run:android` cannot work there. EAS builds in the cloud and needs neither.

The app's server address is editable in Preferences, so a standalone build survives the address
changing without a rebuild.
