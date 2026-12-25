// SPDX-FileCopyrightText: 2026 Marcel Petrick <mail@marcelpetrick.it>
// SPDX-License-Identifier: GPL-3.0-or-later

import { describe, expect, it } from 'vitest';
import { simulateSheep, simulateShot } from '../src/core/ai';
import type { WeaponId } from '../src/core/weapons';
import { arena, FLAT, FLOOR, lay, OPEN_SKY, SOLID, STAND, type Rock, type Spot } from './support/aiArena';

const UP = Math.PI / 2;

/** Preview one shot of the buddy at (40, 30) unless told otherwise. */
const shoot = (
  weapon: WeaponId,
  {
    rock = OPEN_SKY,
    me = [0, 40, 30],
    others = [],
    aim = 0,
    power = 0,
    facing = 1,
    gravity = 1,
    wind = 0,
    target,
  }: Partial<{
    rock: Rock;
    me: Spot;
    others: Spot[];
    aim: number;
    power: number;
    facing: 1 | -1;
    gravity: number;
    wind: number;
    target: number;
  }> = {},
) => {
  const made = arena(rock, [me, [1, 1, 60], ...others], { gravity });
  made.game.wind = wind;
  return simulateShot(made.game, made.me, weapon, facing, aim, power, target === undefined ? undefined : made.buddies[target].id);
};

describe('previewing where a shot goes off', () => {
  it('starts at the muzzle, just over a unit from the buddy', () => {
    // Buried in rock the first fortieth of a second ends it: ten units a second, hardly any fall.
    const drop = 25 / 40 / 40;
    const right = shoot('bazooka', { rock: SOLID });
    expect(right?.x).toBeCloseTo(40 + 1.05 + 0.25, 10);
    expect(right?.y).toBeCloseTo(30 - drop, 10);
    const left = shoot('bazooka', { rock: SOLID, facing: -1 });
    expect(left?.x).toBeCloseTo(40 - 1.05 - 0.25, 10);
    const up = shoot('bazooka', { rock: SOLID, aim: UP });
    expect(up?.x).toBeCloseTo(40, 10);
    expect(up?.y).toBeCloseTo(30 + 1.05 + 0.25 - drop, 10);
  });

  it('goes off on the first living buddy or crate it touches', () => {
    // At full power the rocket covers three units in a fraction of the shooter's own safe time.
    const hit = shoot('bazooka', { others: [[1, 43, 30]], power: 1 });
    expect(hit?.x).toBeGreaterThan(42.2);
    expect(hit?.x).toBeLessThan(42.6);
    const made = arena(OPEN_SKY, [
      [0, 40, 30],
      [1, 43, 30],
    ]);
    made.buddies[1].alive = false;
    expect(simulateShot(made.game, made.me, 'bazooka', 1, 0, 1)).toBeNull();
    // A crate half a unit above the flight line is still grazed; one 0.7 above it is not.
    const crate = lay(made.game, 1, 'health', 43, 30.5);
    expect(simulateShot(made.game, made.me, 'bazooka', 1, 0, 1)?.x).toBeCloseTo(42.8, 0);
    crate.body.y = 30.7;
    expect(simulateShot(made.game, made.me, 'bazooka', 1, 0, 1)).toBeNull();
  });

  it('comes back down on the shooter once it has had time to leave', () => {
    const own = shoot('bazooka', { aim: UP });
    expect(own?.x).toBeCloseTo(40, 10);
    expect(own?.y).toBeGreaterThan(30.4);
    expect(own?.y).toBeLessThan(30.75);
  });

  it('drifts with the wind and falls with the arena, each by the weapon’s own share', () => {
    // Dropped from rest the path is a straight line: sideways to downwards as wind to gravity.
    const napalm = shoot('napalmbomb', { rock: FLAT, gravity: 0.5, wind: 1 });
    expect(napalm).not.toBeNull();
    const fallen = 30 - (napalm?.y ?? 0);
    expect(fallen).toBeCloseTo(10, 0);
    expect(((napalm?.x ?? 0) - 41.05) / fallen).toBeCloseTo((12 * 1.8) / (25 * 0.5 * 0.6), 6);
    const against = shoot('napalmbomb', { rock: FLAT, gravity: 0.5, wind: -0.5 });
    expect((41.05 - (against?.x ?? 0)) / (30 - (against?.y ?? 0))).toBeCloseTo((12 * 0.5 * 1.8) / (25 * 0.5 * 0.6), 6);
  });

  it('runs a grenade for its three seconds and no longer, resting or not', () => {
    // Straight up at a tenth of the pull, in still air: six units a second against two and a half.
    const slow = shoot('grenade', { aim: UP, gravity: 0.1 });
    expect(slow?.x).toBeCloseTo(40, 10);
    // It turns round after 2.4 and hangs there almost still, but only the fuse sets it off.
    const top = 31.05 + 6 * 2.4 - 1.25 * 2.4 * 2.4;
    const late = 31.05 + 6 * 3 - 1.25 * 9;
    expect(slow?.y).toBeLessThan(top - 0.4);
    expect(slow?.y).toBeGreaterThan(late - 0.35);
    // Thrown flat at full power it covers ninety units: one frame of the preview is one and a half.
    const fast = shoot('grenade', { me: [0, 20, 30], power: 1, gravity: 0.1 });
    expect(Math.abs((fast?.x ?? 0) - (21.05 + 90))).toBeLessThan(1.6);
  });

  it('gives a shot up once it is under water or off the map, even with time left on the fuse', () => {
    expect(shoot('grenade', { me: [0, 40, 5] })).toBeNull();
    expect(shoot('grenade', { me: [0, 120, 60], power: 1, gravity: 0.1 })).toBeNull();
    expect(shoot('grenade', { me: [0, 8, 60], power: 1, gravity: 0.1, facing: -1 })).toBeNull();
  });

  it('sets the holy grenade off where it has come to rest, not where it lands', () => {
    // A light arena: seventeen units a second at 0.8 radians against a pull of ten.
    const lobbed = shoot('holy', { rock: FLAT, me: [0, 40, STAND], aim: 0.8, power: 0.5, gravity: 0.4 });
    expect(lobbed?.y).toBeGreaterThan(FLOOR + 0.1);
    expect(lobbed?.y).toBeLessThan(FLOOR + 0.3);
    // The throw carries 28.9 units; the rest of the way is a few small hops.
    const carry = (17 * 17 * Math.sin(1.6)) / 10;
    const travelled = (lobbed?.x ?? 0) - 40 - 1.05 * Math.cos(0.8);
    expect(travelled).toBeGreaterThan(carry + 1);
    expect(travelled).toBeLessThan(carry + 16);
    // Under ordinary gravity as well, where one step of the preview pulls harder than it may still move.
    const ordinary = shoot('holy', { rock: FLAT, me: [0, 40, STAND], aim: 0.8, power: 0.5 });
    expect(ordinary?.x).toBeGreaterThan(57);
    expect(ordinary?.x).toBeLessThan(59.5);
    expect(ordinary?.y).toBeCloseTo(FLOOR + 0.2, 1);
    // Over a bottomless gap it never comes to rest at all.
    expect(shoot('holy', { aim: 0.8, power: 0.5 })).toBeNull();
  });
});

describe('previewing a homing rocket', () => {
  it('flies straight for a second and then turns to its target', () => {
    // Fired away from the target, it can only arrive because it was guided.
    const hit = shoot('homing', { others: [[1, 20, 40]], target: 2, aim: 0.5 });
    expect(Math.hypot((hit?.x ?? 0) - 20, (hit?.y ?? 0) - 40)).toBeLessThan(0.75);
  });

  it('turns in its first full second of flight', () => {
    // Nineteen twentieths of a second at ten units a second, then straight up to a target overhead.
    const turn = 41.05 + 9.5;
    const hit = shoot('homing', { rock: (_x, y) => y - 35, others: [[1, turn, 58]], target: 2, gravity: 0.5 });
    expect(hit?.y).toBeCloseTo(35, 0);
    expect(Math.abs((hit?.x ?? 0) - turn)).toBeLessThan(0.3);
  });

  it('misses without a living target to follow, and does not fail', () => {
    expect(shoot('homing', { aim: 0.5 })).toBeNull();
    const made = arena(OPEN_SKY, [
      [0, 40, 30],
      [1, 20, 40],
    ]);
    made.buddies[1].hp = 0;
    expect(simulateShot(made.game, made.me, 'homing', 1, 0.5, 0, made.buddies[1].id)).toBeNull();
  });
});

describe('previewing a sheep', () => {
  const run = (rock: Rock, me: Spot, others: Spot[], maxTime: number, gravity = 1) => {
    const made = arena(rock, [me, ...others], { gravity });
    return simulateSheep(made.game, made.me, 1, maxTime);
  };

  it('uses every moment up to the limit, but never more than its own ten seconds', () => {
    const chase: Spot[] = [[1, 125, STAND]];
    expect(run(FLAT, [0, 20, STAND], chase, 5).time).toBeCloseTo(5, 10);
    expect(run(FLAT, [0, 20, STAND], chase, 4.99).time).toBeCloseTo(4.9, 10);
    expect(run(FLAT, [0, 20, STAND], chase, 60).time).toBeCloseTo(10, 10);
  });

  it('considers a detonation every tenth of a second and keeps the first best one', () => {
    const { score, time } = run(FLAT, [0, 40, STAND], [[1, 48, STAND]], 10);
    expect(time * 10).toBeCloseTo(Math.round(time * 10), 8);
    // It hops right past the enemy, so nearly all of its 75 damage lands.
    expect(score).toBeGreaterThan(65);
    expect(score).toBeLessThanOrEqual(75);
    // Nobody to hurt: no moment is better than another.
    expect(run(FLAT, [0, 40, STAND], [], 3)).toEqual({ score: -Infinity, time: 0 });
  });

  it('is lost once it drowns or leaves the map', () => {
    // Both enemies lie further along the sheep's fall, so a sheep that went on would score better.
    const quay: Rock = (x, y) => Math.min(6 - y, 44 - x);
    const drowned = run(quay, [0, 40, 6.6], [[1, 60, -60]], 10);
    expect(drowned.time).toBeGreaterThan(0.5);
    expect(drowned.time).toBeLessThan(2.5);
    const ledge: Rock = (x, y) => Math.min(60 - y, x - 100);
    const gone = run(ledge, [0, 124, 60.6], [[1, 220, 40]], 10, 0.05);
    expect(gone.time).toBeGreaterThan(5);
    expect(gone.time).toBeLessThan(9);
  });
});
