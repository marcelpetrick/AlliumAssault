// @vitest-environment happy-dom
// SPDX-FileCopyrightText: 2026 Marcel Petrick <mail@marcelpetrick.it>
// SPDX-License-Identifier: GPL-3.0-or-later

import type { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { Scene } from '@babylonjs/core/scene';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Terrain } from '../../src/core/terrain';
import { Decorations } from '../../src/render/decorations';
import { THEMES, type Theme } from '../../src/render/themes';
import { HeadlessEngine } from '../support/headlessEngine';
import { rgb, watchWelding } from '../support/looks';
import { meshesOf } from '../support/scene';

/** The dice the scatter is rolled with, laid out by each test; 0.5 once they run out. */
const dice = vi.hoisted(() => ({ rolls: [] as number[] }));
vi.mock('../../src/core/rng', () => ({ mulberry32: () => () => dice.rolls.shift() ?? 0.5 }));

let engine: HeadlessEngine;
let scene: Scene;

/** Level ground up to `top`. The part of a terrain the props look at, and nothing else. */
class Ground {
  height = 12;
  steepness = 1;
  constructor(
    public top = 6,
    public width = 8,
    public waterLevel = 0,
  ) {}
  sample(_x: number, y: number): number {
    return this.top - y;
  }
  /** Outside the rock there is no surface to stand on. */
  normal(_x: number, y: number): { x: number; y: number } {
    return { x: 0, y: y < this.top ? this.steepness : 0 };
  }
}
const scatter = (ground: Ground, theme: Theme = THEMES.meadow) => new Decorations(scene, ground as unknown as Terrain, theme, 1);

/** Kind, place, size and turn of every prop on show. */
const props = () =>
  meshesOf(scene).flatMap((mesh, kind) =>
    mesh.thinInstanceGetWorldMatrices().flatMap((matrix) => {
      const [scale, turn, at] = [new Vector3(), new Quaternion(), new Vector3()];
      matrix.decompose(scale, turn, at);
      return scale.x < 1e-6 ? [] : [{ kind, at: at.asArray(), size: scale.x, turn: turn.toEulerAngles().y }];
    }),
  );
const about = (value: number) => expect.closeTo(value, 5) as number;
const near = (...values: number[]) => values.map(about);

beforeAll(() => {
  engine = new HeadlessEngine();
});
afterAll(() => {
  engine.dispose();
});
beforeEach(() => {
  dice.rolls = [];
  scene = new Scene(engine);
});
afterEach(() => {
  scene.dispose();
  vi.restoreAllMocks();
});

describe('where props stand', () => {
  it('every 0.55 to 1.25 units, two units clear of both edges', () => {
    scatter(new Ground());
    expect(props().map((p) => p.at[0])).toEqual(near(2, 2.9, 3.8, 4.7, 5.6));
  });

  it('not even one that would stand exactly on the margin', () => {
    scatter(new Ground(6, 4));
    expect(props()).toEqual([]);
  });

  it('sunk a little into the surface they were found on', () => {
    scatter(new Ground(6, 4.5));
    expect(props().map((p) => p.at[1])).toEqual(near(5.88));
  });

  it('only on ground that is more than 0.6 above the sea', () => {
    scatter(new Ground(6, 4.5, 5.4));
    expect(props()).toEqual([]);
    scatter(new Ground(6, 4.5, 5.3));
    expect(props()).toHaveLength(1);
  });

  it('on slopes up to the limit, and no steeper', () => {
    const slope = new Ground(6, 4.5);
    slope.steepness = 0.69;
    scatter(slope);
    expect(props()).toEqual([]);
    slope.steepness = 0.7;
    scatter(slope);
    expect(props()).toHaveLength(1);
  });

  it('grass in front of the path of play or behind it, everything else behind', () => {
    dice.rolls = [
      ...[0.3, 0.2, 0.25, 0.5, 0.25, 0], // grass, in front, at -2.9 + 0.3
      ...[0.5, 0.35, 0.25, 0.25, 0.1, 0], // still grass, but behind: 0.9 + 0.525
      ...[0.55, 0.2, 0.75, 0.1, 0], // first flower; it does not ask which side
      ...[0.65, 0.1, 0.5, 0.1, 0], // second flower
      ...[0.75, 0.1, 0.5, 0.1, 0], // pebble
      ...[0.85, 0.1, 0.5, 0.1, 0], // mushroom
      ...[0.95, 0.1, 0.5, 0.1, 0], // garlic
    ];
    scatter(new Ground(6, 2 + 7 * 0.55 + 1.9));
    const place = (n: number) => 2 + n * 0.55;
    expect(props()).toEqual([
      { kind: 0, at: near(place(0), 5.88, -2.6), size: about(1), turn: about(1.57) },
      { kind: 0, at: near(place(1), 5.88, 1.425), size: about(0.85), turn: about(0.628) },
      { kind: 1, at: near(place(2), 5.88, 1.32), size: about(1.15), turn: about(0.628) },
      ...[3, 4, 5, 6].map((n) => ({
        kind: n - 1,
        at: near(place(n), 5.88, 1.11),
        size: about(1),
        turn: about(0.628),
      })),
    ]);
  });
});

describe('props near a blast', () => {
  const xs = () => props().map((p) => Math.round(p.at[0] * 10) / 10);

  it('go within 0.6 of its radius, but not at exactly that distance', () => {
    const decorations = scatter(new Ground());
    decorations.clearAround(3, 6, 0.4);
    expect(xs()).toEqual([2, 4.7, 5.6]);
  });

  it('go when the ground 0.3 below them is no longer solid', () => {
    const ground = new Ground();
    const decorations = scatter(ground);
    ground.top = 5.8;
    decorations.clearAround(50, 50, 1);
    expect(xs()).toHaveLength(5);
    ground.top = 5.7;
    decorations.clearAround(50, 50, 1);
    expect(xs()).toEqual([]);
  });

  it('are taken away once, with one upload for all props of a kind', () => {
    const buffered = vi.spyOn(Mesh.prototype, 'thinInstanceSetBuffer');
    const decorations = scatter(new Ground());
    // The buffers are written to again, so they must not be static.
    expect(buffered.mock.calls.map(([kind, , stride, fixed]) => [kind, stride, fixed])).toEqual(Array(6).fill(['matrix', 16, false]));
    const taken = vi.spyOn(Mesh.prototype, 'thinInstanceSetMatrixAt');
    const uploaded = vi.spyOn(Mesh.prototype, 'thinInstanceBufferUpdated');
    decorations.clearAround(3.8, 6, 0.4);
    expect(taken).toHaveBeenCalledTimes(3);
    expect(uploaded.mock.calls).toEqual([['matrix']]);
    decorations.clearAround(3.8, 6, 0.4);
    expect(taken).toHaveBeenCalledTimes(3);
    expect(uploaded).toHaveBeenCalledTimes(1);
  });
});

describe('what props are made of', () => {
  const sprout = (leaf: string) => [
    'bulb | 0.28 0.28 0.28 | 0 0.1 0 | 0 0 0 | scaled 1 0.8 1 | 0.97 0.94 0.88 1',
    'leafA | 0.06 0.6 0.06 | -0.05 0.45 0 | 0 0 0.25',
    `leafB | 0.06 0.6 0.06 | 0.05 0.45 0 | 0 0 -0.3 | ${leaf}`,
  ];
  /** The first leaf of the sprout is a copy that shares its paint with the second; only that one counts. */
  const welded = (theme: Theme) => {
    const lists = watchWelding();
    scatter(new Ground(6, 4), theme);
    return lists.map((parts) => parts.map((p) => (p.startsWith('leafA') ? p.split(' | ').slice(0, 4).join(' | ') : p)));
  };

  it('grass is three blades, each taller than the last, fanned out', () => {
    expect(welded(THEMES.meadow)[0]).toEqual([
      'blade | 0.068 0.45 0.078 | -0.12 0.22 -0.05 | 0 0 0.264 | 0.455 0.788 0.298 1',
      'blade | 0.068 0.53 0.078 | 0 0.22 0 | 0 0 0 | 0.247 0.561 0.204 1',
      'blade | 0.068 0.61 0.078 | 0.12 0.22 0.05 | 0 0 -0.264 | 0.5 0.867 0.328 1',
    ]);
  });

  it('green land has two kinds of flowers, pebbles and red toadstools as well', () => {
    const flower = (petals: string) => [
      'stem | 0.035 0.45 0.035 | 0 0.22 0 | 0 0 0 | 0.3 0.6 0.25 1',
      `petals | 0.204 0.204 0.204 | 0 0.47 0 | 0 0 0 | scaled 1 1 0.4 | ${petals} 1`,
      'centre | 0.085 0.085 0.085 | 0 0.47 -0.05 | 0 0 0 | 1 0.95 0.6 1',
    ];
    expect(welded(THEMES.meadow).slice(1)).toEqual([
      flower('1 0.85 0.3'),
      flower('0.95 0.45 0.7'),
      // Half way from the rock of the scenery to a middle grey, next to a smaller dark one.
      [
        'pebble | 0.374 0.374 0.374 | 0 0.06 0 | 0 0 0 | scaled 1.3 0.6 1 | 0.629 0.557 0.486 1',
        'pebble2 | 0.204 0.204 0.204 | 0.3 0.03 0.1 | 0 0 0 | 0.4 0.314 0.243 1',
      ],
      [
        'mstem | 0.12 0.28 0.104 | 0 0.14 0 | 0 0 0 | 0.95 0.9 0.8 1',
        'cap | 0.34 0.17 0.34 | 0 0.26 0 | 0 0 0 | 0.85 0.2 0.18 1',
        'spot | 0.077 0.077 0.077 | 0.05 0.38 -0.1 | 0 0 0 | 1 1 1 1',
      ],
      sprout('0.455 0.788 0.298 1'),
    ]);
  });

  it('candy land grows sprinkles, gumdrops and candy canes', () => {
    const gumdrop = (body: string, top: string) => [
      `gumdrop | 0.34 0.3 0.34 | 0 0.15 0 | 0 0 0 | ${body} 1`,
      `gumdropTop | 0.17 0.17 0.17 | 0 0.3 0 | 0 0 0 | ${top} 1`,
    ];
    const cane = (height: number, stripe: string) => `caneSeg | 0.09 0.14 0.09 | 0 ${height} 0 | 0 0 0 | ${stripe} 1`;
    const [red, cream] = ['0.9 0.15 0.2', '1 0.965 0.659'];
    const [sprinkles, ...others] = welded(THEMES.candy);
    // Lying flat on an oval, 1.3 rad from one to the next.
    expect(sprinkles).toEqual([
      'sprinkle | 0.061 0.2 0.07 | 0.22 0.04 0 | 1.571 0 0 | 1 0.3 0.3 1',
      'sprinkle | 0.061 0.2 0.07 | 0.059 0.04 0.173 | 1.571 0 0.9 | 0.3 0.7 1 1',
      'sprinkle | 0.061 0.2 0.07 | -0.189 0.04 0.093 | 1.571 0 1.8 | 1 0.9 0.3 1',
      'sprinkle | 0.061 0.2 0.07 | -0.16 0.04 -0.124 | 1.571 0 2.7 | 0.4 0.9 0.5 1',
      'sprinkle | 0.061 0.2 0.07 | 0.103 0.04 -0.159 | 1.571 0 3.6 | 1 1 1 1',
    ]);
    expect(others).toEqual([
      gumdrop('0.45 0.85 0.4', '0.495 0.935 0.44'),
      gumdrop('1 0.55 0.2', '1.1 0.605 0.22'),
      gumdrop('0.55 0.45 1', '0.605 0.495 1.1'),
      [cane(0.07, red), cane(0.21, cream), cane(0.35, red), cane(0.49, cream), cane(0.63, red), `caneHook | 0.328 0.174 0.09 | 0 0 0 | 0 0 0 | ${red} 1`],
      sprout('1 0.624 0.816 1'),
    ]);
  });

  it('candy canes are striped white where a scenery has no second colour', () => {
    const cane = welded({ ...THEMES.candy, accent: undefined })[4];
    expect(cane[1]).toBe('caneSeg | 0.09 0.14 0.09 | 0 0.21 0 | 0 0 0 | 1 1 1 1');
  });

  it('the hook of a candy cane starts on the stick and bends over to one side', () => {
    const hooks: number[][] = [];
    const weld = Mesh.MergeMeshes.bind(Mesh);
    vi.spyOn(Mesh, 'MergeMeshes').mockImplementation((parts, ...rest) => {
      const hook = parts.find((m) => m.name === 'caneHook');
      if (hook) {
        const { minimum, maximum } = hook.getBoundingInfo().boundingBox;
        hooks.push([minimum.x, maximum.x, minimum.y, maximum.y]);
      }
      return weld(parts, ...rest);
    });
    scatter(new Ground(6, 4), THEMES.candy);
    // A half circle of radius 0.12 from the top of the stick, 0.7 up, in a tube 0.045 thick.
    const [[left, right, bottom, top]] = hooks;
    expect(left).toBeCloseTo(-0.045, 2);
    expect(right).toBeCloseTo(0.285, 2);
    expect(bottom).toBeGreaterThan(0.68);
    expect(top).toBeCloseTo(0.865, 2);
  });

  it('the frozen land has snowballs and leaning ice crystals', () => {
    const [, snowball, ice, , , garlic] = welded(THEMES.frost);
    expect(snowball).toEqual([
      'snowball | 0.4 0.4 0.4 | 0 0.14 0 | 0 0 0 | 0.97 0.99 1 1',
      'snowball2 | 0.187 0.187 0.187 | 0.24 0.08 0.05 | 0 0 0 | 0.9 0.95 1 1',
    ]);
    expect(ice).toEqual([
      'iceShard | 0.12 0.5 0.12 | -0.105 0.22 0 | 0 0 -0.35 | 0.7 0.9 1 1',
      'iceShard | 0.12 0.4 0.12 | 0 0.22 0 | 0 0 0 | 0.8 0.95 1 1',
      'iceShard | 0.12 0.3 0.12 | 0.12 0.22 0 | 0 0 0.4 | 0.6 0.85 1 1',
    ]);
    expect(garlic).toEqual(sprout('0.957 0.976 1 1'));
  });

  it('all share one dull paint seen from both sides, take shadows and let clicks through', () => {
    const decorations = scatter(new Ground());
    const paint = scene.getMaterialByName('decoMat') as StandardMaterial;
    expect(rgb(paint.specularColor)).toEqual([0.05, 0.05, 0.05]);
    expect(paint.backFaceCulling).toBe(false);
    expect(scene.meshes.map((m) => [m.material === paint, m.receiveShadows, m.isPickable])).toEqual(Array(6).fill([true, true, false]));
    decorations.dispose();
    expect(scene.materials.map((m) => m.name)).toEqual([]);
  });
});
