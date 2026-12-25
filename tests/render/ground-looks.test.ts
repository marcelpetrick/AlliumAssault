// @vitest-environment happy-dom
// SPDX-FileCopyrightText: 2026 Marcel Petrick <mail@marcelpetrick.it>
// SPDX-License-Identifier: GPL-3.0-or-later

import { VertexBuffer } from '@babylonjs/core/Buffers/buffer';
import { DynamicTexture } from '@babylonjs/core/Materials/Textures/dynamicTexture';
import type { Mesh } from '@babylonjs/core/Meshes/mesh';
import { Scene } from '@babylonjs/core/scene';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { mulberry32 } from '../../src/core/rng';
import { Terrain } from '../../src/core/terrain';
import { PlatformView } from '../../src/render/platformView';
import { TerrainView } from '../../src/render/terrainView';
import { createGrainTexture, createRockNormalTexture, createSoftDotTexture } from '../../src/render/textures';
import { THEMES } from '../../src/render/themes';
import { installCanvas2d, RecordingContext, type Gradient } from '../support/canvas2d';
import { HeadlessEngine } from '../support/headlessEngine';
import { paint, partsList, rgb } from '../support/looks';
import { meshesOf, paintingOf } from '../support/scene';

let engine: HeadlessEngine;
let scene: Scene;
const named = (name: string) => meshesOf(scene, (n) => n === name);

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
  const SIZE = 256;

  it('the grain adds up four grids of random greys, the coarsest weighing most', () => {
    const uploaded = vi.spyOn(DynamicTexture.prototype, 'update');
    const texture = createGrainTexture(scene);
    const { data } = paintingOf(texture).images[0];
    // On a point that all four grids share, the noise is the weighted sum of their own values.
    const layers = [
      [4, 0.5],
      [8, 0.25],
      [16, 0.15],
      [64, 0.1],
    ].map(([cells, weight], n) => {
      const roll = mulberry32(17 + n);
      return { cells, weight, grid: Array.from({ length: cells * cells }, roll) };
    });
    const grey = (column: number, row: number) =>
      Math.round(190 + 65 * layers.reduce((sum, { cells, weight, grid }) => sum + weight * grid[((row * cells) / 4) * cells + (column * cells) / 4], 0));
    for (const [column, row] of [
      [0, 0],
      [1, 0],
      [2, 3],
    ]) {
      const at = (row * 64 * SIZE + column * 64) * 4;
      const v = grey(column, row);
      expect(Array.from(data.slice(at, at + 4)), `${column} / ${row}`).toEqual([v, v, v, 255]);
    }
    expect([texture.name, texture.noMipmap, uploaded.mock.calls.length]).toEqual(['grain', false, 1]);
  });

  it('the rock leans away from wherever the grain rises', () => {
    const grain = paintingOf(createGrainTexture(scene)).images[0].data;
    const uploaded = vi.spyOn(DynamicTexture.prototype, 'update');
    const texture = createRockNormalTexture(scene);
    const { data } = paintingOf(texture).images[0];
    const height = (x: number, y: number) => (grain[(((y + SIZE) % SIZE) * SIZE + ((x + SIZE) % SIZE)) * 4] - 190) / 65;
    let worst = 0;
    let steepest = 0;
    for (let y = 0; y < SIZE; y += 3) {
      for (let x = 0; x < SIZE; x += 3) {
        const at = (y * SIZE + x) * 4;
        const up = data[at + 2] / 255;
        const lean = [data[at], data[at + 1]].map((v) => (v / 127.5 - 1) / up);
        // Six times the difference between the two neighbours.
        const rise = [height(x + 1, y) - height(x - 1, y), height(x, y + 1) - height(x, y - 1)].map((d) => d * 6);
        worst = Math.max(worst, Math.abs(lean[0] + rise[0]), Math.abs(lean[1] + rise[1]));
        steepest = Math.max(steepest, Math.abs(rise[0]), Math.abs(rise[1]));
      }
    }
    // The grain is rounded to whole greys, which is worth up to 6 / 65 here.
    expect(worst).toBeLessThan(0.12);
    expect(steepest).toBeGreaterThan(0.3);
    expect([texture.name, texture.noMipmap, uploaded.mock.calls.length]).toEqual(['rockNormal', false, 1]);
  });

  it('the particle sprite is a white dot in the middle of its square', () => {
    const uploaded = vi.spyOn(DynamicTexture.prototype, 'update');
    const circle = vi.spyOn(RecordingContext.prototype, 'createRadialGradient');
    const texture = createSoftDotTexture(scene);
    expect(circle.mock.calls).toEqual([[32, 32, 0, 32, 32, 32]]);
    expect((paintingOf(texture).rects[0].fill as Gradient).stops).toEqual([
      [0, 'rgba(255,255,255,1)'],
      [0.4, 'rgba(255,255,255,0.75)'],
      [1, 'rgba(255,255,255,0)'],
    ]);
    expect([texture.name, texture.noMipmap, uploaded.mock.calls.length]).toEqual(['softDot', true, 1]);
  });
});

describe('the ground', () => {
  const arena = () => {
    const terrain = new Terrain(16, 16, 2);
    terrain.fill((_x, y) => 6 - y);
    return terrain;
  };

  it('has walls of four rings, rounded half a unit from the front and the back', () => {
    new TerrainView(scene, arena(), THEMES.meadow, vi.fn());
    const count = new Map<number, number>();
    for (const chunk of meshesOf(scene)) {
      const p = chunk.getVerticesData(VertexBuffer.PositionKind)!;
      for (let k = 2; k < p.length; k += 3) {
        const z = Math.round(p[k] * 1000) / 1000;
        if (z > -3.2) count.set(z, (count.get(z) ?? 0) + 1);
      }
    }
    expect([...count.keys()].sort((a, b) => a - b)).toEqual([-2.7, 2.7, 3.2]);
    expect(new Set(count.values()).size).toBe(1);
    const [chunk] = meshesOf(scene);
    expect([chunk.material?.name, chunk.material?.backFaceCulling]).toEqual(['terrain', false]);
  });

  it('stands between two dark slabs that reach from the sea to 26 above a walled arena', () => {
    const terrain = arena();
    terrain.walled = true;
    const casters: string[] = [];
    new TerrainView(scene, terrain, THEMES.meadow, (mesh) => casters.push(mesh.name));
    const slabs = named('barrier');
    // 16 - 2 + 26 = 40 high, standing on the sea at 2.
    expect(partsList(slabs)).toEqual(['barrier | 1.6 40 6.4 | -0.8 22 0 | 0 0 0 | barrier', 'barrier | 1.6 40 6.4 | 16.8 22 0 | 0 0 0 | barrier']);
    expect(casters.filter((name) => name === 'barrier')).toHaveLength(2);
    const { dirt } = THEMES.meadow;
    expect(paint(slabs[0].material)).toEqual({
      diffuse: dirt.scale(0.55).toHexString().toLowerCase(),
      emissive: rgb(dirt.scale(0.12)),
      specular: [0.1, 0.1, 0.12],
      alpha: 1,
    });
  });
});

describe('boards', () => {
  const build = () => {
    const terrain = new Terrain(64, 40, 2);
    terrain.addPlatform({ x: 20, y: 28, angle: 0 });
    const view = new PlatformView(scene, terrain, vi.fn());
    return { view, preview: named('platformPreview')[0] };
  };
  const look = (mesh: Mesh) => ({ name: mesh.material?.name, ...paint(mesh.material) });
  const tint = (hex: string) => ({ diffuse: hex, alpha: 0.65 });

  it('are dark wood that takes shadows and lets clicks through', () => {
    const { view } = build();
    view.update(null, []);
    const [board] = named('platform-0');
    expect(look(board)).toMatchObject({ name: 'platformWood', diffuse: '#946037', alpha: 1 });
    expect(rgb((board.material as unknown as { specularColor: Parameters<typeof rgb>[0] }).specularColor)).toEqual([0.224, 0.153, 0.098]);
    expect([board.receiveShadows, board.isPickable]).toEqual([true, false]);
  });

  it('are previewed just in front of the others, green or red', () => {
    const { view, preview } = build();
    view.update({ x: 40, y: 28, angle: 0 }, []);
    expect(preview.position.asArray()).toEqual([40, 28, -0.1]);
    expect(preview.isPickable).toBe(false);
    expect(look(preview)).toMatchObject({ name: 'platformPreviewAllowed', ...tint('#58d88b') });
    view.update({ x: 20, y: 28, angle: 0 }, []);
    expect(look(preview)).toMatchObject({ name: 'platformPreviewBlocked', ...tint('#ff5b4d') });
  });

  it('take their paints with them', () => {
    const { view } = build();
    view.update(null, []);
    view.dispose();
    expect([...scene.meshes, ...scene.materials].map((left) => left.name)).toEqual([]);
  });
});
