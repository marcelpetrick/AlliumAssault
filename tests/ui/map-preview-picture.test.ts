// @vitest-environment happy-dom
// SPDX-FileCopyrightText: 2026 Marcel Petrick <mail@marcelpetrick.it>
// SPDX-License-Identifier: GPL-3.0-or-later

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { WATER_LEVEL, WORLD_HEIGHT } from '../../src/core/constants';
import * as painted from '../../src/core/paintedTerrain';
import { THEMES } from '../../src/render/themes';
import { drawMapPreview } from '../../src/ui/mapPreview';
import { contextOf, installCanvas2d, type Gradient } from '../support/canvas2d';

vi.mock('../../src/core/paintedTerrain', { spy: true });

const W = 192;
const H = 120;
const MEADOW = THEMES.meadow;
/** Land in the lower half only, so every column is one run down to the bottom edge. */
const LOWER_HALF = Array.from(painted.EMPTY_PAINT, (_, k) => (Math.floor(k / painted.PAINT_WIDTH) >= painted.PAINT_HEIGHT / 2 ? '1' : '0')).join('');

function draw(walled: boolean) {
  const canvas = Object.assign(document.createElement('canvas'), { width: W, height: H });
  drawMapPreview(canvas, 'any', 'meadow', walled, LOWER_HALF);
  return contextOf(canvas).rects;
}

beforeEach(installCanvas2d);
afterEach(() => {
  vi.restoreAllMocks();
});

describe('the preview picture', () => {
  it('starts with a sky that fades from its top colour to the horizon', () => {
    const [sky] = draw(false);
    expect(sky).toMatchObject({ x: 0, y: 0, w: W, h: H });
    expect((sky.fill as Gradient).stops).toEqual([
      [0, MEADOW.skyTop.toHexString()],
      [1, MEADOW.skyHorizon.toHexString()],
    ]);
  });

  it('draws one rock run a column down to the edge, each with a lid of grass', () => {
    const rects = draw(false);
    const rock = rects.filter((r) => r.fill === MEADOW.rock.toHexString());
    const grass = rects.filter((r) => r.fill === MEADOW.grass.toHexString());
    expect(rock.length).toBeGreaterThan(W - 5);
    for (const run of rock) expect(run.y + run.h).toBe(H);
    // A sixtieth of the height.
    expect(grass.map((g) => [g.x, g.y, g.h])).toEqual(rock.map((r) => [r.x, r.y, 2]));
    expect(rects.every((r) => r.x < W)).toBe(true);
  });

  it('floods from the waterline to the bottom edge', () => {
    const sea = draw(false).at(-1)!;
    expect(sea.fill).toBe(MEADOW.waterShallow.toHexString());
    expect(sea.h).toBeCloseTo((WATER_LEVEL / WORLD_HEIGHT) * H, 6);
    expect(sea.y + sea.h).toBeCloseTo(H, 6);
  });

  it('bands both walls every twelve pixels', () => {
    const bands = draw(true).filter((r) => r.fill === '#c9d1d8');
    const expected = [0, 12, 24, 36, 48, 60, 72, 84, 96, 108].flatMap((y) => [
      [0, y, 3, 2],
      [W - 3, y, 3, 2],
    ]);
    expect(bands.map((r) => [r.x, r.y, r.w, r.h])).toEqual(expected);
  });

  it('builds a painting once however often it is redrawn', () => {
    draw(false);
    vi.mocked(painted.paintedTerrain).mockClear();
    draw(true);
    draw(false);
    expect(painted.paintedTerrain).not.toHaveBeenCalled();
  });
});
