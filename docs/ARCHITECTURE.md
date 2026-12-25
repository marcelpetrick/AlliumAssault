# Allium Assault — Architecture (C4)

This document describes the architecture of Allium Assault using the [C4 model](https://c4model.com/):
system context, containers, components, and the dynamic flows that matter most. Diagrams are
[Mermaid](https://mermaid.js.org/) and render directly on GitHub. The C4 levels are drawn as
flowcharts with C4 labels, because Mermaid's C4 layout prints relation labels on top of the boxes.

## 1. Goals and constraints

| Goal                                 | Consequence in the design                                                                              |
| ------------------------------------ | ------------------------------------------------------------------------------------------------------ |
| Looks good in 3D, no pixel/voxel art | Babylon.js scene with PBR-style lighting, shadows, post-processing; smooth meshes from a density field |
| Plays like Worms                     | Explicit match state machine, fixed 60 Hz simulation, arbitrarily destructible terrain                 |
| Browser only, no backend             | Static Vite build; all state lives in the tab (settings in `localStorage`, under a schema version)     |
| Testable                             | Rules in a headless core with no Babylon/DOM imports; `window.__allium` hook for Playwright            |
| Readable in four languages           | Every player-facing string comes from a catalogue keyed by language, with English as the fallback      |
| Answers for itself at the end        | The rules count the match as they run it, so the scoreboard credits what actually happened             |

## 2. Level 1 — System context

```mermaid
---
title: System context — Allium Assault
---
flowchart TB
  player(["<b>Player</b><br/>[Person]<br/>Plays hot-seat or against the AI<br/>with keyboard and mouse"]):::person
  dev(["<b>Developer</b><br/>[Person]<br/>Changes code, pushes<br/>commits and release tags"]):::person
  github["<b>GitHub</b><br/>[External system]<br/>Repository, Actions CI,<br/>Releases, Pages hosting"]:::external
  host["<b>Static web host</b><br/>[External system]<br/>Any HTTP file server serving<br/>the build or unzipped release"]:::external
  game["<b>Allium Assault</b><br/>[Software system]<br/>Static browser game:<br/>TypeScript, Babylon.js, Web Audio"]:::system
  fonts["<b>Google Fonts</b><br/>[External system]<br/>Optional Fredoka web font;<br/>system fonts are the fallback"]:::external

  dev -- "pushes commits and<br/>release tags vX.Y.Z" --> github
  github -- "zipped web build<br/>(release asset)" --> host
  host -- "serves static files<br/>(HTTP)" --> game
  player -- "plays in a modern<br/>WebGL2 browser" --> game
  game -- "loads font stylesheet<br/>(HTTPS)" --> fonts
  classDef person fill:#08427b,stroke:#052e56,color:#fff
  classDef system fill:#1168bd,stroke:#0b4884,color:#fff
  classDef external fill:#6b6b6b,stroke:#4d4d4d,color:#fff
  classDef container fill:#2f6fb0,stroke:#1f4f80,color:#fff
  classDef component fill:#85bbf0,stroke:#5d82a8,color:#000
```

There is no server-side component: once the files are delivered, the game runs entirely in the
player's browser tab.

## 3. Level 2 — Containers

```mermaid
---
title: Containers — inside the browser tab
---
flowchart TB
  player(["<b>Player</b><br/>[Person]"]):::person

  subgraph tab["Allium Assault (browser tab)"]
    ui["<b>UI overlay</b><br/>[HTML, CSS, TypeScript]<br/>Menus, setup, HUD, help, statistics,<br/>four languages, settings<br/>src/ui"]:::container
    app["<b>App shell</b><br/>[TypeScript]<br/>Engine lifetime, fixed 60 Hz loop,<br/>input, event routing<br/>src/app.ts"]:::container
    core["<b>Game core</b><br/>[Pure TypeScript]<br/>Rules, terrain, physics, weapons,<br/>AI, match statistics<br/>src/core"]:::container
    render["<b>3D renderer</b><br/>[Babylon.js]<br/>Scene, meshes, effects, camera<br/>src/render"]:::container
    audio["<b>Sound synthesizer</b><br/>[Web Audio API]<br/>Generated sound effects<br/>src/audio.ts"]:::container
  end

  gpu["<b>WebGL2</b><br/>[External system]<br/>GPU via the browser"]:::external
  webaudio["<b>Web Audio</b><br/>[External system]<br/>Browser audio output"]:::external

  player -- "clicks menus and<br/>weapon slots" --> ui
  player -- "keyboard,<br/>wheel, drag" --> app
  app -- "handleEvents, update,<br/>menu actions" --> ui
  app -- "commands, step(1/60),<br/>drainEvents()" --> core
  core -. "GameEvent[]" .-> app
  app -- "handleEvents,<br/>update, render" --> render
  app -- "play(sfx)" --> audio
  render -- "reads match state" --> core
  render -- "draws frames" --> gpu
  audio -- "oscillators and<br/>filtered noise" ---> webaudio
  classDef person fill:#08427b,stroke:#052e56,color:#fff
  classDef system fill:#1168bd,stroke:#0b4884,color:#fff
  classDef external fill:#6b6b6b,stroke:#4d4d4d,color:#fff
  classDef container fill:#2f6fb0,stroke:#1f4f80,color:#fff
  classDef component fill:#85bbf0,stroke:#5d82a8,color:#000
```

| Container   | Path                        | May import                                                                            |
| ----------- | --------------------------- | ------------------------------------------------------------------------------------- |
| Game core   | `src/core/`                 | only other core modules and `simplex-noise` — **no Babylon, no DOM**                  |
| 3D renderer | `src/render/`               | core (read-only), Babylon.js — always per module, never the package root              |
| UI overlay  | `src/ui/`                   | core, `render/themes` and `render/quality` (Babylon-free), `World` as a type, the DOM |
| App shell   | `src/app.ts`, `src/main.ts` | everything                                                                            |
| Sound       | `src/audio.ts`              | Web Audio only                                                                        |

Two import rules are checked rather than trusted. `tests/imports.test.ts` fails on
`from '@babylonjs/core'` anywhere in `src`, because the package root is a barrel that re-exports the
whole engine and takes the bundle from roughly 1.6 MB to 6.9 MB; it also insists that any module building a
picking ray asks for `@babylonjs/core/Culling/ray`, the side-effect module that installs
`createPickingRay` on `Scene.prototype`. Neither mistake shows up in a typecheck.
`tests/render/side-effects.test.ts` does the same for `Meshes/thinInstanceMesh`, without which
scattering trees and ground props does nothing.

## 4. Level 3 — Components

### 4.1 Game core

```mermaid
---
title: Components — game core (src/core)
---
flowchart LR
  subgraph core["Game core"]
    ai["<b>AiDriver and planAttack</b><br/>ai.ts<br/>Samples trajectories, scores blasts,<br/>drives Game commands"]:::component
    game["<b>Game</b><br/>game.ts<br/>Match state machine, commands,<br/>weapon execution, damage, events"]:::component
    navigation["<b>AI navigation</b><br/>aiNavigation.ts<br/>Copied-body walking and jumps,<br/>safe routes, rope simulations"]:::component
    match["<b>Match vocabulary</b><br/>match.ts<br/>Config, buddies, teams, phases,<br/>turn actions, events, constants"]:::component
    stats["<b>MatchStats</b><br/>stats.ts<br/>Damage by culprit, own goals, shots,<br/>crates, kills, honours board"]:::component
    actors["<b>Weapon actors</b><br/>sheep, flyer, strike, fire,<br/>rope, jetpack, homing<br/>Movement and guidance per weapon"]:::component
    crates["<b>Crates and mines</b><br/>crates.ts, mines.ts<br/>Seeded supplies and mystery boxes;<br/>mine arming, proximity, fuse"]:::component
    weapons["<b>Weapon table</b><br/>weapons.ts<br/>Twenty-six weapons by kind,<br/>arsenal flags, hotkeys"]:::component
    physics["<b>Physics</b><br/>physics.ts<br/>stepBody for buddies,<br/>stepProjectile for shells"]:::component
    terrain["<b>Terrain</b><br/>terrain.ts, paintedTerrain.ts<br/>Density field, generation, painted maps,<br/>carving, water, gravity, platforms"]:::component
    contour["<b>contourRegion</b><br/>contour.ts<br/>Marching squares"]:::component
    support["<b>Support</b><br/>rng, math, constants, assert<br/>Seeded streams, helpers, invariants"]:::component
  end

  ai -- "selectWeapon, face,<br/>pressFire, releaseFire" --> game
  game -- "update() during<br/>AI turns" --> ai
  ai -- "checks routes<br/>and retreat" --> navigation
  ai -- "simulates shots" --> physics
  game -- "uses types<br/>and constants" --> match
  game -- "fired, damaged,<br/>collected, died" --> stats
  game -- "steps and plans" --> actors
  game -- "drops crates,<br/>steps mines" --> crates
  game -- "reads definitions" --> weapons
  game -- "steps bodies<br/>and projectiles" --> physics
  game -- "generates, carves" --> terrain
  navigation -- "collision, water,<br/>fire, mines" --> terrain
  physics -- "sample, distance,<br/>normal" --> terrain
  stats -- "names weapons" --> weapons
  terrain -- "seeded noise" --> support
  classDef person fill:#08427b,stroke:#052e56,color:#fff
  classDef system fill:#1168bd,stroke:#0b4884,color:#fff
  classDef external fill:#6b6b6b,stroke:#4d4d4d,color:#fff
  classDef container fill:#2f6fb0,stroke:#1f4f80,color:#fff
  classDef component fill:#85bbf0,stroke:#5d82a8,color:#000
```

**Terrain model.** A `Float32Array` of 513 × 257 nodes (world 128 × 64 units, one node every
0.25 units). Values above zero are rock and approximate the distance to the surface, clamped to
±4. This single field serves every consumer:

- physics derives smooth collision normals from its gradient,
- explosions subtract a disc with `min(field, distance − radius)`,
- the renderer extracts the surface with marching squares.

**Jetpack action.** Its movement owns the active body for six seconds of powered acceleration.
After cutoff it starts falling gently and accelerates at reduced gravity until ground contact,
including after a timeout; a sufficiently hard impact causes fall damage. The next team cannot
take over an airborne body.

**Generation.** Independent seeded streams select a layout family and vary its profile, island
spacing and cavern features. Plains and hills are monotonic heightfields, guaranteeing no buried
holes. Dimensions scale the geometry; the setup preview samples the same generator and overlays
the selected arena walls. Spawn selection still validates body clearance and separation.

**Match state.** `Game` is the only place that mutates match state. Input arrives as commands
(`jump`, `selectWeapon`, `pressFire`, `strike`, …) or as the held `input` flags (walking, aiming,
steering the flying sheep, swinging the flamethrower's nozzle); results leave as typed `GameEvent`s.
Besides buddies and projectiles the game owns the weapon action in progress — one `TurnAction`
(hopping or flying sheep, rope, jetpack, blowtorch, drill, minigun burst, flamethrower or a panicking
self-destruct) stepped by `stepAction` — the pending strike drops, and the persistent world objects
(crates, mines, napalm flames, tombstones). Presentation of each weapon (projectile model, sounds,
muzzle flash, whether a hit brings a stadium with it) is declared in `WeaponDef.look`, so renderer
and app never switch on weapon ids.

**Attribution.** A blast carries a `Blame` — the buddy that caused it and the weapon it used —
through `explode()` and `damage()`, and through the chains a blast sets off, so a crate or a mine
touched off by somebody's grenade is still that grenade's doing. This is the one piece of knowledge
only the rules have: a `damage` event says who was hurt, never by whom. `MatchStats` books it, which
is why the scoreboard can tell a kill from an own goal and the player who earned it from the player
whose turn it happened to be.

### 4.2 Renderer and UI

```mermaid
---
title: Components — renderer (src/render) and UI (src/ui)
---
flowchart LR
  subgraph ui["UI overlay"]
    menu["<b>Menu</b><br/>menu.ts, presets.ts, mapPreview.ts<br/>Title, setup, paint editor, help,<br/>about, pause, victory, statistics"]:::component
    hud["<b>Hud</b><br/>hud.ts<br/>Turn card, timer, wind, gravity,<br/>weapon bar, team bars, name tags"]:::component
    settings["<b>Settings</b><br/>settings.ts<br/>Versioned browser storage<br/>with migrations"]:::component
    i18n["<b>Catalogues</b><br/>i18n.ts, i18nWeapons.ts<br/>English, German, Croatian, Mandarin"]:::component
    dom["<b>dom</b><br/>dom.ts<br/>query() and queryAs()"]:::component
  end

  subgraph render["3D renderer"]
    world["<b>World</b><br/>world.ts<br/>Scene, lights, shadows,<br/>post-processing, camera, events"]:::component
    tv["<b>TerrainView</b><br/>terrainView.ts<br/>Rebuilds dirty 32×32-cell chunks"]:::component
    pv["<b>PlatformView</b><br/>platformView.ts<br/>Placed boards and preview"]:::component
    env["<b>Environment</b><br/>environment.ts<br/>Sky, water, hills, trees, clouds"]:::component
    deco["<b>Decorations</b><br/>decorations.ts<br/>Ground props per scenery"]:::component
    buddy["<b>BuddyView and BuddyKit</b><br/>buddyView.ts<br/>Garlic models, faces, held weapons"]:::component
    fx["<b>Effects</b><br/>effects.ts<br/>Particles, projectiles, sheep, plane,<br/>crates, tombstones, flames"]:::component
    themes["<b>Themes and textures</b><br/>themes.ts, textures.ts<br/>Palettes and procedural maps"]:::component
    quality["<b>Quality</b><br/>quality.ts<br/>Full or Low; no Babylon imports"]:::component
  end

  core["<b>Game core</b><br/>src/core"]:::container

  hud -- "project() world to screen" --> world
  hud -- "reads phase, timers,<br/>ammo, HP" --> core
  hud -- "t(), weaponName()" --> i18n
  hud -- "element lookup" --> dom
  menu -- "t()" --> i18n
  menu -- "element lookup" --> dom
  menu -- "load, save" --> settings
  menu -- "map preview,<br/>MatchSummary" --> core
  settings -- "validates graphics<br/>setting" --> quality
  world -- "update()" --> tv
  world -- "update, placement" --> pv
  world -- "update(time, eye)" --> env
  world -- "clearAround()" --> deco
  world -- "update() per buddy" --> buddy
  world -- "explosion, splash,<br/>projectiles" --> fx
  world -- "palette, lighting" --> themes
  world -- "Full or Low" --> quality
  tv -- "contourRegion,<br/>Terrain.sample" --> core
  classDef person fill:#08427b,stroke:#052e56,color:#fff
  classDef system fill:#1168bd,stroke:#0b4884,color:#fff
  classDef external fill:#6b6b6b,stroke:#4d4d4d,color:#fff
  classDef container fill:#2f6fb0,stroke:#1f4f80,color:#fff
  classDef component fill:#85bbf0,stroke:#5d82a8,color:#000
```

## 5. Dynamic view — one frame

```mermaid
sequenceDiagram
  autonumber
  participant R as Browser render loop
  participant A as App
  participant G as Game
  participant W as World
  participant H as Hud
  participant S as Audio

  R->>A: advance(dt)
  loop while accumulator ≥ 1/60 s (at most 8 steps)
    A->>G: syncInput() — human turns only
    A->>G: step(1/60)
    Note over G: AI update → aim and charge → buddies → projectiles → phase
  end
  A->>G: drainEvents()
  A->>W: handleEvents(events)
  A->>H: handleEvents(events)
  A->>S: play(sfx) per event
  A->>W: update(dt) — rebuild dirty terrain, animate, move camera
  A->>W: render()
  A->>H: update(dt) — project name tags and floaters
```

The simulation runs at a fixed step, independent of the frame rate. `stepFrames(n, dt)` on the
test hook swaps the real-time loop for exact frames, which is how the README GIF was recorded.

## 6. Dynamic view — turn state machine

```mermaid
stateDiagram-v2
  direction LR
  [*] --> turnStart: beginTurn()
  turnStart --> aiming: after 1.2 s (+1.3 s for a crate, +1.4 s while the Sudden Death water climbs)
  aiming --> retreat: last shot of the weapon fired, mine laid, strike called
  aiming --> guiding: sheep or flying sheep released
  guiding --> retreat: Space, impact, fuse or turn time detonates it
  aiming --> torching: blowtorch lit
  torching --> retreat: after 3 s
  aiming --> drilling: drill started
  drilling --> retreat: after 3 s
  aiming --> firing: minigun burst
  firing --> retreat: last bullet
  aiming --> spraying: flamethrower opened
  spraying --> retreat: after 3 s of fuel
  aiming --> jetpacking: jetpack launched
  jetpacking --> aiming: landed
  jetpacking --> settling: timeout or damage, descent governor persists until landing
  aiming --> roping: hook fired
  roping --> aiming: landed
  roping --> settling: turn time runs out mid-swing
  aiming --> panicking: self-destruct triggered
  panicking --> settling: three seconds of "Oh no!", then the blast
  aiming --> retreat: platform placed or teleport used
  aiming --> settling: timer runs out, active buddy hurt or drowned, French Attack, skipTurn()
  retreat --> settling: retreat timer ends or active buddy hurt
  settling --> deaths: everything at rest for 0.6 s (15 s cap)
  deaths --> settling: a buddy at 0 HP explodes
  deaths --> turnStart: two or more opposing factions alive
  deaths --> gameOver: one or no opposing faction alive
  gameOver --> [*]
```

Rules enforced here:

- ammo is consumed on a weapon's first shot,
- in `guiding`, `torching`, `drilling`, `spraying`, `jetpacking`, `roping` and `firing` the buddy cannot walk; the
  turn timer keeps running in all but `firing` (`COUNTDOWN_PHASES`), and hurting the active buddy in
  any of them ends active control (`ACTION_PHASES`); jetpack descent remains governed until landing,
- `roping` and `jetpacking` return to `aiming` after a safe landing: these utilities move the
  buddy instead of attacking. A damaging landing ends the turn; the rope is charged only once
  its hook actually bites,
- `spraying` still reads the up and down keys, because steering the nozzle mid-burst is the whole
  point of the flamethrower; the nozzle swings past the limits the ordinary aim is held to,
- the active buddy takes no fall damage while drilling,
- crates teleport in at turn starts from a seeded stream, so maps replay identically — one per turn
  by chance, or a fixed number under "Cratyness",
- a mystery crate's contents are rolled from that same stream when somebody opens it, not when it
  drops, so nothing about the box on the map gives the answer away and a seed still replays,
- Sudden Death raises the water one unit per turn start, never by the second, so sitting a turn out
  never floods faster than playing it,
- a buddy that dies during its own turn intro hands the turn straight on,
- the turn only ends once the world has settled — projectiles, sheep, strike drops, crates,
  napalm flames, tombstones and any mine still counting down included,
- death explosions are queued one at a time, so chain reactions resolve deterministically.

## 7. Dynamic view — an explosion

```mermaid
flowchart LR
  hit["Projectile hits or fuse ends"] --> explode["Game.explode(…, blame)"]
  explode --> carve["Terrain.carve()<br/>field = min(field, d − r)<br/>scorch rim, mark dirty chunks"]
  explode --> dmg["Radial damage and knockback"]
  explode --> chain["Crates and mines in reach<br/>explode in turn, same blame"]
  chain --> fire["A burst crate leaves<br/>a few short-lived flames"]
  explode --> evt["explosion event"]
  evt --> fx["World: particles, shockwave, flash, camera hold"]
  evt --> deco["Decorations.clearAround()"]
  carve -. next frame .-> mesh["TerrainView.update()<br/>contourRegion() per dirty chunk → VertexData"]
  dmg --> bodies["Physics: flight, fall damage, drowning"]
  dmg --> stats["MatchStats.damaged(blame, …)"]
```

Each crate and mine is taken out of its list before its own blast, so a chain can never come back
round to it and nothing is counted twice. The blame travels with the chain: the grenade that started
it gets the credit, not the crate it happened to touch.

## 8. Dynamic view — AI turn

```mermaid
flowchart TD
  think["AiDriver: think delay"] --> plan["planAttack()"]
  plan --> sample["Every projectile weapon, both facings:<br/>sample aim × power, simulateShot()<br/>(coarser grid for limited ammo)"]
  plan --> special["Replay sheep hops, check flying sheep launch,<br/>score strike targets, torch through walls,<br/>drill down, self-destruct"]
  plan --> melee["Punch or bat if adjacent (simulated knock-outs),<br/>shotgun or minigun in line of sight"]
  special --> score
  sample --> score["scoreBlast(): enemy damage + kill bonus<br/>− weighted friendly and self damage"]
  melee --> score
  score --> cost["Subtract what reaching for it costs:<br/>limited ammo, uses already spent,<br/>a cluster weapon's whole payload"]
  cost --> noise["Add aim and power error by difficulty"]
  noise --> shop{"Safe supply pickup fits<br/>before a useful attack?"}
  shop -- "checked walk/jump" --> walk["Execute the shared walking controller"]
  shop -- "completed rope route" --> swing["Hook, brake, reel and release<br/>same controller as simulation<br/>seven-second route budget"]
  walk --> plan
  swing --> plan
  shop -- no --> position["Check safe nearby repositioning<br/>when the current attack is poor"]
  position --> act["selectWeapon, lock enemy, face, aim,<br/>setStrikeDir explicitly for aircraft,<br/>pressFire, releaseFire at planned power"]
  act --> more{"Weapon has shots left?"}
  more -- yes --> replan["Re-plan restricted to the current weapon"] --> act
  more -- no --> retreat["Preview safe grounded retreat<br/>avoid water, mines, flames and hard falls"]
```

Planning runs on the main thread after a difficulty-dependent think delay. Attack trajectories
and complete navigation routes both contribute to its cost; measure the current build with
`npm run profile` instead of carrying an old timing estimate forward.

Two things keep it from playing the same turn over and over. Reaching for a weapon costs something
before its blast is even scored: a flat charge for anything limited, a share of the weapon's whole
payload divided by how much is left, and a growing penalty for a weapon this team has already leant
on — a little even for one it can never run out of. Without that the AI found the single
highest-scoring weapon and played it until the ammo ran out, which for the concrete mule was almost
anywhere and for the Ming vase was turn one of every match. And Normal and Hard go shopping: they
already valued crates, and now reach the ones walking cannot get to by firing the rope and swinging
across. The swing is abandoned at the seven-second route budget or when attack time must be preserved.
The bot remembers failed crate routes for that turn rather than repeatedly launching the same hook.

## 9. Deployment and delivery

```mermaid
flowchart LR
  dev["Developer"] -- "push master / pull request" --> ci["CI workflow<br/>linters, typecheck, Vitest, build,<br/>Playwright in Google Chrome,<br/>REUSE check, actionlint,<br/>SBOM validation"]
  dev -- "push master" --> mut["Mutation workflow<br/>StrykerJS on 20 runners,<br/>score of all src/ at least 80%"]
  mut -- "green run required" --> rel
  mut -- "green run and report" --> pages
  dev -- "push tag vX.Y.Z" --> rel["Release workflow<br/>lint, typecheck, coverage, build,<br/>Playwright, tag = package.json,<br/>zip + SHA-256, SPDX and CycloneDX SBOM,<br/>notes from CHANGELOG"]
  dev -- "push tag vX.Y.Z" --> pages["Pages workflow<br/>lint, typecheck, coverage,<br/>build, Playwright,<br/>coverage and mutation badge files,<br/>then deploy dist/"]
  pages --> site[("GitHub Pages<br/>marcelpetrick.github.io/AlliumAssault")]
  rel --> release[("GitHub Release")]
  release --> host["Any static web server"]
  host --> browser["Player's browser"]
  site --> browser
```

Every commit on `master` carries its own SemVer version in `package.json` and `package-lock.json`
and a `CHANGELOG.md` entry. Only releases get a `vX.Y.Z` tag. See the Versioning section of the README and `AGENTS.md`.

CI, Release and Pages all run the browser suite, the release one included: a tag cannot publish a build
that the only gate watching the renderer actually run has not seen. The release also refuses to
publish unless the tag matches the version in `package.json`.

`scripts/sbom.mjs` writes the bill of materials from the installed runtime dependencies and ties it to
the ZIP by SHA-256. It fails when a runtime dependency in the lockfile is missing, and CI checks both
documents with the official SPDX and CycloneDX validators.

## 10. Key decisions

| Decision                                    | Alternatives considered                | Why                                                                                                                     |
| ------------------------------------------- | -------------------------------------- | ----------------------------------------------------------------------------------------------------------------------- |
| Custom density-field terrain and physics    | Physics engines (Havok, Box2D, Planck) | General engines handle arbitrarily destructible terrain poorly; one field keeps physics and rendering consistent        |
| Babylon.js                                  | Three.js, Phaser, Unity WebGL          | Complete engine (shadows, post-processing, particles, glow) with a small integration surface; 3D was a hard requirement |
| Gameplay on a 2D plane, rendered in 3D      | Full 3D gameplay                       | Keeps Worms-style aiming and tactics while the presentation is fully 3D                                                 |
| HTML/CSS overlay for UI                     | Babylon GUI                            | Crisp text, standard layout and styling, easy Playwright selectors                                                      |
| Events out of the core                      | Renderer polling diffs                 | Effects, sound and HUD react to exactly what happened, in order                                                         |
| Statistics counted in the core              | Replaying the event log afterwards     | Only the rules know who caused a blast; an event says who was hurt, never by whom                                       |
| Babylon imported per module                 | `from '@babylonjs/core'`               | The package root is a barrel: importing it defeats tree-shaking and quadruples the bundle. Enforced by a unit test      |
| English as the source of truth for text     | A key-per-language catalogue           | Every key exists in one place; other languages are partial and fall back, so a gap shows words rather than an id        |
| Synthesized audio                           | Sample files                           | No asset pipeline or licensing; tiny build                                                                              |
| Type-aware linting, fixes over suppressions | Plain ESLint recommended               | Catches unsafe `any`, unnecessary conditions and non-null misuse in a strict TypeScript codebase                        |
| SPDX headers + REUSE.toml                   | License notice in README only          | Machine-checkable licensing for every file; enforced in CI                                                              |

## 11. Quality and testing map

| Level      | Tooling                                                                                                    | Covers                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| ---------- | ---------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Unit       | Vitest (`tests/`)                                                                                          | RNG, terrain generation, craters, contouring, body and projectile physics, turns, every weapon's rules, crates and mystery boxes, flames, tombstones, hotkeys, persisted settings and their migration, the four catalogues, match statistics and the honours board, AI plans and crate-hunting, a full AI-vs-AI match, and the Babylon import rules. The renderer's scene graph, camera and effects on Babylon's NullEngine (`tests/render`); menus, HUD and stored settings on happy-dom (`tests/ui`); the synthesizer's audio graph, input, frame loop and event sounds (`tests/app`) |
| End-to-end | Playwright + Google Chrome (`e2e/`)                                                                        | Title demo, a human turn with real keys, AI match to victory, custom setup, arsenal, settings persistence and Reset all, graphics budget, languages, one text scale across menu and HUD, the pinned Start button, the statistics screen, about screen, pause menu; every weapon with real keys and clicks (`weapons.spec.ts`); crates and mystery boxes, camera pan, tombstones, sceneries, audio cues, movement sounds and weapon bar (`features.spec.ts`) — sounds are checked through the synthesizer's play counters                                                                |
| Static     | TypeScript strict; ESLint (type-checked), Prettier, Stylelint, markdownlint; SPDX check, REUSE, actionlint | Whole codebase                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| Coverage   | Vitest v8 over `src/` (`npm run coverage`)                                                                 | Thresholds of 99% on statements, branches, functions and lines, enforced in CI and in every release, for all of `src/` together and for `src/core` alone. The browser suite is not counted; it checks what only a real GPU, layout engine and page can show                                                                                                                                                                                                                                                                                                                             |
| Mutation   | StrykerJS over `src/` (`npm run mutation`)                                                                 | About 16,000 small changes to the source, each run against the unit tests that reach it. `mutation.yml` splits them over 20 runners on every push to `master`; `scripts/mutation-report.mjs` merges the parts, fails when a mutant is missing and enforces a score of 80%. Survivors and uncovered mutants count against the score, timeouts count as detected and are listed separately                                                                                                                                                                                                |
| Profiling  | `npm run profile` over `bench/core.bench.ts`                                                               | One fixed step of the rules core, stage by stage, checked against a tenfold ceiling so an order-of-magnitude regression fails rather than merely printing. Numbers and method in `PERFORMANCE.md`                                                                                                                                                                                                                                                                                                                                                                                       |
| Pipeline   | `npm run verify`, GitHub Actions                                                                           | CI on pushes to `master` and pull requests. Release and Pages workflows run on version tags and both require the browser suite.                                                                                                                                                                                                                                                                                                                                                                                                                                                         |

Homing rockets carry a buddy id in projectile state. After one ballistic second they steer
directly towards the living target, with the same swept terrain/body/crate collisions as other
rockets. Target loss preserves the last heading; AI simulates the same guidance before firing.

## Painted landscapes

The setup brush edits a bounded binary mask. The rules core converts its interpolated boundary to
the same destructible terrain field used by generated landscapes. Preview and match use that same
conversion. Applying the sketch and starting a match check the real spawn-clearance and spacing
rules for the selected team sizes; malformed saved masks are ignored. Walls remain separate.

## Tag-team factions

Optional and off by default. Setup assigns each team to a named faction; names and assignments
persist with the rest of the match settings. Each team retains its turns and inventory. When only
one faction survives, every team in it wins, including allies eliminated earlier. Friendly fire
remains active; AI avoids allied targets and the scoreboard counts allied damage as friendly fire.
At least two opposing factions are required to start.
