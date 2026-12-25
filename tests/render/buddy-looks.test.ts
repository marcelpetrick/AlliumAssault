// @vitest-environment happy-dom
// SPDX-FileCopyrightText: 2026 Marcel Petrick <mail@marcelpetrick.it>
// SPDX-License-Identifier: GPL-3.0-or-later

import { VertexBuffer } from '@babylonjs/core/Buffers/buffer';
import type { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Scene } from '@babylonjs/core/scene';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Buddy, Game } from '../../src/core/game';
import type { WeaponId } from '../../src/core/weapons';
import { BuddyKit, BuddyView } from '../../src/render/buddyView';
import { buddyAt, moment } from '../support/effectsStage';
import { HeadlessEngine } from '../support/headlessEngine';
import { extents, paint, partsList, rgb, xyz } from '../support/looks';

let engine: HeadlessEngine;
let scene: Scene;
let kit: BuddyKit;
let buddy: Buddy;
let view: BuddyView;
let game: Game;

const node = (name: string) => view.root.getChildTransformNodes(false).find((n) => n.name === name)!;
const meshes = (name: string) => view.root.getChildMeshes(false).filter((m) => m.name === name);
const near = (...values: number[]) => values.map((v) => expect.closeTo(v, 6) as number);
const body = () => node('body');
/** Buddy 1 breathes in as deep as it goes: 2.4 rad a second, one radian ahead. */
const INHALED = (Math.PI / 2 - 1) / 2.4;
/** ... and is exactly between two breaths. */
const RESTING = (Math.PI - 1) / 2.4;

beforeAll(() => {
  engine = new HeadlessEngine();
});
afterAll(() => {
  engine.dispose();
});
beforeEach(() => {
  // The first blink is due after 2 + 0.7 x 3 = 4.1 s, the ones after it every 4.45 s.
  vi.spyOn(Math, 'random').mockReturnValue(0.7);
  scene = new Scene(engine);
  kit = new BuddyKit(scene);
  buddy = Object.assign(buddyAt(30, 21), { aim: 0.4, walking: false });
  buddy.body.grounded = true;
  view = new BuddyView(scene, buddy, kit, Color3.Red(), vi.fn());
  game = moment({ activeBuddy: buddy, phase: 'aiming', weapon: 'bazooka' });
});
afterEach(() => {
  scene.dispose();
  vi.restoreAllMocks();
});

describe('what a buddy is painted with', () => {
  it('matches the paint chart: colour, shine and own light', () => {
    const chart = Object.values(kit)
      .filter((m): m is StandardMaterial => m !== scene)
      .map((m) => [m.name, paint(m).diffuse, rgb(m.specularColor)[0], rgb(m.emissiveColor)]);
    const own = (hex: string, share: number) => rgb(Color3.FromHexString(hex).scale(share));
    expect(chart).toEqual([
      ['skin', '#ffffff', 0.35, own('#ffffff', 0.08)],
      ['eyeWhite', '#ffffff', 0.6, own('#ffffff', 0.35)],
      ['pupil', '#1a1420', 0.9, [0, 0, 0]],
      ['sprout', '#5dbb46', 0.15, own('#5dbb46', 0.1)],
      ['cheek', '#ff8fa3', 0.1, own('#ff8fa3', 0.25)],
      ['metal', '#5b6470', 0.8, [0, 0, 0]],
      ['olive', '#58703a', 0.3, [0, 0, 0]],
      ['wood', '#7a4e2c', 0.1, [0, 0, 0]],
      ['glove', '#e0322f', 0.5, own('#e0322f', 0.1)],
      ['porcelain', '#f4f2ec', 0.35, own('#f4f2ec', 0.05)],
      ['cobalt', '#1f4fa8', 0.3, own('#1f4fa8', 0.06)],
      ['bomb', '#2f4a2a', 0.6, [0, 0, 0]],
      ['bananaSkin', '#ffd83a', 0.2, own('#ffd83a', 0.15)],
    ]);
  });
});

describe('the garlic bulb', () => {
  const bulb = () => meshes('bulb')[0];
  const vertices = () => {
    const p = bulb().getVerticesData(VertexBuffer.PositionKind)!;
    const c = bulb().getVerticesData(VertexBuffer.ColorKind)!;
    return Array.from({ length: p.length / 3 }, (_, v) => ({
      y: p[v * 3 + 1],
      radius: Math.hypot(p[v * 3], p[v * 3 + 2]),
      degrees: Math.round((Math.atan2(p[v * 3 + 2], p[v * 3]) * 180) / Math.PI),
      colour: Array.from(c.slice(v * 4, v * 4 + 4)),
    }));
  };

  it('swells above the base and tapers to a neck, with six cloves standing 5.5 % proud', () => {
    const rings = [
      [-0.6, 0],
      [-0.58, 0.3],
      [-0.45, 0.55],
      [-0.2, 0.66],
      [0.08, 0.65],
      [0.38, 0.55],
      [0.66, 0.38],
      [0.88, 0.2],
      [1.02, 0.08],
      [1.12, 0.035],
    ];
    const all = vertices();
    // 36 steps around, and two more over the first ones to close the skin.
    expect(all).toHaveLength(rings.length * 38);
    for (const [y, radius] of rings) {
      const ring = all.filter((v) => Math.abs(v.y - y) < 1e-6);
      expect(ring, `ring at ${y}`).toHaveLength(38);
      expect(Math.max(...ring.map((v) => v.radius))).toBeCloseTo(radius * 1.055, 5);
      expect(Math.min(...ring.map((v) => v.radius))).toBeCloseTo(radius * 0.945, 5);
    }
    const middle = all.filter((v) => Math.abs(v.y + 0.2) < 1e-6);
    const clove = (degrees: number) => middle.find((v) => v.degrees === degrees)!.radius;
    expect([clove(0), clove(60), clove(-120)]).toEqual([expect.closeTo(0.6963, 5), expect.closeTo(0.6963, 5), expect.closeTo(0.6963, 5)]);
    expect([clove(30), clove(-90)]).toEqual([expect.closeTo(0.6237, 5), expect.closeTo(0.6237, 5)]);
  });

  it('sends its cloves to the graphics card, not only to the copy in memory', () => {
    // Babylon ignores new vertices for a mesh that was not built to be updated.
    expect([VertexBuffer.PositionKind, VertexBuffer.NormalKind].map((kind) => bulb().getVertexBuffer(kind)?.isUpdatable())).toEqual([true, true]);
  });

  it('is ivory, blushing lavender between the cloves and towards the neck', () => {
    const colour = (y: number, degrees: number) => vertices().find((v) => Math.abs(v.y - y) < 1e-6 && v.degrees === degrees)!.colour;
    const blushed = (share: number) => [0.98 - 0.16 * share, 0.95 - 0.27 * share, 0.88 + 0.02 * share, 1].map((v) => expect.closeTo(v, 4) as number);
    expect(colour(-0.2, 0)).toEqual(blushed(0));
    expect(colour(-0.2, 30)).toEqual(blushed(0.24));
    expect(colour(0.66, 0)).toEqual(blushed((0.31 / 0.7) * 0.55));
    expect(colour(1.12, 0)).toEqual(blushed(0.55));
    expect(colour(1.12, 30)).toEqual(blushed(0.79));
  });
});

/** Name, size, position, rotation and paint of every part, by weapon. Long parts are turned a quarter. */
const ARSENAL: Partial<Record<WeaponId, string[]>> = {
  bazooka: [
    'tube | 0.24 1.4 0.234 | 0.35 0 -0.35 | 0 0 1.571 | olive',
    'rim | 0.331 0.058 0.34 | 1.02 0 -0.35 | 0 0 1.571 | glove',
    'grip | 0.1 0.25 0.1 | 0.2 -0.18 -0.35 | 0 0 0 | wood',
  ],
  grenade: ['grenade | 0.34 0.34 0.34 | 0.6 0 -0.35 | 0 0 0 | bomb', 'pin | 0.138 0.024 0.145 | 0.6 0.2 -0.35 | 0 0 0 | metal'],
  cluster: ['cluster | 0.36 0.36 0.36 | 0.6 0 -0.35 | 0 0 0 | glove', 'pin | 0.138 0.024 0.145 | 0.6 0.21 -0.35 | 0 0 0 | metal'],
  sheep: ['heldSheep | 0.44 0.32 0.32 | 0.62 0.05 -0.35 | 0 0 0 | eyeWhite', 'heldSheepHead | 0.16 0.16 0.16 | 0.88 0.12 -0.35 | 0 0 0 | pupil'],
  airstrike: ['radio | 0.22 0.34 0.14 | 0.55 0 -0.35 | 0 0 0 | olive', 'antenna | 0.025 0.4 0.022 | 0.6 0.35 -0.35 | 0 0 0 | metal'],
  bat: ['bat | 0.2 1.05 0.2 | 0.6 0.05 -0.35 | 0 0 1.571 | wood', 'batKnob | 0.1 0.1 0.1 | 0.07 0.05 -0.35 | 0 0 0 | wood'],
  torch: ['torchTank | 0.2 0.34 0.2 | 0.32 -0.05 -0.35 | 0 0 0 | glove', 'torchPipe | 0.06 0.5 0.06 | 0.62 0.02 -0.35 | 0 0 1.571 | metal'],
  minigun: [
    'minigunBarrel | 0.05 1 0.05 | 0.55 -0.02 -0.41 | 0 0 1.571 | metal',
    'minigunBarrel | 0.05 1 0.05 | 0.55 0.06 -0.35 | 0 0 1.571 | metal',
    'minigunBarrel | 0.05 1 0.05 | 0.55 -0.02 -0.29 | 0 0 1.571 | metal',
    'minigunBody | 0.34 0.22 0.2 | 0.12 0 -0.35 | 0 0 0 | olive',
  ],
  holy: ['holyBall | 0.44 0.44 0.44 | 0.62 0 -0.35 | 0 0 0 | glove', 'holyCross | 0.05 0.24 0.05 | 0.62 0.32 -0.35 | 0 0 0 | eyeWhite'],
  banana: ['heldBanana | 0.19 0.6 0.2 | 0.6 0.05 -0.35 | 0 0 1.571 | bananaSkin'],
  flysheep: ['heldFlySheep | 0.44 0.32 0.32 | 0.62 0.05 -0.35 | 0 0 0 | eyeWhite', 'heldCape | 0.3 0.03 0.3 | 0.52 0.22 -0.35 | 0 0 0 | glove'],
  mule: ['muleRadio | 0.22 0.34 0.14 | 0.55 0 -0.35 | 0 0 0 | metal', 'muleAntenna | 0.025 0.4 0.022 | 0.6 0.35 -0.35 | 0 0 0 | glove'],
  napalm: ['napalmRadio | 0.22 0.34 0.14 | 0.55 0 -0.35 | 0 0 0 | glove', 'napalmAntenna | 0.025 0.4 0.022 | 0.6 0.35 -0.35 | 0 0 0 | metal'],
  drill: ['drillBody | 0.2 0.34 0.19 | 0.32 0 -0.35 | 0 0 1.571 | glove', 'drillBit | 0.14 0.42 0.133 | 0.68 0 -0.35 | 0 0 1.571 | metal'],
  selfdestruct: ['detonator | 0.24 0.16 0.2 | 0.5 -0.05 -0.35 | 0 0 0 | metal', 'plunger | 0.12 0.1 0.114 | 0.5 0.07 -0.35 | 0 0 0 | glove'],
  shotgun: ['barrel | 0.1 1.1 0.095 | 0.5 0.03 -0.35 | 0 0 1.571 | metal', 'stock | 0.45 0.18 0.12 | 0.02 -0.03 -0.35 | 0 0 0 | wood'],
  rope: ['ropeGun | 0.14 0.5 0.133 | 0.5 0 -0.35 | 0 0 1.571 | metal', 'ropeCoil | 0.32 0.06 0.32 | 0.25 -0.12 -0.35 | 0 0 0 | wood'],
  mine: ['mineDisc | 0.42 0.14 0.409 | 0.58 0 -0.35 | 0 0 0 | metal', 'mineTrigger | 0.12 0.12 0.12 | 0.58 0.12 -0.35 | 0 0 0 | glove'],
  homing: ['homingLauncher | 0.22 0.9 0.22 | 0.5 0 -0.35 | 0 0 1.571 | metal', 'homingScope | 0.25 0.12 0.12 | 0.5 0.2 -0.35 | 0 0 0 | glove'],
  jetpack: [
    'jetpackTankL | 0.24 0.65 0.24 | -0.25 0 -0.6 | 0 0 0 | metal',
    'jetpackTankR | 0.24 0.65 0.24 | -0.25 0 -0.1 | 0 0 0 | metal',
    'jetpackHarness | 0.25 0.4 0.7 | -0.25 0.05 -0.35 | 0 0 0 | glove',
  ],
  platform: ['heldPlank | 0.9 0.12 0.5 | 0.55 0.02 -0.35 | 0 0 0 | wood', 'heldPlankEnd | 0.1 0.2 0.5 | 0.95 0.02 -0.35 | 0 0 0 | metal'],
  surrender: ['flagPole | 0.05 0.85 0.05 | 0.5 0.18 -0.35 | 0 0 1.571 | wood', 'flagCloth | 0.42 0.3 0.02 | 0.72 0.36 -0.35 | 0 0 0 | porcelain'],
  flamer: [
    'flamerTank | 0.24 0.42 0.24 | 0.08 0.06 -0.53 | 0 0 0 | metal',
    'flamerPipe | 0.08 0.72 0.076 | 0.62 0 -0.35 | 0 0 1.571 | metal',
    'flamerNozzle | 0.16 0.16 0.16 | 1 0 -0.35 | 0 0 1.571 | glove',
    'flamerPilot | 0.171 0.029 0.18 | 1.08 0 -0.35 | 0 0 1.571 | wood',
    'flamerHose | 0.05 0.3 0.05 | 0.3 0.1 -0.45 | 0 0 1.571 | wood',
  ],
  ming: [
    'heldVase | 0.36 0.42 0.36 | 0.58 0.02 -0.35 | 0 0 0 | porcelain',
    'heldVaseNeck | 0.16 0.16 0.16 | 0.58 0.28 -0.35 | 0 0 0 | porcelain',
    'heldVaseBand | 0.429 0.058 0.44 | 0.58 0.04 -0.35 | 0 0 0 | cobalt',
  ],
  punch: [
    'glove | 0.62 0.54 0.54 | 0.72 0 -0.35 | 0 0 1.571 | glove',
    'gloveThumb | 0.22 0.22 0.22 | 0.66 -0.16 -0.51 | 0 0 0 | glove',
    'gloveCuff | 0.38 0.2 0.37 | 0.42 0 -0.35 | 0 0 1.571 | eyeWhite',
    'gloveLace | 0.39 0.05 0.39 | 0.42 0 -0.35 | 0 0 1.571 | wood',
    'gloveGuard | 0.42 0.38 0.38 | 0.06 0.24 -0.55 | 0 0 0 | glove',
  ],
};

describe('the face and the clothes', () => {
  it('are put together from these parts, all of them in the shade when something stands over them', () => {
    view.update(game, 0, RESTING);
    const parts = body().getChildMeshes(false);
    expect(partsList(parts)).toEqual([
      'bulb | 1.393 1.72 1.275 | 0 0.6 0 | 0 0 0 | skin',
      'sprout | 0.1 0.55 0.1 | 0.04 1.95 0 | 0 0 -0.3 | sprout',
      'leaf | 1 1 1 | -0.12 1.9 0 | 0 0 0.7 | sprout | scaled 0.1 0.34 0.05',
      'bandana | 1.15 0.13 1.15 | 0 1.08 0 | 0.1 0 0 | bandana | scaled 1 1.3 1',
      'tail | 1 1 1 | 0.5 1.02 0.2 | 0 0 -0.82 | bandana | scaled 0.14 0.3 0.07',
      'tail | 1 1 1 | 0.6 0.88 0.2 | 0 0 -1.12 | bandana | scaled 0.14 0.3 0.07',
      'eye | 0.3 0.3 0.3 | -0.19 0.8 -0.5 | 0 0 0 | eyeWhite | scaled 0.9 1.15 0.8',
      'pupil | 0.14 0.14 0.14 | 0.03 0.01 -0.12 | 0 0 0 | pupil',
      'cheek | 0.17 0.17 0.17 | -0.36 0.58 -0.52 | 0 0 0 | cheek | scaled 1 0.6 0.4',
      'foot | 0.3 0.3 0.3 | -0.26 0.04 -0.05 | 0 0 0 | skin | scaled 1 0.5 1.35',
      'eye | 0.3 0.3 0.3 | 0.19 0.8 -0.5 | 0 0 0 | eyeWhite | scaled 0.9 1.15 0.8',
      'pupil | 0.14 0.14 0.14 | 0.03 0.01 -0.12 | 0 0 0 | pupil',
      'cheek | 0.17 0.17 0.17 | 0.36 0.58 -0.52 | 0 0 0 | cheek | scaled 1 0.6 0.4',
      'foot | 0.3 0.3 0.3 | 0.26 0.04 -0.05 | 0 0 0 | skin | scaled 1 0.5 1.35',
      'mouth | 0.235 0.059 0.044 | 0 0 0 | 0 0 0 | pupil',
    ]);
    expect(view.root.name).toBe('buddy-1');
    expect(
      view.root
        .getChildMeshes(false)
        .filter((m) => !m.receiveShadows)
        .map((m) => m.name),
    ).toEqual([]);
  });

  it('smile: the corners of the mouth are higher than its middle, right on the front of the bulb', () => {
    const mouth = meshes('mouth')[0];
    const p = mouth.getVerticesData(VertexBuffer.PositionKind)!;
    const points = Array.from({ length: p.length / 3 }, (_, v) => ({ x: p[v * 3], y: p[v * 3 + 1], z: p[v * 3 + 2] }));
    // The tube is six-sided, so its rings average out to the line it follows.
    const middle = (from: number, to: number) => {
      const ring = points.filter((v) => v.x >= from && v.x <= to);
      return ring.reduce((sum, v) => sum + v.y, 0) / ring.length;
    };
    expect(middle(-0.01, 0.01)).toBeCloseTo(0.51, 2);
    expect(middle(0.09, 0.13)).toBeGreaterThan(middle(-0.01, 0.01) + 0.01);
    expect(middle(-0.13, -0.09)).toBeGreaterThan(middle(-0.01, 0.01) + 0.01);
    const { min, max } = extents(mouth);
    expect([(min[0] + max[0]) / 2, (min[2] + max[2]) / 2]).toEqual([expect.closeTo(0, 2), expect.closeTo(-0.625, 2)]);
  });
});

describe('weapons in hand', () => {
  const shown = () =>
    view.root
      .getChildTransformNodes(false)
      .filter((n) => n.name === 'weapon' && n.isEnabled())
      .map((n) => partsList(n.getChildMeshes()));

  it('are held in front of the body, long ones lying along the aim', () => {
    expect(shown()).toEqual([]);
    for (const [weapon, parts] of Object.entries(ARSENAL)) {
      game.weapon = weapon as WeaponId;
      view.update(game, 0, 0);
      expect(shown(), weapon).toEqual([parts]);
    }
  });

  it.each(['turnStart', 'drilling'] as const)('are already out during %s', (phase) => {
    game.phase = phase;
    game.weapon = 'drill';
    view.update(game, 0, 0);
    expect(shown().map((parts) => parts.map((p) => p.split(' | ')[0]))).toEqual([['drillBody', 'drillBit']]);
  });

  it('are not turned over for a buddy that looks right', () => {
    view.update(game, 0, 0);
    expect(xyz(node('weaponPivot').rotation)).toEqual([0, 0, 0.4]);
  });
});

describe('body language', () => {
  it('turns towards its side bit by bit', () => {
    expect(body().rotation.y).toBeCloseTo(0, 10);
    view.update(game, 0.1, RESTING);
    expect(body().rotation.y).toBeCloseTo(-0.75 * (1 - Math.exp(-1)), 6);
  });

  it('breathes in: a little taller and half as much narrower', () => {
    view.update(game, 0, INHALED);
    expect(body().scaling.asArray()).toEqual(near(0.9875, 1.025, 0.9875));
    expect(body().position.y).toBe(-0.6);
  });

  it('gets wider when it lands and thinner when it flies', () => {
    view.onLand(8);
    view.update(game, 0, RESTING);
    expect(body().scaling.asArray()).toEqual(near(1.2, 0.8, 1.2));
    view.onLand(0);
    // Speed alone does not stretch it: it has to be off the ground.
    buddy.body.vy = -10;
    view.update(game, 0, RESTING);
    expect(body().scaling.asArray()).toEqual(near(1, 1, 1));
    buddy.body.grounded = false;
    view.update(game, 0, RESTING);
    expect(body().scaling.asArray()).toEqual(near(0.928, 1.12, 0.928));
  });

  it('walks at 13 rad a second from the first step on, one foot after the other', () => {
    view.update(game, 0.1, 0);
    buddy.walking = true;
    view.update(game, 0.1, 0);
    const swing = Math.sin(1.3);
    expect(body().position.y).toBeCloseTo(-0.6 + 0.09 * swing, 6);
    expect(body().rotation.z).toBeCloseTo(0.07 * swing, 6);
    expect(meshes('foot').map((f) => f.position.z)).toEqual(near(-0.05 + 0.16 * swing, -0.05 - 0.16 * swing));
  });

  it('shakes with fear, a third of it after the first of three seconds', () => {
    view.onPanic(3);
    view.update(game, 1, 0.05);
    const breath = 0.025 * Math.sin(0.12 + 1);
    expect(view.root.position.x).toBeCloseTo(30 + 0.05 * Math.sin(2.1) * (0.4 + 1 / 3), 6);
    expect(view.root.position.y).toBeCloseTo(21 + (0.04 * Math.sin(1.5)) / 3, 6);
    expect(body().scaling.asArray()).toEqual(near(1.04 - breath / 2, 1.06 + breath, 1.04 - breath / 2));
  });

  it('looks where it faces', () => {
    view.update(game, 0, 0);
    expect(meshes('pupil').map((p) => p.position.x)).toEqual([0.03, 0.03]);
    buddy.facing = -1;
    view.update(game, 0, 0);
    expect(meshes('pupil').map((p) => p.position.x)).toEqual([-0.03, -0.03]);
  });

  it('reels by up to 0.12 rad when hurt', () => {
    view.onHurt();
    view.update(game, 0, Math.PI / 120);
    expect(view.root.rotation.z).toBeCloseTo(0.12, 6);
  });

  it('does not rattle while somebody else drills', () => {
    game.phase = 'drilling';
    game.activeBuddy = buddyAt(60, 21);
    view.update(game, 0, 0.13);
    expect([view.root.position.x, view.root.position.y, view.root.rotation.z]).toEqual([30, 21, 0]);
  });
});

describe('blinking', () => {
  const open = (dt: number) => {
    view.update(game, dt, 0);
    return meshes('eye')[0].scaling.y === 1.15;
  };

  it('shuts the eyes for less than the last 0.12 s before the next blink is due', () => {
    vi.spyOn(Math, 'random').mockReturnValue(0);
    view = new BuddyView(scene, buddy, kit, Color3.Red(), vi.fn());
    // Due after two seconds; both steps are exact in binary, so this stands at 0.12 s sharp.
    expect(open(1.875)).toBe(true);
    expect(open(0.125 - 0.12)).toBe(true);
    expect(open(0.001)).toBe(false);
  });

  it('keeps them shut until the time is fully over', () => {
    vi.spyOn(Math, 'random').mockReturnValue(0);
    view = new BuddyView(scene, buddy, kit, Color3.Red(), vi.fn());
    expect([open(2), open(0)]).toEqual([false, false]);
    expect([open(0.01), open(0)]).toEqual([false, true]);
  });

  it('waits two to five and a half seconds for the next one', () => {
    expect(open(4.2)).toBe(false);
    expect(open(4.3)).toBe(true);
    expect(open(0.05)).toBe(false);
  });
});
