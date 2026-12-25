// SPDX-FileCopyrightText: 2026 Marcel Petrick <mail@marcelpetrick.it>
// SPDX-License-Identifier: GPL-3.0-or-later

import { describe, expect, it } from 'vitest';
import { PAINT_HEIGHT, PAINT_WIDTH, paintedTerrain, validPaint } from '../src/core/paintedTerrain';
import type { Terrain } from '../src/core/terrain';

/** A mask with only the given pixels painted; row 0 is the top of the world. */
function painted(...pixels: [column: number, row: number][]): Terrain {
  const cells = Array.from({ length: PAINT_WIDTH * PAINT_HEIGHT }, () => '0');
  for (const [column, row] of pixels) cells[row * PAINT_WIDTH + column] = '1';
  return paintedTerrain(cells.join(''));
}

describe('a painted pixel', () => {
  it('is a blob that fades evenly to all sides, two world units per pixel', () => {
    const t = painted([10, 5]);
    // Its centre is at (21, 53): 1 there, -1 at the centres of its neighbours, 0 half way.
    const around: [dx: number, dy: number, value: number][] = [
      [0, 0, 1],
      [0.5, 0, 0.5],
      [-0.5, 0, 0.5],
      [0, 0.5, 0.5],
      [0, -0.5, 0.5],
      [1, 0, 0],
      [-1, 0, 0],
      [0, 1, 0],
      [0, -1, 0],
      [0.5, 0.5, 0.125],
      [-0.5, 0.5, 0.125],
      [0.5, -0.5, 0.125],
      [-0.5, -0.5, 0.125],
      [2, 0, -1],
      [-2, 0, -1],
      [0, 2, -1],
      [0, -2, -1],
    ];
    for (const [dx, dy, value] of around) expect([dx, dy, t.sample(21 + dx, 53 + dy)]).toEqual([dx, dy, value]);
  });

  it('counts in the outermost column and row as well', () => {
    const t = painted([0, 0], [63, 31]);
    expect(t.sample(1, 63)).toBe(1);
    expect(t.sample(127, 1)).toBe(1);
  });

  it('does not leak round the edge into the neighbouring row', () => {
    // The last pixel of the top row, seen from the left edge one row further down.
    expect(painted([63, 0]).sample(0, 61)).toBe(-1);
    // The first pixel of the second row, seen from the right edge of the top row.
    expect(painted([0, 1]).sample(127.75, 63)).toBe(-1);
  });
});

describe('a saved painting', () => {
  it('may hold nothing but zeros and ones, from the first character to the last', () => {
    const rest = '1'.repeat(PAINT_WIDTH * PAINT_HEIGHT - 1);
    expect(validPaint(`1${rest}`)).toBe(true);
    expect(validPaint(`x${rest}`)).toBe(false);
    expect(validPaint(`${rest}x`)).toBe(false);
  });
});
