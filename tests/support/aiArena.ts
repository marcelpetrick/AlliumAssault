// SPDX-FileCopyrightText: 2026 Marcel Petrick <mail@marcelpetrick.it>
// SPDX-License-Identifier: GPL-3.0-or-later

import { Game, type Buddy, type MatchConfig } from '../../src/core/game';
import { createBody } from '../../src/core/physics';
import { Terrain } from '../../src/core/terrain';
import { WATER_LEVEL, WORLD_HEIGHT, WORLD_WIDTH } from '../../src/core/constants';
import type { Crate, CrateKind } from '../../src/core/crates';
import type { WeaponId } from '../../src/core/weapons';
import { config, team } from '../helpers';

/** Height of the flat floor, and the centre height of a buddy standing on it. */
export const FLOOR = 20;
export const STAND = FLOOR + 0.6;

/** Rock density as a function of position: positive inside rock, negative in air. */
export type Rock = (x: number, y: number) => number;
export const FLAT: Rock = (_x, y) => FLOOR - y;
export const OPEN_SKY: Rock = () => -4;
export const SOLID: Rock = () => 4;

/** Filled fields of the shared landscapes above: many tests need one, and computing it is most of their time. */
const surveyed = new WeakMap<Rock, Float32Array>();

function landscape(rock: Rock): Terrain {
  const terrain = new Terrain(WORLD_WIDTH, WORLD_HEIGHT, WATER_LEVEL);
  const known = surveyed.get(rock);
  if (known) {
    terrain.field.set(known);
    terrain.revision++;
  } else {
    terrain.fill(rock);
    surveyed.set(rock, terrain.field.slice());
  }
  return terrain;
}

/** A buddy's team and exact centre. */
export type Spot = readonly [team: number, x: number, y: number];

/** A random source whose Gaussian draw is exactly zero: plans come back without any hand shake. */
export const steady = (): number => 1;

/** Take every weapon from a team except the given ones, with the given stock. */
export function arm(game: Game, stock: Partial<Record<WeaponId, number>>, side = 0): void {
  const ammo = game.teams[side].ammo;
  for (const id of Object.keys(ammo) as WeaponId[]) ammo[id] = stock[id] ?? 0;
}

/**
 * A match frozen in its first turn's aiming phase. Every buddy stands exactly where it was put, all
 * teams are human so that nothing moves by itself, and team 0's first buddy is active and unarmed.
 */
export function arena(
  rock: Rock,
  spots: readonly Spot[],
  overrides: Partial<MatchConfig> = {},
  factions?: number[],
): { game: Game; me: Buddy; buddies: Buddy[] } {
  const terrain = landscape(rock);
  const sides = Math.max(...spots.map(([side]) => side)) + 1;
  const teams = Array.from({ length: sides }, (_, side) => ({
    ...team('ABCD'[side], spots.filter((spot) => spot[0] === side).length),
    faction: factions?.[side],
  }));
  const game = new Game(config(teams, { crates: 0, tagTeams: factions !== undefined, ...overrides }), {
    terrain,
    spawns: spots.map((_, k) => ({ x: 10 + k, y: 30 })),
  });
  const placed = new Map<number, number>();
  const buddies = spots.map(([side, x, y]) => {
    const nth = placed.get(side) ?? 0;
    placed.set(side, nth + 1);
    const buddy = game.teams[side].buddies[nth];
    buddy.body = createBody(x, y, buddy.body.radius);
    buddy.body.grounded = true;
    return buddy;
  });
  game.buddies.splice(0, game.buddies.length, ...buddies);
  game.phase = 'aiming';
  game.turnTimeLeft = 45;
  game.activeBuddy = buddies[0];
  game.wind = 0;
  arm(game, {});
  game.drainEvents();
  return { game, me: buddies[0], buddies };
}

/** Lay a settled supply crate down at an exact spot. */
export function lay(game: Game, id: number, kind: CrateKind, x: number, y = FLOOR + 0.45): Crate {
  const crate: Crate = { id, kind, weapon: kind === 'weapon' ? 'sheep' : null, body: createBody(x, y, 0.45) };
  crate.body.grounded = true;
  game.crates.push(crate);
  return crate;
}
