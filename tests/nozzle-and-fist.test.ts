// SPDX-FileCopyrightText: 2026 Marcel Petrick <mail@marcelpetrick.it>
// SPDX-License-Identifier: GPL-3.0-or-later

import { describe, expect, it } from 'vitest';
import { WATER_LEVEL, WORLD_HEIGHT, WORLD_WIDTH } from '../src/core/constants';
import { Game } from '../src/core/game';
import { Terrain } from '../src/core/terrain';
import type { WeaponId } from '../src/core/weapons';
import { config, team } from './helpers';

/** A weightless world with A1, whose turn it is, at (50, 40) and B1 at (90, 40). */
function arena(rock = false): Game {
  const terrain = new Terrain(WORLD_WIDTH, WORLD_HEIGHT, WATER_LEVEL);
  if (rock) terrain.fill(() => 2);
  const g = new Game(config([team('A', 1), team('B', 1)]), { terrain, spawns: [50, 90].map((x) => ({ x, y: 40 })) });
  terrain.gravityScale = 0;
  g.phase = 'aiming';
  return g;
}

function use(g: Game, weapon: WeaponId, aim: number): Game {
  g.buddies[0].aim = aim;
  g.teams[0].ammo[weapon] = 2;
  g.selectWeapon(weapon);
  g.drainEvents();
  g.pressFire();
  return g;
}

describe('the flamethrower', () => {
  it.each([1, -1] as const)('throws a gob every 0.055 seconds in a fixed wobble, facing %i', (facing) => {
    const g = arena();
    g.buddies[0].facing = facing;
    use(g, 'flamer', 0.3);
    const angles: number[] = [];
    for (let k = 0; k < 8; k++) {
      g.step(k === 0 ? 0 : 0.055);
      expect(g.projectiles).toHaveLength(k + 1);
      const gob = g.projectiles[k];
      expect(gob).toMatchObject({ weapon: 'fuelgob', owner: g.buddies[0].id });
      expect(Math.hypot(gob.vx, gob.vy)).toBeCloseTo(16, 9);
      // It leaves from its own nozzle position, 1.05 units along its own direction.
      expect(gob.x - 50).toBeCloseTo((gob.vx / 16) * 1.05, 9);
      expect(gob.y - 40).toBeCloseTo((gob.vy / 16) * 1.05, 9);
      angles.push(Math.atan2(gob.vy, gob.vx * facing));
    }
    const wobble = [0, 0.06, -0.06, 0.036, -0.036, 0.018, -0.018, 0];
    for (const [k, angle] of angles.entries()) expect(angle).toBeCloseTo(0.3 + wobble[k], 9);
  });

  it('swings its nozzle at 1.15 radians a second', () => {
    const aimed = (keys: Partial<Game['input']>) => {
      const g = use(arena(), 'flamer', 0.3);
      Object.assign(g.input, keys);
      g.step(0.1);
      return g.flamer?.aim;
    };
    expect(aimed({ up: true })).toBeCloseTo(0.415, 9);
    expect(aimed({ down: true })).toBeCloseTo(0.185, 9);
    expect(aimed({ up: true, down: true })).toBeCloseTo(0.3, 9);
  });

  it('throws nothing more once its fuel is spent', () => {
    const empty = use(arena(), 'flamer', 0.3);
    if (!empty.flamer) throw new Error('flamethrower did not start');
    empty.flamer.left = 0;
    empty.step(0);
    expect(empty).toMatchObject({ projectiles: [], action: null, phase: 'retreat' });
    const late = use(arena(), 'flamer', 0.3);
    late.step(4);
    expect(late).toMatchObject({ projectiles: [], action: null });
  });
});

describe('a swing', () => {
  it('lands 1.4 units along the aim and catches whoever is within 1.7 of that', () => {
    const swung = (dx: number, dy: number) => {
      const g = arena();
      // Aimed along (0.8, 0.6), the bat lands at (51.12, 40.84).
      Object.assign(g.buddies[1].body, { x: 51.12 + dx, y: 40.84 + dy, grounded: true });
      use(g, 'bat', Math.atan2(3, 4));
      const [, punch] = g.drainEvents();
      if (punch.type !== 'punch') throw new Error('no swing');
      expect(punch.x).toBeCloseTo(51.12, 9);
      expect(punch.y).toBeCloseTo(40.84, 9);
      expect(punch.hit).toBe(g.buddies[1].hp < 100);
      expect(g.buddies[1].body.grounded).toBe(!punch.hit);
      return 100 - g.buddies[1].hp;
    };
    expect([swung(1.65, 0), swung(0, 1.65)]).toEqual([25, 25]);
    expect([swung(1.75, 0), swung(0, 1.75)]).toEqual([0, 0]);
  });

  it('takes one bite out of the rock where it lands, however steep it is', () => {
    const bat = use(arena(true), 'bat', Math.PI / 2);
    expect(bat.terrain.isSolid(50, 41.5)).toBe(false);
    expect(bat.terrain.isSolid(50, 42.5)).toBe(true);
    // A flat punch bites a disc of 0.7 at 1.3 units, and no shaft.
    const punch = use(arena(true), 'punch', 0);
    expect(punch.terrain.isSolid(51.25, 40.5)).toBe(false);
    expect(punch.terrain.isSolid(52.25, 40)).toBe(true);
  });
});

describe('an uppercut into the ceiling', () => {
  it('drives a shaft 0.56 wide to either side, up to 2.91 above the buddy', () => {
    const { terrain } = use(arena(true), 'punch', Math.PI / 2);
    for (const up of [0.75, 1.25, 1.75, 2.25, 2.75]) expect(terrain.isSolid(50, 40 + up)).toBe(false);
    for (const up of [1.25, 2]) {
      expect(terrain.isSolid(50.5, 40 + up)).toBe(false);
      expect(terrain.isSolid(50.75, 40 + up)).toBe(true);
    }
    expect(terrain.isSolid(50, 43)).toBe(true);
  });

  it('follows the aim to the side the buddy faces', () => {
    const { terrain } = use(arena(true), 'punch', Math.PI / 3);
    // The last disc is 2.35 along the aim.
    const [dx, dy] = [2.35 * 0.5, 2.35 * (Math.sqrt(3) / 2)];
    expect(terrain.isSolid(50 + dx, 40 + dy)).toBe(false);
    expect(terrain.isSolid(50 - dx, 40 + dy)).toBe(true);
    expect(terrain.isSolid(50 + dx, 40 - dy)).toBe(true);
  });
});

describe('cycling through the weapons', () => {
  it('comes back to the one in hand when nothing else is in stock', () => {
    const g = arena();
    const { ammo } = g.teams[0];
    for (const id of Object.keys(ammo) as WeaponId[]) if (id !== 'bazooka') ammo[id] = 0;
    g.drainEvents();
    g.cycleWeapon();
    expect(g.drainEvents()).toEqual([{ type: 'weapon', weapon: 'bazooka' }]);
  });
});
