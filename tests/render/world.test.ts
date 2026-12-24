// @vitest-environment happy-dom
// SPDX-FileCopyrightText: 2026 Marcel Petrick <mail@marcelpetrick.it>
// SPDX-License-Identifier: GPL-3.0-or-later

import type { Mesh } from '@babylonjs/core/Meshes/mesh';
import type { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Game, GameEvent } from '../../src/core/game';
import { createBody } from '../../src/core/physics';
import { placeMine } from '../../src/core/mines';
import { PLATFORM_MAX_ANGLE } from '../../src/core/terrain';
import type { WeaponId } from '../../src/core/weapons';
import { BuddyView } from '../../src/render/buddyView';
import { Decorations } from '../../src/render/decorations';
import { Effects } from '../../src/render/effects';
import { PlatformView } from '../../src/render/platformView';
import { THEMES } from '../../src/render/themes';
import { World } from '../../src/render/world';
import { flatGame, runUntil, team } from '../helpers';
import { installCanvas2d } from '../support/canvas2d';
import { HeadlessEngine, VIEW } from '../support/headlessEngine';
import { seedRandom } from '../support/random';

// Building the ground mesh takes most of the time it takes to build a World. It has tests of its own in
// scenery.test.ts, and main.test.ts runs the app with everything in place.
vi.mock('../../src/render/terrainView', () => ({
  TerrainView: class {
    readonly update = vi.fn();
    readonly dispose = vi.fn();
  },
}));
vi.setConfig({ testTimeout: 60_000, hookTimeout: 60_000 });

let engine: HeadlessEngine;
let game: Game;
let world: World;

const mesh = (name: string) => world.scene.getMeshByName(name) as Mesh;
const centre = { x: VIEW.width / 2, y: VIEW.height / 2 };

/** Let the camera come to rest. */
function settle(seconds = 4): void {
  for (let left = seconds; left > 1e-6; left -= 0.25) world.update(Math.min(left, 0.25));
}
function send(...events: GameEvent[]): void {
  world.handleEvents(events);
}
function aimWith(weapon: WeaponId): void {
  game.selectWeapon(weapon);
  expect(game.weapon).toBe(weapon);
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
  game = flatGame([30, 60, 90], [team('A', 2), team('B', 1)], { arsenal: 'infinite' });
  runUntil(game, () => game.phase === 'aiming');
  world = new World(engine, game, THEMES.meadow, 'low');
});
afterEach(() => {
  world.dispose();
  vi.restoreAllMocks();
});

describe('building a match', () => {
  it('casts shadows only on full graphics', () => {
    const shadowed = () => world.scene.lights.some((l) => l.getShadowGenerator() !== null);
    expect(shadowed()).toBe(false);
    world.dispose();
    world = new World(engine, game, THEMES.night, 'high');
    expect(shadowed()).toBe(true);
    expect(world.scene.fogColor).toBe(THEMES.night.fog);
    const before = world.scene.getFrameId();
    world.update(0.02);
    world.render();
    expect(world.scene.getFrameId()).toBeGreaterThan(before);
  });

  it('disposes everything it put into the scene', () => {
    const { scene } = world;
    world.dispose();
    expect(scene.isDisposed).toBe(true);
    expect(scene.meshes).toHaveLength(0);
    world = new World(engine, game, THEMES.meadow, 'low');
  });
});

describe('the marker over the active buddy', () => {
  it('floats above whoever is up, in the team colour, and hides once the shot is away', () => {
    world.update(0.1);
    const marker = mesh('marker');
    const { body } = game.activeBuddy!;
    expect(marker.isEnabled()).toBe(true);
    expect(marker.position.x).toBe(body.x);
    expect(marker.position.y).toBeGreaterThan(body.y + 2);
    const { emissiveColor } = marker.material as StandardMaterial;
    expect([emissiveColor.r, emissiveColor.g]).toEqual([0.8, 0]);
    game.phase = 'settling';
    world.update(0.1);
    expect(marker.isEnabled()).toBe(false);
  });
});

describe('screen and world', () => {
  it('pick and project are each other’s inverse', () => {
    settle();
    world.scene.render();
    const at = world.pick(300, 200)!;
    const back = world.project(at.x, at.y)!;
    expect(back.x).toBeCloseTo(300, 1);
    expect(back.y).toBeCloseTo(200, 1);
  });

  it('answer nothing for a point behind the camera or a ray that never meets the map', () => {
    settle();
    world.scene.render();
    expect(world.project(world.focusPoint.x, world.focusPoint.y, -500)).toBeNull();
    // Looking away from the map, and exactly along it.
    world.camera.setTarget(world.camera.position.add(new Vector3(0, 0, -10)));
    expect(world.pick(centre.x, centre.y)).toBeNull();
    const ray = world.scene.createPickingRay(0, 0, null, world.camera);
    ray.direction.set(1, 0, 0);
    vi.spyOn(world.scene, 'createPickingRay').mockReturnValue(ray);
    expect(world.pick(centre.x, centre.y)).toBeNull();
  });
});

describe('the camera', () => {
  it('eases to the active buddy and follows whatever is in the air first', () => {
    settle();
    expect(world.focusPoint.x).toBeCloseTo(game.activeBuddy!.body.x, 0);
    game.projectiles.push({ id: 9, weapon: 'grenade', x: 100, y: 40, vx: 0, vy: 0, radius: 0.2, bounces: 0, fuse: 3, age: 0, owner: 1 });
    settle();
    expect(world.focusPoint.x).toBeCloseTo(100, 0);
    expect(world.focusPoint.y).toBeCloseTo(40, 0);
  });

  it('leaves the player alone for a while after a drag, and never leaves the map', () => {
    settle();
    const { x } = world.focusPoint;
    world.pan(-200, 0);
    settle(3);
    expect(world.focusPoint.x).toBeGreaterThan(x + 3);
    settle(5);
    expect(world.focusPoint.x).toBeCloseTo(x, 0);
    world.pan(1e6, 1e6);
    settle(3);
    expect(world.focusPoint.x).toBeLessThan(x - 10);
    expect(world.focusPoint.x).toBeGreaterThanOrEqual(-5);
    expect(world.focusPoint.y).toBeLessThanOrEqual(game.terrain.height + 10);
    // A new turn takes the camera back at once.
    send({ type: 'turnStart', team: 0, buddy: game.activeBuddy!.id });
    settle(3);
    expect(world.focusPoint.x).toBeCloseTo(x, 0);
  });

  it('zooms within its limits', () => {
    const start = world.zoomDistance;
    world.zoom(100);
    expect(world.zoomDistance).toBeCloseTo(start * 1.12, 5);
    world.zoom(1e6);
    expect(world.zoomDistance).toBe(85);
    world.zoom(-1e6);
    expect(world.zoomDistance).toBe(12);
  });

  it('after the turn shows the buddy about to die, then whoever is still flying', () => {
    settle();
    const [first, second, third] = game.buddies;
    game.phase = 'deaths';
    third.hp = 0;
    settle();
    expect(world.focusPoint.x).toBeCloseTo(third.body.x, 0);
    third.hp = 100;
    game.phase = 'settling';
    first.body.vx = 5;
    second.body.vx = 9;
    settle();
    expect(world.focusPoint.x).toBeCloseTo(second.body.x, 0);
    first.body.vx = 0;
    second.body.vx = 0;
    settle(1);
    expect(world.focusPoint.x).toBeCloseTo(second.body.x, 0);
  });

  it('stays put when nobody is left to look at', () => {
    settle();
    const { x } = world.focusPoint;
    vi.spyOn(game, 'activeBuddy', 'get').mockReturnValue(null);
    settle(2);
    expect(world.focusPoint.x).toBeCloseTo(x, 1);
  });

  it('shakes with a blast and calms down again', () => {
    settle();
    const jitter = () => {
      world.update(0.001);
      return Math.abs(world.camera.position.x - world.focusPoint.x);
    };
    expect(jitter()).toBeLessThan(1e-3);
    send({ type: 'explosion', x: 30, y: 20, radius: 3 });
    expect(Math.max(jitter(), jitter(), jitter())).toBeGreaterThan(0.02);
    settle(3);
    expect(jitter()).toBeLessThan(1e-3);
  });
});

describe('events', () => {
  /** Where the camera looks some time after the event, before any hold runs out. */
  const drawnTo = (event: GameEvent, seconds = 0.9) => {
    send(event);
    settle(seconds);
    return world.focusPoint.x;
  };

  it('a blast throws up as much earth as there is ground around it and draws the camera', () => {
    const explosion = vi.spyOn(Effects.prototype, 'explosion');
    const clear = vi.spyOn(Decorations.prototype, 'clearAround');
    send(...[50, 10, 20].map((y): GameEvent => ({ type: 'explosion', x: 60, y, radius: 2 })));
    const [inAir, buried, onGround] = explosion.mock.calls.map((c) => c[4]!);
    expect([inAir, buried]).toEqual([0, 1]);
    expect(onGround).toBeGreaterThan(0.3);
    expect(onGround).toBeLessThan(0.7);
    expect(clear).toHaveBeenCalledTimes(3);
    settle();
    const before = world.focusPoint.x;
    // A pop is too small to look at.
    expect(drawnTo({ type: 'explosion', x: 110, y: 20, radius: 1 })).toBeCloseTo(before, 0);
    expect(drawnTo({ type: 'explosion', x: 110, y: 20, radius: 3 }, 1.5)).toBeGreaterThan(100);
    settle(6);
    expect(world.focusPoint.x).toBeCloseTo(before, 0);
  });

  it('muzzle flashes and tracers follow the look of the weapon', () => {
    const muzzle = vi.spyOn(Effects.prototype, 'muzzle');
    const tracer = vi.spyOn(Effects.prototype, 'tracer');
    const shot = (weapon: WeaponId): GameEvent => ({ type: 'shot', weapon, x0: 1, y0: 30, x1: 9, y1: 30 });
    const fire = (weapon: WeaponId): GameEvent => ({ type: 'fire', weapon, x: 5, y: 30, dx: 1, dy: 0, power: 1 });
    send(shot('minigun'), shot('shotgun'));
    expect(tracer).toHaveBeenCalledTimes(2);
    expect(tracer).toHaveBeenLastCalledWith(1, 30, 9, 30);
    expect(muzzle).toHaveBeenCalledExactlyOnceWith(1, 30);
    muzzle.mockClear();
    send(fire('bazooka'), fire('grenade'));
    expect(muzzle).toHaveBeenCalledExactlyOnceWith(5, 30);
  });

  it('a bat hit is followed, a plain punch is not', () => {
    settle();
    const { x } = world.focusPoint;
    const hit = (weapon: WeaponId): GameEvent => ({ type: 'punch', weapon, buddy: 1, x: 100, y: 21, dx: 1, dy: 0, hit: true });
    expect(drawnTo(hit('punch'), 0.5)).toBeCloseTo(x, 0);
    expect(drawnTo(hit('bat'), 0.5)).toBeGreaterThan(80);
  });

  it('buddies react to what happens to them, and unknown ones are ignored', () => {
    const land = vi.spyOn(BuddyView.prototype, 'onLand');
    const hurt = vi.spyOn(BuddyView.prototype, 'onHurt');
    const panic = vi.spyOn(BuddyView.prototype, 'onPanic');
    const { id, body } = game.buddies[2];
    for (const buddy of [id, 999]) {
      send(
        { type: 'land', buddy, speed: 7 },
        { type: 'damage', buddy, amount: 10 },
        { type: 'scorch', buddy, x: 0, y: 0 },
        { type: 'panic', buddy, seconds: 3 },
      );
    }
    expect(land).toHaveBeenCalledExactlyOnceWith(7);
    expect(hurt).toHaveBeenCalledTimes(2);
    expect(panic).toHaveBeenCalledExactlyOnceWith(3);
    settle(0.9);
    expect(Math.abs(world.focusPoint.x - body.x)).toBeLessThan(5);
  });

  it('a strike zooms out for the show and back again, unless the player zoomed meanwhile', () => {
    const plane = vi.spyOn(Effects.prototype, 'plane');
    const strike = (withPlane: boolean): GameEvent => ({
      type: 'airstrike',
      weapon: 'airstrike',
      plane: withPlane,
      target: 100,
      ground: 20,
      dir: 1,
      altitude: 60,
      startX: 0,
      speed: 30,
    });
    const before = world.zoomDistance;
    send(strike(true));
    expect(plane).toHaveBeenCalledExactlyOnceWith(0, 60, 1, 30);
    expect(world.zoomDistance).toBe(44);
    settle(2);
    expect(world.focusPoint.x).toBeGreaterThan(95);
    // A second strike on top of the first still remembers the zoom from before both.
    send(strike(false));
    expect(plane).toHaveBeenCalledTimes(1);
    settle(5);
    expect(world.zoomDistance).toBe(before);
    send(strike(false));
    world.zoom(-200);
    const chosen = world.zoomDistance;
    settle(5);
    expect(world.zoomDistance).toBe(chosen);
  });

  it('fire, water, teleports and pickups show up where they happen', () => {
    const ignite = vi.spyOn(Effects.prototype, 'ignite');
    const splash = vi.spyOn(Effects.prototype, 'splash');
    const teleport = vi.spyOn(Effects.prototype, 'teleport');
    const pickup = vi.spyOn(Effects.prototype, 'pickup');
    send({ type: 'ignite', x: 90, y: 20, flames: 4 }, { type: 'splash', x: 3, y: 2 });
    expect(ignite).toHaveBeenCalledExactlyOnceWith(90, 20);
    expect(splash).toHaveBeenCalledExactlyOnceWith(3, 2);
    settle(2);
    expect(world.focusPoint.x).toBeGreaterThan(85);
    send({ type: 'teleport', weapon: 'teleport', buddy: 1, fromX: 10, fromY: 21, x: 40, y: 22 });
    expect(teleport).toHaveBeenNthCalledWith(1, 10, 21);
    expect(teleport).toHaveBeenNthCalledWith(2, 40, 22);
    const [finder] = game.buddies;
    const found = (buddy: number, kind: 'health' | 'weapon'): GameEvent => ({
      type: 'cratePickup',
      crate: 1,
      buddy,
      kind,
      weapon: null,
      amount: 1,
      x: 0,
      y: 0,
      mystery: false,
    });
    send(found(finder.id, 'health'), found(finder.id, 'weapon'), found(999, 'weapon'));
    const { x, y } = finder.body;
    expect(pickup).toHaveBeenCalledTimes(2);
    expect(pickup).toHaveBeenNthCalledWith(1, x, y + 0.5, true);
    expect(pickup).toHaveBeenNthCalledWith(2, x, y + 0.5, false);
  });

  it('the turn intro looks at the rising water, and rather at a crate when both happen', () => {
    game.introTime = 3;
    const start: GameEvent = { type: 'turnStart', team: 0, buddy: 1 };
    const water: GameEvent = { type: 'waterRise', level: 4, x: 15 };
    send(start, water);
    settle(2);
    expect(world.focusPoint.x).toBeLessThan(17);
    send(start, { type: 'crateSpawn', crate: 1, x: 110, y: 40 }, water);
    settle(2);
    expect(world.focusPoint.x).toBeGreaterThan(105);
  });

  it('events without a picture of their own change nothing', () => {
    const count = world.scene.meshes.length;
    send({ type: 'jump', buddy: 1 }, { type: 'weapon', weapon: 'bazooka' });
    expect(world.scene.meshes).toHaveLength(count);
  });
});

describe('the mouse on the map', () => {
  it('the strike crosshair stays under the mouse while the camera moves', () => {
    aimWith('airstrike');
    expect(world.strikeCursorScreen()).toBeNull();
    world.setPointer(700, 250);
    for (let k = 0; k < 5; k++) {
      world.update(0.1);
      world.scene.updateTransformMatrix(true);
      const at = world.strikeCursorScreen()!;
      expect(at.x).toBeCloseTo(700, 0);
      expect(at.y).toBeCloseTo(250, 0);
    }
    world.setPointer(null);
    world.update(0.1);
    expect(world.strikeCursorScreen()).toBeNull();
  });

  it('a locked homing target wears the crosshair until it dies', () => {
    const cursor = vi.spyOn(Effects.prototype, 'setStrikeCursor');
    const target = game.buddies.find((b) => b.team === 1)!;
    aimWith('homing');
    world.update(0.1);
    expect(cursor.mock.lastCall![0]).toBeNull();
    expect(game.targetBuddy(target.id)).toBe(true);
    world.update(0.1);
    expect(cursor.mock.lastCall![0]).toBe(target.body);
    target.hp = 0;
    world.update(0.1);
    expect(cursor.mock.lastCall![0]).toBeNull();
  });

  it('the teleport cross says whether the buddy fits there', () => {
    const cursor = vi.spyOn(Effects.prototype, 'setTeleportCursor');
    settle();
    aimWith('teleport');
    world.update(0.1);
    expect(cursor.mock.lastCall!.slice(0, 2)).toEqual([null, false]);
    const point = (x: number, y: number) => {
      world.scene.updateTransformMatrix(true);
      const css = world.project(x, y)!;
      world.setPointer(css.x, css.y);
      world.update(0.001);
      return cursor.mock.lastCall!;
    };
    const { x } = game.activeBuddy!.body;
    const free = point(x + 6, 27);
    expect([free[0] === null, free[1]]).toEqual([false, true]);
    expect(point(x + 6, 15)[1]).toBe(false);
  });

  it('the board preview follows the mouse at the chosen tilt and knows what is in the way', () => {
    const preview = vi.spyOn(PlatformView.prototype, 'update');
    game.crates = [{ id: 1, kind: 'health', weapon: null, body: createBody(45, 21, 0.45) }];
    game.mines = [placeMine(1, 1, 0, 50, 20.3)];
    game.buddies[2].alive = false;
    aimWith('platform');
    world.update(0.1);
    expect(preview.mock.lastCall).toEqual([null, []]);
    world.setPointer(600, 200);
    world.rotatePlatform(120);
    world.update(0.1);
    const [at, occupied] = preview.mock.lastCall!;
    expect(at!.angle).toBeCloseTo(0.08, 5);
    expect(occupied).toEqual([game.buddies[0].body, game.buddies[1].body, game.crates[0].body, game.mines[0].body]);
  });

  it('a board tilts only so far', () => {
    for (let k = 0; k < 100; k++) world.rotatePlatform(1);
    expect(world.platformAngle).toBe(PLATFORM_MAX_ANGLE);
    for (let k = 0; k < 200; k++) world.rotatePlatform(-1);
    expect(world.platformAngle).toBe(-PLATFORM_MAX_ANGLE);
  });
});
