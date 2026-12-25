// SPDX-FileCopyrightText: 2026 Marcel Petrick <mail@marcelpetrick.it>
// SPDX-License-Identifier: GPL-3.0-or-later

import { describe, expect, it } from 'vitest';
import { WATER_LEVEL, WORLD_HEIGHT, WORLD_WIDTH } from '../src/core/constants';
import { contourRegion } from '../src/core/contour';
import { CRATE_RADIUS, openMystery, rollCrate } from '../src/core/crates';
import { burnSpot } from '../src/core/fire';
import { stepFlyer } from '../src/core/flyer';
import { Game, meleeLaunch, selfDestructBlast } from '../src/core/game';
import { mineSees, placeMine, stepMine } from '../src/core/mines';
import { paintedTerrain } from '../src/core/paintedTerrain';
import { createBody, glideBody, stepBody, stepFree, stepProjectile, touchingGround, type Body, type ProjectileBody } from '../src/core/physics';
import { rngFor } from '../src/core/rng';
import { createSheep, stepSheep } from '../src/core/sheep';
import { findSpawnCandidates, pickSpawns, Terrain } from '../src/core/terrain';
import { WEAPONS } from '../src/core/weapons';
import { config, flatTerrain, team } from './helpers';

const air = () => new Terrain(WORLD_WIDTH, WORLD_HEIGHT, WATER_LEVEL);

describe('a buddy walking off a small step', () => {
  /** Walking on ground at 20, with its feet `gap` above it, for one frame. */
  const walked = (gap: number, vy = 0, walk: number | null = 3.2) => {
    const b = createBody(50, 20.6 + gap, 0.6);
    b.grounded = true;
    b.vy = vy;
    stepBody(flatTerrain(20), b, 1 / 60, walk);
    return b;
  };

  it('follows the ground down instead of hopping off it', () => {
    for (const gap of [0.2, 0.4]) {
      const b = walked(gap);
      expect(b.y).toBeCloseTo(20.6, 6);
      expect(b.grounded).toBe(true);
    }
  });

  it('falls when the step is too deep, when it moves upwards, or when it stands', () => {
    const deep = walked(0.6);
    expect(deep.grounded).toBe(false);
    // One frame of gravity, nothing more.
    expect(deep.y).toBeCloseTo(21.2 - 25 / 3600, 6);
    const rising = walked(0.2, 2);
    expect(rising.grounded).toBe(false);
    expect(rising.y).toBeGreaterThan(20.8);
    const standing = walked(0.2, 0, null);
    expect(standing.grounded).toBe(false);
    expect(standing.y).toBeCloseTo(20.8, 6);
  });
});

describe('a body carried fast in one step', () => {
  /** Six units to the right in a tenth of a second. */
  const MOVES = {
    glideBody: (t: Terrain, b: Body) => {
      glideBody(t, b, 0.1, 60, 0);
    },
    stepFree: (t: Terrain, b: Body) => {
      b.vx = 60;
      stepFree(t, b, 0.1, 0, 0);
    },
  };

  it.each(['glideBody', 'stepFree'] as const)('covers its whole way in the open, and never jumps a thin wall (%s)', (move) => {
    const free = createBody(50, 30, 0.6);
    MOVES[move](air(), free);
    expect(free.x).toBeCloseTo(56, 9);
    const wall = air();
    // Rock from 52.2 to 52.8, thinner than the way is long.
    wall.fill((x) => 0.3 - Math.abs(x - 52.5));
    const blocked = createBody(50, 30, 0.6);
    MOVES[move](wall, blocked);
    // Still on the near side, though a free body rebounds from so hard a hit.
    expect(blocked.x).toBeGreaterThan(50);
    expect(blocked.x).toBeLessThan(52.2);
  });

  it('does not stand on a wall it merely touches', () => {
    const wall = air();
    wall.fill((x) => x - 52.2);
    expect(touchingGround(wall, createBody(51.65, 30, 0.6))).toBe(false);
    expect(touchingGround(flatTerrain(20), createBody(50, 20.55, 0.6))).toBe(true);
  });
});

describe('a projectile step', () => {
  const at = (x: number, y: number, vx = 0, vy = 0, radius = 0.25): ProjectileBody => ({ x, y, vx, vy, radius, bounces: 0 });
  const ground = () => flatTerrain(20);

  it('is divided by the speed it will reach, not by the one it starts with', () => {
    const p = at(50, 40);
    // From rest to 10 units per second in a tenth of a second: nine parts of at most 0.12.
    stepProjectile(air(), p, 0.1, 0, -100, null);
    expect(p.vy).toBeCloseTo(-10, 9);
    expect(40 - p.y).toBeCloseTo((0.5 * 10) / 9, 9);
  });

  it('touches the ground only once its rim is inside it', () => {
    expect(stepProjectile(ground(), at(50, 20.25), 0, 0, 0, null)).toBe('none');
    expect(stepProjectile(ground(), at(50, 20.24), 0, 0, 0, null)).toBe('terrain');
  });

  it('bounces with its restitution and loses 8%, and counts only hard bounces', () => {
    const bounce = (vy: number) => {
      const p = at(50, 20.24, 0, vy);
      stepProjectile(ground(), p, 0.001, 0, 0, 0.5);
      return p;
    };
    const hard = bounce(-100);
    expect(hard.vy).toBeCloseTo(46, 2);
    expect(hard.bounces).toBe(1);
    expect(bounce(-2.6).bounces).toBe(1);
    expect(bounce(-2.4).bounces).toBe(0);
  });

  it('keeps its speed when it is already on its way out', () => {
    const p = at(50, 20.24, 0, 20);
    stepProjectile(ground(), p, 0.001, 0, 0, 0.5);
    expect(p.vy).toBe(20);
    expect(p.bounces).toBe(0);
    expect(p.y).toBeCloseTo(20.26, 9);
  });

  it('is stopped and eased out along the normal when it is wedged in rock', () => {
    const slope = air();
    // Ground rising to the left: its normal is (0.6, 0.8).
    slope.fill((x, y) => 0.8 * (30 - y) - 0.6 * (x - 50));
    const p = at(50, 30, 0.6, 0.8);
    stepProjectile(slope, p, 0.001, 0, 0, 0.5);
    expect(p).toMatchObject({ vx: 0, vy: 0, bounces: 0 });
    expect(p.x).toBeCloseTo(50 + 0.6 * 0.05, 5);
    expect(p.y).toBeCloseTo(30 + 0.8 * 0.05, 5);
  });

  it('is lost below the water line and forty units beside the map', () => {
    const fate = (x: number, y: number) => stepProjectile(air(), at(x, y), 0, 0, 0, null);
    expect(fate(50, WATER_LEVEL)).toBe('none');
    expect(fate(50, WATER_LEVEL - 0.01)).toBe('water');
    expect([fate(-40, 30), fate(WORLD_WIDTH + 40, 30)]).toEqual(['none', 'none']);
    expect([fate(-40.01, 30), fate(WORLD_WIDTH + 40.01, 30)]).toEqual(['out', 'out']);
  });
});

describe('the margin around the map', () => {
  const EDGES: [number, number][] = [
    [-30, 30],
    [WORLD_WIDTH + 30, 30],
  ];

  it('still belongs to it at exactly its limit', () => {
    for (const [x, y] of [...EDGES, [50, WATER_LEVEL - 0.3]]) expect(stepMine(air(), placeMine(1, 1, 0, x, y), 0, false)).toBe('none');
    for (const [x, y] of [...EDGES, [50, WATER_LEVEL - 0.2]]) expect(stepSheep(air(), createSheep(1, 1, x, y, 1), 0)).toBe('none');
    for (const [x, y] of [...EDGES, [50, WATER_LEVEL], [50, WORLD_HEIGHT + 40]])
      expect(stepFlyer(air(), { id: 1, owner: 1, x, y, angle: 0, age: 0 }, 0, { x: 0, y: 0 }, () => false)).toBe('none');
  });
});

describe('a sheep on the ground', () => {
  it('hops after exactly 0.12 seconds, and is not blocked after a hop of 0.25', () => {
    const s = createSheep(1, 1, 50, 20.4, 1);
    Object.assign(s, { grounded: 0.12, hopFrom: 49.75, blocked: 1 });
    s.body.grounded = true;
    expect(stepSheep(flatTerrain(20), s, 0)).toBe('hop');
    expect(s).toMatchObject({ facing: 1, blocked: 0 });
  });
});

describe('what a mine sees', () => {
  it('ends at its target, so rock behind that does not matter', () => {
    const t = air();
    t.fill((_x, y) => Math.min(y - 33.4, 36 - y));
    expect(mineSees(t, placeMine(1, 1, 0, 50, 30), 50, 33)).toBe(true);
    expect(mineSees(t, placeMine(1, 1, 0, 50, 30), 50, 38)).toBe(false);
  });
});

describe('burning ground', () => {
  it('is looked for from two units above the impact, below any overhang', () => {
    const t = air();
    t.fill((_x, y) => Math.max(18 - y, 1 - Math.abs(y - 25)));
    expect(Math.abs((burnSpot(t, 50, 20)?.y ?? 0) - 18.05)).toBeLessThan(0.07);
  });

  it('is never the wall round the arena', () => {
    const t = air();
    t.walled = true;
    expect(burnSpot(t, -1, 30)).toBeNull();
    expect(burnSpot(t, WORLD_WIDTH + 1, 30)).toBeNull();
  });
});

describe('crates', () => {
  it('hold a mine from a roll of exactly 0.75, and may land exactly three units from a buddy', () => {
    expect(openMystery(() => 0.75)).toEqual({ kind: 'mine' });
    const t = flatTerrain(20);
    const [first] = findSpawnCandidates(t, CRATE_RADIUS);
    expect(rollCrate(t, () => 0, 1, [{ x: first.x - 3, y: first.y }])?.body).toMatchObject({ x: first.x, y: first.y });
  });
});

describe('the force of a blow', () => {
  it('of a self-destruction follows the health, but never drops below 30%', () => {
    const force = (hp: number) => selfDestructBlast(WEAPONS.selfdestruct, hp).force;
    expect(force(100)).toBeCloseTo(22, 9);
    expect(force(50)).toBeCloseTo(11, 9);
    expect(force(10)).toBeCloseTo(6.6, 9);
  });

  it('of a swing goes along the aim, and of an uppercut mostly upwards', () => {
    for (const facing of [1, -1] as const) {
      const swing = meleeLaunch(WEAPONS.bat, facing, { x: facing * 0.6, y: 0.8 });
      expect(swing.x).toBeCloseTo(facing * 15.6, 9);
      expect(swing.y).toBeCloseTo(20.8, 9);
      const punch = meleeLaunch(WEAPONS.punch, facing, { x: facing, y: 0 });
      expect(punch.x).toBeCloseTo(facing * 6.75, 9);
      expect(punch.y).toBe(15);
    }
  });
});

describe('the contour of solid rock', () => {
  it('covers a cell with its two halves', () => {
    const { triangles, edges } = contourRegion(new Float32Array(9).fill(1), 3, 1, 1, 2, 2);
    expect(triangles).toEqual([0.25, 0.25, 0.5, 0.25, 0.5, 0.5, 0.25, 0.25, 0.5, 0.5, 0.25, 0.5]);
    expect(edges).toEqual([]);
  });
});

describe('a painted map', () => {
  it('starts buddies where the check of the painting placed them', () => {
    const mask = '0'.repeat(64 * 20) + '1'.repeat(64 * 12);
    const spots = pickSpawns(findSpawnCandidates(paintedTerrain(mask), 0.6), 2, rngFor('painted', 'spawns'));
    const g = new Game(config([team('A', 1), team('B', 1)], { painted: mask }));
    expect(g.buddies.map((b) => b.body.x)).toEqual(spots.map((p) => p.x).sort((a, b) => a - b));
  });
});
