# Repository review

## Dependency and release review — 1.84.3

Reviewed the branch against `origin/master` at `f89211b`, including the v1.84.2 dependency
commit that was already published. Both open Dependabot PRs target older pins or pins carried
forward unchanged. PR #17 failed on Babylon.js material assignments. Re-enabling the rule
reproduces the false positives in the seven renderer modules, so the scoped exception from
v1.84.2 remains necessary.

- **Medium · Architecture.** The released v1.84.2 commit was missing from `master`. The v1.84.3
  branch descends from that release, so integrating it also lands the previous pins and lint fix.
- **Low · Code.** Workflow actions used moving major tags. All action invocations now use the
  full commit SHA of an upstream stable release.
- **Low · Code.** Vite 8.4 combines the entry script and its preloads, triggering the old
  single-chunk warning even though total startup JavaScript fell. The threshold now sits just
  above the measured chunk size. The [performance guide](PERFORMANCE.md) records the comparison.
- **Low · Code.** The performance guide's DevTools snippet used a bare module specifier that
  the browser could not resolve from the console. The guide now describes the Chrome recording
  process used for the measured startup investigation.

The Markdown audit covered all 23 tracked documents. Setup, verification, release and gameplay
status instructions were refreshed where needed. The documentation tests check the weapon tables,
gallery and local links, including historical documents. The complete and production npm audits
report zero vulnerabilities. Core tests pass at 99.67% statements, 98.24% branches, 100% functions
and 99.91% lines. The [release plan](PLAN.md) links to the release and deployment evidence.

## October 2026 findings and resolutions

Reviewed the v1.78.6 baseline and the completed October changes through v1.83.1: rules, AI,
renderer, setup, tests, documentation and release workflows.

- **High: crate pickups vetoed by unrelated weak enemies.** Reproduced on all difficulties.
  Crate priority now considers actual attack value, health and trip duration; a short pickup wins.
- **High: cave walking tested against the skyline.** Reproduced beneath a low ceiling. Routes now
  run copied bodies through real walking/jump physics, checking water, falls, visible mines and fire.
- **High: rope routes were guesses.** Nearby overhead rock did not mean the chosen hook hit it,
  and releasing after a vanished crate repeatedly fired a new hook. Complete traversals are now
  simulated with the same controller as play; release is single, braking controls overshoot, failed
  crate routes are remembered for the turn. A test verifies a real pickup across a gap and landing.
- **Medium: selected aircraft weapons prevented walking.** Arrow keys selected approach direction.
  Approach arrows now apply only to humans; AI calls `setStrikeDir()` explicitly. A regression
  collects a box with only aircraft ammo, jumps a step and then calls its attack.
- **Medium: local browser verification could reuse stale output.** The configuration contradicted
  its own comment. Reuse is disabled so each suite builds the source it certifies.
- **Medium: Normal lacked useful repositioning.** It now checks nearby safe positions when the
  current attack is poor, retaining time to attack; lower aim noise improves ordinary shots.

- **Medium: every generated map contained the same cave/ledge recipe.** Seeded layout families now
  include genuinely solid plains and hills, clustered islands with water channels, and caverns.
  Profiles and feature sizes scale to the arena. Tests check full rosters across 24 seeds/sizes,
  body clearance, separation, monotonic solid columns and actual island channels.
- **Medium: wall selection was absent from the preview.** The preview now overlays both arena
  walls immediately; the browser test checks changed edge pixels, stable seed and reversible toggle.

The previous historical review follows for traceability. New feature reviews are appended here
with their verification results as implementation proceeds.

## Historical review — after v1.53.0

```text
Scope: the whole repository, not a branch diff — master is the only branch.
Base:  v1.53.0 (163 commits, 16.7k lines)      Reviewed: 2026-09-21
Areas: build and CI, architecture and layering, code, tests, documentation, licensing, media.
```

Asked for after the release: what is missing, what is off, and what ordinary industry practice would
add. Ten findings, each checked against the repository rather than assumed. Findings 1 to 8 were
fixed in 1.54.0, finding 9 in part in 1.56.0; finding 10 is still recorded as work with its own
scope.

## Findings

### 1 — HIGH · The coverage gate never ran

`npm run verify` and all three workflows ran `npm test`, which does not measure coverage, while the
98% thresholds raised in 1.43.3 live in `vite.config.ts` and are only checked by `npm run coverage`.
So the gate existed on paper and nothing enforced it — and branch coverage had already slipped to
**97.97%**, below the threshold, without a single red run. Fixed: `verify`, CI, Pages and Release
all run `npm run coverage`, and the branches that had slipped are covered again (98.1%).

### 2 — MEDIUM · Browser tests had no retry

Two runs during the session failed on `net::ERR_NETWORK_CHANGED` — the machine's network changed
under the browser — which says nothing about the game. A deterministic suite with `workers: 1` and
no retries turns any such hiccup into a red build. Fixed: `retries: 1`.

### 3 — MEDIUM · No community health files

A public repository was missing `CONTRIBUTING.md`, `SECURITY.md`, `.editorconfig` and a Dependabot
configuration. `AGENTS.md` carried the house rules, but only for agents. Fixed: all four added;
`CONTRIBUTING.md` points at `AGENTS.md` rather than repeating it, `SECURITY.md` states the honest
attack surface (a static site, one `localStorage` entry, no backend), and Dependabot proposes pinned
updates weekly with grouped dev tooling.

### 4 — MEDIUM · `docs/ARCHITECTURE.md` had drifted

It still said "nineteen weapon definitions" and knew nothing of the platform, the teleport, gravity,
the Sudden Death flood, the map preview or the particle sweeper; the turn state machine had no
`panicking` state and the intro timing was out of date. Fixed: components, state machine and rules
list brought back in line with the code.

### 5 — LOW · A finished plan was still presented as current

`todo.md` (743 lines) was fully implemented and duplicated `tasks.md`, so two documents claimed to
be the backlog. Fixed: moved to `docs/archive/todo-2026-09.md`, with the links in `tasks.md`
repointed.

### 6 — LOW · A shared link showed nothing

`index.html` had a title and a favicon but no description, no Open Graph tags and no theme colour,
so the Pages link posted anywhere showed a bare URL. Fixed.

### 7 — LOW · Reduced motion was ignored

The overlay pulses, slides and floats; `prefers-reduced-motion` was not honoured anywhere. Fixed for
the overlay's own decoration, deliberately not for the game itself, which is the motion the player
asked for.

### 8 — LOW · A duplicated row in the README

The teleport row appeared twice, from a documentation script that ran twice. Fixed, and the whole
weapon table was regenerated from the weapon order so it cannot drift from the code again.

### 9 — PARTLY FIXED (1.56.0) · `game.ts` (1,571 lines) and `effects.ts` (1,348) are too big

Both are cohesive but well past the size where a reader can hold them in their head, and both grew
another 200 lines today. `game.ts` splits cleanly along the turn state machine, weapon execution,
and the per-actor stepping (crates, mines, flames, graves); `effects.ts` splits into one-shot
particle effects, persistent effects (fire, torch, drill) and the model views. Not done here: it is
a large, mechanical, risky refactor that touches everything and deserves its own session and its own
review, so it is recorded as **T98**.

**Resolution (1.56.0).** `game.ts` gave up the 250 lines that came before the class — the config,
the things a match contains, the phases, the turn actions, the events and the tuning constants — to
`src/core/match.ts`, and re-exports all of them, so no import in `src`, `tests` or `e2e` changed.
`game.ts` is now 1,392 lines and is only the state machine. `effects.ts` still stands at 1,345 and
is the remaining half of the finding: splitting it is best done the next time it changes, which the
profiling work in 1.56.0 deliberately did not force.

### 10 — FIXED (December 2026) · The renderer and the UI have no unit tests

`src/render` and `src/ui` were covered only by the browser suite. Coverage was measured over
`src/core` alone, so the gate said nothing about the other half of the code: counted over all of
`src/`, the unit tests reached 42.93% of lines and 57.49% of branches.

**Resolution.** The renderer now runs in Vitest on Babylon's NullEngine, the UI and the app shell on
happy-dom, and the synthesizer on a recorded Web Audio graph. Coverage is measured over everything in
`src/` and enforced at 99% for statements, branches, functions and lines, with `src/core` held to the
same mark on its own. What a frame looks like is still for the browser suite.

The first run found a real defect: `decorations.ts` and `environment.ts` scattered trees and ground
props through Babylon's thin instances without importing the module that implements them. The calls
were silent no-ops, so the trees, flowers and grass were gone. The committed screenshots date it: the
scenery is there on 21 September 2026 with Babylon.js 9.27.1 and missing on 14 October with 9.30.0.

## Checked and found sound

- **Layering.** No file in `src/core` imports from `src/render` or `src/ui`; the rules really are
  pure. The renderer reads state and events and never writes to the core.
- **Type safety.** `strict`, `noUnusedLocals`, `noUnusedParameters`, `noFallthroughCasesInSwitch`,
  type-aware `typescript-eslint` in strict mode. No non-null assertions in `src/`; `defined()` and
  `query()` carry the message instead. No `any`, no `TODO`, no `FIXME` anywhere in the tree.
- **Supply chain.** Every dependency pinned exactly, `npm audit` clean, `overrides` used for a
  patched transitive dependency, REUSE checked in CI by the official tool.
- **Workflows.** Least-privilege `permissions`, `concurrency` groups, pinned Node, timeouts on every
  job, Playwright artefacts uploaded on failure, actionlint on the workflows themselves.
- **Determinism.** Terrain, spawns, crates, wind and AI aim all draw from seeded streams, so a seed
  really does replay; the fixed-step simulation is independent of the frame rate.
- **Build output.** 6.8 MB of JavaScript, 1.5 MB gzipped, which is Babylon.js and is cached after
  the first load; nothing else ships.

## Melee review — 1.80.1

The bat had radius zero, so a swing could damage a buddy but never the wall beside it. Give it a
0.9 unit carve radius, retain the punch carve, and remove the obsolete zero-radius melee guard.
Core and browser scenarios check both tools against rock without a victim, distant misses, and
indestructible arena boundaries. No rule changes to buddy damage or knockback.

## Jetpack review — 1.81.0

The powered action uses acceleration and terrain collision, with six seconds of fuel and a
three-unit descent speed cap. Review caught a timeout/damage path that could hand the turn on
while its owner was airborne: the governor now remains until landing, death or drowning. Landing
restores aiming, preserving a follow-up attack. Real browser input verifies acceleration, fuel,
visible cone exhaust and the subsequent bazooka shot; core scenarios include heavy gravity,
ceilings, enemy damage, lethal damage and supplies collected during flight.

The full jetpack gate also caught the wider weapon bar overflowing at 960 pixels. Compact HUD
breakpoints now account for the expanded arsenal at Normal, Large and Huge text sizes; the
existing viewport browser regression checks all three.

## Homing rocket review — 1.82.0

The projectile stores a buddy id, preserves three seconds of normal ballistic physics and then
steers towards the living target without bypassing ordinary swept collision. A lost target retains
the last heading; invalid locks cannot spend ammo. Tests exercise an actual intervening wall with
a live target, moved/lost targets, crate pickup, AI launch and real mouse locking in the browser.
Review corrected the help stock to one per crate rather than one per team, and authored the
browser camera setup so its click actually reaches the visible enemy. The existing powered-rocket
sounds are reused through presentation metadata. Help now lists the actual digit and letter keys
rather than extending Shift+numbers past nine.

## Faction review — 1.83.0

Faction membership now drives enemy relationships and the victory condition, while ordinary team
turns and inventories remain separate. Friendly fire stays active. Core tests include an ally
eliminated before victory, independent team ammo, draws and old settings with the mode disabled.
Direct gun planning rejects allied bodies between shooter and target; homing locks reject allies.
The browser checks editing/persisting faction names, friendly damage and the shared victory UI.
Review caught all-one-faction setup silently starting without opponents; Start is now disabled
with a translated explanation until two opposing factions are configured.

A long-name browser case reproduced the timer/pause controls reaching 1177 pixels on a 960-pixel
viewport at Huge text size. Team and buddy labels now wrap unbroken names, keeping every top HUD
control within the viewport; the test measures each control rather than only its fixed parent.

## Final integration review — 1.83.1

- **AI could still fail with only aircraft ammo.** Removed the ordinary-weapon workaround. Human
  approach input is separated from AI movement; real pickup and subsequent aircraft direction are
  checked in core and Chrome. The browser scenario records position at pickup, before a later
  successful retreat moves the buddy back across the arena.
- **Repositioning planned jumps it never executed.** Planning and play now share a proactive jump
  decision. Jump before touching a step so collision cannot erase the horizontal launch velocity.
  Tests require an actual jump and a damaging attack after crossing the obstacle in both directions.
- **Retreating could walk into water.** Preview the real route, require a grounded endpoint, prefer
  the direction away from the target and use the safe opposite direction when needed. Remain on
  small islands when neither route is safe; water, flames and visible mines constrain routes.
- **Allied kills could earn enemy-kill awards.** Faction damage stays active and is recorded as
  friendly; lethal allied damage no longer increments enemy kills.
- **Statistics UI depended on slow rendered time.** Both scoreboard scenarios now freeze the
  automatic loop and explicitly step the victory delay after the AI match ends. This follows the
  same deterministic frame control as the match-completion test.
- **Coverage and test scope.** All core files remain measured. Thresholds are now 98.1% for all
  four metrics. `npm run verify` checks formatting/licensing, strict types, coverage, the production
  build and the complete Chrome suite. Browser outcome tests cover every selectable weapon and
  the requested movement, tools, AI and faction flows; arbitrary combinations are not exhaustive.

### Firefox fire investigation

The current renderer already uses emissive 3D mesh fallbacks alongside particles. Missing fire
could not be reproduced with ordinary headed Firefox WebGL preferences: Low at 1280×720 and
800×600, and Full at 1280×720 show the aimed torch in both facings, ground flames and blast glow.
The browser reports WebGL 2.0 and a masked Intel renderer; no page or console errors were observed.
This evidence does not establish the cause of the user's earlier session or certify every GPU.

Repeat after building and serving a preview:

```bash
npx playwright install firefox
xvfb-run -a node scripts/check-firefox-fire.mjs http://localhost:4173
```

On a desktop with a display, omit `xvfb-run -a`. The audit uses no forced Firefox WebGL preferences.
Assertions check mesh state, direction and errors; inspect the screenshots for visible colour and
placement. It allows the compositor to present frames before capturing.

- [Low, 800×600](screenshots/firefox-low-800.png)
- [Low, 1280×720](screenshots/firefox-low-1280.png)
- [Full, 1280×720](screenshots/firefox-high-1280.png)

Sudden Death still raises water once per turn, ordinary rope stock remains three, platforms remain
two-use, and drilling cushions a fall only while active. Existing browser regressions verify these
rules together with fire cleanup and the newly expanded arsenal.

## Documentation and media review — 1.83.2

- September screenshots and most GIFs showed an older arsenal and terrain. Every media family is
  regenerated; new feature clips demonstrate real flooding, named factions and completed AI
  crate/rope pickups. Captures use authored arenas, assert outcomes and fail on browser errors.
- Eighteen local references still pointed at moved documents, and historical task anchors omitted
  completion suffixes. These are repaired; local file/image references now have a regression test.
- The document index called the active plan historical. Vision still claimed AI never ropes;
  architecture omitted jetpack phases/navigation and described the old crate/rope heuristic.
  Current controls, faction victory, the seven-second route budget and 98.1% thresholds are updated.
- The coverage chart stopped before the latest game changes and still labelled 98%. It now includes
  the verified 1.83.1 gameplay measurement and reads the threshold from the current configuration.
- Security and current contributor prose claimed a clean audit despite the unresolved development
  `braces` advisory. The 14 October audit has eight affected development package entries and no
  production findings; documentation now states that scope. No dependency change is hidden here.
- Social captions/post copy still advertised seventeen weapons, old test counts and unsupported
  phone controls. Refreshed videos/drafts use current facts. Earlier personal post/research copy
  stays explicitly historical; no social post is sent by these scripts.
- The refreshed setup screenshot exposed pale faction-name text on a white default input. These
  fields now have an explicit dark background, readable text and a visible keyboard-focus outline.
  The existing faction browser flow checks the actual text/background contrast before editing.
- The complete refresh exposed a missing JSON coverage reporter hidden by an overly broad catch.
  It now explicitly generates the summary and reports file/JSON errors; only a genuine core diff
  skips the historical cache update. A metadata-only command repeats the corrected final stages.
- The media manifest records hashes, decoded frame counts, dimensions and capture provenance.
  Visual checks supplement these checks; the same frame count alone cannot prove a useful clip.

Performance numbers are dated observations. The current profile smoke run passes its ceilings;
the old before/after import comparison remains labelled historical. Core and browser coverage
continue to describe representative cases rather than every possible match.

## Dependency and release review — 1.83.3

The 15 October npm registry review checked all 16 direct dependencies and both overrides.
Every entry was already pinned exactly. Playwright 1.64.1 and typescript-eslint 8.71.2 are stable,
non-deprecated patch updates; their matching packages account for all 14 lockfile version changes.
No runtime dependency, application rule, linter policy or coverage threshold changes.

TypeScript 7.0.2 is deferred because the current linter declares `typescript >=4.8.4 <6.1.0`.
TypeScript 6.0.3 is the latest compatible stable release. Node typings 24.19.2 are the latest
24.x release and match the configured runtime; the 26.x typings describe a different runtime.
The `braces` advisory remains unresolved in the latest published 3.0.3; the dependency update
retains eight affected development-package entries and zero production audit findings.

The complete repository verification and official REUSE checks gate the release commit.
The authorized v1.83.3 tag runs independent release packaging and Pages verification, publishing
the static archive and SHA-256 checksum alongside the updated playable site. Capture provenance
continues to describe the 1.83.2 recordings rather than relabelling them as freshly captured.

## November dependency review — 1.83.6

The npm registry review on 3 November checked all direct dependencies and existing overrides.
Babylon.js advances to 9.33.2; Vitest and coverage-v8 advance together to 5.1.0; Stylelint 18
uses its matching standard configuration 41. Existing styles pass the new defaults without
changing policy or suppressing any new rule. Node typings return to the latest supported 24.x
line, matching the actual Node 24 local/CI runtime. TypeScript 7 remains outside the current
typescript-eslint peer range, so the compatible 6.0.3 compiler stays pinned.

The updated Stylelint dependency tree no longer includes the table/AJV consumer of fast-uri.
Remove its unused override instead of forcing the incompatible 4.x major into a 3.x consumer.
Remaining overrides are exact, used and current. Both full and production npm audits report
zero findings. Full repository verification and REUSE checks gate the dependency commit.

The current workspace contains a separate, unmerged Gource branch. Dependency and weapon work
uses an isolated checkout of current master, preserving those existing media commits and files.

## Homing and complete arsenal review — 1.83.7

### Reproduction and resolutions

A normal fully charged homing shot at aim 0.65 struck flat terrain after **2.08 seconds**,
before its old three-second guidance delay. A nearly vertical shot survived and hit, explaining
why the old authored test passed. Normal starting stock was zero, and a head/label click could
silently miss the small world-space lock circle. The corrected weapon has one normal starting
use, a one-second ballistic opening and screen-space body/name selection. Enemy-only validation
and the core's collision solver remain authoritative. Chrome checks exercise actual mouse/key
input at 800×600 and 1280×720; Firefox repeats the flight at both graphics budgets.

[Team17's Worms 2 guide](https://w2.worms2d.info/main.html?area=weap&page=good&weap=one)
describes selecting a target and allowing launch clearance before guidance, with objects still
intercepting the missile. The [Armageddon manual](https://ftp.zx.net.nz/pub/archive/ftp.team17.com/pub/t17/manuals/Worms_Armageddon.pdf)
also describes target selection followed by a charged launch. The one-second timing is chosen
for Allium's measured world scale; these references do not establish an exact one-second timer.
Allium keeps the previously requested moving-buddy tracking. Armageddon's underwater capability
and fixed map-point selection are different features from this game's current design.

A separate returning-shot fixture exposed a predictor that ignored its owner throughout the
flight: it predicted an enemy hit where real play hit the shooter. Prediction now uses the same
initial safety window as real collision. Minigun burst physics already read the current aim, but
player aiming stopped outside the aiming phase; arrows now control the live burst.

Help formerly printed a spray's zero direct damage and omitted payload quantities. It now shows
shots, fragments, crushing impacts and fuel/burning damage, with translated labels. Self-destruct
help uses current HP; the README no longer incorrectly caps it at 100. The optional victory
screenshot that repeatedly timed out is removed; DOM victory/rematch assertions verify the flow.

### All 26 selectable weapons

The values below are configured maximum/direct or payload values. Explosion falloff, missed
rounds and victim motion affect actual damage. The [physical outcome suite](../tests/weapon-outcomes.test.ts)
checks health loss, actual motion, ammunition, digging and utility outcomes. Existing core and
[browser weapon tests](../e2e/weapons.spec.ts) cover timing, collisions, sound and controls.

| Weapon              | Normal stock | Damage configuration | Behavior reviewed                                                                          |
| ------------------- | -----------: | -------------------- | ------------------------------------------------------------------------------------------ |
| Bazooka             |            ∞ | 50                   | Wind/gravity arc; contact blast carves ground and launches its victim.                     |
| Grenade             |            ∞ | 50                   | Bounces, waits for its fuse, then blasts and launches.                                     |
| Cluster Bomb        |            3 | 25 + 5 × 10          | Main burst releases five physical bomblets.                                                |
| Banana Bomb         |            1 | 40 + 5 × 30          | Main blast plus five staggered explosive bananas.                                          |
| Holy Garlic Grenade |            1 | 100                  | Arms after rest, sings, then produces its large blast.                                     |
| Shotgun             |            2 | 2 × 22               | Two independently fired instant shots; one stock use for both.                             |
| Minigun             |            1 | 14 × 5               | Fourteen shots; arrows now steer their actual directions during the burst.                 |
| Garlic Punch        |            ∞ | 45                   | Uppercut launches upwards and can cut rock.                                                |
| Baseball Bat        |            2 | 25                   | Lower damage than punch, stronger horizontal launch; cuts rock.                            |
| Sheep               |            1 | 75                   | Hops; manual detonation and crate collection.                                              |
| Flying Sheep        |            1 | 75                   | Arrow steering, manual detonation and crate collection.                                    |
| Air Strike          |            1 | 5 × 25               | Plane direction and five wind-aware drops; terrain/body collision.                         |
| Napalm Strike       |            1 | 4 × 5 + burn         | Wind-sensitive drops ignite damaging, temporary ground flames.                             |
| Concrete Mule       |            1 | 6 × 35               | Repeated crushing impacts dig downward.                                                    |
| Blowtorch           |            2 | 15                   | Three-second aimed tunnel and one hit per buddy.                                           |
| Drill               |            2 | 15                   | Downward digging; cushions falls only while active.                                        |
| Rope                |            3 | —                    | Attachment consumes stock; reel/swing/release and land to attack.                          |
| Platform            |            2 | —                    | Place/rotate a five-unit board; a normal jump reaches it and it supports walking.          |
| French Attack       |            ∞ | —                    | Ends the turn without damage or terrain destruction.                                       |
| Proximity Mine      |            2 | 40                   | Arming, proximity detection and triggered explosion.                                       |
| Teleport            |            1 | —                    | Reject invalid destinations; valid arrivals fall under ordinary physics.                   |
| Self-Destruct       |            1 | Current HP           | Three-second panic; blast damage/radius scale with actual remaining health.                |
| Ming Vase           |            1 | 70 + 8 × 38          | Large main blast followed by eight contact-exploding shards.                               |
| Flamethrower        |            2 | 7 per gob + burn     | Three seconds of steered fuel, impact damage and lingering burn; help no longer says zero. |
| Jetpack             |            2 | —                    | Six seconds of acceleration, controlled descent, safe landing and follow-up action.        |
| Homing Rocket       |            1 | 45                   | One starting rocket; one ballistic second, then pursuit. Terrain and bodies intercept it.  |

The audit preserves the documented Allium balance. Punch/bat emphasize different launch
directions; sprays and napalm emphasize repeated damage and ground denial; utility items cause
no direct enemy damage. The new suite covers representative authored arenas rather than every
possible map/weapon/gravity combination. Homing tests additionally check both facings, moving
and lost targets, intervening walls, crates, restricted/infinite stock and owner interception.

The homing/minigun recordings and Firefox evidence are refreshed for this version. The media
manifest preserves earlier capture dates when content hashes are unchanged, so a fresh checkout
does not relabel an old recording as newly captured. Full verification and REUSE gate delivery.

Verified on 3 November: `npm run verify` passed with 428 unit tests and 86 Chrome E2E tests.
Core coverage is 99.66% statements, 98.22% branches, 100% functions and 99.91% lines. Official
REUSE checks pass. Ordinary headed Firefox passed low-quality 800×600 and 1280×720, plus
high-quality 1280×720: visible torch/ground fire/blast, successful target clicks and actual
homing hits (target 61 HP, one rocket consumed), with no browser errors. The six refreshed
media files were visually inspected; all 56 manifest hashes validate, 50 unchanged recordings
retain their capture dates, and all 87 local links in changed Markdown resolve.

## Gource branch integration — 1.83.8

The Gource branch diverged before the dependency and homing fixes and independently used
version 1.83.4. Integrating master preserves both dated changelog entries and the six existing
media records, takes the current dependency pins and game rules, and advances the merged
branch to 1.83.8. The recordings remain historical captures of their original source revision.

## Painted landscapes and scenery — 1.84.0

Homing was rechecked using the browser test: a normal starting rocket accepts a target and hits
after its ballistic phase. Background tree placement previously interpolated hill heights
bilinearly even though Babylon draws two triangles per quad. The new calculation uses those
triangles, preventing the resulting mismatch between the visible hill and tree base.

The editor stores a bounded 64 × 32 mask and converts it to a smooth destructible field for both
preview and gameplay. Empty or cramped sketches cannot start a match. Review found a rematch
hazard: randomizing the seed could alter spawn selection on the same painting. Painted maps now
use a stable spawn seed, and tests cover different rematch seeds. Storage validates the mask;
setup checks the current team count again before starting. The ordinary terrain generator remains
available by removing the painting. Factions still use their existing victory and friendly-fire
rules on either kind of terrain.

The new setup button initially displaced the seed below its preview. The existing browser layout
test exposed this; aligning both fields at the top restores their shared row.

Under simultaneous builds on the shared host, the existing full-match AI variety test exceeded
its five-second timeout while retaining its assertions. Its timeout is now 20 seconds so host
contention does not turn a slow but correct simulation into a spurious failure.

## Performance and gameplay review — 1.84.1

At the start of this review, the checked-out branch had no committed changes beyond master.
The subsequent code review found that Escape did not close the paint editor and an old invalid-map
warning could remain after cancelling. Both paths now return to setup without the stale warning.

The jetpack formerly capped all descent at three units per second and suppressed landing damage.
After cutoff, it now begins gently, accelerates at reduced gravity, and uses ordinary impact damage
on a long fall. A short landing still permits a follow-up shot; falling damage ends the turn.
Ming fragments were actually miniature complete vases, while brown blocks were generic earth
debris. They are now distinct porcelain shard meshes with cobalt marks.

The [performance investigation](PERFORMANCE.md) records an individual AI decision spike and
startup terrain mesh costs, alongside measured HUD text and painted-preview improvements. Only
the optional profiling configuration was moved out of the root; the other root files serve normal
package, tool-discovery, licensing or project-entry roles.

Verification on 5 November passed: 433 unit tests, 87 Chrome browser tests, and core coverage
of 99.67% statements, 98.24% branches, 100% functions and 99.91% lines. The paint flow tests
drawing, erasing, empty-map rejection, cancellation, reload and starting a faction match. REUSE
and all 63 media hashes passed; the scripted setup/editor screenshots were refreshed.

Verification passed on 5 November: 434 unit tests, 88 Chrome browser tests, core coverage of
99.67% statements, 98.24% branches, 100% functions and 99.91% lines. The changed recordings
were inspected, all media hashes checked, and the official REUSE check passed. `npm run profile`
and `npm run profile:decisions` both run from their new locations.
