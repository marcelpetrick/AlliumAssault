// SPDX-FileCopyrightText: 2026 Marcel Petrick <mail@marcelpetrick.it>
// SPDX-License-Identifier: GPL-3.0-or-later

import { describe, expect, it } from 'vitest';
import { createBody, type Body } from '../src/core/physics';
import { clearLine, freeLength, HOOK_MAX_TIME, pinnedLength, ROPE_MAX, ROPE_MIN, shootRope, stepRope, type Rope } from '../src/core/rope';
import type { Point } from '../src/core/math';
import { Terrain } from '../src/core/terrain';

/** A small arena, 64 by 48 with the sea at 3, filled from a density function. */
function rock(density: (x: number, y: number) => number): Terrain {
  const t = new Terrain(64, 48, 3);
  t.fill(density);
  return t;
}
const EMPTY = () => -4;
/** Rock from y = 40 up, to hang from. */
const CEILING = (_x: number, y: number) => y - 40;

const flying = (x: number, y: number, dx: number, dy: number): Rope => shootRope(1, x, y, dx, dy, false);
const hanging = (pivots: Point[], length: number): Rope => ({ ...flying(pivots[0].x, pivots[0].y, 0, 1), state: 'attached', pivots, length });
const body = (x: number, y: number, vx = 0, vy = 0): Body => ({ ...createBody(x, y, 0.6), vx, vy });

describe('sight along a rope', () => {
  it('is blocked by rock between the ends only', () => {
    const t = rock((x) => 1 - Math.abs(x - 20));
    expect(clearLine(t, { x: 15, y: 20 }, { x: 25, y: 20 })).toBe(false);
    expect(clearLine(t, { x: 15, y: 20 }, { x: 18.5, y: 20 })).toBe(true);
    expect(clearLine(t, { x: 20, y: 20 }, { x: 20, y: 20 })).toBe(true);
    // The test begins where it is told: here past the rock it starts in.
    expect(clearLine(t, { x: 20.5, y: 20 }, { x: 25, y: 20 }, 0.6)).toBe(true);
    expect(clearLine(t, { x: 20.5, y: 20 }, { x: 25, y: 20 })).toBe(false);
  });

  it('follows a slanted line, however short', () => {
    const shelf = rock((_x, y) => 0.5 - Math.abs(y - 24));
    expect(clearLine(shelf, { x: 20, y: 20 }, { x: 23, y: 28 })).toBe(false);
    // Along a line of half a unit, rock lies on its second half alone.
    const edge = rock((x) => x - 20.3);
    expect(clearLine(edge, { x: 20, y: 20 }, { x: 20.5, y: 20 })).toBe(false);
  });
});

describe('the length of a wrapped rope', () => {
  const bent = hanging(
    [
      { x: 10, y: 40 },
      { x: 13, y: 36 },
      { x: 13, y: 34 },
    ],
    12,
  );

  it('counts the pinned segments, and leaves the rest to swing on', () => {
    expect(pinnedLength(bent)).toBe(7);
    expect(freeLength(bent)).toBe(5);
    expect(freeLength({ ...bent, length: 7.5 })).toBe(ROPE_MIN);
    expect(pinnedLength(hanging([{ x: 10, y: 40 }], 12))).toBe(0);
  });
});

describe('a hook in flight', () => {
  /** Fly the hook for up to `steps` frames and tell how it ended. */
  const fly = (t: Terrain, rope: Rope, from: Body, steps = 120) => {
    for (let k = 1; k <= steps; k++) {
      const result = stepRope(t, rope, from, 1 / 60, 0, 0);
      if (result !== 'flying') return { result, frames: k };
    }
    return { result: 'flying', frames: steps };
  };

  it('bites the first rock it meets, paying out the distance flown', () => {
    const rope = flying(20, 31, 0, 1);
    const b = body(20, 30);
    // Nine units at forty a second.
    expect(fly(rock(CEILING), rope, b)).toEqual({ result: 'attached', frames: 14 });
    expect(rope.state).toBe('attached');
    expect(rope.hook.x).toBe(20);
    expect(rope.hook.y).toBeGreaterThan(40);
    expect(rope.hook.y).toBeLessThan(40.13);
    expect(rope.pivots).toEqual([rope.hook]);
    expect(rope.length).toBeCloseTo(rope.hook.y - 30, 10);
  });

  it('moves two thirds of a unit per frame until then', () => {
    const rope = flying(20, 20, 0.6, 0.8);
    expect(stepRope(rock(EMPTY), rope, body(20, 20), 1 / 60, 0, 0)).toBe('flying');
    expect(rope.hook.x).toBeCloseTo(20.4, 10);
    expect(rope.hook.y).toBeCloseTo(20 + 0.8 * (2 / 3), 10);
    expect(rope.age).toBeCloseTo(1 / 60, 10);
  });

  it('gives up beyond its longest reach', () => {
    // From just behind the buddy it takes 24.3 units, thirty-seven frames, to get there.
    const rope = flying(19.7, 20, 1, 0);
    expect(fly(rock(EMPTY), rope, body(20, 20))).toEqual({ result: 'missed', frames: 37 });
    expect(rope.hook.x).toBeGreaterThan(20 + ROPE_MAX);
    expect(rope.hook.x).toBeLessThan(20 + ROPE_MAX + 0.15);
  });

  it.each<[string, Point, Point]>([
    ['the left edge', { x: 2.3, y: 20 }, { x: -1, y: 0 }],
    ['the right edge', { x: 61.7, y: 20 }, { x: 1, y: 0 }],
    ['the top', { x: 20, y: 45.7 }, { x: 0, y: 1 }],
    ['the sea', { x: 20, y: 5.3 }, { x: 0, y: -1 }],
  ])('gives up in its fourth frame, 2.3 units on, past %s', (_edge, from, way) => {
    const rope = flying(from.x, from.y, way.x, way.y);
    expect(fly(rock(EMPTY), rope, body(from.x, from.y))).toEqual({ result: 'missed', frames: 4 });
  });

  it('gives up when it has been in the air for too long', () => {
    // Nearly a second is far more than it needs, so a hook that slow has to follow its buddy.
    const rope = { ...flying(20, 20, 0, 0), age: HOOK_MAX_TIME - 1.5 / 60 };
    expect(HOOK_MAX_TIME).toBeCloseTo(0.96, 10);
    expect(fly(rock(EMPTY), rope, body(20, 20))).toEqual({ result: 'missed', frames: 2 });
  });
});

describe('hanging from a rope', () => {
  const step = (t: Terrain, rope: Rope, b: Body, reel = 0, swing = 0, frames = 1) => {
    let result = '';
    for (let k = 0; k < frames; k++) result = stepRope(t, rope, b, 1 / 60, reel, swing);
    return result;
  };
  const anchor = { x: 30, y: 40.2 };

  it('falls freely on a slack rope, under the pull of the arena', () => {
    const t = rock(CEILING);
    t.gravityScale = 2;
    const b = body(30, 30, 3, 0);
    expect(step(t, hanging([anchor], 20), b)).toBe('attached');
    // Four substeps of gravity, each followed by a quarter of a per cent of drag or less.
    const h = 1 / 240;
    const drag = Math.exp(-0.25 * h);
    expect(b.vx).toBeCloseTo(3 * drag ** 4, 10);
    expect(b.vy).toBeCloseTo(-50 * h * (drag + drag ** 2 + drag ** 3 + drag ** 4), 10);
    expect(b).toMatchObject({ grounded: false, restTime: 0 });
  });

  it('takes the falling speed away once the rope is taut, and none of the sideways speed', () => {
    const b = body(30, 30.2, 4, -9);
    step(rock(CEILING), hanging([anchor], 10), b);
    expect(Math.hypot(b.x - anchor.x, b.y - anchor.y)).toBeCloseTo(10, 6);
    expect(Math.abs(b.vy)).toBeLessThan(0.1);
    expect(b.vx).toBeCloseTo(4, 1);
  });

  it('reels in and pays out six units a second, with the buddy moving along', () => {
    for (const reel of [-1, 1]) {
      const rope = hanging([anchor], 10);
      const b = body(30, 30.2, 0, 0);
      step(rock(CEILING), rope, b, reel, 0, 30);
      expect(rope.length).toBeCloseTo(10 + reel * 3, 8);
      expect(b.y).toBeCloseTo(anchor.y - rope.length, 1);
      expect(b.vy).toBeCloseTo(-reel * 6, 1);
    }
  });

  it('leaves a buddy alone that is already on its way back in', () => {
    const b = body(30, 29.7, 0, 3);
    const t = rock(CEILING);
    t.gravityScale = 0;
    step(t, hanging([anchor], 10), b);
    expect(b.vx).toBeCloseTo(0, 10);
    expect(b.vy).toBeCloseTo(3 * Math.exp(-0.25 / 60), 6);
  });

  describe('close to the corner it swings around', () => {
    /** One weightless frame around a corner in mid-air, on a long and slack rope. */
    const around = (at: Point, vx: number, vy: number) => {
      const t = rock(CEILING);
      t.gravityScale = 0;
      const b = { ...body(at.x, at.y, vx, vy), radius: 0.1 };
      expect(step(t, hanging([anchor, { x: 30, y: 30 }], 30), b)).toBe('attached');
      return b;
    };

    it('is held off at the shortest rope, losing only the speed towards the corner', () => {
      // One unit off, in the direction (0.6, -0.8), with 2.8 of its speed inwards.
      const b = around({ x: 30.6, y: 29.2 }, -2, 2);
      expect(b.x).toBeCloseTo(30 + 0.6 * ROPE_MIN, 1);
      expect(b.y).toBeCloseTo(30 - 0.8 * ROPE_MIN, 1);
      expect(b.vx).toBeCloseTo(-2 + 2.8 * 0.6, 1);
      expect(b.vy).toBeCloseTo(2 - 2.8 * 0.8, 1);
    });

    it('keeps all of its speed away from the corner', () => {
      const b = around({ x: 30.6, y: 29.2 }, 2, -2);
      expect(b.vx).toBeCloseTo(2, 1);
      expect(b.vy).toBeCloseTo(-2, 1);
    });

    it('is put right below the corner when it is exactly on it', () => {
      expect(around({ x: 30, y: 30 }, 0, 0)).toMatchObject({ x: 30, y: 30 - ROPE_MIN, vx: 0, vy: 0 });
    });
  });
});

describe('bending a rope around rock', () => {
  /** A block between the given sides under a ceiling at 40. */
  const block = (left: number, right: number, bottom: number, top: number) => {
    const t = rock((x, y) => Math.max(y - 40, Math.min(x - left, right - x, y - bottom, top - y)));
    t.gravityScale = 0;
    return t;
  };
  const anchor = { x: 30, y: 40.05 };
  const still = (t: Terrain, rope: Rope, x = 38, y = 30) => stepRope(t, rope, body(x, y), 1 / 60, 0, 0);

  it('sets a corner just off the face it ran into', () => {
    // The line to (38, 30) meets the left side of this block at a height of 36.3 …
    const beside = hanging([anchor], 20);
    expect(still(block(33, 36, 20, 38), beside)).toBe('attached');
    expect(beside.pivots[1].x).toBeGreaterThan(33 - 0.12 - 0.1);
    expect(beside.pivots[1].x).toBeLessThan(33 - 0.1);
    expect(beside.pivots[1].y).toBeCloseTo(36.3, 0);
    // … and the top of this one at x = 34.
    const above = hanging([anchor], 20);
    expect(still(block(30, 37, 20, 35), above)).toBe('attached');
    expect(above.pivots[1].y).toBeGreaterThan(35 + 0.1);
    expect(above.pivots[1].y).toBeLessThan(35 + 0.12 + 0.12);
    expect(above.pivots[1].x).toBeCloseTo(34, 0);
  });

  it('takes an eighth corner but lets go rather than bend around a ninth', () => {
    // Anchor, a row of corners ending at the same point, and an edge at (34, 35) just in the way.
    const corners = (n: number) => [anchor, ...Array.from({ length: n - 1 }, (_, k) => ({ x: 30, y: 38.4 + (n - 2 - k) * 0.1 }))];
    const edge = block(30, 34, 20, 35);
    const seven = hanging(corners(7), 24);
    expect(still(edge, seven, 39.6)).toBe('attached');
    expect(seven.pivots).toHaveLength(8);
    const eight = hanging(corners(8), 24);
    expect(still(edge, eight, 39.6)).toBe('detached');
    expect(eight.pivots).toHaveLength(8);
  });

  it('gives a corner up once the way past it is clear, and only then', () => {
    const corner = { x: 32.8, y: 38.5 };
    const free = hanging([anchor, corner], 20);
    still(block(45, 46, 20, 38), free);
    expect(free.pivots).toEqual([anchor]);
    // Straight ahead from the corner, but the block still hides the anchor.
    const bent = hanging([anchor, { x: 37, y: 38.5 }], 20);
    still(block(33, 36, 20, 38), bent);
    expect(bent.pivots).toEqual([anchor, { x: 37, y: 38.5 }]);
  });
});
