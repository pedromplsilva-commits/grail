# Pokémon TCG Watcher

Restock and new-listing alerts for sealed Pokémon TCG product at Portuguese retailers.
Node server with **zero runtime dependencies and no build step**, plus an Expo app in `mobile/`.

**Read `HANDOVER.md` before starting.** It covers the architecture, the operator decisions you
cannot infer from the code, and the traps that have already cost time. This file is only the part
that must never be got wrong.

## Before you change anything

```bash
node --version      # must be 24+; the project runs .ts directly via Node's type stripping
npm test            # 263 passing, 66 suites
npx tsc --noEmit
```

## The spine outranks you

```
_bmad-output/planning-artifacts/ux-designs/ux-pokemon-tcg-watcher-2026-09-24/DESIGN.md
_bmad-output/planning-artifacts/ux-designs/ux-pokemon-tcg-watcher-2026-09-24/EXPERIENCE.md
```

These win over any mock, screenshot or assumption. If the code and the spine disagree, resolve it
explicitly — and be willing to conclude the *spine* is wrong. Several entries in the log are
exactly that. Record every decision:

```bash
W=_bmad-output/planning-artifacts/briefs/brief-pokemon-tcg-watcher-2026-09-24
uv run _bmad/scripts/memlog.py append --workspace $W --type decision --text "..."
```

## Hard lines

- **SealedWatch is never a data source.** Not for reference data, not for comparison, not at any stage.
- **No affiliate, no commission, and no redirect endpoint.** A `/go/:key` would log who bought what.
  Offers carry `buyUrl` as data; the app opens it on a human tap.
- **Keep the server at zero runtime dependencies and no build step.** This is why deploying is a
  440 KB folder copy. A new dependency is a decision to argue for, not a convenience.

## Traps, each of which has already bitten

- **Tests must be handed both stores.** `loadResolver()` defaults aliases *and* matches to live
  files in `data/`. Use `loadResolver(new AliasTable(), { get: () => undefined })`, or the suite
  describes today's data instead of the code — one real filing from the app turned three suites red.
- **`npm install --fix` failing with `ETARGET` is a supply-chain guard, not a bug.** This machine
  enforces a minimum package release age. Never override it. A failed run can leave `package.json`
  demanding versions it cannot fetch; realign to what is installed.
- **Node's strip-only mode rejects TypeScript that emits code** — parameter properties, enums,
  namespaces. These fail at runtime, not at typecheck.
- **`exactOptionalPropertyTypes` is on.** Omit the key; never assign `undefined`.
- **Restart the API after any `src/` edit.** Node type-strips at startup.
- **Node scripts go in the root `scripts/`.** `mobile/` has no Node types.

## Reporting

Push has never delivered a notification — it needs `eas init`, which needs a human login. Say so
plainly rather than implying the feature works. The same goes for anything else verified only in
theory: state what was actually observed.
