// @vitest-environment happy-dom
// SPDX-FileCopyrightText: 2026 Marcel Petrick <mail@marcelpetrick.it>
// SPDX-License-Identifier: GPL-3.0-or-later

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { WATER_LEVEL, WORLD_HEIGHT, WORLD_WIDTH } from '../../src/core/constants';
import { EMPTY_PAINT, PAINT_HEIGHT, PAINT_WIDTH } from '../../src/core/paintedTerrain';
import * as terrain from '../../src/core/terrain';
import { THEMES } from '../../src/render/themes';
import { drawMapPreview } from '../../src/ui/mapPreview';
import { contextOf, installCanvas2d } from '../support/canvas2d';

vi.mock('../../src/core/terrain', { spy: true });

vi.setConfig({ testTimeout: 60_000 });

const W = 64;
const H = 32;
const canvas = (width = W, height = H) => Object.assign(document.createElement('canvas'), { width, height });
const colours = (theme: string) => ({
  rock: THEMES[theme].rock.toHexString(),
  grass: THEMES[theme].grass.toHexString(),
  water: THEMES[theme].waterShallow.toHexString(),
});

beforeEach(installCanvas2d);
afterEach(() => {
  vi.restoreAllMocks();
});

describe('the map preview', () => {
  it('draws rock exactly where the match will have it', () => {
    const el = canvas();
    drawMapPreview(el, 'preview-a', 'meadow');
    const ground = terrain.generateTerrain({ seed: 'preview-a', width: WORLD_WIDTH, height: WORLD_HEIGHT, waterLevel: WATER_LEVEL });
    const { rock, grass } = colours('meadow');
    const drawn = contextOf(el).rects.filter((r) => r.fill === rock || r.fill === grass);
    const wrong: string[] = [];
    let solid = 0;
    for (let px = 0; px < W; px++) {
      for (let py = 0; py < H; py++) {
        const covered = drawn.some((r) => px === r.x && py >= r.y && py < r.y + r.h);
        const expected = ground.isSolid((px / W) * WORLD_WIDTH, WORLD_HEIGHT - (py / H) * WORLD_HEIGHT);
        if (covered !== expected) wrong.push(`${String(px)},${String(py)}`);
        if (expected) solid++;
      }
    }
    expect(wrong).toEqual([]);
    expect(solid).toBeGreaterThan(100);
  });

  it('lays a see-through sea over the bottom, up to the waterline', () => {
    const el = canvas();
    drawMapPreview(el, 'preview-a', 'meadow');
    const sea = contextOf(el).rects.find((r) => r.fill === colours('meadow').water);
    expect(sea).toMatchObject({ alpha: 0.75, x: 0, w: W });
    expect(sea!.y).toBeCloseTo(H * (1 - WATER_LEVEL / WORLD_HEIGHT), 5);
    expect(contextOf(el).globalAlpha).toBe(1);
  });

  it('uses the scenery, and meadow for one it does not know', () => {
    const candy = canvas();
    drawMapPreview(candy, 'preview-a', 'candy');
    expect(contextOf(candy).rects.some((r) => r.fill === colours('candy').rock)).toBe(true);
    const unknown = canvas();
    drawMapPreview(unknown, 'preview-a', 'no-such-place');
    expect(contextOf(unknown).rects.some((r) => r.fill === colours('meadow').rock)).toBe(true);
  });

  it('stands a wall at both edges of a walled arena only', () => {
    const open = canvas();
    drawMapPreview(open, 'preview-a', 'meadow');
    expect(contextOf(open).rects.some((r) => r.fill === '#788898')).toBe(false);
    const walled = canvas();
    drawMapPreview(walled, 'preview-a', 'meadow', true);
    const walls = contextOf(walled).rects.filter((r) => r.fill === '#788898');
    expect(walls.map((r) => [r.x, r.w, r.h])).toEqual([
      [0, 3, H],
      [W - 3, 3, H],
    ]);
  });

  it('shows the painted island instead of the seed', () => {
    const lowerHalf = Array.from(EMPTY_PAINT, (_, k) => (Math.floor(k / PAINT_WIDTH) >= PAINT_HEIGHT / 2 ? '1' : '0')).join('');
    const el = canvas();
    drawMapPreview(el, 'preview-a', 'meadow', false, lowerHalf);
    const inner = contextOf(el).rects.filter((r) => r.fill === colours('meadow').rock && r.x > 1 && r.x < W - 1);
    // Every column is one run that starts half way down.
    expect(inner).toHaveLength(W - 3);
    expect(inner.every((r) => Math.abs(r.y - H / 2) <= 1)).toBe(true);
    const again = canvas();
    drawMapPreview(again, 'other-seed', 'meadow', false, lowerHalf);
    expect(contextOf(again).rects.map((r) => ({ ...r, fill: '' }))).toEqual(contextOf(el).rects.map((r) => ({ ...r, fill: '' })));
  });

  it('remembers recent seeds and forgets the oldest one first', () => {
    const generated = vi.mocked(terrain.generateTerrain);
    const count = (seed: string) => generated.mock.calls.filter(([options]) => options.seed === seed).length;
    const small = canvas(4, 4);
    drawMapPreview(small, 'first', 'meadow');
    drawMapPreview(small, 'first', 'meadow');
    expect(count('first')).toBe(1);
    for (let k = 0; k < 24; k++) drawMapPreview(small, `filler-${String(k)}`, 'meadow');
    drawMapPreview(small, 'first', 'meadow');
    expect(count('first')).toBe(2);
    drawMapPreview(small, 'filler-23', 'meadow');
    expect(count('filler-23')).toBe(1);
  });

  it('does nothing when the browser gives it no canvas to draw on', () => {
    const el = canvas();
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
    expect(() => {
      drawMapPreview(el, 'preview-a', 'meadow');
    }).not.toThrow();
    expect(contextOf(el).rects).toEqual([]);
  });
});
