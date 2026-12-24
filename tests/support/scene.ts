// SPDX-FileCopyrightText: 2026 Marcel Petrick <mail@marcelpetrick.it>
// SPDX-License-Identifier: GPL-3.0-or-later

import type { BaseTexture } from '@babylonjs/core/Materials/Textures/baseTexture';
import { DynamicTexture } from '@babylonjs/core/Materials/Textures/dynamicTexture';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { ParticleSystem } from '@babylonjs/core/Particles/particleSystem';
import type { Scene } from '@babylonjs/core/scene';
import type { RecordingContext } from './canvas2d';

/** The meshes of a scene whose name passes the test, in the order they were made. */
export const meshesOf = (scene: Scene, matches: (name: string) => boolean = () => true): Mesh[] =>
  scene.meshes.filter((m): m is Mesh => m instanceof Mesh && matches(m.name));

export const systemsOf = (scene: Scene, name: string): ParticleSystem[] =>
  scene.particleSystems.filter((p): p is ParticleSystem => p instanceof ParticleSystem && p.name === name);

/** What was painted on a texture drawn at run time. */
export function paintingOf(texture: BaseTexture): RecordingContext {
  if (!(texture instanceof DynamicTexture)) throw new TypeError(`${texture.name} is not drawn at run time`);
  return texture.getContext() as unknown as RecordingContext;
}
