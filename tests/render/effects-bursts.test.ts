// @vitest-environment happy-dom
// SPDX-FileCopyrightText: 2026 Marcel Petrick <mail@marcelpetrick.it>
// SPDX-License-Identifier: GPL-3.0-or-later

import type { PointLight } from '@babylonjs/core/Lights/pointLight';
import type { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { ConeParticleEmitter } from '@babylonjs/core/Particles/EmitterTypes/coneParticleEmitter';
import { ParticleSystem } from '@babylonjs/core/Particles/particleSystem';
import { describe, expect, it, vi } from 'vitest';
import { effectsStage } from '../support/effectsStage';
import { extents, recipe, rgb, xyz } from '../support/looks';

const stage = effectsStage();
const DIRT = new Color3(0.5, 0.3, 0.2);
const flash = () => stage.scene.getLightByName('flash') as PointLight;
const thrown = (show: () => void): ParticleSystem[] => {
  const before = stage.scene.particleSystems.length;
  show();
  return stage.scene.particleSystems.slice(before).filter((p) => p instanceof ParticleSystem);
};
const recipes = (show: () => void) => thrown(show).map(recipe);

describe('a blast twice the usual size', () => {
  it('is fire, smoke, dirt and sparks', () => {
    expect(
      recipes(() => {
        stage.effects.explosion(40, 20, 5.6, DIRT);
      }),
    ).toEqual([
      {
        count: 90,
        at: [40, 20, -0.6],
        colors: [
          [1, 0.9, 0.45, 0.62],
          [1, 0.45, 0.08, 0.5],
          [0.35, 0.05, 0, 0],
        ],
        size: [1.7, 4.2],
        life: [0.22, 0.5],
        power: [5, 18],
        shape: 'sphere',
        radius: 0.8,
        gravity: [0, 3, 0],
        glows: true,
        grow: [
          [0, 1],
          [1, 1.6],
        ],
      },
      {
        count: 48,
        at: [40, 20, -0.6],
        colors: [
          [0.42, 0.4, 0.38, 0.4],
          [0.25, 0.24, 0.24, 0.3],
          [0.15, 0.15, 0.15, 0],
        ],
        size: [2.7, 6],
        life: [0.9, 1.9],
        power: [0.8, 6],
        shape: 'sphere',
        radius: 1.6,
        gravity: [0, 2.5, 0],
        glows: false,
        grow: [
          [0, 1],
          [1, 2],
        ],
      },
      {
        count: 95,
        at: [40, 20, -0.6],
        // The dirt itself, then 60 % and 40 % of its brightness.
        colors: [
          [0.5, 0.3, 0.2, 1],
          [0.3, 0.18, 0.12, 1],
          [0.2, 0.12, 0.08, 0],
        ],
        size: [0.12, 0.32],
        life: [0.7, 1.3],
        power: [14, 32],
        shape: 'sphere',
        radius: 0.3,
        gravity: [0, -25, 0],
        glows: false,
        grow: [],
      },
      {
        count: 64,
        at: [40, 20, -0.6],
        colors: [
          [1, 1, 0.7, 1],
          [1, 0.7, 0.2, 1],
          [1, 0.3, 0, 0],
        ],
        size: [0.06, 0.16],
        life: [0.3, 0.7],
        power: [23, 47],
        shape: 'sphere',
        radius: 0.2,
        gravity: [0, -18, 0],
        glows: true,
        grow: [],
      },
    ]);
  });

  it('lights up its surroundings from just in front', () => {
    stage.effects.explosion(40, 20, 5.6, DIRT);
    stage.effects.update(0);
    expect(xyz(flash().position)).toEqual([40, 20.5, -2.5]);
    expect(flash().range).toBeCloseTo(50.4, 5);
    expect(flash().intensity).toBeCloseTo(9, 5);
    expect([rgb(flash().diffuse), rgb(flash().specular)]).toEqual([
      [1, 0.65, 0.3],
      [0.4, 0.3, 0.2],
    ]);
  });

  it('a little earth in the way throws no lumps, however big the blast', () => {
    const lumps = (solid: number) =>
      stage
        .added(() => {
          stage.effects.explosion(40, 20, 10, DIRT, solid);
        })
        .filter((m) => m.name.startsWith('chunk-')).length;
    expect(lumps(0.05)).toBe(0);
    expect(lumps(0.06)).toBe(2);
  });
});

describe('napalm', () => {
  it('ignites as a rolling fireball, a column of smoke and sparks', () => {
    expect(
      recipes(() => {
        stage.effects.ignite(14, 7);
      }),
    ).toEqual([
      {
        count: 110,
        at: [14, 7.3, -0.6],
        colors: [
          [1, 0.92, 0.5, 1],
          [1, 0.4, 0.06, 1],
          [0.4, 0.06, 0, 0],
        ],
        size: [0.9, 2.6],
        life: [0.35, 0.85],
        power: [3, 11],
        shape: 'sphere',
        radius: 0.5,
        gravity: [0, 5, 0],
        glows: true,
        grow: [
          [0, 1],
          [1, 2.2],
        ],
      },
      {
        count: 55,
        at: [14, 7.3, -0.6],
        colors: [
          [0.3, 0.26, 0.24, 0.8],
          [0.18, 0.16, 0.16, 0.55],
          [0.1, 0.1, 0.1, 0],
        ],
        size: [1.4, 3.2],
        life: [1.2, 2.4],
        power: [1, 4],
        shape: 'sphere',
        radius: 1,
        gravity: [0, 3, 0],
        glows: false,
        grow: [
          [0, 1],
          [1, 2.4],
        ],
      },
      {
        count: 40,
        at: [14, 7.3, -0.6],
        colors: [
          [1, 1, 0.75, 1],
          [1, 0.65, 0.15, 1],
          [1, 0.3, 0, 0],
        ],
        size: [0.08, 0.2],
        life: [0.5, 1.2],
        power: [8, 18],
        shape: 'sphere',
        radius: 0.3,
        gravity: [0, -14, 0],
        glows: true,
        grow: [],
      },
    ]);
  });

  it('flashes across the neighbourhood and sends out a shockwave', () => {
    stage.effects.ignite(14, 7);
    expect(xyz(stage.mesh('shockwave').position)).toEqual([14, 7, -1]);
    // Half way through its 0.35 s the ring has grown by half of 2.4 x 2.4.
    stage.effects.update(0.175);
    expect(stage.mesh('shockwave').scaling.x).toBeCloseTo(0.5 + 2.88, 5);
    expect(xyz(flash().position)).toEqual([14, 7.8, -2.5]);
    expect(flash().range).toBe(22);
  });

  it('is brighter than a small blast but does not dim a big one', () => {
    stage.effects.ignite(14, 7);
    stage.effects.update(0);
    expect(flash().intensity).toBe(5);
    stage.effects.explosion(40, 20, 5.6, DIRT);
    stage.effects.ignite(14, 7);
    stage.effects.update(0);
    expect(flash().intensity).toBeCloseTo(9, 5);
  });
});

describe('small bursts', () => {
  it.each<[string, () => void, Record<string, unknown>]>([
    [
      'a splash is a cone of falling water',
      () => {
        stage.effects.splash(10, 3);
      },
      {
        count: 70,
        at: [10, 3, 0],
        colors: [
          [0.9, 0.97, 1, 0.95],
          [0.55, 0.8, 1, 0.8],
          [0.5, 0.8, 1, 0],
        ],
        size: [0.18, 0.5],
        life: [0.6, 1.1],
        power: [5, 11],
        shape: 'cone',
        radius: 0.6,
        gravity: [0, -25, 0],
        glows: false,
        grow: [],
      },
    ],
    [
      'a muzzle flash swells for an instant',
      () => {
        stage.effects.muzzle(11, 4);
      },
      {
        count: 22,
        at: [11, 4, -0.4],
        colors: [
          [1, 0.95, 0.6, 1],
          [1, 0.6, 0.2, 1],
          [0.5, 0.5, 0.5, 0],
        ],
        size: [0.25, 0.7],
        life: [0.1, 0.3],
        power: [1.5, 4],
        shape: 'sphere',
        radius: 0.15,
        gravity: [0, 1, 0],
        glows: true,
        grow: [
          [0, 1],
          [1, 1.5],
        ],
      },
    ],
    [
      'a punch is a star in front of everything',
      () => {
        stage.effects.punch(12, 5);
      },
      {
        count: 30,
        at: [12, 5, -0.8],
        colors: [
          [1, 1, 1, 1],
          [1, 0.9, 0.3, 1],
          [1, 0.5, 0.1, 0],
        ],
        size: [0.15, 0.45],
        life: [0.15, 0.4],
        power: [4, 9],
        shape: 'sphere',
        radius: 0.2,
        gravity: [0, 0, 0],
        glows: true,
        grow: [],
      },
    ],
    [
      'a teleport shimmers upwards',
      () => {
        stage.effects.teleport(13, 6);
      },
      {
        count: 60,
        at: [13, 6.4, -0.5],
        colors: [
          [0.7, 0.95, 1, 1],
          [0.5, 0.7, 1, 0.9],
          [0.8, 0.6, 1, 0],
        ],
        size: [0.08, 0.26],
        life: [0.4, 0.9],
        power: [0.5, 2.5],
        shape: 'sphere',
        radius: 0.5,
        gravity: [0, 5, 0],
        glows: true,
        grow: [],
      },
    ],
    [
      'medicine sparkles green',
      () => {
        stage.effects.pickup(15, 8, true);
      },
      {
        count: 45,
        at: [15, 8, -0.6],
        colors: [
          [0.5, 1, 0.55, 1],
          [1, 1, 1, 0.9],
          [0.5, 1, 0.55, 0],
        ],
        size: [0.1, 0.3],
        life: [0.35, 0.8],
        power: [2, 6],
        shape: 'sphere',
        radius: 0.3,
        gravity: [0, 2, 0],
        glows: true,
        grow: [],
      },
    ],
  ])('%s', (_name, show, expected) => {
    expect(recipes(show)).toEqual([expected]);
  });

  it('go off at once, spin either way and clean up after themselves', () => {
    const [splash] = thrown(() => {
      stage.effects.splash(10, 3);
    });
    expect(splash.isStarted()).toBe(true);
    expect(splash.manualEmitCount).toBe(70);
    expect([splash.minAngularSpeed, splash.maxAngularSpeed]).toEqual([-2, 2]);
    expect([splash.targetStopDuration, splash.disposeOnStop]).toEqual([0.1, true]);
    expect(splash.particleTexture?.name).toBe('softDot');
    expect(splash.particleEmitterType).toBeInstanceOf(ConeParticleEmitter);
    expect(splash.particleEmitterType).toMatchObject({ angle: 0.45 });
  });

  it('are swept up exactly one second after their last particle should have died', () => {
    stage.effects.muzzle(11, 4);
    stage.effects.update(1.29);
    expect(stage.scene.particleSystems.length).toBe(1);
    stage.effects.update(5);
    expect(stage.scene.particleSystems.length).toBe(0);
  });

  it('are gone in the very frame their time is up', () => {
    stage.effects.muzzle(11, 4);
    stage.effects.update(1.3);
    expect(stage.scene.particleSystems.length).toBe(0);
  });

  it('are not disposed again when Babylon was faster', () => {
    const [muzzle] = thrown(() => {
      stage.effects.muzzle(11, 4);
    });
    muzzle.dispose();
    const dispose = vi.spyOn(muzzle, 'dispose');
    stage.effects.update(5);
    expect(dispose).not.toHaveBeenCalled();
  });
});

describe('a tracer', () => {
  it('is a glowing line from the muzzle to the hit, in front of the ground, that fades within 0.18 s', () => {
    const [line] = stage.added(() => {
      stage.effects.tracer(10, 5, 14, 5);
    });
    const { min, max } = extents(line);
    expect([min[0], max[0]]).toEqual([10, 14]);
    // A six-sided tube 0.05 thick around z = -0.4.
    expect(min[2]).toBeGreaterThanOrEqual(-0.45);
    expect(max[2]).toBeLessThanOrEqual(-0.35);
    expect((min[2] + max[2]) / 2).toBeCloseTo(-0.4, 2);
    expect(stage.glowing.at(-1)).toBe('tracer');
    const paint = line.material!;
    expect(paint.name).toBe('tracerMat');
    stage.effects.update(0.09);
    expect(paint.alpha).toBeCloseTo(0.5, 6);
    expect(stage.scene.getMeshByName('tracer')).not.toBeNull();
    stage.effects.update(0.09);
    expect(stage.scene.getMeshByName('tracer')).toBeNull();
    expect(stage.scene.getMaterialByName('tracerMat')).toBeNull();
  });
});

describe('fireball and shockwave', () => {
  const alpha = (name: string) => stage.mesh(name).material!.alpha;

  it('the fireball swells and fades within 0.48 s, its core lasting longer', () => {
    stage.glowing.length = 0;
    stage.effects.explosion(40, 20, 5.6, DIRT);
    const outer = stage.mesh('blastOuter');
    const core = stage.mesh('blastCore');
    expect([xyz(outer.position), xyz(core.position)]).toEqual([
      [40, 20, -0.85],
      [40, 20, -1.1],
    ]);
    expect([outer.material?.name, core.material?.name]).toEqual(['blastOuterMat', 'blastCoreMat']);
    expect([outer.isPickable, core.isPickable]).toEqual([false, false]);
    expect(stage.glowing).toEqual(['blastOuter', 'blastCore']);
    expect(outer.getBoundingInfo().boundingBox.extendSize.x).toBeCloseTo(0.5, 5);
    expect(core.getBoundingInfo().boundingBox.extendSize.x).toBeCloseTo(0.5, 5);
    stage.effects.update(0.24);
    expect(outer.scaling.x).toBeCloseTo(5.6 * 0.745, 5);
    expect(core.scaling.x).toBeCloseTo(5.6 * 0.745 * 0.59, 5);
    expect(alpha('blastOuter')).toBeCloseTo(0.25, 5);
    expect(alpha('blastCore')).toBeCloseTo(0.525, 5);
    stage.effects.update(0.24);
    expect([outer.isDisposed(), core.isDisposed()]).toEqual([true, true]);
  });

  it('even a firecracker makes a fireball one can see', () => {
    stage.effects.explosion(40, 20, 0.5, DIRT);
    stage.effects.update(0.24);
    expect(stage.mesh('blastOuter').scaling.x).toBeCloseTo(0.8 * 0.745, 5);
  });

  it('the shockwave is a thin ring facing the camera that spreads, fades and is gone after 0.35 s', () => {
    stage.effects.explosion(40, 20, 5.6, DIRT);
    const ring = stage.mesh('shockwave');
    expect(xyz(ring.position)).toEqual([40, 20, -1]);
    expect(ring.rotation.x).toBeCloseTo(Math.PI / 2, 5);
    const { extendSize } = ring.getBoundingInfo().boundingBox;
    expect([extendSize.x, extendSize.y]).toEqual([expect.closeTo(0.53, 2), expect.closeTo(0.03, 3)]);
    const paint = ring.material as StandardMaterial;
    expect([paint.name, paint.disableLighting, rgb(paint.emissiveColor)]).toEqual(['shockMat', true, [1, 0.85, 0.6]]);
    stage.effects.update(0.175);
    expect(ring.scaling.x).toBeCloseTo(0.5 + 6.72, 5);
    expect(paint.alpha).toBeCloseTo(0.5, 5);
    const dispose = vi.spyOn(ring, 'dispose');
    stage.effects.update(0.175);
    stage.effects.update(0.1);
    expect(dispose).toHaveBeenCalledTimes(1);
    expect(stage.scene.getMaterialByName('shockMat')).toBeNull();
  });
});

describe('lumps of earth', () => {
  /** One turn of the dice for every property of a lump, in the order they are rolled. */
  const dice = (sign: number) => {
    const rolls = [0.75, 0.25, 0.9, 0.2, 0.8, 0.3, 0.6, sign, 0.7, 0.1, 0.4, 0.25];
    let n = 0;
    // Babylon rolls the same dice for the ids of its objects; those rolls do not count.
    vi.spyOn(Math, 'random').mockImplementation(() => (new Error().stack?.includes('@babylonjs') ? 0.5 : rolls[n++ % rolls.length]));
  };
  const lump = (radius: number, sign = 0.5) => {
    dice(sign);
    stage.effects.explosion(40, 20, radius, DIRT, 1);
    return stage.mesh('chunk-0');
  };
  const size = (m: ReturnType<typeof lump>) => xyz(m.getBoundingInfo().boundingBox.extendSize.scale(2));

  it('are bigger the bigger the blast, up to twice as big', () => {
    // 0.16 + 0.75 x 0.24 x (radius / 2.5, at most 2); three quarters of that in height.
    expect(size(lump(2))).toEqual([0.304, 0.228, 0.304]);
    stage.effects.update(5);
    expect(size(lump(5.6))).toEqual([0.52, 0.39, 0.52]);
  });

  it('start spread out within the crater', () => {
    const { position, isPickable, material } = lump(5);
    // 0.4 and -0.3 of the radius, scaled by 0.6 and 0.4, and 0.3 of the 0.9 deep slab.
    expect(xyz(position)).toEqual([41.2, 19.4, 0.27]);
    expect(isPickable).toBe(false);
    expect(material?.name).toBe('earthChunk');
    expect(rgb((material as StandardMaterial).specularColor)).toEqual([0.08, 0.08, 0.08]);
  });

  it('fly off to either side, fall and tumble', () => {
    // 0.15 + 0.3 x 0.7 = 0.36 of a half turn, at 5 + 0.6 x (5 + 11) = 14.6 units a second.
    const angle = 0.36 * Math.PI;
    const right = lump(5);
    const [x, y] = right.position.asArray();
    stage.effects.update(0.1);
    expect(right.position.x - x).toBeCloseTo(1.46 * Math.cos(angle), 5);
    expect(right.position.y - y).toBeCloseTo(1.46 * Math.sin(angle) - 0.25, 5);
    expect(right.rotation.asArray()).toEqual([expect.closeTo(0.16, 5), expect.closeTo(-0.32, 5), expect.closeTo(-0.08, 5)]);
    stage.effects.update(5);
    const left = lump(5, 0.49);
    stage.effects.update(0.1);
    expect(left.position.x - x).toBeCloseTo(-1.46 * Math.cos(angle), 5);
  });

  it('shrink over the last 30 % of their life and are gone at its end', () => {
    const life = 1.1 + 0.25 * 0.8;
    const chunk = lump(5);
    stage.effects.update(life * 0.69);
    expect(chunk.scaling.x).toBe(1);
    stage.effects.update(life * 0.16);
    expect(chunk.scaling.x).toBeCloseTo(0.5, 5);
    stage.effects.update(5);
    const next = lump(5);
    stage.effects.update(life);
    expect(next.isDisposed()).toBe(true);
  });
});
