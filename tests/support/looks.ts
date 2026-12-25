// SPDX-FileCopyrightText: 2026 Marcel Petrick <mail@marcelpetrick.it>
// SPDX-License-Identifier: GPL-3.0-or-later

import { VertexBuffer } from '@babylonjs/core/Buffers/buffer';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import type { Color3, Color4 } from '@babylonjs/core/Maths/math.color';
import type { Vector3 } from '@babylonjs/core/Maths/math.vector';
import type { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { ConeParticleEmitter } from '@babylonjs/core/Particles/EmitterTypes/coneParticleEmitter';
import { SphereParticleEmitter } from '@babylonjs/core/Particles/EmitterTypes/sphereParticleEmitter';
import { ParticleSystem } from '@babylonjs/core/Particles/particleSystem';
import { vi } from 'vitest';

/** Three decimals, and no negative zero, which a table cannot tell from zero. */
export const round = (value: number): number => Math.round(value * 1000) / 1000 + 0;
export const xyz = (v: Vector3): number[] => v.asArray().map(round);
export const rgb = (c: Color3): number[] => c.asArray().map(round);
export const rgba = (c: Color4): number[] => c.asArray().map(round);

/** Lowest and highest coordinate of the geometry itself, before the mesh is moved or turned. */
export function extents(mesh: AbstractMesh): { min: number[]; max: number[]; size: number[] } {
  const p = mesh.getVerticesData(VertexBuffer.PositionKind);
  if (!p) return { min: [], max: [], size: [] };
  const min = [Infinity, Infinity, Infinity];
  const max = [-Infinity, -Infinity, -Infinity];
  for (let k = 0; k < p.length; k++) {
    min[k % 3] = Math.min(min[k % 3], p[k]);
    max[k % 3] = Math.max(max[k % 3], p[k]);
  }
  return { min: min.map(round), max: max.map(round), size: max.map((m, k) => round(m - min[k])) };
}

/**
 * One line per part of a model: name, size, position, rotation (all x y z) and material. A part that
 * answers to the mouse says so, and one that is scaled gives its scale.
 */
export function partsList(meshes: AbstractMesh[]): string[] {
  return meshes.map((m) => {
    const scale = xyz(m.scaling).join(' ');
    return [
      m.name,
      extents(m).size.join(' '),
      xyz(m.position).join(' '),
      xyz(m.rotation).join(' '),
      m.material?.name ?? 'no material',
      ...(scale === '1 1 1' ? [] : [`scaled ${scale}`]),
      ...(m.isPickable ? ['pickable'] : []),
    ].join(' | ');
  });
}

/** What a paint is made of: colour, own light and see-through. */
export function paint(material: unknown): Record<string, unknown> {
  if (!(material instanceof StandardMaterial)) throw new TypeError('not a standard material');
  return {
    diffuse: material.diffuseColor.toHexString().toLowerCase(),
    emissive: rgb(material.emissiveColor),
    specular: rgb(material.specularColor),
    alpha: material.alpha,
  };
}

/** Everything that decides how a particle system looks. */
export function recipe(ps: ParticleSystem): Record<string, unknown> {
  const shape = ps.particleEmitterType;
  return {
    count: ps.getCapacity(),
    at: xyz(ps.emitter as Vector3),
    colors: [ps.color1, ps.color2, ps.colorDead].map(rgba),
    size: [ps.minSize, ps.maxSize].map(round),
    life: [ps.minLifeTime, ps.maxLifeTime].map(round),
    power: [ps.minEmitPower, ps.maxEmitPower].map(round),
    shape: shape instanceof ConeParticleEmitter ? 'cone' : shape instanceof SphereParticleEmitter ? 'sphere' : 'other',
    radius: shape instanceof ConeParticleEmitter || shape instanceof SphereParticleEmitter ? round(shape.radius) : null,
    gravity: xyz(ps.gravity),
    glows: ps.blendMode === ParticleSystem.BLENDMODE_ADD,
    grow: (ps.getSizeGradients() ?? []).map((g) => [g.gradient, g.factor1]),
  };
}

export const colorRamp = (ps: ParticleSystem): number[][] => (ps.getColorGradients() ?? []).map((g) => [g.gradient, ...rgba(g.color1)]);
export const sizeRamp = (ps: ParticleSystem): number[][] => (ps.getSizeGradients() ?? []).map((g) => [g.gradient, g.factor1]);

/**
 * Watch parts being welded into one mesh: afterwards nothing tells them apart any more. Each entry
 * is the parts list of one welded mesh, every line ending in the colour the part is painted with.
 */
export function watchWelding(): string[][] {
  const welded: string[][] = [];
  const weld = Mesh.MergeMeshes.bind(Mesh);
  vi.spyOn(Mesh, 'MergeMeshes').mockImplementation((parts, ...rest) => {
    const list = partsList(parts.map((m) => Object.assign(m, { isPickable: false })));
    welded.push(list.map((line, k) => `${line.replace(' | no material', '')} | ${coats(parts[k]).join(' and ')}`));
    return weld(parts, ...rest);
  });
  return welded;
}

/** The different vertex colours on a mesh. */
export function coats(mesh: Mesh): string[] {
  const c = Array.from(mesh.getVerticesData(VertexBuffer.ColorKind) ?? [], round);
  return [...new Set(Array.from({ length: c.length / 4 }, (_, v) => c.slice(v * 4, v * 4 + 4).join(' ')))];
}
