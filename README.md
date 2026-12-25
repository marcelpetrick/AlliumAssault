# 🧄 Allium Assault

[![Play in browser](https://img.shields.io/badge/play-in%20your%20browser-ff6f91?logo=googlechrome&logoColor=white)](https://marcelpetrick.github.io/AlliumAssault/)
[![CI](https://github.com/marcelpetrick/AlliumAssault/actions/workflows/ci.yml/badge.svg?branch=master)](https://github.com/marcelpetrick/AlliumAssault/actions/workflows/ci.yml)
[![Core line coverage](https://img.shields.io/endpoint?url=https%3A%2F%2Fmarcelpetrick.github.io%2FAlliumAssault%2Fbadges%2Fcore-lines.json)](https://github.com/marcelpetrick/AlliumAssault/actions/workflows/pages.yml)
[![Core branch coverage](https://img.shields.io/endpoint?url=https%3A%2F%2Fmarcelpetrick.github.io%2FAlliumAssault%2Fbadges%2Fcore-branches.json)](https://github.com/marcelpetrick/AlliumAssault/actions/workflows/pages.yml)
[![Mutation score](https://img.shields.io/endpoint?url=https%3A%2F%2Fmarcelpetrick.github.io%2FAlliumAssault%2Fbadges%2Fmutation-score.json)](https://github.com/marcelpetrick/AlliumAssault/actions/workflows/mutation.yml)
[![GitHub Pages](https://img.shields.io/github/actions/workflow/status/marcelpetrick/AlliumAssault/pages.yml?label=GitHub%20Pages&logo=github)](https://github.com/marcelpetrick/AlliumAssault/actions/workflows/pages.yml)
[![Release](https://img.shields.io/github/v/release/marcelpetrick/AlliumAssault)](https://github.com/marcelpetrick/AlliumAssault/releases/latest)
[![Release build](https://img.shields.io/github/actions/workflow/status/marcelpetrick/AlliumAssault/release.yml?label=Release%20build&logo=github)](https://github.com/marcelpetrick/AlliumAssault/actions/workflows/release.yml)
[![Release downloads](https://img.shields.io/github/downloads/marcelpetrick/AlliumAssault/latest/total?label=Release%20downloads)](https://github.com/marcelpetrick/AlliumAssault/releases/latest)
[![License: GPL v3 or later](https://img.shields.io/badge/license-GPL--3.0--or--later-blue.svg)](LICENSE)
[![REUSE 3.3 compliant](https://img.shields.io/badge/REUSE-3.3%20compliant-green.svg)](https://reuse.software/)
[![Babylon.js](https://img.shields.io/github/package-json/dependency-version/marcelpetrick/AlliumAssault/@babylonjs/core?label=Babylon.js&color=bb464b)](https://www.babylonjs.com/)
[![TypeScript](https://img.shields.io/github/package-json/dependency-version/marcelpetrick/AlliumAssault/dev/typescript?label=TypeScript&logo=typescript&logoColor=white&color=3178c6)](https://www.typescriptlang.org/)
[![Vite](https://img.shields.io/github/package-json/dependency-version/marcelpetrick/AlliumAssault/dev/vite?label=Vite&logo=vite&logoColor=white&color=646cff)](https://vite.dev/)
[![Vitest](https://img.shields.io/github/package-json/dependency-version/marcelpetrick/AlliumAssault/dev/vitest?label=Vitest&logo=vitest&logoColor=white&color=6e9f18)](https://vitest.dev/)
[![Playwright](https://img.shields.io/github/package-json/dependency-version/marcelpetrick/AlliumAssault/dev/@playwright/test?label=Playwright&logo=playwright&color=2ead33)](https://playwright.dev/)
[![Node.js 24](https://img.shields.io/badge/Node.js-24-5fa04e.svg?logo=nodedotjs&logoColor=white)](https://nodejs.org/)

## ▶ [Play Allium Assault in your browser](https://marcelpetrick.github.io/AlliumAssault/)

No install, no account: open **<https://marcelpetrick.github.io/AlliumAssault/>** in a desktop
browser and start a Quick Match.

<p align="center">
  <img src="docs/screenshots/battle.gif" alt="A banana bomb bursting into bouncing bananas that blast craters into the meadow" width="100%">
</p>

<table>
  <tr>
    <td width="50%"><img src="docs/screenshots/action-1.jpg" alt="Bazooka rocket streaking towards the enemy team"></td>
    <td width="50%"><img src="docs/screenshots/action-2.jpg" alt="Bazooka explosion carving a scorched crater"></td>
  </tr>
  <tr>
    <td width="50%"><img src="docs/screenshots/candy-shop.jpg" alt="Flying sheep over the pink Candy Shop terrain"></td>
    <td width="50%"><img src="docs/screenshots/frosty-peaks.jpg" alt="Air strike plane dropping bombs over the snowy Frosty Peaks"></td>
  </tr>
</table>

A turn-based 3D artillery game in the spirit of **Worms Armageddon**, starring teams of cute
garlic buddies. Destructible islands, wind, twenty-six weapons from bazookas and banana bombs to
a steerable flying sheep, a jetpack and a homing rocket, random crates, comic tombstones,
Sudden Death, optional allied factions and five sceneries — rendered with real-time 3D graphics in your browser.

**Status: playable and actively maintained.** The current rules and arsenal are implemented;
online multiplayer and a full touchscreen control overlay remain outside the shipped game.

**Download:** grab the ready-to-host web build from the [latest release](https://github.com/marcelpetrick/AlliumAssault/releases/latest),
unzip it and serve the folder with any static web server (e.g. `npx serve`).

**Author:** Marcel Petrick <mail@marcelpetrick.it> · **License:** GPL-3.0-or-later · Built with AI assistance.

## Play

Online: **<https://marcelpetrick.github.io/AlliumAssault/>** (updated with every release).

Locally, with Node.js 24:

```bash
npm ci
npm run dev          # http://localhost:5173
```

Production build (static files, no backend): `npm run build`, then serve `dist/` with any static
file server, e.g. `npm run preview`.

On a weak GPU, switch **Graphics** to Low in the setup screen; `?quality=low` in the URL does the
same before the menu is even reachable. Either way the shadow cascade, bloom and MSAA are off and
the pixel density is halved.

## Features

- **Smooth 3D world** — Babylon.js 9: rounded terrain slabs, cascaded soft shadows, bloom, ACES
  tone mapping, animated water, parallax hills with forests, drifting clouds, particle explosions.
- **Jetpack** — two flights per team, six seconds of directional acceleration each. Rise with Up,
  steer sideways or descend. After thrust stops, descent begins gently and accelerates; a long fall
  can hurt, while a safe landing leaves the turn available for another weapon.
- **Adaptive landscapes** — seeds choose broad solid plains, cave-free rolling hills, clustered
  islands or cavernous terrain, with varied shapes scaled to the arena. The map preview shows the
  selected side walls as well as the exact landscape.
- **Paint a landscape** — open the brush editor beside the map preview, draw or erase land and
  floating islands, then apply it. A match needs enough safe, level starting positions above the
  water for every buddy. The shape is saved with custom setup; remove it to return to seeded
  terrain. Walls, scenery and tag-team factions work with painted maps too.
  [See the paint editor](docs/screenshots/paint.jpg).
- **Destructible terrain** — every explosion carves a round, scorched crater and throws tumbling
  lumps of earth out of it; props on the ground
  get blown away.
- **Worms-style rules** — 2–4 teams of 1–4 buddies, rotating turns, turn timer, 3 s retreat,
  wind, knockback, fall damage, drowning, death explosions, last team standing wins.
- **Rope** — shoot a hook into rock, then hang, reel up and down, swing, let go with your momentum
  and hook on again in mid-air. It bends around corners it has to pass and lets go if the rock it
  bit into is blasted away. Roping does not use up the turn's shot: land, then fire.
- **Proximity mines** — laid at the buddy's feet, they arm while you run and then stay on the map
  through every turn until somebody walks into them. Rock between a mine and a buddy shields it, and
  a blast sets mines off in a chain.
- **Random crates** — from the second turn on, crates teleport onto free land: health crates heal
  25 HP, weapon crates add one more of a special weapon. Off / Normal / Lots / Cratyness (two fresh
  crates every single turn, up to eight on the map) in the setup. A hopping
  sheep or flying sheep collects crates for its launcher without detonating.
- **Mystery boxes** — about one crate in seven is a clown box with a question mark on its side. What is
  in it is rolled when somebody opens it, not when it drops: usually health or a special weapon,
  and one time in four a live mine, armed on the spot under whoever was greedy.
- **Arsenal setting** — normal starting stock, special weapons found in crates, or infinite
  supplies. Bazooka, grenade, shotgun, garlic punch, cluster bomb, baseball bat, blowtorch, drill,
  rope, platform and jetpack remain available in the basic loadout. The Homing Rocket starts with one per team in normal stock and can be refilled from crates.
  Infinite Supplies gives unlimited homing rockets.
- **Sudden Death** — from the setup screen, pick the turn (10, 20 or 30, or off) on which every
  living buddy drops to 1 HP. From the next turn on the water climbs a world unit at the start of
  every turn — the camera shows it rising — flooding caves and low ground. Nobody dies from the
  strike itself, but a hit or the rising water finishes the match, and a buddy the water takes
  before it can act hands the turn straight on.
- **Tombstones** — fallen buddies leave a comic R.I.P. tombstone with their name that explosions
  knock around.
- **Tag-team factions** — optionally assign teams to named factions in setup. Allies share victory
  while keeping their own turns and inventories; friendly fire remains active. Single teams may
  form their own faction. Disabled by default.
- **Hot-seat and AI** — mix human and AI teams freely; AI (easy / normal / hard) simulates real
  trajectories to find its shots. Normal collects safe nearby supplies, jumps steps and repositions
  to attack. Rope routes are checked through completed traversals; retreats account for hazards.
- **Five sceneries** — Garlic Meadow, Golden Sunset, Moonlit Grove, Candy Shop (lollipop trees,
  gumdrops, strawberry-milk sea) and Frosty Peaks (snowy pines, ice); seeded maps you can share.
- **Gravity** — Moon, Normal (the usual world), Heavy or Superheavy, chosen in the setup screen: lighter
  gravity means floaty jumps, long throws and gentle landings, heavier gravity the opposite. The
  HUD shows the pull whenever it is not the ordinary one.
- **Map preview** — the setup screen draws the island the current seed produces, in the colours of
  the chosen scenery, so you can roll the dice until you like the map before starting.
- **Four languages** — English, German, Croatian (written the way it is spoken in Split) and
  Mandarin, chosen in the setup screen and remembered. The first time, the browser's own language
  decides. Menus, HUD, hints, banners and every weapon's name and description follow the setting.
- **Comfortable setup** — text size Normal / Large / Huge, a Graphics budget (Full or Low, for
  weak GPUs), and the last match settings are remembered in the browser for the next game (Reset
  all restores the defaults).
- **Synthesized sound** — every effect generated with Web Audio, no asset files: charge whoosh,
  whistling rockets, bleating sheep, a propeller plane, crackling napalm, footsteps and more —
  every action has its own voice, written down in [docs/SOUND.md](docs/SOUND.md).
- **About screen** — author, tech stack with versions and open-source licenses.

## Controls

| Key                                 | Action                                                                                            |
| ----------------------------------- | ------------------------------------------------------------------------------------------------- |
| ← → (or A D)                        | Walk                                                                                              |
| Enter                               | Jump forward                                                                                      |
| Backspace                           | Back-flip (high jump)                                                                             |
| ↑ ↓ (or W S)                        | Aim; W A S D also work wherever the arrow keys are held (rope, flying sheep, jetpack)             |
| Space                               | Hold to charge, release to fire (punch and shotgun fire instantly); sheep: release, then detonate |
| 1–9, 0, Shift+1–0, T/K/V/F/J/H, Tab | Choose weapon (or click it in the weapon bar)                                                     |
| Mouse wheel / drag                  | Zoom / pan camera; the wheel tilts a platform while one is being placed                           |
| Click                               | Call a strike, drop the concrete mule, set a platform, teleport, or lock a homing target          |
| ← → (air/napalm strike)             | Choose the side the plane flies in from; the buddy stays put while choosing                       |
| ↑ ↓ ← → (on the rope)               | Reel in and out, swing left and right                                                             |
| Arrow keys (flying sheep)           | Steer the flying sheep towards that direction                                                     |
| Arrow keys (jetpack)                | Accelerate during six seconds of fuel; Space ends thrust early                                    |
| M / Esc                             | Mute / pause menu (Esc also closes help and about); the HUD's Help and Pause buttons do the same  |

## Weapons

Grouped the way the weapon bar groups them: the launcher and the thrown family, the guns, the
fists, the sheep, what is called in from the sky, the digging tools, getting about and building,
and the two ways of taking others with you. There is a recorded clip of every one of them on
[the weapon preview page](docs/weapons_preview.md).

| Key | Weapon                 | Ammo | Damage                                     | Behaviour                                                                                                                               |
| --- | ---------------------- | ---- | ------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | 🚀 Bazooka             | ∞    | 50 on contact                              | Charged shot, strong wind drift, explodes on whatever it touches                                                                        |
| 2   | 💣 Grenade             | ∞    | 50 on the blast                            | Charged throw, bounces, 3 s fuse, little wind drift                                                                                     |
| 3   | 🧨 Cluster Bomb        | 3    | 25 for the burst, then 10 per bomblet (×5) | Red grenade, 3 s fuse, then five bomblets that go off on contact                                                                        |
| 4   | 🍌 Banana Bomb         | 1    | 40 for the burst, then 30 per banana (×5)  | 3 s fuse, then five bouncing bananas explode one after another                                                                          |
| 5   | ✨ Holy Garlic Grenade | 1    | 100 over a radius of 7                     | Rolls to a stop, sings Hallelujah, then erupts 1.6 s later                                                                              |
| 6   | 💥 Shotgun             | 2    | 22 per shot (×2)                           | Two instant shots along the aim line                                                                                                    |
| 7   | 🔫 Minigun             | 1    | 5 per bullet (×14)                         | Fourteen rounds; ↑↓ steers the live burst and its kicks shove the victim across the map                                                 |
| 8   | 👊 Garlic Punch        | ∞    | 45 and a launch                            | Close-range uppercut; carves nearby rock, including walls and ceilings                                                                  |
| 9   | 🏏 Baseball Bat        | 2    | 25 and a long flight                       | Carves nearby walls; knocks the victim along the aim line, at least 20° upwards                                                         |
| 0   | 🐑 Sheep               | 1    | 75 for the blast                           | Space releases it, it hops forward in small 45° leaps; Space again detonates it, at the latest after 10 s                               |
| ⇧1  | 🦸 Flying Sheep        | 1    | 75 for the blast                           | Takes off along the aim; the arrow keys steer it the whole flight, Space detonates; explodes on impact or after 15 s                    |
| ⇧2  | ✈️ Air Strike          | 1    | 25 per bomb (×5)                           | Click on the map: a plane flies over the landscape and drops five bombs around that spot                                                |
| ⇧3  | 🌋 Napalm Strike       | 1    | 5 per firebomb (×4), then 3 per flame bite | Click on the map: a plane drops napalm the wind carries far; the ground burns about 9 s and eats a dent into itself                     |
| ⇧4  | 🫏 Concrete Mule       | 1    | 35 per impact, up to six                   | Click on the map: it drops from the sky and explodes again on each impact as it smashes downwards                                       |
| ⇧5  | 🔥 Blowtorch           | 2    | 15 to anyone in the tunnel                 | Burns a tunnel along the aim line for 3 s and rides it — aim up to climb, down to dig in; falls where the rock ends                     |
| ⇧6  | ⛏️ Drill               | 2    | 15 to anyone in the way                    | Jackhammers straight down for 3 s; no fall damage while drilling                                                                        |
| ⇧7  | 🪝 Rope                | 3    | —                                          | Space shoots a hook up to 24 units into rock; hang, ↑↓ reel, ←→ swing, Space lets go with your momentum. Land first, then fire a weapon |
| ⇧8  | 🪵 Platform            | 2    | —                                          | Move the mouse to place a five-unit board in open air, the wheel tilts it up to 60°, a left click sets it; solid and indestructible     |
| ⇧9  | 🏳️ French Attack       | ∞    | —                                          | Wave the white flag: nothing is fired and the turn passes straight to the next buddy. Always available                                  |
| ⇧0  | 🛞 Proximity Mine      | 2    | 40 for the blast                           | Space drops it at your feet; it arms after 1.5 s and blows up the first buddy within 2 units — friend, foe or the one who laid it       |
| T   | 🌀 Teleport            | 1    | —                                          | Press T, then click any free spot: the buddy appears there and falls, lands hard or drowns from there like anybody else. One per match  |
| K   | ☠️ Self-Destruct       | 1    | Its own health (100 at start)              | "Oh no!": the buddy panics for three seconds, then blows itself up; blast radius is its health ÷ 10                                     |
| V   | 🏺 Ming Vase           | 1    | 70 for the burst, then 38 per shard (×8)   | Six hundred years of porcelain, thrown once; the shards are contact bombs. One per match                                                |
| F   | 🧯 Flamethrower        | 2    | 7 per burning gob                          | Three seconds of fuel out of a nozzle. Up and down steer it while it runs; wind and gravity carry the gobs and the ground keeps burning |
| J   | 🎒 Jetpack             | 2    | —                                          | Six seconds of directional thrust; Space stops it. Falls accelerate gently and long drops can hurt                                      |
| H   | 🎯 Homing Rocket       | 1    | 45                                         | One from the start: click an enemy, aim and charge; one ballistic second, then direct pursuit. Rock blocks the flight                   |

Normal stock gives each team one Homing Rocket; a weapon crate adds one more.

## Architecture

```text
src/
├── core/     Pure TypeScript game rules — no Babylon, no DOM, fully unit-tested
│   ├── terrain.ts   density field, seeded generation, craters, spawn finding
│   ├── paintedTerrain.ts  brush-painted maps turned into the same field
│   ├── contour.ts   marching squares (fill triangles + oriented edges)
│   ├── physics.ts   circle bodies vs. field, swept projectiles
│   ├── weapons.ts   weapon table (26 weapons by kind), arsenal flags, hotkey mapping
│   ├── match.ts     what a match is made of: config, buddies, teams, phases, turn actions, events
│   ├── game.ts      the state machine over them: turns, weapon execution, damage, crates, mines, flames
│   ├── sheep.ts     hopping sheep · flyer.ts steerable flying sheep
│   ├── strike.ts    air strike, napalm and concrete mule drop planning
│   ├── fire.ts      napalm flames on the ground · crates.ts seeded crate contents and spots
│   ├── mines.ts     proximity mines: arming delay, line of sight, trigger fuse
│   ├── stats.ts     match statistics and the honours board
│   ├── rng.ts · math.ts · constants.ts · assert.ts   seeded streams, helpers, tuning, invariants
│   ├── rope.ts      rope: swept hook, length constraint, corner wrapping, swing
│   ├── jetpack.ts   accelerated flight and controlled descent · homing.ts direct guidance
│   ├── aiNavigation.ts  shared walking/jump/rope route simulation and control
│   └── ai.ts        trajectory-search AI driving the same commands as players
├── render/   Babylon.js presentation: terrain mesh, buddies, sceneries, effects, camera
├── ui/       HTML/CSS overlay: title, setup, HUD, help, about, pause, victory; persisted settings
├── audio.ts  Web Audio synthesizer
└── app.ts    engine, fixed 60 Hz loop, input, wiring
bench/        Simulation-step and individual AI-decision profiles (docs/PERFORMANCE.md)
scripts/      SPDX check and fixer, badge endpoint files, media capture, history chart
```

Terrain is a scalar field sampled every 0.25 units: positive values are rock and approximate the
distance to the surface. Physics queries the field directly (smooth normals, no tunnelling),
explosions subtract discs from it, and the renderer rebuilds only dirty 8×8-unit chunks by
extruding the marching-squares contour into a bevelled 3D slab.

Everything written down about the project is indexed in [`docs/`](docs/README.md): the
[architecture](docs/ARCHITECTURE.md) as a C4 model with Mermaid diagrams, the
[vision](docs/VISION.md), what was [measured](docs/PERFORMANCE.md) and what it cost, every
[request and its status](docs/tasks.md), and the latest [review](docs/review.md). Contributing and
the security policy are in [`.github/`](.github/).

## Testing

```bash
npm run lint         # type-aware ESLint, Prettier, Stylelint, markdownlint, SPDX headers
npm run typecheck    # TypeScript strict
npm test             # Vitest: the rules, AI and settings; renderer, UI, sound and app without a browser
npm run profile      # measure the rules core stage by stage (docs/PERFORMANCE.md)
npm run profile:decisions # measure individual AI attack searches
npm run e2e          # Playwright in Google Chrome: menus, settings, every weapon, crates, tombstones, sceneries, sounds
npm run coverage     # Vitest with v8 coverage of everything in src/; HTML report in coverage/
npm run verify       # lint, typecheck, coverage, production build and Chrome E2E
npm run mutation     # StrykerJS: change the source in thousands of ways, check that a test notices (hours)
```

The page exposes `window.__allium` (`state()`, `startMatch()`, `fastForward()`, `stepFrames()`,
`project()`) for automated tests.

CI runs on pushes to `master` and on pull requests. It runs the verification gate, checks REUSE
compliance, lints the workflows with actionlint and validates the bill of materials.

Every push to `master` also runs mutation testing over all of `src/`, spread over 20 runners. It fails
below a score of 80%, or when a single mutant was left out. A release needs a green run for its commit.

The Pages workflow publishes the line coverage, branch coverage and mutation score shown in the badges
above, so they describe the last release.

```bash
npm run lint:spdx    # every file has SPDX headers or a REUSE.toml annotation
npm run spdx:fix     # add the SPDX header to new files
npm run lint:reuse   # official REUSE tool (needs uv)
```

A `v*` tag triggers the Release and Pages workflows. They run the verification gate before
publishing the static web ZIP or deploying the playable site to
[GitHub Pages](https://marcelpetrick.github.io/AlliumAssault/). Next to the ZIP, every release carries
its SHA-256 checksum and a software bill of materials in SPDX 2.3 (`.spdx.json`) and CycloneDX 1.5
(`.cdx.json`) format, listing the libraries compiled into the game.

## Versioning

The project follows [Semantic Versioning](https://semver.org/). Every commit on `master` carries
its own version. Update `package.json` and `package-lock.json`, then add a matching entry to
[`CHANGELOG.md`](CHANGELOG.md). Use a patch for fixes, docs and dependency updates, a minor for
features and a major for breaking changes.
Commits are not tagged individually: a `vX.Y.Z` tag is created only for a release, and pushing it
publishes a GitHub release with the web build. Contributor and agent rules are in
[`AGENTS.md`](AGENTS.md).

## More screenshots

| Title screen                                                   | Napalm strike                                                          | Tombstone                                                                |
| -------------------------------------------------------------- | ---------------------------------------------------------------------- | ------------------------------------------------------------------------ |
| ![Title screen with the live demo](docs/screenshots/title.jpg) | ![Napalm burning on the ground at sunset](docs/screenshots/napalm.jpg) | ![R.I.P. tombstone in the Moonlit Grove](docs/screenshots/tombstone.jpg) |

The [media guide](docs/MEDIA.md) includes current feature animations, capture instructions and
provenance. README screenshots, every weapon GIF, Firefox evidence, social videos/posters and the
history chart have separate scripted capture commands; all use the current production build.

| Jetpack                                                                | Homing Rocket                                                           | Faction setup                                                           |
| ---------------------------------------------------------------------- | ----------------------------------------------------------------------- | ----------------------------------------------------------------------- |
| ![Jetpack with visible downward exhaust](docs/screenshots/jetpack.jpg) | ![Homing rocket after its ballistic phase](docs/screenshots/homing.jpg) | ![Named factions and wall preview in setup](docs/screenshots/setup.jpg) |

## History

See [`CHANGELOG.md`](CHANGELOG.md) for the release history. The chart covers the recorded
repository history up to its last redraw on 11 December 2026.

![Lines of code per area and core test coverage across the project's commits](docs/screenshots/history.png)

The bands count lines in the rules core, renderer, app/UI, unit tests and browser tests. Coverage
uses cached historical measurements plus the verified latest gameplay commit; the dashed line
reads the current **99%** threshold directly from the configuration. Historical measurements
are dated observations, not claims about the current build.

```bash
python3 scripts/history_chart.py              # redraw; measures the samples it does not know yet
python3 scripts/history_chart.py --no-measure # redraw from the cached measurements only
```

Game mechanics are inspired by Team17's Worms series; all design, art, sound and code are original.
