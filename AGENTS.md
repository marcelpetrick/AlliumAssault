# AGENTS.md

Guidance for coding agents (and humans) working on Allium Assault.

## Project

Turn-based 3D artillery game in the spirit of Worms Armageddon, starring garlic buddies. Runs
entirely in the browser as a static site: local hot-seat and human-vs-AI.

- Stack: TypeScript (strict), Babylon.js 9 (`@babylonjs/core`), Vite 8, Vitest 5, Playwright on
  Google Chrome; ESLint (typescript-eslint type-checked), Prettier, Stylelint, markdownlint.
  Dependencies are pinned to exact versions; `overrides` in `package.json` pins patched transitive
  dependencies.
- Real 3D graphics only — no pixel or voxel art. The earlier 2D prototypes were discarded; do not
  reference or restore them.

## Layout

| Path                      | Contents                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     | Rule                                                             |
| ------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------- |
| `src/core/`               | Game rules: terrain field, marching squares, physics, weapon table, sheep/flyer/strike actors, napalm flames, crates, match state machine, AI, navigation, jetpack and homing guidance; `match.ts` the vocabulary a match is made of, `assert.ts` invariants                                                                                                                                                                                                                                                                                                                                                 | Pure TypeScript — no Babylon, no DOM. Unit tested.               |
| `src/render/`             | Babylon.js scene, terrain mesh, buddies, effects, camera                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     | Reads core state and events, never changes rules                 |
| `src/ui/`                 | HTML/CSS overlay: menus, setup, about, HUD; `settings.ts` persisted settings, `dom.ts` element lookup                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |                                                                  |
| `src/audio.ts`            | Web Audio synthesizer; every sound is generated, no asset files                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |                                                                  |
| `src/app.ts`              | Frame loop, input, event dispatch, `window.__allium` test hook                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |                                                                  |
| `tests/`                  | Vitest: the rules core at the top level; `render/` on Babylon's NullEngine, `ui/` and `app/` on happy-dom; fakes for canvas, Web Audio and the engine in `support/`                                                                                                                                                                                                                                                                                                                                                                                                                                          |                                                                  |
| `bench/`                  | `core.bench.ts`, the stage-by-stage measurement behind `npm run profile`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     | Numbers and method live in `docs/PERFORMANCE.md`                 |
| `e2e/`                    | Playwright tests in Google Chrome: `game.spec.ts` (flows, settings, about), `weapons.spec.ts` (one test per weapon), `features.spec.ts` (crates, tombstones, sceneries, sounds, HUD), helpers in `support.ts`                                                                                                                                                                                                                                                                                                                                                                                                | Every new weapon or feature gets an E2E test                     |
| `scripts/`                | `spdx.mjs` (SPDX check and fixer), `capture-media.mjs` (README screenshots and GIF), `capture-weapons.mjs` (one clip per weapon for `docs/weapons_preview.md`), `capture-features.mjs`, `refresh-media.mjs`, `media-manifest.mjs`, `media-kit.mjs` (other media, see `docs/MEDIA.md`), `check-firefox-fire.mjs`, `history_chart.py` (README growth and coverage chart), `coverage-badges.mjs` and `mutation-badge.mjs` (README badge endpoints, run by the Pages workflow), `mutation-plan.mjs` and `mutation-report.mjs` (mutation shards and gate), `sbom.mjs` (SPDX and CycloneDX documents of a release) |                                                                  |
| `.github/`                | Workflows, Dependabot, `CONTRIBUTING.md`, `SECURITY.md` — where GitHub looks for them                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |                                                                  |
| `REUSE.toml`, `LICENSES/` | REUSE annotations for files without headers, license texts                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |                                                                  |
| `docs/`                   | `README.md`, `VISION.md`, `ARCHITECTURE.md` (C4 + Mermaid), `PLAN.md`, `PERFORMANCE.md`, `SOUND.md`, `I18N.md`, `MEDIA.md`, `weapons_preview.md`, `touchdisplay-support.md`, `archive/`, `linkedin/` (social clips and their capture scripts)                                                                                                                                                                                                                                                                                                                                                                |                                                                  |
| `docs/tasks.md`           | Every request with status and version                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        | Update in every commit: add new requests, tick off finished ones |
| `docs/review.md`          | Latest code and architecture review with resolutions                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |                                                                  |

Core emits `GameEvent`s; renderer, HUD and audio consume them. Continuous state (charge level,
projectiles in flight) is read from the game every frame instead.

## Commands

```bash
npm ci
npm run dev        # http://localhost:5173
npm run lint       # ESLint (type-checked), Prettier, Stylelint, markdownlint, SPDX check
npm run format     # apply Prettier, Stylelint and markdownlint fixes
npm run spdx:fix   # add SPDX headers to new files
npm run lint:reuse # official REUSE check (needs uv)
npm run typecheck
npm test           # Vitest
npm run profile    # measure the rules core stage by stage (bench/, see docs/PERFORMANCE.md)
npm run profile:decisions # measure individual AI attack searches
npm run coverage   # Vitest with v8 coverage of all of src/ (thresholds enforced), report in coverage/
npm run e2e        # Playwright, Google Chrome, builds and serves on :4173
npm run verify     # lint, typecheck, coverage, build, e2e
npm run mutation   # StrykerJS over src/ (stryker.config.mjs); hours locally, 20 runners in CI
npm run mutation:plan -- 20                      # list the mutants per file and per shard
npm run mutation:check -- shard-*.json           # merge shard reports and apply the 80% gate
npm run capture-media -- http://localhost:4173   # regenerate README media from a preview build
npm run capture-weapons -- http://localhost:4173 # re-record docs/weapons_preview.md's clips
npm run capture-features -- http://localhost:4173 # terrain, factions, flood and AI GIFs
npm run refresh-media                            # rebuild and refresh every media family
npm run media-manifest                           # validate formats and record capture provenance
python3 scripts/history_chart.py                 # redraw the README history chart (needs matplotlib)
```

## Working rules

- **Controls:** Enter = jump, Backspace = back-flip, Space hold/release = charge and fire (Space
  again detonates sheep), arrows (or W A S D) walk, aim and steer the flying sheep, Tab cycles; 1–9 and 0 select
  the first ten weapons, Shift+1–9 and Shift+0 the next ten, and anything past those twenty gets a
  letter key of its own in `LETTER_KEYS` (T teleport, V Ming vase, F flamethrower, K self-destruct, J jetpack, H homing rocket). A click on the
  map calls strikes.
- **Adding a weapon:** definition in `src/core/weapons.ts` (kind, ammo, `special`, and `look`:
  projectile model, flight/fire/hit sounds, muzzle flash — presentation never switches on ids), appended to
  `WEAPON_ORDER` so existing hotkeys stay; behaviour in `Game` for new kinds (a timed action is a new `TurnAction` variant stepped by
  `stepAction`; a new phase goes into `COUNTDOWN_PHASES`/`ACTION_PHASES`); held model in `buddyView.ts`, projectile model in
  `effects.ts`, sounds in `app.ts`/`audio.ts`; README and VISION tables; unit test and E2E test.
  The AI picks up projectile, strike and melee weapons from their kind.
- **Player-facing text:** every string a player reads goes through `t()` from `src/ui/i18n.ts`, and
  every weapon name through `weaponName()`. `src/core` must never hold a sentence: where the rules
  need to say something they emit an id and its numbers, and the interface phrases it. A new key
  goes into all four catalogues — the tests check. See [docs/I18N.md](docs/I18N.md).
- **Invariants:** no non-null assertions in `src` — use `defined()` from `src/core/assert.ts` or
  `query()` from `src/ui/dom.ts`, which fail with a clear message.
- **Babylon imports:** always from the symbol's own module (`@babylonjs/core/Meshes/meshBuilder`),
  never from the package root — the root is a barrel that drags the whole engine into the bundle.
  Parts of Babylon's API are installed on `Scene.prototype` by a side-effect module and must be
  imported by name as well (`import '@babylonjs/core/Culling/ray'` for picking); such a gap builds
  and typechecks fine and only the browser suite catches it.
- **AI behavior:** Normal should collect safe nearby supplies, handle basic jumps, account for
  allies and hazards, and use ropes only for checked routes. Test completed pickups/traversals
  and useful attacks, rather than only that movement or a hook launch happened. Easy may have
  larger aim errors; avoid obvious movement failures on every difficulty.
- **Cross-browser fire:** preserve the emissive mesh fallback for torch, ground fire and blasts at
  both graphics budgets. The repeatable headed Firefox audit is
  `xvfb-run -a node scripts/check-firefox-fire.mjs http://localhost:4173` after a preview build
  (`npx playwright install firefox` first). It checks ordinary Firefox WebGL preferences, both
  torch facings and two resolutions; inspect the saved screenshots as well as the assertions.
- **Media and documentation:** follow `docs/MEDIA.md`. Refresh affected screenshots, weapon/feature
  GIFs and social captions when visible rules change; update the manifest with the generated files.
  Captures must assert the demonstrated outcome and fail on browser errors. Review local links
  after moving a document. Preserve dated archives rather than rewriting historical facts.
- **Authored test arenas:** tests about a particular wall, bounce, rope anchor, cave or sound
  sequence should create that geometry explicitly. Generated-map tests exercise seeds and topology;
  procedural variety must not silently change a feature fixture's intended floor or ceiling.
- **Painted terrain:** preserve the shared mask-to-terrain conversion for setup preview and gameplay,
  validate saved masks and safe spawn capacity, and keep spawn selection stable across rematches.
  Cover real brush input, cancellation, persistence, floating islands and faction compatibility.
- **AI movement:** planning and play share jump/rope control and real body collision. Aircraft
  approach arrows apply only to humans; AI uses `setStrikeDir()` explicitly. Check actual crate
  collection, landing and damage, including hazards and faction allies.
- **Factions:** friendly fire remains enabled. Allies share victory but retain team turns and ammo.
  Homing locks and AI targeting reject faction allies; allied kills must not earn enemy-kill awards.
- **Verification:** `npm run verify` must be green before every commit. All four coverage thresholds are 99%, for `src/` as a whole and for `src/core` on its own. Add or update unit tests
  for rule changes and E2E checks for user-visible flows.
- **Mutation score:** at least 80% over all of `src/`, enforced on every push to `master` by
  `mutation.yml`; Release and Pages refuse a commit without a green run. Raise it with tests, never by
  excluding mutants. A mutant is arbitrary broken code: on your own machine run it only in a separate
  process namespace, `unshare --user --map-current-user --pid --fork --kill-child --mount-proc npm run mutation`.
- **E2E in headless Chrome** renders with SwiftShader at about 2 fps: drive tests through
  `window.__allium` (`state()`, `startMatch()`, `fastForward()`, `stepFrames()`) instead of
  waiting on real time.
- **Licensing (SPDX / REUSE):** every file carries `SPDX-FileCopyrightText` and
  `SPDX-License-Identifier` headers (GPL-3.0-or-later), or is annotated in `REUSE.toml` (Markdown,
  JSON, images). `npm run spdx:fix` adds headers to new files, `npm run lint:spdx` checks (part of
  `npm run lint`), `npm run lint:reuse` runs the official REUSE tool (needs uv); CI runs it too.
- **Commits:** small and atomic, Conventional Commit messages (`feat(core): …`, `fix(render): …`,
  `docs: …`) with a body explaining why.

## Versioning

[Semantic Versioning](https://semver.org/).

- **Version ownership:** never reset or change the version to `1.0.0`; only the user makes that
  change. Continue from the current version with normal SemVer increments.
- **Every commit bumps the version** in `package.json` / `package-lock.json`
  (`npm version X.Y.Z --no-git-tag-version`) and adds a matching `CHANGELOG.md` section.
  Patch for fixes, docs, balance and dependency updates; minor for features; major for breaking
  changes.
- **Do not tag commits.** A `vX.Y.Z` tag is created only when a release is published; pushing
  the tag runs `.github/workflows/release.yml` (verify, zip the build, SBOM, GitHub release). Push at
  most one tag per push — GitHub skips workflows when more than three tags arrive at once.
- Never push, tag or publish without being asked.
