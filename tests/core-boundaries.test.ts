// SPDX-FileCopyrightText: 2026 Marcel Petrick <mail@marcelpetrick.it>
// SPDX-License-Identifier: GPL-3.0-or-later

import { describe, expect, it } from 'vitest';
import { WATER_LEVEL, WIND_ACCEL, WORLD_HEIGHT, WORLD_WIDTH } from '../src/core/constants';
import { contourRegion } from '../src/core/contour';
import { CRATE_RADIUS, CRATE_WEAPONS, crateLimit, cratesPerTurn, openMystery, rollCrate } from '../src/core/crates';
import { burnSpot, FLAME_BITE_INTERVAL, FLAME_BITES, spreadFlames } from '../src/core/fire';
import { stepFlyer, type Flyer } from '../src/core/flyer';
import { steerHoming } from '../src/core/homing';
import { clamp, lerp, smoothstep } from '../src/core/math';
import { MINE_RADIUS, mineSees, placeMine, stepMine } from '../src/core/mines';
import { GRAVITY, type ProjectileBody } from '../src/core/physics';
import { gaussian, hashString, mulberry32, shuffle } from '../src/core/rng';
import { createSheep, releaseSheep, SHEEP_HOP, SHEEP_RADIUS, stepSheep, type Sheep } from '../src/core/sheep';
import { groundBelow, PLANE_SPEED, planStrike, strikeWindShift } from '../src/core/strike';
import { CELL, findSpawnCandidates, Terrain } from '../src/core/terrain';
import { WEAPONS } from '../src/core/weapons';
import { flatTerrain } from './helpers';

const air = () => new Terrain(WORLD_WIDTH, WORLD_HEIGHT, WATER_LEVEL);

/** A generator that returns the given rolls in turn and fails when asked for one more. */
function rolls(...values: number[]): () => number {
  let k = 0;
  return () => {
    if (k >= values.length) throw new Error('more rolls than expected');
    return values[k++];
  };
}

describe('interpolation helpers', () => {
  it('clamp only what lies outside the limits', () => {
    expect([-2, -1, 0, 3, 4].map((v) => clamp(v, -1, 3))).toEqual([-1, -1, 0, 3, 3]);
  });

  it('interpolate linearly and smoothly between their end points', () => {
    expect([0, 0.25, 1].map((t) => lerp(10, 30, t))).toEqual([10, 15, 30]);
    expect([0, 2, 4.5, 7, 12, 20].map((x) => smoothstep(2, 12, x))).toEqual([0, 0, 0.15625, 0.5, 1, 1]);
  });
});

describe('seeded randomness', () => {
  it('hashes strings with 32-bit FNV-1a', () => {
    // The published test vectors of the algorithm.
    expect(hashString('')).toBe(0x811c9dc5);
    expect(hashString('a')).toBe(0xe40c292c);
    expect(hashString('foobar')).toBe(0xbf9cf968);
  });

  it('spreads its values evenly over the unit interval', () => {
    const rng = mulberry32(5);
    const buckets = Array.from({ length: 10 }, () => 0);
    for (let k = 0; k < 10_000; k++) buckets[Math.floor(rng() * 10)]++;
    for (const count of buckets) expect(Math.abs(count - 1000)).toBeLessThan(150);
  });

  it('draws normally distributed values by Box-Muller, even from a zero roll', () => {
    expect(gaussian(rolls(0.5, 0.5))).toBeCloseTo(-Math.sqrt(2 * Math.LN2), 12);
    expect(gaussian(rolls(0, 0))).toBeCloseTo(Math.sqrt(-2 * Math.log(1e-9)), 12);
  });

  it('shuffles a copy, reaching both ends of the range left to draw from', () => {
    const items = [1, 2, 3, 4];
    expect(shuffle(items, () => 0)).toEqual([2, 3, 4, 1]);
    expect(shuffle(items, () => 0.999)).toEqual([1, 2, 3, 4]);
    expect(items).toEqual([1, 2, 3, 4]);
  });
});

describe('homing guidance', () => {
  it('points the whole speed at the target', () => {
    const p = { x: 1, y: 2, vx: 0, vy: 0 } as ProjectileBody;
    steerHoming(p, { x: 4, y: -2 }, 10);
    expect(p.vx).toBeCloseTo(6, 12);
    expect(p.vy).toBeCloseTo(-8, 12);
  });
});

describe('flying sheep flight', () => {
  const flyer = (x: number, y: number, angle: number): Flyer => ({ id: 1, owner: 1, x, y, angle, age: 0 });
  const straight = { x: 0, y: 0 };
  const nothing = () => false;

  it('keeps its heading and covers nine units per second without steering', () => {
    const f = flyer(50, 30, Math.PI / 6);
    expect(stepFlyer(air(), f, 0.1, straight, nothing)).toBe('none');
    expect(f.x).toBeCloseTo(50 + 0.9 * Math.cos(Math.PI / 6), 9);
    expect(f.y).toBeCloseTo(30 + 0.45, 9);
    expect(f.angle).toBe(Math.PI / 6);
    expect(f.age).toBeCloseTo(0.1, 12);
  });

  it('turns at a limited rate, the short way round, and stops at the wanted heading', () => {
    const turned = (from: number, x: number, y: number) => {
      const f = flyer(50, 30, from);
      stepFlyer(air(), f, 0.1, { x, y }, nothing);
      return f.angle;
    };
    expect(turned(0, 0, 1)).toBeCloseTo(0.32, 9);
    expect(turned(0, 0, -1)).toBeCloseTo(-0.32, 9);
    expect(turned(1, 1, 0)).toBeCloseTo(0.68, 9);
    // From just short of pointing left towards down-left: onwards past pi, not back through zero.
    expect(turned(3, -1, -1)).toBeCloseTo(3.32, 9);
    expect(turned(Math.PI / 2 - 0.1, 0, 1)).toBeCloseTo(Math.PI / 2, 9);
  });

  it('stops at the first contact along the way instead of at the end of the step', () => {
    const f = flyer(10, 30, 0);
    expect(stepFlyer(air(), f, 0.1, straight, (x) => x > 10.45)).toBe('hit');
    expect(f.x).toBeCloseTo(10.5, 9);
    const diving = flyer(50, 20.5, -Math.PI / 2);
    expect(stepFlyer(flatTerrain(20), diving, 0.1, straight, nothing)).toBe('hit');
    expect(diving.y).toBeGreaterThan(19.85);
  });

  it('is lost only once it is past the water line or the margin around the map', () => {
    const after = (x: number, y: number, angle: number) => stepFlyer(air(), flyer(x, y, angle), 0.01, straight, nothing);
    expect(after(50, WATER_LEVEL + 0.05, -Math.PI / 2)).toBe('water');
    expect(after(50, WATER_LEVEL + 0.2, -Math.PI / 2)).toBe('none');
    expect(after(-29.95, 30, Math.PI)).toBe('out');
    expect(after(-29.8, 30, Math.PI)).toBe('none');
    expect(after(WORLD_WIDTH + 29.95, 30, 0)).toBe('out');
    expect(after(WORLD_WIDTH + 29.8, 30, 0)).toBe('none');
    expect(after(50, WORLD_HEIGHT + 39.95, Math.PI / 2)).toBe('out');
    expect(after(50, WORLD_HEIGHT + 39.8, Math.PI / 2)).toBe('none');
  });
});

describe('walking sheep', () => {
  /** A sheep standing on flat ground that is about to decide on its next hop. */
  const standing = (moved: number, blocked: number): Sheep => {
    const s = createSheep(1, 2, 50, 20 + SHEEP_RADIUS, 1);
    s.body.grounded = true;
    s.grounded = 0.12;
    s.hopFrom = 50 - moved;
    s.blocked = blocked;
    return s;
  };

  it('is released just in front of the buddy, on the side it faces', () => {
    for (const facing of [1, -1] as const) {
      const s = releaseSheep(7, 3, 50, 20, facing);
      expect(s).toMatchObject({ id: 7, owner: 3, facing, age: 0, grounded: 0, blocked: 0 });
      expect(s.body.x).toBeCloseTo(50 + facing * 1.1, 9);
      expect(s.body.y).toBeCloseTo(20.2, 9);
      expect(s.hopFrom).toBe(s.body.x);
    }
  });

  it('rests between hops, then leaps forwards and up', () => {
    const t = flatTerrain(20);
    const s = standing(1, 0);
    s.grounded = 0;
    expect(stepSheep(t, s, 0.05)).toBe('none');
    expect(stepSheep(t, s, 0.05)).toBe('none');
    expect(s.body.x).toBeCloseTo(50, 6);
    expect(stepSheep(t, s, 0.05)).toBe('hop');
    expect(s.body.vx).toBeCloseTo(SHEEP_HOP, 9);
    expect(s.body.vy).toBeCloseTo(SHEEP_HOP - GRAVITY * 0.05, 9);
    expect(s.grounded).toBe(0);
    expect(s.hopFrom).toBeCloseTo(50, 6);
    expect(s.age).toBeCloseTo(0.15, 9);
  });

  it('turns round on the second blocked hop in a row, in either direction', () => {
    const t = flatTerrain(20);
    const once = standing(0.2, 0);
    stepSheep(t, once, 0.01);
    expect(once).toMatchObject({ facing: 1, blocked: 1 });
    const twice = standing(0.2, 1);
    stepSheep(t, twice, 0.01);
    expect(twice).toMatchObject({ facing: -1, blocked: 0 });
    expect(twice.body.vx).toBeCloseTo(-SHEEP_HOP, 9);
    const back = standing(-0.2, 1);
    back.facing = -1;
    stepSheep(t, back, 0.01);
    expect(back.facing).toBe(1);
  });

  it('forgets a blocked hop once it gets anywhere', () => {
    const s = standing(0.3, 1);
    stepSheep(flatTerrain(20), s, 0.01);
    expect(s).toMatchObject({ facing: 1, blocked: 0 });
  });

  it('is lost below the water line or past the margin beside the map', () => {
    const at = (x: number, y: number) => stepSheep(air(), createSheep(1, 1, x, y, 1), 0);
    expect(at(50, WATER_LEVEL - 0.25)).toBe('water');
    expect(at(50, WATER_LEVEL - 0.15)).toBe('none');
    expect(at(-30.1, 30)).toBe('out');
    expect(at(-29.9, 30)).toBe('none');
    expect(at(WORLD_WIDTH + 30.1, 30)).toBe('out');
    expect(at(WORLD_WIDTH + 29.9, 30)).toBe('none');
  });
});

describe('mines', () => {
  it('arm, wait for somebody, and then burn their fuse down whatever happens', () => {
    const t = flatTerrain(20);
    const m = placeMine(4, 5, 1, 50, 20 + MINE_RADIUS);
    expect(m).toMatchObject({ id: 4, owner: 5, team: 1, state: 'unarmed', age: 0, fuse: 1 });
    // Somebody standing on it from the start does not hurry it.
    expect([1, 2, 3].map(() => stepMine(t, m, 0.5, true))).toEqual(['none', 'none', 'armed']);
    expect(stepMine(t, m, 5, false)).toBe('none');
    expect(m.state).toBe('armed');
    m.fuse = 0.1;
    expect(stepMine(t, m, 0.5, true)).toBe('triggered');
    expect(m).toMatchObject({ state: 'triggered', fuse: 1 });
    expect(stepMine(t, m, 0.5, false)).toBe('none');
    expect(stepMine(t, m, 0.5, false)).toBe('blast');
  });

  it('are live at once when a mystery box drops them', () => {
    const m = placeMine(4, 5, 1, 50, 20 + MINE_RADIUS, true);
    expect(m).toMatchObject({ state: 'armed', age: 1.5 });
    expect(stepMine(flatTerrain(20), m, 0.01, true)).toBe('triggered');
  });

  it('see across open ground but not through a wall or the floor', () => {
    const t = air();
    t.fill((x, y) => Math.max(20 - y, 0.6 - Math.abs(x - 53)));
    const m = placeMine(1, 1, 0, 50, 20.5);
    expect(mineSees(t, m, 52, 20.6)).toBe(true);
    expect(mineSees(t, m, 47, 20.6)).toBe(true);
    expect(mineSees(t, m, 55, 20.6)).toBe(false);
    expect(mineSees(t, m, 50, 18)).toBe(false);
  });

  it('are lost below the water line or past the margin beside the map', () => {
    const at = (x: number, y: number) => stepMine(air(), placeMine(1, 1, 0, x, y), 0, false);
    expect(at(50, WATER_LEVEL - 0.35)).toBe('water');
    expect(at(50, WATER_LEVEL - 0.25)).toBe('none');
    expect(at(-30.1, 30)).toBe('out');
    expect(at(-29.9, 30)).toBe('none');
    expect(at(WORLD_WIDTH + 30.1, 30)).toBe('out');
    expect(at(WORLD_WIDTH + 29.9, 30)).toBe('none');
  });
});

describe('napalm flames', () => {
  it('settle on the surface near the impact, above or below it', () => {
    const t = flatTerrain(20);
    for (const y of [18.5, 20, 23.5]) {
      const spot = burnSpot(t, 50, y);
      expect(spot?.x).toBe(50);
      expect(Math.abs((spot?.y ?? 0) - 20.05)).toBeLessThan(0.07);
    }
    expect(burnSpot(t, 50, 24.5)).toBeNull();
  });

  it('need ground inside the map and clear of the water', () => {
    const t = flatTerrain(20);
    expect(burnSpot(t, 0, 20)).not.toBeNull();
    expect(burnSpot(t, -0.01, 20)).toBeNull();
    expect(burnSpot(t, WORLD_WIDTH - 0.1, 20)).not.toBeNull();
    expect(burnSpot(t, WORLD_WIDTH + 0.01, 20)).toBeNull();
    expect(burnSpot(flatTerrain(WATER_LEVEL + 0.05), 50, 4)).toBeNull();
    expect(burnSpot(flatTerrain(WATER_LEVEL + 0.5), 50, 4)).not.toBeNull();
  });

  it('spread evenly around the impact and burn out one after another', () => {
    let id = 10;
    const flames = spreadFlames(flatTerrain(20), 50, 20, 3, 6, () => id++);
    expect(flames.map((f) => f.id)).toEqual([10, 11, 12]);
    for (const [k, x] of [49.2, 50, 50.8].entries()) expect(flames[k].x).toBeCloseTo(x, 9);
    for (const [k, life] of [4.5, 5.5, 5].entries()) expect(flames[k].life).toBeCloseTo(life, 9);
    for (const f of flames) expect(f).toMatchObject({ bite: FLAME_BITE_INTERVAL, bitesLeft: FLAME_BITES });
  });
});

describe('crate contents and places', () => {
  it('follow the match setting at its limits', () => {
    expect(cratesPerTurn(0.5, () => 0.5)).toBe(0);
    expect(cratesPerTurn(1, () => 0.999)).toBe(1);
    expect(cratesPerTurn(2.9, () => 0)).toBe(2);
    expect([0, 0.5, 1, 1.9, 2, 3.5].map(crateLimit)).toEqual([4, 4, 4, 4, 8, 12]);
  });

  it('turn a mystery roll into health, any special weapon, or a mine', () => {
    expect(openMystery(rolls(0.349))).toEqual({ kind: 'health' });
    expect(openMystery(rolls(0.35, 0))).toEqual({ kind: 'weapon', weapon: CRATE_WEAPONS[0] });
    expect(openMystery(rolls(0.749, 0.999))).toEqual({ kind: 'weapon', weapon: CRATE_WEAPONS.at(-1) });
    expect(openMystery(rolls(0.751))).toEqual({ kind: 'mine' });
  });

  it('turn a crate roll into health, a mystery box, or any special weapon', () => {
    const t = flatTerrain(20);
    const spots = findSpawnCandidates(t, CRATE_RADIUS);
    expect(rollCrate(t, rolls(0, 0.399), 9, [])).toMatchObject({ id: 9, kind: 'health', weapon: null, body: { ...spots[0], radius: CRATE_RADIUS } });
    expect(rollCrate(t, rolls(0.99999, 0.4, 0.249), 9, [])).toMatchObject({ id: 9, kind: 'mystery', weapon: null, body: spots.at(-1) });
    expect(rollCrate(t, rolls(0, 0.4, 0.25, 0), 9, [])).toMatchObject({ id: 9, kind: 'weapon', weapon: CRATE_WEAPONS[0] });
    expect(rollCrate(t, rolls(0, 0.4, 0.25, 0.999), 9, [])).toMatchObject({ kind: 'weapon', weapon: CRATE_WEAPONS.at(-1) });
  });

  it('keep three units clear of every buddy, and give up when that leaves no room', () => {
    const t = flatTerrain(20);
    const spots = findSpawnCandidates(t, CRATE_RADIUS);
    const buddies = [spots[0], spots[Math.floor(spots.length / 2)]];
    for (const pick of [0, 0.25, 0.5, 0.75, 0.999]) {
      const crate = rollCrate(t, rolls(pick, 0), 1, buddies);
      expect(crate).not.toBeNull();
      for (const b of buddies) expect(Math.hypot(b.x - (crate?.body.x ?? b.x), b.y - (crate?.body.y ?? b.y))).toBeGreaterThanOrEqual(3);
    }
    expect(rollCrate(t, rolls(), 1, spots)).toBeNull();
  });
});

describe('air strikes', () => {
  const strikes = Object.values(WEAPONS).flatMap((def) => (def.strike ? [{ def, strike: def.strike }] : []));
  const planes = strikes.filter((s) => s.strike.plane);
  const ground = 20;

  it('find the ground from above, or the water where there is none', () => {
    expect(groundBelow(flatTerrain(ground), 50)).toBeCloseTo(ground - CELL, 9);
    expect(groundBelow(air(), 50)).toBe(WATER_LEVEL);
  });

  it('release every bomb where the plane is, so that they land spaced around the target', () => {
    expect(planes.length).toBeGreaterThan(0);
    const t = flatTerrain(ground);
    for (const { def, strike } of planes) {
      const bomb = WEAPONS[strike.weapon];
      for (const dir of [1, -1] as const) {
        for (const wind of [0, 0.7]) {
          const plan = planStrike(t, def, 60, dir, wind);
          const fall = Math.sqrt((2 * (plan.altitude - plan.ground)) / (GRAVITY * bomb.gravityScale));
          const push = 0.5 * wind * WIND_ACCEL * bomb.windInfluence * fall * fall;
          const landing = plan.drops.map((d) => d.x + plan.bombVx * fall + push);
          // Strikes aimed against the wind land on the target; the others are carried off it.
          const centre = 60 + strikeWindShift(t, def, 60, wind);
          expect(landing).toHaveLength(strike.count);
          for (const [k, x] of landing.entries()) {
            expect(x).toBeCloseTo(centre + dir * (k - (strike.count - 1) / 2) * strike.spacing, 6);
            expect(plan.startX + dir * PLANE_SPEED * plan.drops[k].delay).toBeCloseTo(plan.drops[k].x, 6);
          }
          expect(Math.sign(plan.bombVx)).toBe(dir);
        }
      }
    }
  });

  it('drift with the wind only when they are not aimed against it', () => {
    const t = flatTerrain(ground);
    for (const { def, strike } of strikes) {
      const right = strikeWindShift(t, def, 60, 0.5);
      if (strike.plane && strike.windAimed === false) {
        expect(right).toBeGreaterThan(0);
        expect(strikeWindShift(t, def, 60, -0.5)).toBeCloseTo(-right, 9);
        expect(strikeWindShift(t, def, 60, 1)).toBeCloseTo(2 * right, 9);
      } else {
        expect(right).toBe(0);
      }
    }
  });

  it('fall straight down one after another when no plane carries them', () => {
    const dropped = strikes.filter((s) => !s.strike.plane);
    expect(dropped.length).toBeGreaterThan(0);
    for (const { def, strike } of dropped) {
      const plan = planStrike(flatTerrain(ground), def, 60, 1, 1);
      expect(plan).toMatchObject({ target: 60, startX: 60, bombVx: 0 });
      expect(plan.altitude).toBeCloseTo(plan.ground + 30, 9);
      for (const [k, d] of plan.drops.entries()) {
        expect(d.x).toBeCloseTo(60 + (k - (strike.count - 1) / 2) * strike.spacing, 9);
        expect(d.delay).toBeCloseTo(0.5 + 0.3 * k, 9);
      }
      // Never from higher than ten units above the world.
      expect(planStrike(flatTerrain(60), def, 60, 1, 0).altitude).toBe(WORLD_HEIGHT + 10);
    }
  });
});

describe('surface contour of a single cell', () => {
  /** Signed areas of the triangles, in cells: positive is counter-clockwise. */
  const areas = (triangles: number[]) =>
    Array.from({ length: triangles.length / 6 }, (_, k) => {
      const [x0, y0, x1, y1, x2, y2] = triangles.slice(6 * k, 6 * k + 6);
      return ((x1 - x0) * (y2 - y0) - (x2 - x0) * (y1 - y0)) / 2 / (CELL * CELL);
    });
  /** Corners in ring order: bottom left, bottom right, top right, top left. */
  const cell = (a: number, b: number, c: number, d: number) => contourRegion(Float32Array.of(a, b, d, c), 2, 0, 0, 1, 1);

  it.each([
    { name: 'no corner', corners: [-1, -1, -1, -1], area: 0, edges: 0 },
    { name: 'a corner exactly on the surface', corners: [0, -1, -1, -1], area: 0, edges: 0 },
    { name: 'bottom left', corners: [1, -1, -1, -1], area: 1 / 8, edges: 1 },
    { name: 'bottom right', corners: [-1, 1, -1, -1], area: 1 / 8, edges: 1 },
    { name: 'top right', corners: [-1, -1, 1, -1], area: 1 / 8, edges: 1 },
    { name: 'top left', corners: [-1, -1, -1, 1], area: 1 / 8, edges: 1 },
    { name: 'the bottom half', corners: [1, 1, -1, -1], area: 1 / 2, edges: 1 },
    { name: 'three quarters of the height', corners: [3, 3, -1, -1], area: 3 / 4, edges: 1 },
    { name: 'the right half', corners: [-1, 1, 1, -1], area: 1 / 2, edges: 1 },
    { name: 'all but one corner', corners: [1, 1, 1, -1], area: 7 / 8, edges: 1 },
    { name: 'two separate corners', corners: [1, -1, 1, -1], area: 1 / 4, edges: 2 },
    { name: 'the other two separate corners', corners: [-1, 1, -1, 1], area: 1 / 4, edges: 2 },
    { name: 'two corners joined through the middle', corners: [3, -1, 3, -1], area: 15 / 16, edges: 2 },
    { name: 'everything', corners: [1, 1, 1, 1], area: 1, edges: 0 },
  ])('fills $name', ({ corners, area, edges }) => {
    const [a, b, c, d] = corners;
    const shape = cell(a, b, c, d);
    const parts = areas(shape.triangles);
    for (const part of parts) expect(part).toBeGreaterThan(0);
    expect(parts.reduce((sum, part) => sum + part, 0)).toBeCloseTo(area, 6);
    expect(shape.edges).toHaveLength(4 * edges);
  });

  it('keeps the rock on the left of every surface segment', () => {
    const corners = [
      [0, 0],
      [CELL, 0],
      [CELL, CELL],
      [0, CELL],
    ];
    for (const [k, [cx, cy]] of corners.entries()) {
      const values = [-1, -1, -1, -1];
      values[k] = 1;
      const [ax, ay, bx, by] = cell(values[0], values[1], values[2], values[3]).edges;
      expect((bx - ax) * (cy - ay) - (by - ay) * (cx - ax)).toBeGreaterThan(0);
    }
  });
});
