// SPDX-FileCopyrightText: 2026 Marcel Petrick <mail@marcelpetrick.it>
// SPDX-License-Identifier: GPL-3.0-or-later

import type { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh';
import type { Mesh } from '@babylonjs/core/Meshes/mesh';
import type { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import { Scene } from '@babylonjs/core/scene';
import { afterAll, afterEach, beforeAll, beforeEach, vi } from 'vitest';
import { createBody } from '../../src/core/physics';
import type { Buddy, Game } from '../../src/core/game';
import { Effects } from '../../src/render/effects';
import { installCanvas2d } from './canvas2d';
import { HeadlessEngine } from './headlessEngine';
import { seedRandom } from './random';

/** The part of a match an effect reads, written out by hand: the effects never look any further. */
export const moment = (state: Record<string, unknown>): Game => state as unknown as Game;

export const buddyAt = (x: number, y: number, facing: 1 | -1 = 1): Buddy =>
  ({ id: 1, team: 0, alive: true, facing, body: createBody(x, y, 0.6) }) as unknown as Buddy;

export interface EffectsStage {
  scene: Scene;
  effects: Effects;
  shake: ReturnType<typeof vi.fn<(amount: number) => void>>;
  /** Names of the meshes registered to glow, in order. */
  glowing: string[];
  mesh(name: string): Mesh;
  node(name: string): TransformNode;
  /** The meshes an action adds to the scene. */
  added(action: () => void): AbstractMesh[];
}

/** An empty scene with nothing but the effects in it, new for every test of the file. */
export function effectsStage(): EffectsStage {
  let engine: HeadlessEngine;
  const stage = {
    shake: vi.fn<(amount: number) => void>(),
    mesh: (name: string) => stage.scene.getMeshByName(name) as Mesh,
    node: (name: string) => stage.scene.getTransformNodeByName(name)!,
    added: (action: () => void) => {
      const before = new Set(stage.scene.meshes);
      action();
      return stage.scene.meshes.filter((m) => !before.has(m));
    },
  } as EffectsStage;
  beforeAll(() => {
    engine = new HeadlessEngine();
  });
  afterAll(() => {
    engine.dispose();
  });
  beforeEach(() => {
    installCanvas2d();
    seedRandom();
    stage.shake.mockClear();
    stage.glowing = [];
    stage.scene = new Scene(engine);
    stage.effects = new Effects(stage.scene, stage.shake, (mesh) => stage.glowing.push(mesh.name));
  });
  afterEach(() => {
    stage.scene.dispose();
    vi.restoreAllMocks();
  });
  return stage;
}
