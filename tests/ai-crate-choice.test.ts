// SPDX-FileCopyrightText: 2026 Marcel Petrick <mail@marcelpetrick.it>
// SPDX-License-Identifier: GPL-3.0-or-later

import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ropeRoute, walkingTime } from '../src/core/aiNavigation';
import { CRATE_WEAPONS, type CrateKind } from '../src/core/crates';
import { WEAPONS, type WeaponId } from '../src/core/weapons';
import { arena, arm, FLAT, lay, STAND } from './support/aiArena';
import { driverAt, type DriverState } from './support/aiDriver';

/**
 * Whether a crate can be reached is tested with the real physics elsewhere. Here every trip takes a
 * given time, so only the decision is left: which crate, on foot or on the rope, before or after
 * the shot.
 */
vi.mock('../src/core/aiNavigation', async (original) => ({
  ...(await original<typeof import('../src/core/aiNavigation')>()),
  walkingTime: vi.fn(),
  ropeRoute: vi.fn(),
}));

type Offer = [kind: CrateKind, dx: number, dy?: number];

interface Situation {
  hp?: number;
  left?: number;
  /** Seconds on foot, or null where only the rope would do. */
  walk?: number | null;
  /** Seconds on the rope, or null where that does not work either. */
  swing?: number | null;
  rope?: number;
  /** How many of the weapons a crate can hold the team has none of; all of them unless told. */
  short?: number;
  stock?: Partial<Record<WeaponId, number>>;
  enemyHp?: number;
  state?: Partial<DriverState>;
  airborne?: boolean;
}

/** Weapons a crate can hold, thrown ones last: searching their throws would only slow these tests down. */
const QUICK_FIRST = [...CRATE_WEAPONS].sort((a, b) => Number(WEAPONS[a].kind === 'projectile') - Number(WEAPONS[b].kind === 'projectile'));

/** Offer crates 1, 2, … at offsets from the buddy; tells which one the AI set out for. */
function choose(
  offers: Offer[],
  {
    hp = 100,
    left = 45,
    walk = 1,
    swing = null,
    rope = 0,
    short = CRATE_WEAPONS.length,
    stock = {},
    enemyHp = 100,
    state = {},
    airborne = false,
  }: Situation = {},
) {
  const { game, me, buddies } = arena(FLAT, [
    [0, 64, STAND],
    [1, 65.5, STAND],
  ]);
  arm(game, { ...Object.fromEntries(QUICK_FIRST.slice(0, CRATE_WEAPONS.length - short).map((id) => [id, 1])), rope, ...stock });
  me.hp = hp;
  buddies[1].hp = enemyHp;
  game.turnTimeLeft = left;
  offers.forEach(([kind, dx, dy = -0.15], k) => {
    const crate = lay(game, k + 1, kind, 64 + dx, STAND + dy);
    crate.body.grounded = !airborne;
  });
  vi.mocked(walkingTime).mockReturnValue(walk);
  vi.mocked(ropeRoute).mockReturnValue(swing === null ? null : { aim: 1.15, facing: -1, seconds: swing });
  vi.spyOn(game, 'skipTurn').mockReturnValue();
  const made = driverAt('easy', state);
  made.driver.update(game, 1.2);
  return { game, me, state: made.state, picked: made.state.fetch?.crate ?? made.state.swing?.crate ?? null };
}

/** The crate it sets out for, or null when it stays where it is. */
const pick = (offers: Offer[], situation: Situation = {}) => choose(offers, situation).picked;

beforeEach(() => {
  vi.clearAllMocks();
});

describe('what a crate is worth', () => {
  it('goes down by two fifths of a point per unit of distance, the first one winning a tie', () => {
    expect(
      pick([
        ['mystery', 5],
        ['mystery', -8],
      ]),
    ).toBe(1);
    expect(
      pick([
        ['mystery', -8],
        ['mystery', 5],
      ]),
    ).toBe(2);
    expect(
      pick([
        ['mystery', 5],
        ['mystery', -5],
      ]),
    ).toBe(1);
    // A buddy ten points short of full health values a health crate at 16 against 15 for a mystery.
    expect(
      pick(
        [
          ['mystery', 5],
          ['health', 7],
        ],
        { hp: 90 },
      ),
    ).toBe(2);
    expect(
      pick(
        [
          ['mystery', 5],
          ['health', 8],
        ],
        { hp: 90 },
      ),
    ).toBe(1);
  });

  it('starts at ten for health, and rises with what is missing up to the full twenty-five', () => {
    // Five points missing: 13, two less than a mystery box, or five units of walking.
    expect(
      pick(
        [
          ['mystery', 8.5],
          ['health', 3],
        ],
        { hp: 95 },
      ),
    ).toBe(2);
    expect(
      pick(
        [
          ['mystery', 7.5],
          ['health', 3],
        ],
        { hp: 95 },
      ),
    ).toBe(1);
    // Full health still leaves ten: worse than any other crate within reach.
    expect(
      pick(
        [
          ['mystery', 11.9],
          ['health', 1],
        ],
        { hp: 100 },
      ),
    ).toBe(1);
    expect(
      pick(
        [
          ['mystery', 11.9],
          ['health', 1],
        ],
        { hp: 130 },
      ),
    ).toBe(1);
    // Half dead or a quarter gone makes no difference: a weapon crate is worth 24.6 or 25.8.
    for (const hp of [75, 50, 26]) {
      expect(
        pick(
          [
            ['weapon', 5],
            ['health', 5],
          ],
          { hp, short: 8 },
        ),
        `${hp}`,
      ).toBe(2);
      expect(
        pick(
          [
            ['weapon', 5],
            ['health', 5],
          ],
          { hp, short: 9 },
        ),
        `${hp}`,
      ).toBe(1);
    }
  });

  it('puts survival first once a single crate’s worth of health is left', () => {
    expect(
      pick(
        [
          ['weapon', 1],
          ['health', 12],
        ],
        { hp: 25 },
      ),
    ).toBe(2);
    expect(
      pick(
        [
          ['weapon', 1],
          ['health', 12],
        ],
        { hp: 25.5 },
      ),
    ).toBe(1);
  });

  it('is fifteen for a weapon and 1.2 more for every special weapon the team lacks', () => {
    // Health is worth ten and 0.6 for every point missing, which brackets 19.8, 21 and all of them.
    const rather = (short: number, hp: number) =>
      pick(
        [
          ['weapon', 5],
          ['health', 5],
        ],
        { short, hp },
      ) === 1;
    expect(rather(4, 84)).toBe(true);
    expect(rather(4, 83)).toBe(false);
    expect(rather(5, 82)).toBe(true);
    expect(rather(5, 81)).toBe(false);
  });
});

describe('which crates can be reached', () => {
  it('leaves falling crates and earlier failures alone', () => {
    expect(pick([['health', 5]])).toBe(1);
    expect(pick([['health', 5]], { airborne: true })).toBeNull();
    expect(pick([['health', 5]], { state: { failedCrates: new Set([1]) } })).toBeNull();
    expect(pick([['health', 5]], { state: { failedCrates: new Set([2]) } })).toBe(1);
  });

  it('walks up to twelve units and keeps six seconds back for the attack', () => {
    expect(pick([['health', 12]])).toBe(1);
    expect(walkingTime).toHaveBeenCalledWith(expect.anything(), expect.anything(), expect.anything(), 39);
    expect(pick([['health', 12.1]])).toBeNull();
  });

  it('takes the rope where walking fails, within its reach', () => {
    const roped = (dx: number, dy: number, more: Situation = {}) => pick([['health', dx, dy]], { walk: null, swing: 1, rope: 1, ...more });
    expect(roped(5, 5)).toBe(1);
    expect(roped(26, 5)).toBe(1);
    expect(roped(26.1, 5)).toBeNull();
    expect(roped(5, -9.9)).toBe(1);
    expect(roped(5, -10.1)).toBeNull();
    expect(roped(5, 13.9)).toBe(1);
    expect(roped(5, 14.1)).toBeNull();
    // Without a rope in stock, or with three seconds or less to spare, there is no trip.
    expect(roped(5, 5, { rope: 0 })).toBeNull();
    expect(roped(5, 5, { left: 9 })).toBeNull();
    expect(roped(5, 5, { left: 9.1 })).toBe(1);
    expect(roped(5, 5, { swing: null })).toBeNull();
  });

  it('never asks for a rope route to a crate it can walk to', () => {
    expect(choose([['health', 5]], { rope: 3, swing: 1 }).state).toMatchObject({ stage: 'fetch', swing: null });
    expect(ropeRoute).not.toHaveBeenCalled();
  });

  it('counts a rope trip six points worse than a walk', () => {
    // Thirteen units to the left there is only the rope: less 5.2 for the way and six for the trip.
    const both = (near: number, short: number) =>
      pick(
        [
          ['mystery', near],
          ['weapon', -13, 5],
        ],
        { rope: 1, swing: 1, short },
      );
    // Five short is 21 - 11.2 = 9.8, against 15 - 4.8 for a mystery box twelve units off.
    expect(both(12, 5)).toBe(1);
    // Eight short is 24.6 - 11.2 = 13.4, which a mystery box four units away just loses to.
    expect(both(3.9, 8)).toBe(1);
    expect(both(4.1, 8)).toBe(2);
  });

  it('fires the hook the way the route was planned', () => {
    const { game, me, state } = choose([['health', 5, 5]], { walk: null, swing: 1, rope: 1 });
    expect(state).toMatchObject({ stage: 'swing', timer: 0, fetches: 1, swing: { crate: 1, spent: 0 } });
    expect(me).toMatchObject({ facing: -1, aim: 1.15 });
    expect(game.phase).toBe('roping');
    expect(game.rope?.state).toBe('flying');
  });
});

describe('supplies or attack first', () => {
  /** A punch next door is worth 50 points, and all of the victim's health and forty more when it kills. */
  const fetches = (situation: Situation) => {
    const { state } = choose([['health', 5]], { ...situation, stock: { punch: Infinity, ...situation.stock } });
    expect(state.stage).toBe(state.fetch ? 'fetch' : 'aim');
    return state.fetch !== null;
  };

  it('fetches what is close or vital, and otherwise lets a finishing shot go first', () => {
    // Under two seconds away: always.
    expect(fetches({ walk: 1.99, enemyHp: 10 })).toBe(true);
    expect(fetches({ walk: 2, enemyHp: 10 })).toBe(false);
    // A buddy one crate from safety goes however far it is.
    expect(fetches({ walk: 3, enemyHp: 10, hp: 25 })).toBe(true);
    expect(fetches({ walk: 3, enemyHp: 10, hp: 26 })).toBe(false);
    // Fifty points is the line between any old shot and a valuable one.
    expect(fetches({ walk: 3 })).toBe(false);
    expect(fetches({ walk: 3, stock: { punch: 0, bat: Infinity } })).toBe(true);
  });

  it('compares the two directly when there is only time for one', () => {
    // Ten points for health at full strength less two for the way, against fifty for the punch.
    expect(fetches({ walk: 10, left: 15.9 })).toBe(false);
    expect(fetches({ walk: 1, left: 7 })).toBe(false);
    expect(fetches({ walk: 1, left: 7.1 })).toBe(true);
    // A dying buddy's 83 points beat it, but not a kill worth 100.
    expect(fetches({ walk: 10, left: 15.9, hp: 20 })).toBe(true);
    expect(fetches({ walk: 10, left: 15.9, hp: 20, enemyHp: 10 })).toBe(false);
  });

  it('goes shopping twice a turn at most', () => {
    expect(choose([['health', 5]], { state: { fetches: 1 } }).state).toMatchObject({
      stage: 'fetch',
      fetches: 2,
      timer: 0,
      fetch: { crate: 1, lastX: 64, stuck: 0 },
    });
    expect(choose([['health', 5]], { state: { fetches: 2 } }).state).toMatchObject({ fetches: 2, fetch: null });
  });
});
