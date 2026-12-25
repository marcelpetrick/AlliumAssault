// SPDX-FileCopyrightText: 2026 Marcel Petrick <mail@marcelpetrick.it>
// SPDX-License-Identifier: GPL-3.0-or-later

import { describe, expect, it } from 'vitest';
import { ropeControls, ropeRoute, safeRouteBody, walkingTime, walkJump, walkJumpNeeded } from '../src/core/aiNavigation';
import { placeMine } from '../src/core/mines';
import { createBody, type Body } from '../src/core/physics';
import { shootRope } from '../src/core/rope';
import { arena, FLAT, FLOOR, OPEN_SKY, STAND, type Rock } from './support/aiArena';

const standing = (x: number, y = STAND): Body => ({ ...createBody(x, y, 0.6), grounded: true });
const scene = (rock: Rock) =>
  arena(rock, [
    [0, 40, STAND],
    [1, 120, STAND],
  ]).game;

describe('jumping on the way', () => {
  it('needs firm ground, and an obstacle ahead or a third of a second without progress', () => {
    const wall = scene((x, y) => Math.max(FLOOR - y, 0.5 - Math.abs(x - 42))).terrain;
    const b = standing(40);
    expect(walkJumpNeeded(b, 0.29, 1)).toBe(false);
    expect(walkJumpNeeded(b, 0.31, 1)).toBe(true);
    expect(walkJumpNeeded(b, 0, 1, wall)).toBe(true);
    expect(walkJumpNeeded(b, 0, -1, wall)).toBe(false);
    expect(walkJumpNeeded({ ...b, grounded: false }, 1, 1, wall)).toBe(false);
  });

  it('leaves the ground forwards at the speed of an ordinary jump', () => {
    for (const facing of [1, -1] as const) {
      const b = standing(40);
      expect(walkJump(b, 1, facing)).toBe(true);
      expect(b).toMatchObject({ vx: 5.5 * facing, vy: 9, grounded: false });
    }
  });
});

describe('where a route is safe', () => {
  it('stays a body’s width inside the map and out of the water, with no hard landing', () => {
    const game = scene(OPEN_SKY);
    const safe = (fields: Partial<Body>) => safeRouteBody(game, { ...standing(40, 30), ...fields });
    expect(safe({})).toBe(true);
    expect(safe({ x: 0.6 })).toBe(false);
    expect(safe({ x: 0.61 })).toBe(true);
    expect(safe({ x: 128 - 0.6 })).toBe(false);
    expect(safe({ x: 127.39 })).toBe(true);
    expect(safe({ y: 3 + 0.6 })).toBe(false);
    expect(safe({ y: 3.61 })).toBe(true);
    // Exactly the fastest landing that does not hurt.
    expect(safe({ impact: 17 })).toBe(true);
    expect(safe({ impact: 17.1 })).toBe(false);
  });

  it('keeps out of the reach of a mine it could set off, and of fire', () => {
    const game = scene(OPEN_SKY);
    const at = (x: number) => safeRouteBody(game, standing(x, 30));
    game.mines.push(placeMine(1, 1, 0, 0, 30, true));
    expect(at(2.1)).toBe(false);
    expect(at(2 + 0.2)).toBe(true);
    expect(at(2.3)).toBe(true);
    game.mines.length = 0;
    game.flames.push({ id: 1, x: 0, y: 30, life: 5, bite: 1, bitesLeft: 0 });
    expect(at(1.3)).toBe(false);
    expect(at(1.4)).toBe(true);
    expect(at(1.5)).toBe(true);
    // Rock in between shields it from a mine right next door.
    const shielded = scene((x) => 0.3 - Math.abs(x - 41));
    shielded.mines.push(placeMine(1, 1, 0, 42, 30, true));
    expect(safeRouteBody(shielded, standing(40.2, 30))).toBe(true);
  });
});

describe('walking there', () => {
  it('takes as long as the way at walking speed, less the reach of a hand', () => {
    const game = scene(FLAT);
    const settled = { x: 45, y: STAND };
    // Four units of the five, at 3.2 a second.
    expect(walkingTime(game, standing(40), settled, 4)).toBeCloseTo((5 - 0.95) / 3.2, 1);
    expect(walkingTime(game, standing(45), { x: 40, y: STAND }, 4)).toBeCloseTo((5 - 0.95) / 3.2, 1);
    expect(walkingTime(game, standing(40), settled, 1.2)).toBeNull();
  });
});

describe('steering a swing', () => {
  /** What to do hanging at (0, 30) with a crate `dx` across and `dy` up, moving sideways at `vx`. */
  const steer = (dx: number, dy: number, vx = 0, gravity = 1) => {
    const { game } = arena(
      OPEN_SKY,
      [
        [0, 40, 30],
        [1, 120, 30],
      ],
      { gravity },
    );
    const rope = { ...shootRope(1, 0, 40, 0, 1, false), state: 'attached' as const, pivots: [{ x: 0, y: 40 }], length: 10 };
    return ropeControls(game, rope, { ...createBody(0, 30, 0.6), vx }, { x: dx, y: 30 + dy });
  };

  it('lets go where the fall will end on the crate, allowing for the speed and the pull', () => {
    // Three units down at twice the usual pull take 0.35 seconds: 1.73 units at five a second.
    expect(steer(1.73, -3, 5, 2).release).toBe(true);
    expect(steer(1.73 + 0.7, -3, 5, 2).release).toBe(false);
    expect(steer(1.73 - 0.7, -3, 5, 2).release).toBe(false);
    expect(steer(0, -3, 5, 2).release).toBe(false);
    expect(steer(0.64, -1).release).toBe(true);
    expect(steer(0.65, -1).release).toBe(false);
  });

  it('lets go only for a short drop, or next to a crate just above', () => {
    expect(steer(0, 0.4).release).toBe(true);
    expect(steer(0, 0.5).release).toBe(false);
    expect(steer(0, -3.9).release).toBe(true);
    expect(steer(0, -4).release).toBe(false);
  });

  it('brakes before it gets there and rests once way and speed cancel out', () => {
    expect(steer(3, -8).swing).toBe(1);
    expect(steer(-3, -8).swing).toBe(-1);
    expect(steer(1, -8, 1.5).swing).toBe(0);
    expect(steer(1, -8, 2).swing).toBe(-1);
    expect(steer(0.1, -8).swing).toBe(0);
    expect(steer(0.15, -8).swing).toBe(1);
  });

  it('reels in up to half a unit below, and out only right above the crate', () => {
    expect(steer(8, 0).reel).toBe(-1);
    expect(steer(8, -0.4).reel).toBe(-1);
    expect(steer(1.9, -0.5).reel).toBe(1);
    expect(steer(2, -0.5).reel).toBe(0);
    expect(steer(-1.9, -6).reel).toBe(1);
  });
});

describe('swinging there', () => {
  /** Solid ground cut by a wide trench, under a ceiling slab at 32. */
  const trench: Rock = (x, y) => Math.max(Math.min(FLOOR - y, Math.abs(x - 47) - 5), 1.5 - Math.abs(y - 32));
  const mirrored: Rock = (x, y) => trench(80 - x, y);

  it('crosses a trench either way, and says how', () => {
    const right = ropeRoute(scene(trench), standing(40), { x: 55, y: FLOOR + 0.45 }, 7);
    expect(right).not.toBeNull();
    expect(right?.facing).toBe(1);
    const left = ropeRoute(scene(mirrored), standing(40), { x: 25, y: FLOOR + 0.45 }, 7);
    expect(left?.facing).toBe(-1);
    expect(left?.aim).toBe(right?.aim);
    expect(left?.seconds).toBeCloseTo(right?.seconds ?? 0, 6);
    // Fifteen units, less the reach of a hand, cannot be done any faster on a swing like this.
    expect(right?.seconds).toBeGreaterThan(1.5);
    expect(right?.seconds).toBeLessThan(3);
  });

  it('needs the time the swing takes, to the very frame', () => {
    const game = scene(trench);
    const target = { x: 55, y: FLOOR + 0.45 };
    const seconds = ropeRoute(game, standing(40), target, 7)?.seconds ?? 0;
    expect(ropeRoute(game, standing(40), target, seconds)).toBeNull();
    expect(ropeRoute(game, standing(40), target, seconds + 1 / 60)?.seconds).toBe(seconds);
  });

  it('does not land beside a mine or in a fire', () => {
    const game = scene(trench);
    game.mines.push(placeMine(1, 1, 0, 56, FLOOR + 0.28, true));
    expect(ropeRoute(game, standing(40), { x: 55, y: FLOOR + 0.45 }, 7)).toBeNull();
  });

  const roof =
    (height: number): Rock =>
    (_x, y) =>
      Math.max(FLOOR - y, y - height);

  it('throws the hook towards the target first, and to the right for one straight above', () => {
    const game = scene(roof(31));
    const facing = (dx: number) => ropeRoute(game, standing(40), { x: 40 + dx, y: STAND + 4 }, 7)?.facing;
    expect(facing(1)).toBe(1);
    expect(facing(-1)).toBe(-1);
    expect(facing(0)).toBe(1);
  });

  it('arrives no sooner than the hook has bitten, which starts from the muzzle', () => {
    // At 1.15 radians there are 10.6 units to fly: just within sixteen frames at forty a second.
    const flown = 1.05 + 10.6;
    const here = { x: 40, y: STAND };
    const up = scene(roof(STAND + Math.sin(1.15) * flown));
    expect(ropeRoute(up, standing(40), here, 7)).toEqual({ aim: 1.15, facing: 1, seconds: expect.closeTo(16 / 60, 8) as number });
    const across = scene((x, y) => Math.max(FLOOR - y, x - 40 - Math.cos(1.15) * flown));
    expect(ropeRoute(across, standing(40), here, 7)).toEqual({ aim: 1.15, facing: 1, seconds: expect.closeTo(16 / 60, 8) as number });
  });
});
