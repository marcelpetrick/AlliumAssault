// @vitest-environment happy-dom
// SPDX-FileCopyrightText: 2026 Marcel Petrick <mail@marcelpetrick.it>
// SPDX-License-Identifier: GPL-3.0-or-later

import { VertexBuffer } from '@babylonjs/core/Buffers/buffer';
import { ShaderMaterial } from '@babylonjs/core/Materials/shaderMaterial';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { Scene } from '@babylonjs/core/scene';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { Environment } from '../../src/render/environment';
import { THEMES, type Theme } from '../../src/render/themes';
import { HeadlessEngine } from '../support/headlessEngine';
import { extents, paint, rgb, watchWelding, xyz } from '../support/looks';

/**
 * The hills and the clouds each roll dice of their own, here loaded: every tree gets the same six
 * numbers, every cloud a quarter of everything. The noise is a plain slope unless a test bends it.
 */
const loaded = vi.hoisted(() => ({
  tree: [0.5, 0.4, 0.6, 0.25, 0.2, 0.7],
  cloud: 0.25,
  noise: (a: number, b: number) => 0.1 * a - 0.01 * b,
}));
vi.mock('../../src/core/rng', () => ({
  mulberry32: (seed: number) => {
    let n = 0;
    return seed === 99 ? () => loaded.tree[n++ % 6] : () => loaded.cloud;
  },
}));
vi.mock('simplex-noise', () => ({ createNoise2D: () => (a: number, b: number) => loaded.noise(a, b) }));

const SLOPE = loaded.noise;
const WATER = 3;
let engine: HeadlessEngine;
let scene: Scene;

const mesh = (name: string) => scene.getMeshByName(name) as Mesh;
const build = (theme: Theme = THEMES.meadow) => new Environment(scene, theme, 128, WATER);
const about = (value: number) => expect.closeTo(value, 4) as number;
const clouds = () => scene.meshes.filter((m) => m.material?.name === 'cloudMat');

beforeAll(() => {
  engine = new HeadlessEngine();
});
afterAll(() => {
  engine.dispose();
});
beforeEach(() => {
  scene = new Scene(engine);
});
afterEach(() => {
  loaded.noise = SLOPE;
  scene.dispose();
  vi.restoreAllMocks();
});

describe('sky and sea', () => {
  /** What the shaders were told, by material and name. */
  const told = () => {
    const record: Record<string, Record<string, unknown>> = { skyMat: {}, waterMat: {} };
    const note = (material: ShaderMaterial, name: string, value: unknown) => {
      record[material.name][name] = value;
      return material;
    };
    vi.spyOn(ShaderMaterial.prototype, 'setColor3').mockImplementation(function (
      this: ShaderMaterial,
      name: string,
      { r, g, b }: { r: number; g: number; b: number },
    ) {
      return note(this, name, new Color3(r, g, b).toHexString().toLowerCase());
    });
    vi.spyOn(ShaderMaterial.prototype, 'setVector3').mockImplementation(function (
      this: ShaderMaterial,
      name: string,
      { x, y, z }: { x: number; y: number; z: number },
    ) {
      return note(this, name, [x, y, z]);
    });
    vi.spyOn(ShaderMaterial.prototype, 'setFloat').mockImplementation(function (this: ShaderMaterial, name, value) {
      return note(this, name, value);
    });
    return record;
  };
  // The sun of the night scenery, -0.3 / -0.75 / 0.6, brought to length one.
  const sun = [about(-0.2981), about(-0.7454), about(0.5963)];

  it('take their colours and their sun from the scenery', () => {
    const record = told();
    const environment = build(THEMES.night);
    environment.update(12.5, new Vector3(1, 2, -3), 0, 4);
    expect(record.skyMat).toEqual({ top: '#050a22', horizon: '#2a4478', sunDir: sun, sunColor: '#c4d4ff', stars: 1 });
    expect(record.waterMat).toEqual({
      shallow: '#2f78a6',
      deep: '#08203f',
      sunDir: sun,
      sunColor: '#c4d4ff',
      fogColor: '#1d2d52',
      fogDensity: 0.004,
      time: 12.5,
      eye: [1, 2, -3],
    });
  });

  it('feed every value to a shader that declares it', () => {
    const record = told();
    build().update(0, Vector3.Zero(), 0, WATER);
    const matrices = { skyMat: ['worldViewProjection'], waterMat: ['viewProjection', 'world'] };
    for (const name of ['skyMat', 'waterMat'] as const) {
      const material = scene.getMaterialByName(name) as ShaderMaterial;
      const { vertexSource, fragmentSource } = material.shaderPath as { vertexSource: string; fragmentSource: string };
      const declared = [...`${vertexSource}\n${fragmentSource}`.matchAll(/uniform \w+ (\w+);/g)].map((m) => m[1]);
      const passed = [...matrices[name], ...Object.keys(record[name])].sort();
      expect([...material.options.uniforms].sort(), name).toEqual(passed);
      expect([...new Set(declared)].sort(), name).toEqual(passed);
      expect(material.options.attributes).toEqual(['position']);
      expect(vertexSource).toContain('attribute vec3 position;');
      expect(vertexSource).toContain('gl_Position =');
      expect(fragmentSource).toContain('gl_FragColor =');
    }
  });

  it('the sky is a dome around the camera, behind everything', () => {
    build();
    const sky = mesh('sky');
    expect(extents(sky).size).toEqual([1600, 1600, 1600]);
    expect([sky.infiniteDistance, sky.isPickable]).toEqual([true, false]);
    expect([sky.material?.backFaceCulling, sky.material?.disableDepthWrite]).toEqual([false, true]);
  });

  it('the sea reaches far past the map on every side and lets the ground show through', () => {
    build();
    const sea = mesh('water');
    expect(extents(sea).size).toEqual([900, 0, 420]);
    expect(xyz(sea.position)).toEqual([64, WATER, 170]);
    expect(sea.getTotalVertices()).toBe(161 * 161);
    expect([sea.isPickable, sea.alphaIndex, sea.material?.backFaceCulling, (sea.material as ShaderMaterial).options.needAlphaBlending]).toEqual([
      false,
      10,
      false,
      true,
    ]);
  });

  it('go when the match does, paint and all', () => {
    build().dispose();
    expect([...scene.meshes, ...scene.materials].map((left) => left.name)).toEqual([]);
  });
});

describe('the hills', () => {
  const RANGES = [
    { z: 48, depth: 34, height: 11, step: 2.5 },
    { z: 100, depth: 60, height: 22, step: 4 },
    { z: 190, depth: 90, height: 40, step: 6 },
  ];
  const ACROSS = [0, 0.15, 0.35, 0.5, 0.65, 0.85, 1];

  it('are three ranges, each deeper, higher and coarser than the one before', () => {
    build();
    RANGES.forEach(({ z, depth, height, step }, range) => {
      const hill = mesh(`hills-${range}`);
      const p = hill.getVerticesData(VertexBuffer.PositionKind)!;
      const columns = 840 / step + 1;
      expect(p).toHaveLength(7 * columns * 3);
      ACROSS.forEach((t, row) => {
        for (const column of [0, 7, columns - 1]) {
          const x = 64 - 420 + column * step;
          // From 2 under water at the edges up to the ridge: a quarter of the height for certain,
          // up to all of it from slow noise, and 12 % of it from fast noise.
          const slow = SLOPE((x * 0.012) / (range + 1), range * 10) / 2 + 0.5;
          const fast = SLOPE(x * 0.05, range * 20 + t);
          const y = WATER - 2 + Math.sin(t * Math.PI) ** 0.8 * height * (0.25 + slow + 0.12 * fast);
          const at = (row * columns + column) * 3;
          expect(Array.from(p.slice(at, at + 3)), `range ${range}, ${x} / ${t}`).toEqual([about(x), about(y), about(z + t * depth)]);
        }
      });
    });
  });

  it('are covered in triangles without a gap, all facing the same way', () => {
    build();
    const hill = mesh('hills-2');
    const columns = 141;
    const indices = Array.from(hill.getIndices()!);
    expect(indices).toHaveLength(6 * 140 * 6);
    const quad = (row: number, column: number) => indices.slice((row * 140 + column) * 6, (row * 140 + column + 1) * 6);
    expect(quad(0, 0)).toEqual([0, 141, 1, 1, 141, 142]);
    const a = 5 * columns + 139;
    expect(quad(5, 139)).toEqual([a, a + 141, a + 1, a + 1, a + 141, a + 142]);
    const normals = hill.getVerticesData(VertexBuffer.NormalKind)!;
    expect(normals).toHaveLength(7 * columns * 3);
    let flat = 0;
    for (let v = 0; v < normals.length; v += 3) if (Math.abs(Math.hypot(normals[v], normals[v + 1], normals[v + 2]) - 1) > 1e-3) flat++;
    expect(flat).toBe(0);
  });

  it('wear the hill colours of the scenery', () => {
    build();
    THEMES.meadow.hills.forEach((colour, range) => {
      const hill = mesh(`hills-${range}`);
      expect(hill.material?.name).toBe(`hillsMat-${range}`);
      expect(paint(hill.material)).toEqual({
        diffuse: colour.toHexString().toLowerCase(),
        emissive: rgb(colour.scale(0.18)),
        specular: [0, 0, 0],
        alpha: 1,
      });
      expect([hill.material?.backFaceCulling, hill.isPickable]).toEqual([false, false]);
    });
  });
});

describe('the woods', () => {
  const place = (grove: number) => {
    const [scale, turn, at] = [new Vector3(), new Quaternion(), new Vector3()];
    mesh(`trees-${grove}`).thinInstanceGetWorldMatrices()[0].decompose(scale, turn, at);
    return { scale: scale.asArray(), turn: turn.toEulerAngles().y, at: at.asArray() };
  };
  /** Height of the drawn slope at x = 64, straight between two of the rows. */
  const drawn = (range: 0 | 1, from: number, to: number, share: number) => {
    const height = [11, 22][range];
    const row = (t: number) => {
      const slow = loaded.noise(0.768 / (range + 1), range * 10) / 2 + 0.5;
      return WATER - 2 + Math.sin(t * Math.PI) ** 0.8 * height * (0.25 + slow + 0.12 * loaded.noise(3.2, range * 20 + t));
    };
    return row(from) * (1 - share) + row(to) * share;
  };

  it('are 170 trees on the first range and 220 bigger ones on the second, sunk 0.3 into the slope', () => {
    build();
    expect([0, 1].map((grove) => mesh(`trees-${grove}`).thinInstanceCount)).toEqual([170, 220]);
    // Rolls: middle of the map, 0.8 + 0.44 wide, 0.8 + 0.3 times that high, a quarter turn, and
    // 0.2 + 0.09 of the way up the slope, which is 0.7 of the way from its second row to its third.
    expect(place(0)).toEqual({
      scale: [about(1.24 * 1.1), about(1.24 * 1.1 * 1.1), about(1.24 * 1.1)],
      turn: about(1.57),
      at: [about(64), about(drawn(0, 0.15, 0.35, 0.7) - 0.3), about(48 + 0.29 * 34)],
    });
    expect(place(1)).toEqual({
      scale: [about(1.24 * 1.9), about(1.24 * 1.9 * 1.1), about(1.24 * 1.9)],
      turn: about(1.57),
      at: [about(64), about(drawn(1, 0.15, 0.35, 0.7) - 0.3), about(100 + 0.29 * 60)],
    });
  });

  it('move up the slope where its foot is wet, and leave out a slope that is wet all over', () => {
    // Everything below the middle row is sunk; the second try is at 0.35 + 0.21.
    loaded.noise = (_a, b) => (b % 10 === 0 ? 0 : b % 1 < 0.4 ? -6 : 0);
    build();
    expect(place(0).at).toEqual([about(64), about(drawn(0, 0.5, 0.65, 0.4) - 0.3), about(48 + 0.56 * 34)]);
    loaded.noise = () => -1;
    scene.dispose();
    scene = new Scene(engine);
    build();
    expect([0, 1].map((grove) => mesh(`trees-${grove}`).thinInstanceCount)).toEqual([0, 0]);
  });

  it('are shown, cannot be clicked, and shimmer faintly in the colour of their leaves', () => {
    build();
    const grove = mesh('trees-1');
    expect([grove.isVisible, grove.isPickable, grove.material?.name]).toEqual([true, false, 'treeMat']);
    expect(paint(grove.material)).toMatchObject({ emissive: rgb(THEMES.meadow.foliage.scale(0.08)), specular: [0, 0, 0] });
  });

  it('are uploaded only when the sea takes or returns a tree', () => {
    const buffered = vi.spyOn(Mesh.prototype, 'thinInstanceSetBuffer');
    const environment = build();
    expect(buffered.mock.calls.map(([kind, , stride, fixed]) => [kind, stride, fixed])).toEqual([
      ['matrix', 16, false],
      ['matrix', 16, false],
    ]);
    const moved = vi.spyOn(Mesh.prototype, 'thinInstanceSetMatrixAt');
    const uploaded = vi.spyOn(Mesh.prototype, 'thinInstanceBufferUpdated');
    const flood = (level: number) => {
      environment.update(0, Vector3.Zero(), 0, level);
      return [moved.mock.calls.length, uploaded.mock.calls.length];
    };
    expect(flood(WATER)).toEqual([0, 0]);
    // The nearer grove stands lower and drowns first.
    const level = (place(0).at[1] + place(1).at[1]) / 2;
    expect(flood(level)).toEqual([170, 1]);
    expect(uploaded).toHaveBeenLastCalledWith('matrix');
    expect(flood(level + 0.01)).toEqual([170, 1]);
    expect(flood(WATER)).toEqual([340, 2]);
  });
});

describe('a tree', () => {
  /** The first thing welded together is the tree; the clouds have no colours of their own. */
  const tree = (theme: Theme) => {
    const welded = watchWelding();
    build(theme);
    return welded[0];
  };
  const trunk = (colour: string) => `trunk | 0.35 1.2 0.303 | 0 0.6 0 | 0 0 0 | ${colour} 1`;

  it('is a pine of three tiers, each smaller and lighter', () => {
    expect(tree(THEMES.meadow)).toEqual([
      trunk('0.42 0.29 0.18'),
      'cone | 2.091 1.9 2.145 | 0 1.5 0 | 0 0 0 | 0.298 0.604 0.227 1',
      'cone | 1.568 1.55 1.609 | 0 2.35 0 | 0 0 0 | 0.334 0.676 0.255 1',
      'cone | 1.046 1.2 1.072 | 0 3.2 0 | 0 0 0 | 0.37 0.749 0.282 1',
    ]);
  });

  it('carries snow on every tier in the frozen land', () => {
    const parts = tree(THEMES.frost);
    expect(parts.map((p) => p.split(' | ')[0])).toEqual(['trunk', 'cone', 'snowCap', 'cone', 'snowCap', 'cone', 'snowCap']);
    // The caps sit 0.2 below the tip of the tier they lie on.
    expect(parts.filter((p) => p.startsWith('snowCap'))).toEqual([
      'snowCap | 1.141 0.5 1.17 | 0 2.25 0 | 0 0 0 | 1 1 1 1',
      'snowCap | 0.855 0.5 0.877 | 0 2.925 0 | 0 0 0 | 1 1 1 1',
      'snowCap | 0.57 0.5 0.585 | 0 3.6 0 | 0 0 0 | 1 1 1 1',
    ]);
  });

  it('is a swirled lollipop in candy land', () => {
    expect(tree(THEMES.candy)).toEqual([
      'stick | 0.18 3.2 0.156 | 0 1.6 0 | 0 0 0 | 1 0.98 0.949 1',
      'sweet | 2.2 0.35 2.167 | 0 3.6 0 | 1.571 0 0 | 1 0.373 0.635 1',
      'swirl | 0.896 0.158 0.91 | 0 3.6 -0.18 | 1.571 0 0 | 1 0.624 0.816 1',
      'swirl | 1.586 0.158 1.61 | 0 3.6 -0.18 | 1.571 0 0 | 1 0.965 0.659 1',
    ]);
  });

  it('has white swirls where candy has no second colour', () => {
    expect(tree({ ...THEMES.candy, accent: undefined })[3]).toMatch(/\| 1 1 1 1$/);
  });
});

describe('the clouds', () => {
  it('are fourteen flat heaps of puffs hanging over the hills', () => {
    const welded = watchWelding();
    build();
    // A quarter of every range: five puffs, 3.4 apart, each 3.75 in radius and flattened to 65 %.
    const heaps = welded.slice(1);
    expect(heaps).toHaveLength(14);
    expect(heaps[0]).toEqual([-8, -4.6, -1.2, 2.2, 5.6].map((x) => `puff | 7.5 7.5 7.5 | ${x} 0.5 0.75 | 0 0 0 | scaled 1 0.65 1 | `));
    expect(clouds().map((c) => xyz(c.position))).toEqual(Array(14).fill([-61, 51.5, 165]));
    expect(clouds().every((c) => !c.isPickable)).toBe(true);
    expect(paint(clouds()[0].material)).toEqual({ diffuse: '#ffffff', emissive: [0.55, 0.55, 0.55], specular: [0, 0, 0], alpha: 0.92 });
    expect(clouds()[0].material).toBeInstanceOf(StandardMaterial);
  });

  it('drift faster the further away they are, and turn back only past the edge', () => {
    const environment = build();
    const [far, atEdge] = clouds();
    far.position.z = 250;
    environment.update(0, Vector3.Zero(), 2, WATER);
    expect(far.position.x).toBeCloseTo(-61 + 2 * 1, 6);
    expect(atEdge.position.x).toBeCloseTo(-61 + 2 * 0.66, 6);
    atEdge.position.x = 420;
    environment.update(0, Vector3.Zero(), 0, WATER);
    expect(atEdge.position.x).toBe(420);
  });
});
