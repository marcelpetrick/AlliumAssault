// @vitest-environment happy-dom
// SPDX-FileCopyrightText: 2026 Marcel Petrick <mail@marcelpetrick.it>
// SPDX-License-Identifier: GPL-3.0-or-later

import type { PointLight } from '@babylonjs/core/Lights/pointLight';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { ConeParticleEmitter } from '@babylonjs/core/Particles/EmitterTypes/coneParticleEmitter';
import { ParticleSystem } from '@babylonjs/core/Particles/particleSystem';
import { describe, expect, it, vi } from 'vitest';
import { MUZZLE_OFFSET } from '../../src/core/constants';
import { createBody } from '../../src/core/physics';
import { buddyAt, effectsStage, moment } from '../support/effectsStage';
import { colorRamp, partsList, sizeRamp, xyz } from '../support/looks';
import { systemsOf } from '../support/scene';

const stage = effectsStage();
const system = (name: string) => systemsOf(stage.scene, name)[0];
const flash = () => stage.scene.getLightByName('flash') as PointLight;
/** The moment a swing of the given speed (in radians a second) is at its widest. */
const peak = (speed: number) => Math.PI / 2 / speed;
const near = (...values: number[]) => values.map((v) => expect.closeTo(v, 6) as number);

describe('crates', () => {
  const crate = (id: number) => ({ id, kind: 'weapon', body: createBody(45, 21, 0.45) });
  const sync = (dt: number, ...crates: object[]) => {
    stage.effects.syncCrates(moment({ crates }), dt);
  };

  it('spin in, overshooting on the way, within 0.45 s', () => {
    sync(0.1125, crate(1));
    const node = stage.node('crate');
    // A quarter of the way: a quarter of the size, plus 35 % of sin 45 degrees; three quarters of 6 rad left.
    expect(node.scaling.x).toBeCloseTo(0.25 * (1 + 0.35 * Math.SQRT1_2), 6);
    expect(node.rotation.y).toBeCloseTo(4.5, 6);
    sync(0.3375, crate(1));
    expect([node.scaling.x, node.rotation.y]).toEqual(near(1, 0));
  });

  it('are built anew when a crate of the same number arrives later', () => {
    sync(1, crate(1));
    sync(0);
    sync(0, crate(1));
    sync(0.1125, crate(1));
    expect(stage.scene.transformNodes.filter((n) => n.name === 'crate')).toHaveLength(1);
    expect(stage.node('crate').rotation.y).toBeCloseTo(4.5, 6);
  });
});

describe('tombstones', () => {
  const grave = (id: number) => ({ id, team: 0, name: 'Ruby', body: { ...createBody(50, 20.45, 0.45), grounded: true } });
  const sync = (dt: number, ...graves: object[]) => {
    stage.effects.syncGraves(moment({ graves, teams: [{ config: { color: '#3366cc' } }] }), dt);
  };

  it('wobble less and less for 0.8 s, growing thinner as they grow taller', () => {
    sync(0.4, grave(1));
    const { scaling } = stage.node('grave');
    // Half the time has passed, so half of the 25 % wobble is left.
    const spring = 1 + 0.125 * Math.sin(7.2);
    expect(scaling.asArray()).toEqual(near(2 - spring, spring, 1));
    sync(0.4, grave(1));
    expect(scaling.asArray()).toEqual([1, 1, 1]);
  });

  it('are built anew when one of the same number is put up later', () => {
    sync(1, grave(1));
    sync(0);
    sync(0.4, grave(1));
    expect(stage.node('grave').scaling.z).toBe(1);
    expect(stage.node('grave').scaling.y).toBeCloseTo(1 + 0.125 * Math.sin(7.2), 6);
  });
});

describe('the blowtorch', () => {
  const buddy = buddyAt(30, 21);
  const burning = moment({ activeBuddy: buddy, torch: { dx: 0.6, dy: 0.8 } });
  const out = moment({ activeBuddy: buddy, torch: null });

  it('has a long flame and a shorter, hotter core along the cut', () => {
    // 27 rad a second at its widest; the 41 rad a second flicker is somewhere on its way.
    const time = peak(27);
    const pulse = 1.09 + 0.04 * Math.sin(41 * time);
    stage.effects.updateTorch(burning, time);
    const flames = [
      { mesh: stage.mesh('torchOuter'), length: 2.8 * pulse, width: 0.9, z: -0.65, paint: 'fxFlameOuter' },
      { mesh: stage.mesh('torchInner'), length: 2.15 * pulse, width: 0.48, z: -0.82, paint: 'fxFlameInner' },
    ];
    for (const { mesh, length, width, z, paint } of flames) {
      expect(mesh.scaling.asArray()).toEqual(near(width, length, width));
      // Nozzle at 0.75 of the direction, a little above the middle; the cone hangs by its centre.
      expect(mesh.position.asArray()).toEqual(near(30.45 + 0.3 * length, 21.65 + 0.4 * length, z));
      expect(mesh.rotation.z).toBeCloseTo(Math.atan2(0.8, 0.6) - Math.PI / 2, 6);
      expect(mesh.material?.name).toBe(paint);
      expect(mesh.isEnabled()).toBe(true);
    }
    stage.effects.updateTorch(out, time);
    expect(flames.map(({ mesh }) => mesh.isEnabled())).toEqual([false, false]);
  });

  it('spits particles that cool from blue to red, spread around the cut', () => {
    const start = vi.spyOn(ParticleSystem.prototype, 'start');
    stage.effects.updateTorch(burning, 0);
    stage.effects.updateTorch(burning, 0.1);
    const sparks = system('torchFlame');
    expect(start).toHaveBeenCalledTimes(1);
    expect((sparks.emitter as Vector3).asArray()).toEqual(near(30.45, 21.65, -0.5));
    expect(sparks.direction1.asArray()).toEqual(near(0.32, 0.66, -0.3));
    expect(sparks.direction2.asArray()).toEqual(near(1.12, 1.26, 0.3));
    expect(colorRamp(sparks)).toEqual([
      [0, 0.7, 0.85, 1, 1],
      [0.3, 1, 0.75, 0.25, 1],
      [1, 1, 0.25, 0.05, 0],
    ]);
  });

  it('lights its surroundings without dimming a blast next to it', () => {
    stage.effects.updateTorch(burning, 0);
    stage.effects.update(0);
    expect(flash().intensity).toBeCloseTo(1.2, 6);
    expect(flash().position.asArray()).toEqual(near(30.45, 21.65, -1.5));
    expect(flash().range).toBe(6);
    stage.effects.ignite(40, 20);
    stage.effects.updateTorch(burning, 0);
    stage.effects.update(0);
    expect(flash().intensity).toBe(5);
  });
});

describe('the jetpack', () => {
  it('burns downwards from the back of whoever wears it', () => {
    const game = moment({ activeBuddy: buddyAt(30, 40, -1), action: { kind: 'jetpack', thrust: true } });
    stage.effects.updateJetpack(game, peak(35));
    const outer = stage.mesh('jetpackOuter');
    const core = stage.mesh('jetpackCore');
    expect(outer.scaling.asArray()).toEqual(near(0.5, 1.792, 0.5));
    expect(core.scaling.asArray()).toEqual(near(0.28, 1.232, 0.5));
    expect(outer.position.asArray()).toEqual(near(30.25, 38.704, -0.65));
    expect(core.position.asArray()).toEqual(near(30.25, 38.984, -0.75));
    expect([outer.rotation.z, core.rotation.z]).toEqual([Math.PI, Math.PI]);
  });
});

describe('the drill', () => {
  it('throws dust up in a cone that falls back, switched on once', () => {
    const start = vi.spyOn(ParticleSystem.prototype, 'start');
    const game = moment({ activeBuddy: buddyAt(30, 21), drill: {} });
    stage.effects.updateDrill(game, new Color3(0.5, 0.3, 0.2));
    stage.effects.updateDrill(game, new Color3(0.5, 0.3, 0.2));
    expect(start).toHaveBeenCalledTimes(1);
    const dust = system('drillDust');
    expect(dust.particleEmitterType).toBeInstanceOf(ConeParticleEmitter);
    expect(dust.particleEmitterType).toMatchObject({ radius: 0.5, angle: 0.9 });
    expect(xyz(dust.gravity)).toEqual([0, -20, 0]);
  });
});

describe('burning ground', () => {
  const flame = (id: number, x: number) => ({ id, x, y: 20 });
  const burn = (time: number, ...flames: object[]) => {
    stage.effects.updateFlames(moment({ flames }), time);
  };

  it('keeps the same two flames on a patch and lets them flicker', () => {
    burn(0, flame(1, 40));
    const outer = stage.mesh('groundFlameOuter-1');
    const time = 0.4;
    burn(time, flame(1, 40));
    expect(stage.mesh('groundFlameOuter-1') === outer).toBe(true);
    const height = (1.1 + 0.16 * Math.sin(7)) * (1 + 0.18 * Math.sin(12 * time + 2.3));
    const inner = stage.mesh('groundFlameInner-1');
    expect(outer.scaling.asArray()).toEqual(near(0.58, height, 0.58));
    expect(outer.position.asArray()).toEqual(near(40, 20 + height / 2, -0.65));
    expect(inner.scaling.asArray()).toEqual(near(0.28, height * 0.68, 0.28));
    expect(inner.position.asArray()).toEqual(near(40, 20 + height * 0.34, -0.82));
    expect([outer.rotation.z, inner.rotation.z]).toEqual(near(0.12 * Math.sin(3.4), 0.12 * Math.sin(3.4)));
  });

  it('starts a particle at a random patch, a little beside and above it', () => {
    burn(0, flame(1, 40), flame(2, 50));
    const born = (name: string) => {
      const rolls = [0.6, 0.75, 0.25, 0.9];
      vi.spyOn(Math, 'random').mockImplementation(() => rolls.shift() ?? 0.5);
      const ps = system(name);
      const position = new Vector3();
      ps.startPositionFunction!(ps.emitter as never, position, null as never, false);
      return position.asArray();
    };
    // Second patch, a quarter of the spread to the right, a quarter of the lift up, 0.4 of 0.8 back.
    expect(born('napalmFire')).toEqual(near(50.225, 20.0625, -0.08));
    expect(born('napalmSmoke')).toEqual(near(50.3, 21.55, -0.08));
  });

  it('gives the last flames three seconds to fade, counted from when the fire went out', () => {
    burn(0, flame(1, 40));
    const resets = [vi.spyOn(system('napalmFire'), 'reset'), vi.spyOn(system('napalmSmoke'), 'reset')];
    const calls = () => resets.map((r) => r.mock.calls.length);
    stage.effects.update(4);
    burn(4);
    expect(calls()).toEqual([0, 0]);
    stage.effects.update(3);
    burn(7);
    expect(calls()).toEqual([0, 0]);
    stage.effects.update(0.125);
    burn(7.125);
    expect(calls()).toEqual([1, 1]);
  });
});

describe('map cursors', () => {
  it('the teleport cross turns and breathes where the buddy fits', () => {
    const cross = stage.node('teleportCursor');
    stage.effects.setTeleportCursor({ x: 40, y: 25 }, true, peak(6));
    expect(cross.position.asArray()).toEqual([40, 25, -0.6]);
    expect(cross.rotation.z).toBeCloseTo(1.6 * peak(6), 6);
    expect(cross.scaling.asArray()).toEqual(near(1.07, 1.07, 1.07));
    stage.effects.setTeleportCursor({ x: 40, y: 25 }, false, peak(6));
    expect(cross.scaling.asArray()).toEqual([0.8, 0.8, 0.8]);
  });

  it('the strike crosshair breathes by a tenth', () => {
    stage.effects.setStrikeCursor({ x: 40, y: 25 }, peak(5));
    expect(stage.mesh('strikeCursor').scaling.asArray()).toEqual(near(1.1, 1.1, 1.1));
  });

  it('the reticle and the charge line up along the aim', () => {
    const game = moment({ activeBuddy: buddyAt(30, 21), phase: 'aiming', charge: 1, aimDirection: () => ({ x: -0.6, y: 0.8 }) });
    stage.effects.updateAim(game, peak(6));
    const reticle = stage.mesh('reticle');
    expect(reticle.position.asArray()).toEqual(near(30 - 2.04, 21 + 2.72, -0.8));
    expect(reticle.scaling.asArray()).toEqual(near(1.08, 1.08, 1.08));
    const dot = (k: number) => stage.mesh(`charge-${k}`).position.asArray();
    const first = MUZZLE_OFFSET + 0.35;
    expect(dot(0)).toEqual(near(30 - 0.6 * first, 21 + 0.8 * first, -0.8));
    expect(dot(13)).toEqual(near(30 - 0.6 * (first + 3.12), 21 + 0.8 * (first + 3.12), -0.8));
  });
});

describe('the bomber', () => {
  it('rocks a little, spins its propeller and leaves after six seconds', () => {
    stage.effects.plane(5, 50, 1, 20);
    const node = stage.node('plane');
    stage.effects.update(peak(3));
    expect(node.position.y).toBeCloseTo(50.004, 6);
    expect(stage.mesh('propeller').rotation.x).toBeCloseTo(40 * peak(3), 6);
    expect(node.isDisposed()).toBe(false);
  });

  it('is still there at six seconds sharp and forgotten once it is gone', () => {
    stage.effects.plane(5, 50, 1, 20);
    const node = stage.node('plane');
    stage.effects.update(6);
    expect(node.isDisposed()).toBe(false);
    stage.effects.update(0.5);
    expect(node.isDisposed()).toBe(true);
    expect(node.position.x).toBe(135);
    stage.effects.update(1);
    expect(node.position.x).toBe(135);
  });
});

describe('sheep', () => {
  const hop = (vx: number, vy: number, facing: 1 | -1 = 1) => {
    const body = { ...createBody(40, 25, 0.35), vx, vy, grounded: false };
    stage.effects.syncSheep(moment({ sheep: { id: 1, facing, body } }));
    return stage.node('sheepBody').rotation.z;
  };

  it('are drawn half again as large, looking the way they go', () => {
    hop(3, 3, -1);
    expect(stage.node('sheep').scaling.asArray()).toEqual([-1.5, 1.5, 1.5]);
  });

  it('tilt by half the angle of their flight and are level at the top of a hop', () => {
    expect(hop(3, 3)).toBeCloseTo(Math.PI / 8, 3);
    expect(hop(-3, 3)).toBeCloseTo(Math.PI / 8, 3);
    expect(hop(0, 0)).toBe(0);
  });

  it('a flying one is a sheep in a cape with its legs tucked up', () => {
    const parts = partsList(
      stage.added(() => {
        stage.effects.syncFlyer(moment({ flyer: { id: 1, x: 40, y: 30, angle: 0 } }), peak(18));
      }),
    );
    const legs = [-0.18, 0.18].flatMap((x) => [-0.12, 0.12].map((z) => `leg | 0.06 0.22 0.052 | ${x} -0.24 ${z} | 0 0 0 | fxSheepFace | scaled 1 0.5 1`));
    const puff = 'puff | 0.26 0.26 0.26';
    expect(parts).toEqual([
      'wool | 0.72 0.5 0.5 | 0 0.05 0 | 0 0 0 | fxWool',
      `${puff} | -0.25 0.2 0 | 0 0 0 | fxWool`,
      `${puff} | 0 0.26 -0.1 | 0 0 0 | fxWool`,
      `${puff} | 0.22 0.2 0.05 | 0 0 0 | fxWool`,
      `${puff} | -0.1 0.12 -0.22 | 0 0 0 | fxWool`,
      `${puff} | 0.12 0.08 0.22 | 0 0 0 | fxWool`,
      `${puff} | -0.32 0.02 0.1 | 0 0 0 | fxWool`,
      'head | 0.26 0.24 0.22 | 0.4 0.14 0 | 0 0 0 | fxSheepFace',
      'ear | 0.14 0.05 0.08 | 0.36 0.22 -0.09 | -0.36 0 0 | fxSheepFace',
      'sheepEye | 0.05 0.05 0.05 | 0.5 0.18 -0.104 | 0 0 0 | fxWool',
      'ear | 0.14 0.05 0.08 | 0.36 0.22 0.09 | 0.36 0 0 | fxSheepFace',
      'sheepEye | 0.05 0.05 0.05 | 0.5 0.18 0.004 | 0 0 0 | fxWool',
      ...legs,
      'cape | 0.55 0.04 0.42 | -0.32 0.3 0 | 0 0 0 | fxRed',
    ]);
    expect(stage.node('sheep').scaling.x).toBeCloseTo(2.1, 6);
    expect(stage.node('sheepBody').rotation.x).toBeCloseTo(0.08, 6);
  });
});

describe('a rocket trail', () => {
  const rocket = { id: 1, weapon: 'bazooka', x: 40, y: 30, vx: 10, vy: 0, age: 0 };

  it('burns white, then smokes grey and swells, and ends with the rocket', () => {
    stage.effects.syncProjectiles(moment({ projectiles: [rocket] }), 0.1);
    const trail = system('trail');
    expect([xyz(trail.direction1), xyz(trail.direction2)]).toEqual([
      [-0.2, -0.2, -0.2],
      [0.2, 0.2, 0.2],
    ]);
    expect(colorRamp(trail)).toEqual([
      [0, 1, 0.85, 0.4, 1],
      [0.15, 1, 0.5, 0.15, 0.9],
      [0.4, 0.55, 0.53, 0.5, 0.6],
      [1, 0.5, 0.5, 0.5, 0],
    ]);
    expect(sizeRamp(trail)).toEqual([
      [0, 0.25],
      [1, 0.9],
    ]);
    expect(trail.disposeOnStop).toBe(true);
    const stop = vi.spyOn(trail, 'stop');
    stage.effects.syncProjectiles(moment({ projectiles: [] }), 0.1);
    expect(stop).toHaveBeenCalledTimes(1);
  });
});
