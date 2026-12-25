// SPDX-FileCopyrightText: 2026 Marcel Petrick <mail@marcelpetrick.it>
// SPDX-License-Identifier: GPL-3.0-or-later

import { describe, expect, it, vi } from 'vitest';
import type { AiLevel, Game } from '../src/core/game';
import { shootRope } from '../src/core/rope';
import { arena, arm, FLAT, FLOOR, lay, OPEN_SKY, STAND, type Rock, type Spot } from './support/aiArena';
import { attack, driverAt, type DriverState } from './support/aiDriver';

const keys = (game: Game): string => (['left', 'right', 'up', 'down'] as const).filter((key) => game.input[key]).join('+');

const duel: Spot[] = [
  [0, 40, STAND],
  [1, 41.5, STAND],
];

describe('steering the flying sheep', () => {
  const steer = (at: [number, number], enemies: [number, number][], rock: Rock = OPEN_SKY) => {
    const { game } = arena(rock, [[0, 10, 60], ...enemies.map(([x, y]): Spot => [1, x, y])]);
    game.action = { kind: 'flyer', flyer: { id: 1, owner: 1, x: at[0], y: at[1], angle: 0, age: 1 } };
    game.phase = 'guiding';
    const fire = vi.spyOn(game, 'pressFire').mockReturnValue();
    driverAt('hard').driver.update(game, 0.1);
    return { keys: keys(game), detonated: fire.mock.calls.length };
  };

  it('heads for the nearest enemy, and for the first of two equally near', () => {
    // Forty is ten units off to the left, eighty is thirty to the right. Cruising three above them.
    expect(
      steer(
        [50, 34],
        [
          [40, 30],
          [80, 30],
        ],
      ).keys,
    ).toBe('left');
    expect(
      steer(
        [50, 34],
        [
          [80, 30],
          [40, 30],
        ],
      ).keys,
    ).toBe('left');
    expect(
      steer(
        [50, 34],
        [
          [80, 30],
          [40, 30],
          [75, 30],
        ],
      ).keys,
    ).toBe('left');
    expect(
      steer(
        [50, 34],
        [
          [30, 30],
          [70, 30],
        ],
      ).keys,
    ).toBe('left');
    expect(
      steer(
        [50, 34],
        [
          [70, 30],
          [30, 30],
        ],
      ).keys,
    ).toBe('right');
  });

  it('goes off within one and a half units of its target', () => {
    expect(steer([50, 30], [[51.4, 30]])).toEqual({ keys: '', detonated: 1 });
    expect(steer([50, 30], [[51.5, 30]])).toEqual({ keys: 'right', detonated: 0 });
  });

  it('cruises three to five units above its target until it is six units away', () => {
    const target: [number, number] = [80, 30];
    expect(steer([50, 32.9], [target]).keys).toBe('right+up');
    expect(steer([50, 33], [target]).keys).toBe('right');
    expect(steer([50, 35], [target]).keys).toBe('right');
    expect(steer([50, 35.1], [target]).keys).toBe('right+down');
    // Six units away the dive has begun: straight at it instead of climbing first.
    expect(steer([74, 30], [target]).keys).toBe('right');
    expect(steer([73.9, 30], [target]).keys).toBe('right+up');
  });

  it('climbs over the highest ground on the way, up to the target itself', () => {
    const tower =
      (x0: number): Rock =>
      (x, y) =>
        Math.min(45 - y, 0.4 - Math.abs(x - x0));
    expect(steer([50, 40], [[70, 30]], tower(60)).keys).toBe('right+up');
    expect(steer([50, 40], [[70, 30]], tower(70)).keys).toBe('right+up');
    expect(steer([50, 40], [[70, 30]], tower(75)).keys).toBe('right+down');
    expect(steer([70, 40], [[50, 30]], tower(60)).keys).toBe('left+up');
  });

  it.each([
    [0, 'right'],
    [20, 'right'],
    [25, 'right+up'],
    [65, 'right+up'],
    [70, 'up'],
    [110, 'up'],
    [135, 'left+up'],
    [160, 'left'],
    [200, 'left'],
    [225, 'left+down'],
    [250, 'down'],
    [290, 'down'],
    [315, 'right+down'],
    [340, 'right'],
  ])('dives along the keys closest to a target at %i degrees', (degrees, pressed) => {
    const angle = (degrees * Math.PI) / 180;
    expect(steer([50, 40], [[50 + 4 * Math.cos(angle), 40 + 4 * Math.sin(angle)]]).keys).toBe(pressed);
  });
});

describe('swinging to a crate', () => {
  /** Hanging still at (40, 30) with ten units of rope, on the way to crate 1. */
  const swing = (crates: [number, number][], { spent = 0, dt = 0.1, left = 30 } = {}) => {
    const { game, me } = arena(OPEN_SKY, [
      [0, 40, 30],
      [1, 100, 30],
    ]);
    crates.forEach(([x, y], k) => lay(game, crates.length - k, 'health', x, y));
    const rope = shootRope(me.id, 40, 40, 0, 1, true);
    Object.assign(rope, { state: 'attached', pivots: [{ x: 40, y: 40 }], length: 10 });
    game.action = { kind: 'rope', rope, paid: true };
    game.phase = 'roping';
    game.turnTimeLeft = left;
    const letGo = vi.spyOn(game, 'pressFire').mockReturnValue();
    const made = driverAt('normal', { stage: 'swing', swing: { crate: 1, spent } });
    made.driver.update(game, dt);
    return { keys: keys(game), letGo: letGo.mock.calls.length, spent: made.state.swing?.spent };
  };

  it('swings and reels towards the crate it chose, not another one', () => {
    expect(swing([[48, 32]])).toEqual({ keys: 'right+up', letGo: 0, spent: 0.1 });
    expect(swing([[32, 28]]).keys).toBe('left');
    expect(swing([[40, 22]]).keys).toBe('down');
    expect(
      swing([
        [32, 28],
        [48, 32],
      ]).keys,
    ).toBe('right+up');
  });

  it('lets go above the crate', () => {
    expect(swing([[40, 28]])).toMatchObject({ keys: '', letGo: 1 });
  });

  it('gives up after seven seconds, or when only the time to attack is left', () => {
    expect(swing([[48, 32]], { spent: 6, dt: 1 })).toMatchObject({ keys: 'right+up', letGo: 0 });
    expect(swing([[48, 32]], { spent: 6.95 })).toMatchObject({ keys: '', letGo: 1 });
    expect(swing([[48, 32]], { left: 6 }).letGo).toBe(0);
    expect(swing([[48, 32]], { left: 5.9 })).toMatchObject({ keys: '', letGo: 1 });
  });

  it('thinks again once the traversal is over, and remembers a crate it did not get', () => {
    const land = (swinging: DriverState['swing'], ids: number[]) => {
      const { game } = arena(FLAT, duel);
      ids.forEach((id, k) => lay(game, id, 'health', 60 + k * 5));
      const { driver, state } = driverAt('normal', { stage: 'swing', swing: swinging });
      driver.update(game, 0.1);
      expect(state).toMatchObject({ stage: 'think', swing: null });
      expect(state.timer).toBeCloseTo(0.45, 10);
      return [...state.failedCrates];
    };
    expect(land({ crate: 7, spent: 1 }, [6, 7])).toEqual([7]);
    expect(land({ crate: 7, spent: 1 }, [6])).toEqual([]);
    expect(land(null, [6])).toEqual([]);
  });
});

describe('retreating after a shot', () => {
  const retreat = (rock: Rock, plan: DriverState['plan'], left = 4.5) => {
    const { game } = arena(rock, [
      [0, 40, STAND],
      [1, 100, STAND],
    ]);
    game.phase = 'retreat';
    game.retreatLeft = left;
    const jump = vi.spyOn(game, 'jump').mockReturnValue();
    const face = vi.spyOn(game, 'face');
    driverAt('normal', { plan }).driver.update(game, 0.1);
    return { keys: keys(game), jumps: jump.mock.calls, faced: face.mock.calls.flat() };
  };
  const step =
    (x0: number): Rock =>
    (x, y) =>
      Math.max(FLOOR - y, Math.min(0.6 - Math.abs(x - x0), FLOOR + 0.7 - y));

  it('walks away from the shot for the first second, after a contact weapon only', () => {
    expect(retreat(FLAT, attack({ facing: 1 }))).toEqual({ keys: 'left', jumps: [], faced: [] });
    expect(retreat(FLAT, attack({ facing: -1 }))).toEqual({ keys: 'right', jumps: [], faced: [] });
    expect(retreat(FLAT, attack(), 4).keys).toBe('');
    expect(retreat(FLAT, attack({ weapon: 'grenade' })).keys).toBe('');
    expect(retreat(FLAT, null).keys).toBe('');
  });

  it('goes the other way when the sea is behind it', () => {
    expect(retreat((x, y) => Math.min(FLOOR - y, x - 38), attack({ facing: 1 })).keys).toBe('right');
    expect(retreat((x, y) => Math.min(FLOOR - y, 42 - x), attack({ facing: -1 })).keys).toBe('left');
  });

  it('jumps a step on its way, but not one behind its back', () => {
    expect(retreat(step(38), attack({ facing: 1 }))).toEqual({ keys: 'left', jumps: [[false]], faced: [-1] });
    expect(retreat(step(42), attack({ facing: -1 }))).toEqual({ keys: 'right', jumps: [[false]], faced: [1] });
    expect(retreat(step(42), attack({ facing: 1 }))).toEqual({ keys: 'left', jumps: [], faced: [] });
    expect(retreat(step(38), attack({ facing: -1 }))).toEqual({ keys: 'right', jumps: [], faced: [] });
  });
});

describe('thinking', () => {
  it.each<[AiLevel, number]>([
    ['easy', 1.2],
    ['normal', 0.9],
    ['hard', 0.6],
  ])('takes %s %f seconds', (level, seconds) => {
    const { game } = arena(FLAT, duel);
    arm(game, { punch: Infinity });
    const { driver, state } = driverAt(level);
    driver.update(game, seconds - 0.01);
    expect(state.stage).toBe('think');
    const exact = driverAt(level);
    exact.driver.update(game, seconds);
    expect(exact.state).toMatchObject({ stage: 'aim', timer: 0, plan: { weapon: 'punch', facing: 1 } });
    expect(game.weapon).toBe('punch');
  });

  it('only happens while the buddy can act', () => {
    const { game } = arena(FLAT, duel);
    arm(game, { punch: Infinity });
    game.phase = 'firing';
    const { driver, state } = driverAt('normal');
    driver.update(game, 5);
    expect(state).toMatchObject({ stage: 'think', plan: null });
  });

  it('turns to the enemy, counts what it used, and locks on only with a guided weapon', () => {
    const { game, me } = arena(FLAT, [
      [0, 40, STAND],
      [1, 38.5, STAND],
    ]);
    arm(game, { punch: Infinity });
    const lock = vi.spyOn(game, 'targetBuddy');
    const { driver, state } = driverAt('normal');
    driver.update(game, 1);
    expect(me.facing).toBe(-1);
    expect([...state.history]).toEqual([['punch', 1]]);
    state.stage = 'think';
    driver.update(game, 1);
    expect([...state.history]).toEqual([['punch', 2]]);
    expect(lock).not.toHaveBeenCalled();
  });

  it('stays with a shotgun it has fired once, and does not wander off for supplies', () => {
    const { game } = arena(FLAT, duel);
    arm(game, { punch: Infinity, shotgun: 1 });
    game.weapon = 'shotgun';
    game.shotsLeft = 1;
    lay(game, 1, 'health', 38);
    const { driver, state } = driverAt('normal');
    driver.update(game, 1);
    expect(state).toMatchObject({ stage: 'aim', plan: { weapon: 'shotgun' } });
  });

  it('skips a turn that offers nothing, and a poor shot when time runs out', () => {
    // A mine is worth 40 less 8/3 per unit of distance, less 18: nothing at all 8.25 units away.
    const lays = (distance: number, left: number) => {
      const { game } = arena(FLAT, [
        [0, 40, STAND],
        [1, 40 + distance, STAND],
      ]);
      arm(game, { mine: 2 });
      game.turnTimeLeft = left;
      const skip = vi.spyOn(game, 'skipTurn').mockReturnValue();
      const { driver, state } = driverAt('easy');
      driver.update(game, 1.2);
      expect(skip.mock.calls.length).toBe(state.plan ? 0 : 1);
      return state.plan?.weapon === 'mine';
    };
    expect(lays(10, 7.9)).toBe(false);
    expect(lays(10, 8)).toBe(true);
    expect(lays(8.25, 7.9)).toBe(false);
    expect(lays(8, 7.9)).toBe(true);
    const { game } = arena(FLAT, duel);
    const skip = vi.spyOn(game, 'skipTurn').mockReturnValue();
    driverAt('easy').driver.update(game, 1.2);
    expect(skip).toHaveBeenCalledTimes(1);
  });
});

describe('looking for a better spot', () => {
  const think = (
    spots: Spot[],
    stock: Parameters<typeof arm>[1],
    { rock = FLAT, level = 'normal', left = 45 }: { rock?: Rock; level?: AiLevel; left?: number } = {},
  ) => {
    const { game } = arena(rock, spots);
    arm(game, stock);
    game.turnTimeLeft = left;
    vi.spyOn(game, 'skipTurn').mockReturnValue();
    const { driver, state } = driverAt(level);
    driver.update(game, 1.2);
    return state;
  };
  /** Five units short of the range of a shotgun. */
  const outOfRange: Spot[] = [
    [0, 40, STAND],
    [1, 75, STAND],
  ];

  it('walks five units towards an enemy it cannot reach from here', () => {
    expect(think(outOfRange, { shotgun: 2 })).toMatchObject({
      stage: 'move',
      timer: 0,
      repositioned: true,
      destination: { x: 45, y: STAND, lastX: 40, stuck: 0 },
    });
    expect(
      think(
        [
          [0, 40, STAND],
          [1, 5, STAND],
        ],
        { shotgun: 2 },
      ).destination?.x,
    ).toBe(35);
    // Equally good either way: the first one looked at.
    expect(
      think(
        [
          [0, 64, STAND],
          [1, 29, STAND],
          [1, 99, STAND],
        ],
        { shotgun: 2 },
      ).destination?.x,
    ).toBe(59);
  });

  it('does not bother on Easy or late in the turn', () => {
    expect(think(outOfRange, { shotgun: 2 }, { level: 'easy' }).stage).toBe('think');
    expect(think(outOfRange, { shotgun: 2 }, { left: 12 }).stage).toBe('think');
    expect(think(outOfRange, { shotgun: 2 }, { left: 12.1 }).stage).toBe('move');
  });

  it('does not walk off a cliff for it', () => {
    const cliff: Rock = (x, y) => Math.min(FLOOR - y, 42 - x);
    expect(think(outOfRange, { shotgun: 2 }, { rock: cliff })).toMatchObject({ stage: 'think', destination: null, repositioned: true });
  });

  it('moves only for a clearly better attack, and never away from a decent one', () => {
    const bait = (dx: number, dy = 0): Spot[] => [
      [0, 40, STAND],
      [1, 40 + dx, STAND + dy],
    ];
    // Laying a mine ten units off is worth -4.7 and five units off 8.7: thirteen better.
    expect(think(bait(10), { mine: 2 }).stage).toBe('move');
    // Up on a ledge the same walk gains only six.
    expect(think(bait(8, 10), { mine: 2 }).stage).toBe('aim');
    // Already worth 8.7, although five units further on it would be 22.
    expect(think(bait(5), { mine: 2 }).stage).toBe('aim');
  });
});

describe('walking to a better spot', () => {
  const walk = (x: number, { timer = 0, dt = 0.1, stuck = 0, lastX = 40 } = {}) => {
    const { game } = arena(FLAT, [
      [0, 40, STAND],
      [1, 100, STAND],
    ]);
    const jump = vi.spyOn(game, 'jump').mockReturnValue();
    const face = vi.spyOn(game, 'face');
    const { driver, state } = driverAt('normal', { stage: 'move', timer, destination: { x, y: STAND, lastX, stuck } });
    driver.update(game, dt);
    return { keys: keys(game), jumps: jump.mock.calls, faced: face.mock.calls.flat(), state };
  };

  it('goes the right way until it is half a unit away, for three seconds at most', () => {
    expect(walk(45)).toMatchObject({ keys: 'right', state: { stage: 'move' } });
    expect(walk(35)).toMatchObject({ keys: 'left', state: { stage: 'move' } });
    expect(walk(40.5).keys).toBe('right');
    expect(walk(40.4)).toMatchObject({ keys: '', state: { stage: 'think', timer: 0.9 } });
    expect(walk(45, { timer: 2, dt: 1 }).keys).toBe('right');
    expect(walk(45, { timer: 2, dt: 1.1 })).toMatchObject({ keys: '', state: { stage: 'think', timer: 0.9 } });
  });

  it('counts how long it has not moved, and jumps after three tenths of a second', () => {
    expect(walk(45, { stuck: 0.15 }).state.destination).toMatchObject({ stuck: 0.25, lastX: 40 });
    expect(walk(45, { stuck: 0.15 }).jumps).toEqual([]);
    expect(walk(45, { stuck: 0.25, lastX: 39.95 }).state.destination).toMatchObject({ stuck: 0, lastX: 40 });
    expect(walk(45, { stuck: 0.25 })).toMatchObject({ keys: 'right', jumps: [[false]], faced: [1] });
    expect(walk(35, { stuck: 0.25 })).toMatchObject({ keys: 'left', jumps: [[false]], faced: [-1] });
  });
});

describe('walking to a crate', () => {
  const fetch = (x: number, { timer = 0, dt = 0.1, stuck = 0, lastX = 40, left = 30, rock = FLAT } = {}) => {
    const { game } = arena(rock, [
      [0, 40, STAND],
      [1, 100, STAND],
    ]);
    lay(game, 3, 'health', x);
    game.turnTimeLeft = left;
    const jump = vi.spyOn(game, 'jump').mockReturnValue();
    const face = vi.spyOn(game, 'face');
    const { driver, state } = driverAt('normal', { stage: 'fetch', timer, fetch: { crate: 3, lastX, stuck } });
    driver.update(game, dt);
    return { keys: keys(game), jumps: jump.mock.calls, faced: face.mock.calls.flat(), state, failed: [...state.failedCrates] };
  };
  const wall =
    (x0: number): Rock =>
    (x, y) =>
      Math.max(FLOOR - y, 0.5 - Math.abs(x - x0));

  it('goes the right way, for seven seconds at most and not into the time to attack', () => {
    expect(fetch(45)).toMatchObject({ keys: 'right', failed: [], state: { stage: 'fetch' } });
    expect(fetch(35)).toMatchObject({ keys: 'left', failed: [], state: { stage: 'fetch' } });
    expect(fetch(40).keys).toBe('right');
    expect(fetch(45, { timer: 6, dt: 1 }).keys).toBe('right');
    expect(fetch(45, { timer: 6, dt: 1.1 })).toMatchObject({ keys: '', failed: [3], state: { stage: 'think', timer: 0.45 } });
    expect(fetch(45, { left: 6 }).keys).toBe('right');
    expect(fetch(45, { left: 5.9 })).toMatchObject({ keys: '', failed: [3], state: { stage: 'think', timer: 0.45 } });
  });

  it('jumps what is in its way or when it is stuck, facing the crate', () => {
    expect(fetch(45, { stuck: 0.15 }).state.fetch).toMatchObject({ stuck: 0.25, lastX: 40 });
    expect(fetch(45, { stuck: 0.25, lastX: 39.95 })).toMatchObject({ jumps: [], state: { fetch: { stuck: 0 } } });
    expect(fetch(45, { stuck: 0.25 })).toMatchObject({ jumps: [[false]], faced: [1] });
    expect(fetch(35, { stuck: 0.25 })).toMatchObject({ jumps: [[false]], faced: [-1] });
    expect(fetch(45, { rock: wall(42) })).toMatchObject({ jumps: [[false]], faced: [1] });
    expect(fetch(35, { rock: wall(38) })).toMatchObject({ jumps: [[false]], faced: [-1] });
    expect(fetch(35, { rock: wall(42) }).jumps).toEqual([]);
    expect(fetch(45, { rock: wall(38) }).jumps).toEqual([]);
  });
});

describe('aiming and firing', () => {
  const act = (fields: Partial<DriverState>, dt: number, prepare: (game: Game) => void = () => undefined) => {
    const { game, me } = arena(FLAT, duel);
    game.shotsLeft = 1;
    prepare(game);
    const fire = vi.spyOn(game, 'pressFire').mockReturnValue();
    const { driver, state } = driverAt('normal', fields);
    driver.update(game, dt);
    return { game, me, state, keys: keys(game), fired: fire.mock.calls.length };
  };

  it('turns the aim first, and fires a third of a second after thinking', () => {
    // The buddy starts out aiming at half a radian.
    expect(act({ stage: 'aim', plan: attack({ aim: 0.8 }) }, 1)).toMatchObject({ keys: 'up', fired: 0, me: { aim: 0.5 } });
    expect(act({ stage: 'aim', plan: attack({ aim: 0.2 }) }, 1)).toMatchObject({ keys: 'down', fired: 0, me: { aim: 0.5 } });
    expect(act({ stage: 'aim', plan: attack({ aim: 0.52 }) }, 0.34)).toMatchObject({ keys: '', fired: 0, me: { aim: 0.52 }, state: { stage: 'aim' } });
    expect(act({ stage: 'aim', plan: attack({ aim: 0.48 }) }, 0.35)).toMatchObject({ fired: 1, me: { aim: 0.48 }, state: { stage: 'wait', timer: 0 } });
    expect(act({ stage: 'aim', plan: attack({ aim: 0.5, weapon: 'bazooka' }) }, 0.35)).toMatchObject({ fired: 1, state: { stage: 'fire', timer: 0 } });
  });

  it('calls a strike on its target from the side it planned, or from its own', () => {
    const call = (strikeDir?: 1 | -1) =>
      act({ stage: 'aim', plan: attack({ weapon: 'airstrike', aim: 0.5, facing: 1, target: 80, strikeDir }) }, 0.35, (game) => {
        arm(game, { airstrike: 1 });
        game.weapon = 'airstrike';
      });
    const planned = call(-1);
    expect(planned.fired).toBe(0);
    expect(planned.state.stage).toBe('wait');
    expect(planned.game.drainEvents()).toMatchObject([{ type: 'airstrike', target: 80, dir: -1 }]);
    expect(call().game.drainEvents()).toMatchObject([{ type: 'airstrike', target: 80, dir: 1 }]);
  });

  it('holds the charge until it has the planned power', () => {
    const charge = (level: number | null, plan: DriverState['plan'] = attack({ weapon: 'bazooka', power: 0.6 })) => {
      let released = 0;
      const { state } = act({ stage: 'fire', timer: 1, plan }, 0.1, (game) => {
        game.charge = level;
        vi.spyOn(game, 'releaseFire').mockImplementation(() => {
          released++;
          game.charge = null;
        });
      });
      return { released, stage: state.stage, timer: state.timer };
    };
    expect(charge(0.59)).toEqual({ released: 0, stage: 'fire', timer: 1.1 });
    expect(charge(0.6)).toEqual({ released: 1, stage: 'wait', timer: 0 });
    expect(charge(0.61)).toEqual({ released: 1, stage: 'wait', timer: 0 });
    // The charge ran full and fired by itself.
    expect(charge(null)).toMatchObject({ stage: 'wait', timer: 0 });
    // A lost plan must not leave the charge running for ever.
    expect(charge(0, null)).toMatchObject({ released: 1, stage: 'wait' });
  });

  it('takes the next shot of the same weapon after eight tenths of a second', () => {
    const wait = (shots: number, dt: number) => act({ stage: 'wait' }, dt, (game) => void (game.shotsLeft = shots)).state;
    expect(wait(1, 0.8).stage).toBe('wait');
    expect(wait(1, 0.81)).toMatchObject({ stage: 'think', timer: 0.9 });
    expect(wait(0, 5).stage).toBe('wait');
  });

  it('detonates a walking sheep exactly when planned', () => {
    const guide = (dt: number, plan: DriverState['plan']) => act({ plan }, dt, (game) => void (game.phase = 'guiding')).fired;
    expect(guide(0.49, attack({ weapon: 'sheep', delay: 0.5 }))).toBe(0);
    expect(guide(0.5, attack({ weapon: 'sheep', delay: 0.5 }))).toBe(1);
    expect(guide(0.1, null)).toBe(1);
  });
});
