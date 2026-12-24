// @vitest-environment happy-dom
// SPDX-FileCopyrightText: 2026 Marcel Petrick <mail@marcelpetrick.it>
// SPDX-License-Identifier: GPL-3.0-or-later

import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Scene } from '@babylonjs/core/scene';
import { afterAll, afterEach, beforeEach, beforeAll, describe, expect, it, vi } from 'vitest';
import type { Game } from '../../src/core/game';
import { WEAPON_ORDER, type WeaponId } from '../../src/core/weapons';
import { BuddyKit, BuddyView } from '../../src/render/buddyView';
import { flatGame, runUntil, team } from '../helpers';
import { HeadlessEngine } from '../support/headlessEngine';
import { seedRandom } from '../support/random';

vi.setConfig({ testTimeout: 60_000 });

let engine: HeadlessEngine;
let scene: Scene;
let kit: BuddyKit;
let game: Game;
let view: BuddyView;
const addCaster = vi.fn();

const child = (name: string) => view.root.getChildTransformNodes(false).find((n) => n.name === name)!;
const eyes = () => view.root.getChildMeshes(false).filter((m) => m.name === 'eye');
const pivot = () => child('weaponPivot');
/** The parts of whatever weapon model is showing. */
const held = () =>
  pivot()
    .getChildTransformNodes(true)
    .filter((n) => n.isEnabled())
    .flatMap((n) => n.getChildMeshes().map((m) => m.name));
/** Let the easing towards the current state finish. */
const settle = (time = 0) => {
  for (let k = 0; k < 40; k++) view.update(game, 0.05, time);
};

beforeAll(() => {
  engine = new HeadlessEngine();
});
afterAll(() => {
  engine.dispose();
});
beforeEach(() => {
  seedRandom();
  addCaster.mockClear();
  scene = new Scene(engine);
  kit = new BuddyKit(scene);
  game = flatGame([30, 60], [team('A', 1), team('B', 1)], { arsenal: 'infinite' });
  runUntil(game, () => game.phase === 'aiming');
  view = new BuddyView(scene, game.buddies[0], kit, Color3.Red(), addCaster);
});
afterEach(() => {
  scene.dispose();
  vi.restoreAllMocks();
});

describe('BuddyView', () => {
  it('wears the team colour and casts a shadow with every part', () => {
    const bandana = view.root.getChildMeshes(false).find((m) => m.name === 'bandana')!;
    expect(bandana.material).toMatchObject({ name: 'bandana', diffuseColor: Color3.Red() });
    expect(addCaster).toHaveBeenCalledTimes(view.root.getChildMeshes(false).length);
    expect(view.root.getChildMeshes(false).every((m) => !m.isPickable)).toBe(true);
  });

  it('has a model for every weapon that is held and shows only the selected one', () => {
    // Teleport is a click on the map and has nothing to hold.
    const carried = WEAPON_ORDER.filter((id) => id !== 'teleport');
    const models = new Set<string>();
    for (const id of carried) {
      game.weapon = id;
      view.update(game, 0, 0);
      expect(held(), id).not.toEqual([]);
      models.add(held().join());
    }
    expect(models.size).toBe(carried.length);
    game.weapon = 'teleport';
    view.update(game, 0, 0);
    expect(held()).toEqual([]);
  });

  it('puts the weapon away outside its own turn', () => {
    const other = new BuddyView(scene, game.buddies[1], kit, Color3.Blue(), addCaster);
    other.update(game, 0, 0);
    const shown = other.root.getChildMeshes(false).filter((m) => m.name === 'tube' && m.isEnabled());
    expect(shown).toEqual([]);
    game.phase = 'settling';
    view.update(game, 0, 0);
    expect(held()).toEqual([]);
  });

  it('follows its buddy, faces its way and aims along with it', () => {
    const buddy = game.buddies[0];
    buddy.body.x = 33;
    buddy.facing = 1;
    buddy.aim = 0.7;
    settle();
    expect([view.root.position.x, view.root.position.y]).toEqual([33, buddy.body.y]);
    expect(child('body').rotation.y).toBeCloseTo(-0.75, 3);
    expect(pivot().rotation.z).toBeCloseTo(0.7, 5);
    buddy.facing = -1;
    settle();
    expect(child('body').rotation.y).toBeCloseTo(0.75, 3);
    expect(pivot().rotation.z).toBeCloseTo(Math.PI - 0.7, 5);
    expect(pivot().rotation.x).toBe(Math.PI);
    // A backpack does not swing with the aim.
    game.weapon = 'jetpack';
    view.update(game, 0, 0);
    expect(pivot().rotation.z).toBe(0);
  });

  it('turns less towards the camera while somebody else plays', () => {
    game.activeBuddy = game.buddies[1];
    game.buddies[0].facing = 1;
    settle();
    expect(child('body').rotation.y).toBeCloseTo(-0.35, 3);
  });

  it('squashes on landing, stretches in the air and springs back', () => {
    const body = child('body');
    // At time 0 the breathing is a fixed small offset; measure against it.
    view.update(game, 0, 0);
    const rest = body.scaling.y;
    view.onLand(8);
    view.update(game, 0, 0);
    expect(body.scaling.y).toBeCloseTo(rest - 0.2, 5);
    view.onLand(1000);
    view.update(game, 0, 0);
    expect(body.scaling.y).toBeCloseTo(rest - 0.35, 5);
    settle();
    expect(body.scaling.y).toBeCloseTo(rest, 3);
    game.buddies[0].body.grounded = false;
    game.buddies[0].body.vy = -10;
    view.update(game, 0, 0);
    expect(body.scaling.y).toBeCloseTo(rest + 0.12, 2);
  });

  it('swings its feet and bobs only while walking', () => {
    const feet = () => view.root.getChildMeshes(false).filter((m) => m.name === 'foot').map((m) => m.position.z); // prettier-ignore
    view.update(game, 0.1, 0);
    expect(feet()).toEqual([-0.05, -0.05]);
    game.buddies[0].walking = true;
    view.update(game, 0.1, 0);
    const [left, right] = feet();
    expect(left + 0.05).toBeCloseTo(-(right + 0.05), 5);
    expect(left).not.toBeCloseTo(-0.05, 3);
    expect(child('body').position.y).toBeGreaterThan(-0.6);
  });

  it('winces when hurt, then opens its eyes again', () => {
    view.update(game, 0, 0.01);
    expect(eyes().map((e) => e.scaling.y)).toEqual([1.15, 1.15]);
    view.onHurt();
    view.update(game, 0.1, 0.01);
    expect(eyes().map((e) => e.scaling.y)).toEqual([0.15, 0.15]);
    expect(view.root.rotation.z).not.toBe(0);
    view.update(game, 0.4, 0.01);
    view.update(game, 0.01, 0.01);
    expect(eyes()[0].scaling.y).toBe(1.15);
    expect(view.root.rotation.z).toBe(0);
  });

  it('blinks now and then', () => {
    const closed: boolean[] = [];
    for (let k = 0; k < 600; k++) {
      view.update(game, 0.02, 0);
      closed.push(eyes()[0].scaling.y < 1);
    }
    const blinks = closed.filter((c, k) => c && !closed[k - 1]).length;
    expect(blinks).toBeGreaterThanOrEqual(2);
    expect(blinks).toBeLessThanOrEqual(6);
  });

  it('shakes and swells harder the closer the detonation', () => {
    view.update(game, 0, 0);
    const calm = child('body').scaling.y;
    view.onPanic(3);
    view.onPanic(1); // A later, shorter announcement never cuts the panic short.
    view.update(game, 0.5, 0);
    const early = child('body').scaling.y;
    view.update(game, 2, 0);
    const late = child('body').scaling.y;
    expect(early).toBeGreaterThan(calm);
    expect(late).toBeGreaterThan(early);
    view.update(game, 1, 0.3);
    view.update(game, 0.1, 0.3);
    expect(view.root.position.x).toBe(game.buddies[0].body.x);
  });

  it('hammers the drill up and down while drilling and holds it still otherwise', () => {
    game.selectWeapon('drill');
    game.pressFire();
    expect(game.phase).toBe('drilling');
    const drill = () => view.root.getChildTransformNodes(false).find((n) => n.getChildren((c) => c.name === 'drillBit').length > 0)!;
    const at = (time: number) => {
      view.update(game, 0, time);
      return drill().position.y;
    };
    // One stroke lasts an eleventh of a second: down in its first quarter, back up in the rest.
    expect(at(0)).toBeCloseTo(0, 5);
    expect(at(0.25 / 11)).toBeCloseTo(-0.13, 5);
    expect(at(0.625 / 11)).toBeCloseTo(-0.065, 5);
    game.phase = 'aiming';
    expect(at(0.25 / 11)).toBe(0);
  });

  it('is gone once the buddy is dead', () => {
    game.buddies[0].alive = false;
    view.update(game, 0.1, 0);
    expect(view.root.isEnabled()).toBe(false);
    const { x } = view.root.position;
    game.buddies[0].body.x += 5;
    view.update(game, 0.1, 0);
    expect(view.root.position.x).toBe(x);
  });

  it('takes its meshes with it but leaves the shared materials to the others', () => {
    view.dispose();
    expect(scene.meshes).toHaveLength(0);
    expect(scene.materials).toContain(kit.skin);
  });

  it.each<[WeaponId, string]>([
    ['torch', 'torching'],
    ['flamer', 'spraying'],
    ['jetpack', 'jetpacking'],
  ])('keeps the %s in hand while it runs', (weapon, phase) => {
    game.selectWeapon(weapon);
    game.pressFire();
    expect(game.phase).toBe(phase);
    view.update(game, 0, 0);
    expect(held().length).toBeGreaterThan(0);
  });
});
