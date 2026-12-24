// @vitest-environment happy-dom
// SPDX-FileCopyrightText: 2026 Marcel Petrick <mail@marcelpetrick.it>
// SPDX-License-Identifier: GPL-3.0-or-later

import { VertexBuffer } from '@babylonjs/core/Buffers/buffer';
import type { Texture } from '@babylonjs/core/Materials/Textures/texture';
import { Texture as TextureModes } from '@babylonjs/core/Materials/Textures/texture';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import type { Mesh } from '@babylonjs/core/Meshes/mesh';
import { Scene } from '@babylonjs/core/scene';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PLATFORM_LENGTH, Terrain } from '../../src/core/terrain';
import { Decorations } from '../../src/render/decorations';
import { Environment } from '../../src/render/environment';
import { PlatformView } from '../../src/render/platformView';
import { TERRAIN_DEPTH, TerrainView } from '../../src/render/terrainView';
import { createGrainTexture, createRockNormalTexture, createSoftDotTexture } from '../../src/render/textures';
import { THEMES } from '../../src/render/themes';
import { flatTerrain } from '../helpers';
import type { Gradient } from '../support/canvas2d';
import { installCanvas2d } from '../support/canvas2d';
import { HeadlessEngine } from '../support/headlessEngine';
import { meshesOf, paintingOf } from '../support/scene';

vi.setConfig({ testTimeout: 60_000 });

let engine: HeadlessEngine;
let scene: Scene;
const named = (name: string) => meshesOf(scene, (n) => n === name);
const starting = (prefix: string) => meshesOf(scene, (n) => n.startsWith(prefix));
/** Height scale of every thin instance; a hidden one is scaled to nothing. */
const scales = (mesh: Mesh) =>
  mesh.thinInstanceGetWorldMatrices().map((m) => {
    const scale = new Vector3();
    m.decompose(scale);
    return scale.y;
  });

beforeEach(() => {
  installCanvas2d();
  engine = new HeadlessEngine();
  scene = new Scene(engine);
});
afterEach(() => {
  scene.dispose();
  engine.dispose();
  vi.restoreAllMocks();
});

describe('generated textures', () => {
  const context = (texture: Texture) => paintingOf(texture);

  it('grain is a light grey that tiles', () => {
    const texture = createGrainTexture(scene);
    const { data, width } = context(texture).images[0];
    let step = 0;
    let seam = 0;
    let darkest = 255;
    for (let y = 0; y < width; y++) {
      for (let x = 0; x < width; x++) {
        const k = (y * width + x) * 4;
        darkest = Math.min(darkest, data[k]);
        if (x > 0) step = Math.max(step, Math.abs(data[k] - data[k - 4]));
      }
      seam = Math.max(seam, Math.abs(data[y * width * 4] - data[(y * width + width - 1) * 4]));
    }
    expect(darkest).toBeGreaterThanOrEqual(190);
    // The jump from the last column to the first is no bigger than between any two neighbours.
    expect(seam).toBeLessThanOrEqual(step);
    expect(texture.wrapU).toBe(TextureModes.WRAP_ADDRESSMODE);
  });

  it('the rock normals are unit vectors that point out of the surface', () => {
    const { data } = context(createRockNormalTexture(scene)).images[0];
    let shortest = 2;
    let longest = 0;
    let lowest = 255;
    for (let k = 0; k < data.length; k += 4) {
      const length = Math.hypot(data[k] / 127.5 - 1, data[k + 1] / 127.5 - 1, data[k + 2] / 255);
      shortest = Math.min(shortest, length);
      longest = Math.max(longest, length);
      lowest = Math.min(lowest, data[k + 2]);
    }
    expect(shortest).toBeGreaterThan(0.97);
    expect(longest).toBeLessThan(1.03);
    expect(lowest).toBeGreaterThan(0);
  });

  it('the particle sprite fades to nothing at its rim', () => {
    const texture = createSoftDotTexture(scene);
    const stops = (context(texture).rects[0].fill as Gradient).stops;
    expect(stops.map(([at]) => at)).toEqual([0, 0.4, 1]);
    expect(stops[2][1]).toBe('rgba(255,255,255,0)');
    expect(texture.hasAlpha).toBe(true);
  });
});

describe('TerrainView', () => {
  const build = (terrain: Terrain, onChunk = vi.fn()) => new TerrainView(scene, terrain, THEMES.meadow, onChunk);
  const positions = (mesh: Mesh) => mesh.getVerticesData(VertexBuffer.PositionKind)!;

  it('meshes the rock and only the rock, within the depth of the slab', () => {
    const terrain = flatTerrain(20);
    const onChunk = vi.fn();
    build(terrain, onChunk);
    const chunks = starting('terrain-');
    expect(chunks.length).toBeGreaterThan(0);
    expect(onChunk).toHaveBeenCalledTimes(chunks.length);
    expect(terrain.dirty.size).toBe(0);
    let top = -Infinity;
    let back = -Infinity;
    for (const chunk of chunks) {
      const p = positions(chunk);
      for (let k = 0; k < p.length; k += 3) {
        top = Math.max(top, p[k + 1]);
        back = Math.max(back, p[k + 2]);
      }
    }
    expect(top).toBeCloseTo(20, 1);
    expect(back).toBeCloseTo(TERRAIN_DEPTH, 5);
  });

  it('grows grass on top, shows rock below and burns the rim of a crater', () => {
    const terrain = flatTerrain(20);
    const view = build(terrain);
    const colourNear = (x: number, y: number) => {
      let best = Infinity;
      let colour = [0, 0, 0];
      for (const chunk of starting('terrain-')) {
        const p = positions(chunk);
        const c = chunk.getVerticesData(VertexBuffer.ColorKind)!;
        for (let k = 0; k < p.length / 3; k++) {
          const distance = Math.hypot(p[k * 3] - x, p[k * 3 + 1] - y);
          if (distance < best) {
            best = distance;
            colour = [c[k * 4], c[k * 4 + 1], c[k * 4 + 2]];
          }
        }
      }
      return colour;
    };
    const [r, g] = colourNear(40, 20);
    expect(g).toBeGreaterThan(r);
    const [deepR, deepG] = colourNear(40, 12);
    expect(deepR).toBeGreaterThan(deepG);
    terrain.carve(40, 20, 3);
    view.update();
    const burnt = colourNear(40, 17);
    expect(Math.max(...burnt)).toBeLessThan(0.4);
  });

  it('rebuilds just the chunks a blast touched, and drops one that is blown away', () => {
    const terrain = new Terrain(64, 32, 2);
    terrain.fill((x, y) => 2 - Math.hypot(x - 4, y - 4));
    const onChunk = vi.fn();
    const view = build(terrain, onChunk);
    const [mesh] = starting('terrain-');
    expect(starting('terrain-')).toHaveLength(1);
    const before = positions(mesh).length;
    terrain.carve(4, 5.5, 1);
    view.update();
    expect(starting('terrain-')[0]).toBe(mesh);
    expect(positions(mesh).length).not.toBe(before);
    terrain.carve(4, 4, 6);
    view.update();
    expect(starting('terrain-')).toHaveLength(0);
    expect(mesh.isDisposed()).toBe(true);
    expect(onChunk).toHaveBeenCalledTimes(1);
  });

  it('stands a barrier outside each edge of a walled arena', () => {
    build(flatTerrain());
    expect(named('barrier')).toHaveLength(0);
    const terrain = flatTerrain();
    terrain.walled = true;
    build(terrain);
    const [left, right] = named('barrier').map((m) => m.getBoundingInfo().boundingBox.vectorsWorld.map((v) => v.x + m.position.x));
    expect(Math.max(...left)).toBeCloseTo(0, 5);
    expect(Math.min(...right)).toBeCloseTo(terrain.width, 5);
  });

  it('takes its meshes with it', () => {
    const terrain = flatTerrain();
    terrain.walled = true;
    build(terrain).dispose();
    expect(scene.meshes).toHaveLength(0);
    expect(scene.materials.filter((m) => m.name === 'terrain')).toHaveLength(0);
  });
});

describe('PlatformView', () => {
  it('shows every placed board where the terrain has it', () => {
    const terrain = flatTerrain(20);
    const addCaster = vi.fn();
    const view = new PlatformView(scene, terrain, addCaster);
    view.update(null, []);
    expect(starting('platform-')).toHaveLength(0);
    terrain.addPlatform({ x: 40, y: 28, angle: 0.4 });
    terrain.addPlatform({ x: 60, y: 30, angle: 0 });
    view.update(null, []);
    view.update(null, []);
    const boards = starting('platform-');
    expect(boards.map((m) => [m.position.x, m.position.y, m.rotation.z])).toEqual([
      [40, 28, 0.4],
      [60, 30, 0],
    ]);
    expect(addCaster.mock.calls.map(([m]) => m as Mesh)).toEqual(boards);
    expect(boards[0].getBoundingInfo().boundingBox.extendSize.x * 2).toBeCloseTo(PLATFORM_LENGTH, 5);
  });

  it('previews the next board green where it fits and red where it does not', () => {
    const view = new PlatformView(scene, flatTerrain(20), vi.fn());
    const [preview] = named('platformPreview');
    expect(preview.isEnabled()).toBe(false);
    view.update({ x: 40, y: 28, angle: 0.2 }, []);
    expect(preview.isEnabled()).toBe(true);
    expect([preview.position.x, preview.position.y, preview.rotation.z]).toEqual([40, 28, 0.2]);
    expect(preview.material?.name).toBe('platformPreviewAllowed');
    view.update({ x: 40, y: 28, angle: 0.2 }, [{ x: 40, y: 28 }]);
    expect(preview.material?.name).toBe('platformPreviewBlocked');
    view.update({ x: 40, y: 15, angle: 0 }, []);
    expect(preview.material?.name).toBe('platformPreviewBlocked');
    view.update(null, []);
    expect(preview.isEnabled()).toBe(false);
  });

  it('takes its meshes with it', () => {
    const terrain = flatTerrain(20);
    terrain.addPlatform({ x: 40, y: 28, angle: 0 });
    const view = new PlatformView(scene, terrain, vi.fn());
    view.update(null, []);
    view.dispose();
    expect(scene.meshes).toHaveLength(0);
  });
});

describe('Decorations', () => {
  it.each([
    ['meadow', ['flower', 'flower', 'grass', 'mushroom', 'pebble', 'sprout']],
    ['candy', ['candyCane', 'gumdrop', 'gumdrop', 'gumdrop', 'sprinkles', 'sprout']],
    ['frost', ['grass', 'ice', 'pebble', 'snowball', 'snowball', 'sprout']],
  ])('dress %s in its own props', (theme, props) => {
    new Decorations(scene, flatTerrain(20), THEMES[theme], 1);
    expect(scene.meshes.map((m) => m.name).sort()).toEqual(props);
    // The ground is flat and dry, so there is something every unit or so.
    const placed = meshesOf(scene)
      .flatMap(scales)
      .filter((s) => s > 0.5);
    expect(placed.length).toBeGreaterThan(80);
  });

  it('puts nothing on cliffs or under water', () => {
    new Decorations(scene, flatTerrain(2), THEMES.meadow, 1);
    expect(
      meshesOf(scene)
        .flatMap(scales)
        .filter((s) => s > 0),
    ).toEqual([]);
    const steep = flatTerrain();
    steep.fill((x, y) => (x - 40) * 0.95 - (y - 10) * 0.3);
    new Decorations(scene, steep, THEMES.meadow, 1);
    const onSlope = meshesOf(scene)
      .slice(6)
      .flatMap((m) => m.thinInstanceGetWorldMatrices().map((w) => w.getTranslation()));
    expect(onSlope.filter((p) => p.x > 45 && p.x < 80)).toEqual([]);
  });

  it('removes what a blast hits or undermines, once and for good', () => {
    const terrain = flatTerrain(20);
    const decorations = new Decorations(scene, terrain, THEMES.meadow, 1);
    const standing = () =>
      meshesOf(scene).flatMap((m) =>
        m
          .thinInstanceGetWorldMatrices()
          .filter((w) => Math.abs(w.determinant()) > 1e-6)
          .map((w) => w.getTranslation().x),
      );
    const all = standing().length;
    decorations.clearAround(40, 20, 4);
    const left = standing();
    expect(left.length).toBeLessThan(all);
    expect(left.some((x) => Math.abs(x - 40) < 4)).toBe(false);
    expect(left.some((x) => Math.abs(x - 40) > 5 && Math.abs(x - 40) < 8)).toBe(true);
    decorations.clearAround(40, 20, 4);
    expect(standing()).toHaveLength(left.length);
    // The ground goes under props the blast itself does not reach.
    terrain.carve(70, 18, 5);
    decorations.clearAround(5, 60, 0.1);
    expect(standing().some((x) => Math.abs(x - 70) < 3)).toBe(false);
    decorations.dispose();
    expect(scene.meshes).toHaveLength(0);
  });
});

describe('Environment', () => {
  const build = (theme = 'meadow', water = 3) => new Environment(scene, THEMES[theme], 128, water);

  it.each(['meadow', 'night', 'candy', 'frost'])('surrounds %s with sky, sea, three ranges of hills, two groves and clouds', (theme) => {
    const environment = build(theme);
    expect([named('sky'), named('water'), starting('hills-'), starting('trees-')].map((m) => m.length)).toEqual([1, 1, 3, 2]);
    expect(scene.meshes).toHaveLength(7 + 14);
    for (const grove of starting('trees-')) expect(scales(grove).length).toBeGreaterThan(100);
    environment.dispose();
    expect(scene.meshes).toHaveLength(0);
  });

  it('raises the sea and drowns the trees it reaches, and only those', () => {
    const environment = build('meadow', 3);
    const [near] = starting('trees-');
    const bases = near.thinInstanceGetWorldMatrices().map((w) => w.getTranslation().y);
    const eye = new Vector3(64, 30, -60);
    const sunk = () => near.thinInstanceGetWorldMatrices().map((w) => Math.abs(w.determinant()) < 1e-9);
    environment.update(0, eye, 0.1, 3);
    expect(sunk().some(Boolean)).toBe(false);
    const level = [...bases].sort((a, b) => a - b)[Math.floor(bases.length / 2)];
    environment.update(1, eye, 0.1, level);
    environment.update(2, eye, 0.1, level);
    expect(named('water')[0].position.y).toBe(level);
    expect(sunk()).toEqual(bases.map((y) => y <= level));
    environment.update(3, eye, 0.1, 3);
    expect(sunk().some(Boolean)).toBe(false);
  });

  it('lets the clouds drift and brings them back on the other side', () => {
    const environment = build();
    const clouds = scene.meshes.filter((m) => m.position.y > 40);
    expect(clouds).toHaveLength(14);
    const before = clouds.map((c) => c.position.x);
    const eye = Vector3.Zero();
    environment.update(0, eye, 1, 3);
    // A cloud that starts past the edge is brought back at once; all others drift with the wind.
    expect(before.every((x, k) => clouds[k].position.x > x || (x > 419 && clouds[k].position.x === -300))).toBe(true);
    expect(clouds.filter((c, k) => c.position.x > before[k]).length).toBeGreaterThan(7);
    clouds[0].position.x = 420;
    environment.update(1, eye, 1, 3);
    expect(clouds[0].position.x).toBe(-300);
  });
});
