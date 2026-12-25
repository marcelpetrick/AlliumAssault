// SPDX-FileCopyrightText: 2026 Marcel Petrick <mail@marcelpetrick.it>
// SPDX-License-Identifier: GPL-3.0-or-later

import { describe, expect, it } from 'vitest';
import { dryScatter, gridSurface } from '../../src/render/geometry';

describe('the drawn hill surface', () => {
  const xs = [0, 10, 20, 30];
  const ts = [0, 1, 2, 3];
  // Every cell has a slope of its own, so an answer taken from a neighbouring cell is wrong.
  const heights = [
    [0, 4, 20, 100],
    [8, 40, 52, 60],
    [80, 120, 200, 360],
    [90, 150, 280, 600],
  ];
  const at = (x: number, t: number) => heights[ts.indexOf(t)][xs.indexOf(x)];
  const surface = (x: number, t: number) => gridSurface(xs, ts, at, x, t);

  it('is read from the cell the point lies in', () => {
    // Lower triangles, a quarter along both edges.
    expect(surface(2.5, 0.25)).toBeCloseTo(0 + 1 + 2, 10);
    expect(surface(12.5, 0.25)).toBeCloseTo(4 + 4 + 9, 10);
    expect(surface(22.5, 0.25)).toBeCloseTo(20 + 20 + 8, 10);
    expect(surface(2.5, 1.25)).toBeCloseTo(8 + 8 + 18, 10);
    expect(surface(2.5, 2.25)).toBeCloseTo(80 + 10 + 2.5, 10);
    // Upper triangles, three quarters along both.
    expect(surface(17.5, 1.75)).toBeCloseTo(200 - 20 - 37, 10);
    expect(surface(27.5, 2.75)).toBeCloseTo(600 - 80 - 60, 10);
  });

  it('carries the slope of the last cell on past the edge of the grid', () => {
    // One cell further out, on the plane of the outermost upper triangle.
    expect(surface(40, 0)).toBeCloseTo(60 + 8 + 40, 10);
    expect(surface(0, 4)).toBeCloseTo(150 - 60 + 30, 10);
  });
});

it('ground exactly at the margin above the water does not count as dry', () => {
  expect(dryScatter(() => 5, 4, 1, [0.5])).toBeNull();
  expect(dryScatter((t) => t, 4, 1, [5, 5.01])).toBe(5.01);
});
