// SPDX-FileCopyrightText: 2026 Marcel Petrick <mail@marcelpetrick.it>
// SPDX-License-Identifier: GPL-3.0-or-later

import { Color3 } from '@babylonjs/core/Maths/math.color';
import { describe, expect, it } from 'vitest';
import { QUALITY_OPTIONS } from '../../src/render/quality';
import { THEME_IDS, THEMES } from '../../src/render/themes';

/** A scenery with its colours written the way a paint chart has them. */
const chart = (id: string) =>
  Object.fromEntries(
    Object.entries(THEMES[id]).map(([key, value]: [string, unknown]) => [
      key,
      value instanceof Color3 ? value.toHexString().toLowerCase() : key === 'hills' ? (value as Color3[]).map((c) => c.toHexString().toLowerCase()) : value,
    ]),
  );

describe('the palette of each scenery', () => {
  it.each([
    {
      id: 'meadow',
      skyTop: '#1c6ad8',
      skyHorizon: '#a6daf6',
      fog: '#b6dcf0',
      fogDensity: 0.0022,
      sunDirection: [-0.45, -0.8, 0.55],
      sunColor: '#fff1d6',
      sunIntensity: 1.5,
      ambientSky: '#dcefff',
      ambientGround: '#9a8a72',
      ambientIntensity: 0.6,
      grass: '#74c94c',
      grassDark: '#3f8f34',
      dirt: '#8a5a3b',
      rock: '#a8835f',
      rockDark: '#66503e',
      waterShallow: '#46c0d8',
      waterDeep: '#155a8a',
      hills: ['#6fa77c', '#8fbcae', '#b3d3d9'],
      foliage: '#4c9a3a',
      trunk: '#6b4a2e',
      clouds: '#ffffff',
      stars: false,
      exposure: 1.05,
    },
    {
      id: 'sunset',
      skyTop: '#3a3c7e',
      skyHorizon: '#ffae68',
      fog: '#f2a27c',
      fogDensity: 0.0032,
      sunDirection: [0.55, -0.32, 0.77],
      sunColor: '#ffc088',
      sunIntensity: 1.7,
      ambientSky: '#ffcfa6',
      ambientGround: '#7a5a66',
      ambientIntensity: 0.55,
      grass: '#9cc43f',
      grassDark: '#5f8a2c',
      dirt: '#9a5f3a',
      rock: '#b9846a',
      rockDark: '#6a4448',
      waterShallow: '#6a9cc0',
      waterDeep: '#283d6c',
      hills: ['#7c4f68', '#a8697a', '#d38f86'],
      foliage: '#5f8a3a',
      trunk: '#5a3a2a',
      clouds: '#ffd6b8',
      stars: false,
      exposure: 1.05,
    },
    {
      id: 'night',
      skyTop: '#050a22',
      skyHorizon: '#2a4478',
      fog: '#1d2d52',
      fogDensity: 0.004,
      sunDirection: [-0.3, -0.75, 0.6],
      sunColor: '#c4d4ff',
      sunIntensity: 1.6,
      ambientSky: '#8090d0',
      ambientGround: '#5a5078',
      ambientIntensity: 0.85,
      grass: '#62c47e',
      grassDark: '#3a8a58',
      dirt: '#8a6460',
      rock: '#9a94b4',
      rockDark: '#5c5678',
      waterShallow: '#2f78a6',
      waterDeep: '#08203f',
      hills: ['#1f2d4c', '#2b3d60', '#3b5076'],
      foliage: '#2e6a4a',
      trunk: '#3a2a2a',
      clouds: '#8090c0',
      stars: true,
      exposure: 1.25,
    },
    {
      id: 'candy',
      skyTop: '#ff8fc8',
      skyHorizon: '#ffe3f1',
      fog: '#ffd6ea',
      fogDensity: 0.0026,
      sunDirection: [-0.4, -0.8, 0.5],
      sunColor: '#fff4fa',
      sunIntensity: 1.45,
      ambientSky: '#ffe8f5',
      ambientGround: '#a86a8a',
      ambientIntensity: 0.7,
      grass: '#ff9fd0',
      grassDark: '#f06aae',
      dirt: '#6b3a26',
      rock: '#8a4f33',
      rockDark: '#4e2a1c',
      waterShallow: '#ffb3d4',
      waterDeep: '#d9588f',
      hills: ['#c9a0ff', '#9fe3d0', '#ffd59a'],
      foliage: '#ff5fa2',
      trunk: '#fffaf2',
      clouds: '#ffffff',
      stars: false,
      exposure: 1.02,
      style: 'candy',
      accent: '#fff6a8',
    },
    {
      id: 'frost',
      skyTop: '#5e8fd6',
      skyHorizon: '#e6f2fb',
      fog: '#dbe9f5',
      fogDensity: 0.003,
      sunDirection: [0.45, -0.6, 0.65],
      sunColor: '#f4f8ff',
      sunIntensity: 1.4,
      ambientSky: '#e8f2ff',
      ambientGround: '#7f8fa8',
      ambientIntensity: 0.75,
      grass: '#f4f9ff',
      grassDark: '#c9dcef',
      dirt: '#7d8ea6',
      rock: '#8fa3bd',
      rockDark: '#4f5f78',
      waterShallow: '#9fd8ef',
      waterDeep: '#1f5b86',
      hills: ['#b7c9dd', '#cfdceb', '#e4edf6'],
      foliage: '#2f5e4c',
      trunk: '#4f3a2e',
      clouds: '#f7fbff',
      stars: false,
      exposure: 0.98,
      style: 'snow',
      accent: '#ffffff',
    },
  ])('$id', (expected) => {
    expect(chart(expected.id)).toEqual(expected);
  });

  it('covers every scenery on offer, each lit from above', () => {
    expect(Object.keys(THEMES)).toEqual([...THEME_IDS]);
    for (const id of THEME_IDS) expect(THEMES[id].sunDirection[1], id).toBeLessThan(0);
  });
});

it('graphics quality is offered as full first, then low', () => {
  expect(QUALITY_OPTIONS).toEqual([
    { key: 'opt.full', value: 'high' },
    { key: 'opt.lowGpu', value: 'low' },
  ]);
});
