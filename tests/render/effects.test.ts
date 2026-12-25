// @vitest-environment happy-dom
// SPDX-FileCopyrightText: 2026 Marcel Petrick <mail@marcelpetrick.it>
// SPDX-License-Identifier: GPL-3.0-or-later

import type { PointLight } from '@babylonjs/core/Lights/pointLight';
import type { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import type { Mesh } from '@babylonjs/core/Meshes/mesh';
import type { ParticleSystem } from '@babylonjs/core/Particles/particleSystem';
import { Scene } from '@babylonjs/core/scene';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { CrateKind } from '../../src/core/crates';
import type { Flame } from '../../src/core/fire';
import type { Game } from '../../src/core/game';
import { placeMine } from '../../src/core/mines';
import { createBody } from '../../src/core/physics';
import type { WeaponId } from '../../src/core/weapons';
import { Effects } from '../../src/render/effects';
import { flatGame, runUntil, team } from '../helpers';
import { installCanvas2d } from '../support/canvas2d';
import { HeadlessEngine } from '../support/headlessEngine';
import { seedRandom } from '../support/random';
import { meshesOf, paintingOf, systemsOf } from '../support/scene';

vi.setConfig({ testTimeout: 60_000 });

let engine: HeadlessEngine;
let scene: Scene;
let game: Game;
let effects: Effects;
const shake = vi.fn<(amount: number) => void>();
const glow = vi.fn<(mesh: Mesh) => void>();
const DIRT = new Color3(0.5, 0.3, 0.2);

const nodes = (name: string) => scene.transformNodes.filter((n) => n.name === name);
const meshes = (prefix: string) => meshesOf(scene, (name) => name.startsWith(prefix));
const mesh = (name: string) => scene.getMeshByName(name) as Mesh;
const systems = (name: string) => systemsOf(scene, name);
const at = (n: { position: Vector3 }) => [n.position.x, n.position.y];

/** Babylon only reports a stopped system as stopping while a rendered frame still has particles of it. */
const stopped = (ps: ParticleSystem) => (ps as unknown as { _stopped: boolean })._stopped;

const flame = (id: number, x: number): Flame => ({ id, x, y: 20, life: 3, bite: 1, bitesLeft: 1 });

function use(weapon: WeaponId): void {
  game.selectWeapon(weapon);
  expect(game.weapon).toBe(weapon);
  game.pressFire();
  game.releaseFire();
}
function inFlight(weapon: WeaponId, id = 500): Game['projectiles'][number] {
  const p = { id, weapon, x: 40, y: 30, vx: 10, vy: 10, radius: 0.2, bounces: 0, fuse: 3, age: 0.5, owner: 1 };
  game.projectiles.push(p);
  return p;
}

beforeAll(() => {
  engine = new HeadlessEngine();
});
afterAll(() => {
  engine.dispose();
});
beforeEach(() => {
  installCanvas2d();
  seedRandom();
  shake.mockClear();
  glow.mockClear();
  scene = new Scene(engine);
  effects = new Effects(scene, shake, glow);
  game = flatGame([30, 60], [team('A', 1), team('B', 1)], { arsenal: 'infinite' });
  runUntil(game, () => game.phase === 'aiming');
});
afterEach(() => {
  scene.dispose();
  vi.restoreAllMocks();
});

describe('blasts', () => {
  it('flash, shake and throw a shockwave, then leave nothing behind', () => {
    const before = scene.meshes.length;
    const materials = scene.materials.length;
    effects.explosion(40, 20, 2.8, DIRT);
    expect(shake).toHaveBeenCalledWith(0.25 + 2.8 * 0.15);
    expect(at(mesh('blastOuter'))).toEqual([40, 20]);
    expect(systems('burst')).toHaveLength(4);
    effects.update(0.1);
    const early = mesh('blastOuter').scaling.x;
    const flash = scene.getLightByName('flash') as PointLight;
    const bright = flash.intensity;
    expect(bright).toBeGreaterThan(1);
    effects.update(0.1);
    expect(mesh('blastOuter').scaling.x).toBeGreaterThan(early);
    expect(flash.intensity).toBeLessThan(bright);
    for (let k = 0; k < 10; k++) effects.update(0.1);
    expect(scene.meshes).toHaveLength(before);
    expect(scene.materials).toHaveLength(materials);
  });

  it('grow with their radius', () => {
    const particles = (radius: number) => {
      const mark = scene.particleSystems.length;
      effects.explosion(40, 20, radius, DIRT);
      return scene.particleSystems.slice(mark).reduce((sum, p) => sum + p.getCapacity(), 0);
    };
    expect(particles(7)).toBeGreaterThan(particles(1.4));
  });

  it('throw earth only where there was ground, more of it for more ground', () => {
    const chunks = (radius: number, solid: number) => {
      const mark = scene.meshes.length;
      effects.explosion(40, 20, radius, DIRT, solid);
      return meshes('chunk-').filter((m) => scene.meshes.indexOf(m) >= mark);
    };
    expect(chunks(2.8, 0)).toHaveLength(0);
    expect(chunks(2.8, 0.05)).toHaveLength(0);
    expect(chunks(2.8, 0.4)).toHaveLength(4);
    expect(chunks(2.8, 1)).toHaveLength(9);
    const many = chunks(10, 1);
    expect(many).toHaveLength(16);
    expect((many[0].material as StandardMaterial).diffuseColor).toBe(DIRT);
  });

  it('let the earth fly up, fall back, shrink and vanish', () => {
    effects.explosion(40, 20, 2.8, DIRT, 1);
    const chunk = mesh('chunk-0');
    const start = chunk.position.y;
    effects.update(0.05);
    expect(chunk.position.y).toBeGreaterThan(start);
    const heights: number[] = [];
    const sizes: number[] = [];
    while (!chunk.isDisposed() && heights.length < 60) {
      heights.push(chunk.position.y);
      sizes.push(chunk.scaling.x);
      effects.update(0.05);
    }
    expect(heights.length).toBeLessThan(45);
    expect(heights.at(-1)).toBeLessThan(Math.max(...heights));
    expect(sizes[0]).toBe(1);
    expect(sizes.at(-1)).toBeLessThan(0.3);
  });

  it('sweep up a particle system Babylon never finished', () => {
    effects.muzzle(40, 20);
    const [stuck] = systems('burst');
    // Longest particle life 0.3 s plus one second of grace.
    effects.update(1.2);
    expect(systems('burst')).toEqual([stuck]);
    effects.update(0.2);
    expect(systems('burst')).toEqual([]);
  });

  it('do not mind a particle system that is already gone', () => {
    effects.muzzle(40, 20);
    systems('burst')[0].dispose();
    expect(() => {
      effects.update(0.1);
      effects.update(5);
    }).not.toThrow();
  });
});

describe('one-shot effects', () => {
  it('appear where they happen', () => {
    const emitted = (show: () => void) => {
      const mark = scene.particleSystems.length;
      show();
      return scene.particleSystems.slice(mark).map((p) => (p.emitter as Vector3).asArray().slice(0, 2));
    };
    expect(emitted(() => { effects.splash(10, 3); })).toEqual([[10, 3]]); // prettier-ignore
    expect(emitted(() => { effects.muzzle(11, 4); })).toEqual([[11, 4]]); // prettier-ignore
    expect(emitted(() => { effects.punch(12, 5); })).toEqual([[12, 5]]); // prettier-ignore
    expect(shake).toHaveBeenLastCalledWith(0.3);
    expect(emitted(() => { effects.teleport(13, 6); })).toEqual([[13, 6.4]]); // prettier-ignore
    expect(emitted(() => { effects.ignite(14, 7); })).toEqual([[14, 7.3], [14, 7.3], [14, 7.3]]); // prettier-ignore
    expect(shake).toHaveBeenLastCalledWith(0.5);
  });

  it('tint a health pickup green and any other gold', () => {
    effects.pickup(10, 10, true);
    effects.pickup(10, 10, false);
    const [health, other] = systems('burst').map((p) => p.color1);
    expect(health.g).toBeGreaterThan(health.r);
    expect(other.r).toBeGreaterThan(other.b);
  });

  it('draw a tracer from muzzle to target that fades out', () => {
    effects.tracer(10, 20, 30, 24);
    const tracer = mesh('tracer');
    const box = tracer.getBoundingInfo().boundingBox;
    expect(box.minimumWorld.x).toBeCloseTo(10, 0);
    expect(box.maximumWorld.x).toBeCloseTo(30, 0);
    effects.update(0.09);
    expect(tracer.material!.alpha).toBeCloseTo(0.5, 5);
    effects.update(0.1);
    expect(tracer.isDisposed()).toBe(true);
  });

  it('fly a plane along the path the bombs are released on', () => {
    effects.plane(0, 50, 1, 20);
    effects.plane(128, 50, -1, 20);
    const [right, left] = nodes('plane');
    effects.update(2);
    expect([right.position.x, left.position.x]).toEqual([40, 88]);
    expect(Math.sign(left.scaling.x)).toBe(-1);
    effects.update(3);
    effects.update(1.5);
    expect(nodes('plane')).toHaveLength(0);
  });
});

describe('projectiles', () => {
  it.each<[WeaponId, string]>([
    ['bazooka', 'missile'],
    ['airbomb', 'missile'],
    ['mulebody', 'mule'],
    ['cluster', 'grenade'],
    ['grenade', 'grenade'],
    ['holy', 'grenade'],
    ['banana', 'banana'],
    ['bananalet', 'banana'],
    ['bomblet', 'bomblet'],
    ['ming', 'vase'],
    ['shard', 'mingShard'],
    ['fuelgob', 'fuelGob'],
  ])('%s flies as a %s and is removed with it', (weapon, model) => {
    const p = inFlight(weapon);
    effects.syncProjectiles(game, 0.1);
    const [node] = nodes(model);
    expect(at(node)).toEqual([40, 30]);
    expect(node.getChildMeshes().length).toBeGreaterThan(0);
    p.x = 42;
    effects.syncProjectiles(game, 0.1);
    expect(nodes(model)).toEqual([node]);
    expect(node.position.x).toBe(42);
    game.projectiles = [];
    effects.syncProjectiles(game, 0.1);
    expect(nodes(model)).toEqual([]);
  });

  it('point along their flight, tumble, or sway, depending on what they are', () => {
    inFlight('bazooka', 1);
    inFlight('grenade', 2);
    inFlight('mulebody', 3);
    effects.syncProjectiles(game, 0.1);
    expect(nodes('missile')[0].rotation.z).toBeCloseTo(Math.PI / 4, 5);
    expect(nodes('grenade')[0].rotation.z).toBeCloseTo(-2, 5);
    expect(nodes('mule')[0].rotation.z).toBeCloseTo(Math.sin(1.5) * 0.08, 5);
    effects.syncProjectiles(game, 0.1);
    expect(nodes('grenade')[0].rotation.z).toBeCloseTo(-4, 5);
  });

  it('leave a rocket trail hanging where the rocket ended, then clear it', () => {
    inFlight('bazooka');
    effects.syncProjectiles(game, 0.1);
    const [trail] = systems('trail');
    expect(trail.isStarted()).toBe(true);
    game.projectiles = [];
    effects.syncProjectiles(game, 0.1);
    expect((trail.emitter as Vector3).asArray()).toEqual([40, 30, 0]);
    effects.update(2);
    expect(systems('trail')).toEqual([]);
  });
});

describe('things lying about', () => {
  it.each<[CrateKind, string]>([
    ['health', 'crossH'],
    ['mystery', 'markDot'],
    ['weapon', 'band'],
  ])('a %s crate pops in with its own markings', (kind, part) => {
    game.crates = [{ id: 1, kind, weapon: null, body: createBody(45, 21, 0.45) }];
    effects.syncCrates(game, 0.05);
    const [node] = nodes('crate');
    expect(at(node)).toEqual([45, 21]);
    expect(node.getChildMeshes().map((m) => m.name)).toContain(part);
    expect(node.scaling.x).toBeLessThan(0.3);
    effects.syncCrates(game, 0.3);
    expect(node.scaling.x).toBeGreaterThan(0.9);
    expect(node.rotation.y).toBeGreaterThan(0);
    effects.syncCrates(game, 0.2);
    expect([node.scaling.x, node.rotation.y]).toEqual([1, 0]);
    game.crates = [];
    effects.syncCrates(game, 0.1);
    expect(nodes('crate')).toEqual([]);
  });

  it('a mine lamp is dark while arming, blinks when live and flashes when triggered', () => {
    const mine = placeMine(1, 1, 0, 45, 20.3);
    game.mines = [mine];
    const lit = (time: number) => {
      effects.syncMines(game, time);
      return mesh('mineLight').isEnabled();
    };
    const share = () => Array.from({ length: 200 }, (_, k) => lit(k * 0.013)).filter(Boolean).length / 200;
    expect(share()).toBe(0);
    mine.state = 'armed';
    expect(share()).toBeGreaterThan(0.5);
    mine.state = 'triggered';
    expect(share()).toBeCloseTo(0.5, 1);
    game.mines = [];
    effects.syncMines(game, 0);
    expect(nodes('mine')).toEqual([]);
  });

  it('a tombstone wobbles up from the ground with the name on it', () => {
    const body = { ...createBody(50, 20.45, 0.45), grounded: true };
    game.graves = [
      { id: 1, buddy: 1, team: 0, name: 'Ruby', body },
      { id: 2, buddy: 2, team: 1, name: 'Bartholomew the Bulb', body: { ...createBody(55, 25, 0.45), vx: 4 } },
    ];
    effects.syncGraves(game, 0.05);
    const [standing, falling] = nodes('grave');
    expect(at(standing)).toEqual([50, 20]);
    expect(standing.rotation.z).toBe(0);
    expect(falling.rotation.z).toBeCloseTo(-0.2, 5);
    expect(standing.scaling.y).not.toBe(1);
    const written = scene.textures.filter((t) => t.name === 'graveText').map((t) => paintingOf(t).texts);
    expect(written.map((lines) => lines.map((l) => l.text))).toEqual([
      ['R.I.P.', 'Ruby'],
      ['R.I.P.', 'Bartholom…'],
    ]);
    effects.syncGraves(game, 1);
    expect(standing.scaling.asArray()).toEqual([1, 1, 1]);
    game.graves = [];
    effects.syncGraves(game, 0);
    expect(nodes('grave')).toEqual([]);
    expect(scene.textures.filter((t) => t.name === 'graveText')).toEqual([]);
  });
});

describe('what is left of the others when one mine or grave goes', () => {
  /** Every surface under a node, with whether its material is still part of the scene. */
  const surfaces = (name: string) =>
    nodes(name).flatMap((node) => node.getChildMeshes().map((part) => [part.name, part.material !== null && scene.materials.includes(part.material)]));

  it('a mine keeps its shell, rim and lamp', () => {
    const [first, second] = [placeMine(1, 1, 0, 45, 20.3), placeMine(2, 1, 0, 50, 20.3)];
    game.mines = [first, second];
    effects.syncMines(game, 0);
    game.mines = [second];
    effects.syncMines(game, 0);
    expect(surfaces('mine')).toEqual([
      ['mineShell', true],
      ['mineRim', true],
      ['mineLight', true],
    ]);
  });

  it('a grave keeps its stone, and the one that goes takes its own paint with it', () => {
    const grave = (id: number) => ({ id, buddy: id, team: 0, name: 'Ruby', body: createBody(50 + id, 20.45, 0.45) });
    const own = () => ['graveTextMat', 'graveRibbon'].map((name) => scene.materials.filter((m) => m.name === name).length);
    game.graves = [grave(1), grave(2)];
    effects.syncGraves(game, 1);
    expect(own()).toEqual([2, 2]);
    game.graves = [grave(2)];
    effects.syncGraves(game, 1);
    expect(own()).toEqual([1, 1]);
    const left = surfaces('grave');
    expect(left.length).toBe(6);
    expect(left.every(([, painted]) => painted)).toBe(true);
    expect(scene.textures.filter((t) => t.name === 'graveText').length).toBe(1);
  });
});

describe('tools', () => {
  it('the rope runs from its anchor to the buddy and is rebuilt when it bends', () => {
    effects.syncRope(game);
    expect(mesh('rope')).toBeNull();
    const buddy = game.activeBuddy!;
    const line = vi.spyOn(game, 'ropeLine');
    const path = (...points: [number, number][]) => {
      line.mockReturnValue(points.map(([x, y]) => ({ x, y })));
      effects.syncRope(game);
      return mesh('rope');
    };
    const taut = path([30, 40], [buddy.body.x, buddy.body.y]);
    expect(taut.isEnabled()).toBe(true);
    expect(taut.getBoundingInfo().boundingBox.maximumWorld.y).toBeCloseTo(40, 0);
    // The same number of points moves the same mesh; a new corner needs a new one.
    expect(path([31, 40], [31, 21])).toBe(taut);
    const bent = path([30, 40], [35, 30], [31, 21]);
    expect(bent).not.toBe(taut);
    expect(taut.isDisposed()).toBe(true);
    path([30, 40]);
    expect(bent.isEnabled()).toBe(false);
  });

  it('the torch burns at the nozzle, along the cut, and goes out for good', () => {
    effects.updateTorch(game, 0);
    expect(mesh('torchOuter')).toBeNull();
    use('torch');
    effects.updateTorch(game, 0);
    const outer = mesh('torchOuter');
    const b = game.activeBuddy!.body;
    const { dx, dy } = game.torch!;
    expect(outer.isEnabled()).toBe(true);
    expect(Math.atan2(outer.position.y - b.y - 0.05, outer.position.x - b.x)).toBeCloseTo(Math.atan2(dy, dx), 5);
    const [sparks] = systems('torchFlame');
    expect(sparks.isStarted()).toBe(true);
    effects.updateTorch(game, 0.1);
    expect(systems('torchFlame')).toEqual([sparks]);
    game.action = null;
    effects.updateTorch(game, 0.2);
    expect(outer.isEnabled()).toBe(false);
    expect(stopped(sparks)).toBe(true);
    const reset = vi.spyOn(sparks, 'reset');
    effects.updateTorch(game, 0.3);
    expect(reset).not.toHaveBeenCalled();
    effects.update(3.5);
    effects.updateTorch(game, 0.3);
    expect(reset).toHaveBeenCalled();
    // Lit again after a drawn frame has seen it die, the same flame starts over.
    sparks.animate(true);
    game.phase = 'aiming';
    use('torch');
    effects.updateTorch(game, 4);
    expect(systems('torchFlame')).toEqual([sparks]);
    expect(stopped(sparks)).toBe(false);
  });

  it('the jetpack burns only while it pushes', () => {
    use('jetpack');
    effects.updateJetpack(game, 0);
    expect(meshes('jetpack')).toHaveLength(0);
    if (game.action?.kind !== 'jetpack') throw new Error('no jetpack');
    game.action.thrust = true;
    effects.updateJetpack(game, 0);
    const flames = meshes('jetpack');
    expect(flames.map((m) => [m.name, m.isEnabled()])).toEqual([
      ['jetpackOuter', true],
      ['jetpackCore', true],
    ]);
    expect(flames.every((m) => m.position.y < game.activeBuddy!.body.y)).toBe(true);
    game.action.thrust = false;
    effects.updateJetpack(game, 0);
    expect(flames.every((m) => !m.isEnabled())).toBe(true);
  });

  it('the drill throws dust from below the feet until it stops', () => {
    effects.updateDrill(game, DIRT);
    expect(systems('drillDust')).toEqual([]);
    use('drill');
    effects.updateDrill(game, DIRT);
    effects.updateDrill(game, DIRT);
    const [dust] = systems('drillDust');
    const { x, y, radius } = game.activeBuddy!.body;
    expect((dust.emitter as Vector3).asArray()).toEqual([x, y - radius, -0.5]);
    expect(dust.isStarted()).toBe(true);
    expect(shake).toHaveBeenCalledWith(0.05);
    game.action = null;
    effects.updateDrill(game, DIRT);
    expect(stopped(dust)).toBe(true);
  });
});

describe('burning ground', () => {
  it('keeps a flame on every patch and lights the middle of the fire', () => {
    game.flames = [flame(1, 40), flame(2, 50)];
    effects.updateFlames(game, 0);
    expect(meshes('groundFlameOuter').map((m) => m.position.x)).toEqual([40, 50]);
    const light = scene.getLightByName('napalmLight') as PointLight;
    expect(light.position.x).toBe(45);
    expect(light.intensity).toBeGreaterThan(1);
    expect(systems('napalmFire')[0].emitRate).toBe(220);
    game.flames = [flame(2, 50)];
    effects.updateFlames(game, 0.1);
    expect(meshes('groundFlame').map((m) => m.name)).toEqual(['groundFlameOuter-2', 'groundFlameInner-2']);
    expect(systems('napalmFire')).toHaveLength(1);
  });

  it('starts every particle over a patch that is burning now', () => {
    game.flames = [flame(1, 40)];
    effects.updateFlames(game, 0);
    game.flames = [flame(2, 90)];
    effects.updateFlames(game, 0.1);
    const born = (name: string) => {
      const position = new Vector3();
      const [ps] = systems(name);
      ps.startPositionFunction!(ps.emitter as never, position, null as never, false);
      return position;
    };
    for (let k = 0; k < 20; k++) {
      expect(Math.abs(born('napalmFire').x - 90)).toBeLessThanOrEqual(0.45);
      // Smoke rises from above the tips of the flames.
      expect(born('napalmSmoke').y).toBeGreaterThanOrEqual(21.4);
    }
    // A particle born in the frame the last patch died goes far below the map.
    game.flames = [];
    effects.updateFlames(game, 0.2);
    expect(born('napalmFire').y).toBeLessThan(-90);
  });

  it('dies down, clears its last particles, and can start again', () => {
    effects.updateFlames(game, 0);
    game.flames = [flame(1, 40)];
    effects.updateFlames(game, 0);
    const [fire] = systems('napalmFire');
    const [smoke] = systems('napalmSmoke');
    game.flames = [];
    effects.updateFlames(game, 0.1);
    expect([stopped(fire), stopped(smoke)]).toEqual([true, true]);
    expect((scene.getLightByName('napalmLight') as PointLight).intensity).toBe(0);
    expect(meshes('groundFlame')).toEqual([]);
    const reset = vi.spyOn(fire, 'reset');
    effects.update(3.5);
    effects.updateFlames(game, 0.2);
    expect(reset).toHaveBeenCalled();
    fire.animate(true);
    smoke.animate(true);
    game.flames = [flame(3, 60)];
    effects.updateFlames(game, 0.3);
    expect([stopped(fire), stopped(smoke)]).toEqual([false, false]);
    expect(systems('napalmFire')).toEqual([fire]);
  });
});

describe('sheep', () => {
  it('hops with its legs tucked in and faces the way it goes', () => {
    use('sheep');
    const sheep = game.sheep!;
    sheep.body.grounded = true;
    effects.syncSheep(game);
    const [node] = nodes('sheep');
    const leg = () => node.getChildMeshes().find((m) => m.name === 'leg')!.scaling.y;
    expect(at(node)).toEqual([sheep.body.x, sheep.body.y]);
    expect(leg()).toBe(1);
    sheep.body.grounded = false;
    sheep.body.vy = 5;
    sheep.facing = -1;
    effects.syncSheep(game);
    expect(leg()).toBe(0.6);
    expect(node.scaling.x).toBeLessThan(0);
    expect(nodes('sheepBody')[0].rotation.z).toBeGreaterThan(0);
    game.action = null;
    effects.syncSheep(game);
    expect(nodes('sheep')).toEqual([]);
  });

  it('flies caped, nose first and never upside down', () => {
    use('flysheep');
    const flyer = game.flyer!;
    flyer.angle = 0.5;
    effects.syncFlyer(game, 0);
    const [node] = nodes('sheep');
    expect(node.getChildMeshes().map((m) => m.name)).toContain('cape');
    expect(node.scaling.x).toBeGreaterThan(0);
    expect(nodes('sheepBody')[0].rotation.z).toBe(0.5);
    flyer.angle = Math.PI - 0.5;
    effects.syncFlyer(game, 0);
    expect(node.scaling.x).toBeLessThan(0);
    expect(nodes('sheepBody')[0].rotation.z).toBeCloseTo(0.5, 5);
    // A second sheep replaces the first one's model.
    flyer.id += 1;
    effects.syncFlyer(game, 0);
    expect(nodes('sheep')).toHaveLength(1);
    expect(nodes('sheep')[0]).not.toBe(node);
    game.action = null;
    effects.syncFlyer(game, 0);
    expect(nodes('sheep')).toEqual([]);
  });
});

describe('aiming aids', () => {
  const lit = () => meshes('charge-').filter((m) => m.isEnabled()).length;

  it('the reticle sits on the aim line and the charge fills up dot by dot', () => {
    effects.updateAim(game, 0);
    const reticle = mesh('reticle');
    const b = game.activeBuddy!;
    const dir = game.aimDirection(b);
    expect(reticle.isEnabled()).toBe(true);
    expect(reticle.position.x).toBeCloseTo(b.body.x + dir.x * 3.4, 5);
    expect(lit()).toBe(0);
    game.charge = 0.5;
    effects.updateAim(game, 0);
    expect(lit()).toBe(7);
    game.charge = 1;
    effects.updateAim(game, 0);
    expect(lit()).toBe(14);
    game.phase = 'settling';
    effects.updateAim(game, 0);
    expect([reticle.isEnabled(), lit()]).toEqual([false, 0]);
  });

  it('the strike crosshair reports where it stands', () => {
    expect(effects.strikeCursorAt()).toBeNull();
    effects.setStrikeCursor({ x: 40, y: 25 }, 0);
    expect(effects.strikeCursorAt()).toEqual({ x: 40, y: 25, z: -0.8 });
    effects.setStrikeCursor(null, 0);
    expect(effects.strikeCursorAt()).toBeNull();
  });

  it('the teleport cross is blue where the buddy fits and red where it does not', () => {
    const cross = scene.getTransformNodeByName('teleportCursor')!;
    const colours = () => new Set(cross.getChildMeshes().map((m) => m.material?.name));
    effects.setTeleportCursor({ x: 40, y: 25 }, true, 0);
    expect(at(cross)).toEqual([40, 25]);
    expect([...colours()]).toEqual(['fxBeacon']);
    effects.setTeleportCursor({ x: 40, y: 15 }, false, 0);
    expect([...colours()]).toEqual(['fxBeaconBad']);
    effects.setTeleportCursor(null, false, 0);
    expect(cross.isEnabled()).toBe(false);
  });
});
