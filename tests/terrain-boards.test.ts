// SPDX-FileCopyrightText: 2026 Marcel Petrick <mail@marcelpetrick.it>
// SPDX-License-Identifier: GPL-3.0-or-later

import { describe, expect, it } from 'vitest';
import { WATER_LEVEL, WORLD_HEIGHT, WORLD_WIDTH } from '../src/core/constants';
import { PLATFORM_MAX_ANGLE, Terrain } from '../src/core/terrain';

const air = () => new Terrain(WORLD_WIDTH, WORLD_HEIGHT, WATER_LEVEL);

/** A tilt with round numbers: the board runs along (0.8, 0.6). */
const TILT = Math.atan2(3, 4);

describe('a placed board', () => {
  it('is five units long and 0.35 thick, whichever way it is tilted', () => {
    const t = air();
    t.addPlatform({ x: 50, y: 30, angle: TILT });
    /** Sample so far along the board and so far across it. */
    const depth = (along: number, across: number) => t.sample(50 + 0.8 * along - 0.6 * across, 30 + 0.6 * along + 0.8 * across);
    expect(depth(0, 0)).toBeCloseTo(0.175, 9);
    expect(depth(2.4, 0)).toBeCloseTo(0.1, 9);
    expect(depth(-2.4, 0.05)).toBeCloseTo(0.1, 9);
    expect(depth(0, 0.1)).toBeCloseTo(0.075, 9);
    expect(depth(1, -0.1)).toBeCloseTo(0.075, 9);
    expect(depth(0, 0.3)).toBeCloseTo(-0.125, 9);
    expect(depth(2.6, 0)).toBeCloseTo(-0.1, 9);
  });
});

describe('the place for a board', () => {
  const fits = (x: number, y: number, angle = 0, t = air()) => t.canPlacePlatform({ x, y, angle });

  it('is a real one', () => {
    expect(fits(50, 30)).toBe(true);
    expect(fits(NaN, 30)).toBe(false);
    expect(fits(50, NaN)).toBe(false);
    expect(fits(50, 30, NaN)).toBe(false);
  });

  it('allows a tilt of exactly sixty degrees either way', () => {
    for (const side of [1, -1]) {
      expect(fits(50, 30, side * PLATFORM_MAX_ANGLE)).toBe(true);
      expect(fits(50, 30, side * (PLATFORM_MAX_ANGLE + 0.001))).toBe(false);
    }
  });

  it('keeps the ends one unit inside the map and the board 0.8 above the water', () => {
    for (const [x, y] of [
      [3.5, 30],
      [WORLD_WIDTH - 3.5, 30],
      [50, WATER_LEVEL + 0.8],
      [50, WORLD_HEIGHT - 1],
    ])
      expect(fits(x, y)).toBe(true);
    for (const [x, y] of [
      [3.49, 30],
      [WORLD_WIDTH - 3.49, 30],
      [50, WATER_LEVEL + 0.79],
      [50, WORLD_HEIGHT - 0.99],
    ])
      expect(fits(x, y)).toBe(false);
  });

  it('stays clear of bodies along its whole length and no further', () => {
    const free = (x: number, y: number, angle = 0) => air().canPlacePlatform({ x: 50, y: 30, angle }, [{ x, y }]);
    // Its ends are at 47.5 and 52.5, and a body needs 0.95 of room.
    for (const side of [1, -1]) {
      expect(free(50 + side * 3.4, 30)).toBe(false);
      expect(free(50 + side * 3.5, 30)).toBe(true);
      expect(free(50 + side * 4.5, 30)).toBe(true);
    }
    expect(free(50, 30.9)).toBe(false);
    expect(free(50, 31)).toBe(true);
    // Tilted, one end is at (52, 31.5) and the other at (48, 28.5).
    expect(free(52, 31.5, TILT)).toBe(false);
    expect(free(48, 28.5, TILT)).toBe(false);
    expect(free(48, 31.5, TILT)).toBe(true);
    expect(free(52, 28.5, TILT)).toBe(true);
    expect(free(53.1, 31.5, TILT)).toBe(true);
  });

  it('has 0.3 of air above and below it, measured across the tilt', () => {
    /** Rock fills everything further than `gap` from the board's middle line, on one side of it. */
    const besideRock = (gap: number, side: 1 | -1, angle: number) => {
      const t = air();
      t.fill((x, y) => side * (Math.cos(angle) * (y - 30) - Math.sin(angle) * (x - 50)) - gap);
      return fits(50, 30, angle, t);
    };
    for (const angle of [0, TILT])
      for (const side of [1, -1] as const) {
        expect(besideRock(0.3, side, angle)).toBe(false);
        expect(besideRock(0.4, side, angle)).toBe(true);
      }
  });
});

describe('a crater', () => {
  it('is scorched less and less over 1.6 units beyond its rim', () => {
    const t = air();
    t.carve(50, 30, 2);
    expect(t.scorchAt(51, 30)).toBe(1);
    expect(t.scorchAt(52, 30)).toBe(1);
    expect(t.scorchAt(52.75, 30)).toBeCloseTo(1 - 0.75 / 1.6, 6);
    expect(t.scorchAt(53.5, 30)).toBeCloseTo(1 - 1.5 / 1.6, 6);
    expect(t.scorchAt(54, 30)).toBe(0);
  });

  it.each([
    { where: 'in the open', x: 60, y: 20, columns: [6, 7, 8], rows: [1, 2, 3] },
    { where: 'starting on a chunk border', x: 61, y: 21, columns: [6, 7, 8], rows: [1, 2, 3] },
    { where: 'ending a cell before one', x: 58.75, y: 18.75, columns: [6, 7, 8], rows: [1, 2, 3] },
    { where: 'in the bottom left corner', x: 0, y: 0, columns: [0], rows: [0] },
    { where: 'in the top right corner', x: 128, y: 64, columns: [15], rows: [7] },
  ])('$where redraws exactly the chunks its field reaches', ({ x, y, columns, rows }) => {
    const t = air();
    t.dirty.clear();
    // Radius 1 changes nodes up to five units away; chunks are eight units wide, sixteen in a row.
    const chunks = rows.flatMap((row) => columns.map((column) => row * 16 + column));
    t.carve(x, y, 1);
    expect([...t.dirty]).toEqual(chunks);
    // Adding rock redraws just as much as taking it away.
    t.dirty.clear();
    t.addDisc(x, y, 1);
    expect([...t.dirty]).toEqual(chunks);
  });
});

describe('a map', () => {
  it('counts every change of what is solid', () => {
    const t = air();
    const { revision } = t;
    t.addDisc(50, 30, 2);
    expect(t.revision).toBe(revision + 1);
    t.addPlatform({ x: 80, y: 30, angle: 0 });
    expect(t.revision).toBe(revision + 2);
    t.carve(50, 30, 2);
    expect(t.revision).toBe(revision + 3);
  });

  it('is empty air beyond its edges, even when it is solid up to them', () => {
    const t = air();
    t.fill(() => 2);
    expect(t.sample(0, 0)).toBe(2);
    for (const [x, y] of [
      [-0.1, 30],
      [WORLD_WIDTH + 0.1, 30],
      [50, -0.1],
      [50, WORLD_HEIGHT + 0.1],
    ])
      expect(t.sample(x, y)).toBe(-4);
  });
});

describe('the solid share of a map', () => {
  it('does not count nodes that lie exactly on the surface', () => {
    const t = air();
    t.fill((x) => (x < 64 ? 1 : 0));
    // 256 of 513 columns.
    expect(t.solidFraction()).toBeCloseTo(256 / 513, 9);
  });
});
