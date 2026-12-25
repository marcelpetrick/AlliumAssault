// SPDX-FileCopyrightText: 2026 Marcel Petrick <mail@marcelpetrick.it>
// SPDX-License-Identifier: GPL-3.0-or-later

import { describe, expect, it } from 'vitest';
import { WATER_LEVEL, WORLD_HEIGHT, WORLD_WIDTH } from '../src/core/constants';
import { Game, type GameEvent } from '../src/core/game';
import { createBody } from '../src/core/physics';
import { Terrain } from '../src/core/terrain';
import type { WeaponId } from '../src/core/weapons';
import { config, flatGame, team } from './helpers';

/** Two weightless buddies in empty air: A1, whose turn it is, at (50, 40) and B1 out of the way. */
function sky(): Game {
  const g = new Game(config([team('A', 1), team('B', 1)]), {
    terrain: new Terrain(WORLD_WIDTH, WORLD_HEIGHT, WATER_LEVEL),
    spawns: [50, 90].map((x) => ({ x, y: 40 })),
  });
  g.terrain.gravityScale = 0;
  g.buddies[0].aim = 0;
  g.phase = 'aiming';
  g.drainEvents();
  return g;
}

function put(g: Game, buddy: number, x: number, y: number): void {
  Object.assign(g.buddies[buddy].body, { x, y });
}

/** Take a weapon in hand and press the button once. */
function use(g: Game, weapon: WeaponId): Game {
  g.teams[0].ammo[weapon] = 2;
  g.selectWeapon(weapon);
  g.pressFire();
  return g;
}

const only = <T extends GameEvent['type']>(g: Game, type: T) => g.drainEvents().filter((e): e is Extract<GameEvent, { type: T }> => e.type === type);
const tally = (g: Game, buddy: number) => g.summary().buddies.find((b) => b.id === g.buddies[buddy].id);

describe('a hitscan shot', () => {
  it('stops at the first living buddy, shoves it along the aim and lifts it', () => {
    const g = sky();
    put(g, 1, 60, 40);
    Object.assign(g.buddies[1].body, { grounded: true, restTime: 2 });
    use(g, 'shotgun');
    const events = g.drainEvents();
    expect(events.map((e) => e.type)).toEqual(['weapon', 'fire', 'shot', 'damage', 'explosion']);
    const [, , shot, damage, puff] = events;
    if (shot.type !== 'shot') throw new Error('no shot');
    expect(shot).toMatchObject({ weapon: 'shotgun', x0: 51.05, y0: 40, y1: 40 });
    expect(Math.abs(shot.x1 - 59.4)).toBeLessThanOrEqual(0.1);
    expect(damage).toEqual({ type: 'damage', buddy: g.buddies[1].id, amount: 22 });
    // A hit puffs no wider than 0.6, though the pellet digs a hole of 1.
    expect(puff).toEqual({ type: 'explosion', x: shot.x1, y: 40, radius: 0.6 });
    expect(g.buddies[1].body).toMatchObject({ vx: 7, vy: 3, grounded: false, restTime: 0 });
    expect(tally(g, 0)).toMatchObject({ dealt: 22, best: { amount: 22, weapon: 'shotgun' } });
  });

  it('digs a hole where it meets rock', () => {
    const g = sky();
    g.terrain.fill((x) => x - 60);
    use(g, 'shotgun');
    const [shot] = g.drainEvents().filter((e) => e.type === 'shot');
    expect(shot.x1).toBeGreaterThan(60);
    expect(shot.x1).toBeLessThanOrEqual(60.1 + 1e-9);
    expect(g.terrain.isSolid(60.5, 40)).toBe(false);
    expect(g.terrain.isSolid(61.5, 40)).toBe(true);
    use(g, 'shotgun');
    const [next, blast] = g.drainEvents().filter((e) => e.type === 'shot' || e.type === 'explosion');
    if (next.type !== 'shot') throw new Error('no second shot');
    expect(next.x1).toBeGreaterThan(60.9);
    expect(blast).toEqual({ type: 'explosion', x: next.x1, y: 40, radius: 1 });
  });

  it('flies its whole range past the dead and out of its own shooter, and then does nothing', () => {
    const g = sky();
    g.buddies[0].body.radius = 2;
    put(g, 1, 60, 40);
    g.buddies[1].alive = false;
    use(g, 'shotgun');
    const events = g.drainEvents();
    expect(events.map((e) => e.type)).toEqual(['weapon', 'fire', 'shot']);
    const last = events[2];
    if (last.type !== 'shot') throw new Error('no shot');
    expect(Math.abs(last.x1 - (51.05 + 32))).toBeLessThan(0.11);
  });
});

describe('the minigun', () => {
  it.each([1, -1] as const)('fires fourteen bullets a tenth of a second apart in a fixed wobble, facing %i', (facing) => {
    const g = sky();
    g.buddies[0].aim = 0.3;
    g.buddies[0].facing = facing;
    use(g, 'minigun');
    g.drainEvents();
    const angles: number[] = [];
    for (let k = 0; k < 14; k++) {
      expect(g.phase).toBe('firing');
      g.step(k === 0 ? 0 : 0.1);
      const shots = only(g, 'shot');
      expect(shots).toHaveLength(1);
      // Every bullet leaves from its own muzzle, 1.05 units along its own direction.
      expect(Math.hypot(shots[0].x0 - 50, shots[0].y0 - 40)).toBeCloseTo(1.05, 9);
      angles.push(Math.atan2(shots[0].y0 - 40, (shots[0].x0 - 50) * facing));
    }
    const wobble = [0, 0.05, -0.05, 0.025, -0.025];
    for (const [k, angle] of angles.entries()) expect(angle).toBeCloseTo(0.3 + wobble[k % 5], 9);
    expect(g).toMatchObject({ action: null, phase: 'retreat' });
  });

  it('never fires more than fourteen, however long the frame', () => {
    const g = use(sky(), 'minigun');
    g.step(5);
    expect(only(g, 'shot')).toHaveLength(14);
  });
});

describe('the blowtorch', () => {
  /** Burning along (0.8, 0.6): the tip of the flame is 0.9 ahead of the buddy, at (50.72, 40.54). */
  function burning(more: { dx?: number; dy?: number; left?: number; carveIn?: number } = {}): Game {
    const g = sky();
    g.action = { kind: 'torch', dx: 0.8, dy: 0.6, left: 3, carveIn: 1, burnt: [], ...more };
    g.phase = 'torching';
    return g;
  }

  it('burns whoever is within reach of its tip, once', () => {
    const burnt = (dx: number, dy: number) => {
      const g = burning();
      put(g, 1, 50.72 + dx, 40.54 + dy);
      g.step(0);
      g.step(0);
      return 100 - g.buddies[1].hp;
    };
    expect([burnt(1.35, 0), burnt(0, 1.35)]).toEqual([15, 15]);
    expect([burnt(1.45, 0), burnt(0, 1.45)]).toEqual([0, 0]);
  });

  it('shoves its victim along the burn, always at least half upwards', () => {
    for (const { dx, dy, vx, vy } of [
      { dx: 0.8, dy: 0.6, vx: 5.6, vy: 4.2 },
      { dx: 1, dy: 0, vx: 7, vy: 3.5 },
    ]) {
      const g = burning({ dx, dy });
      put(g, 1, 51, 40);
      g.buddies[1].body.grounded = true;
      g.step(0);
      expect(g.buddies[1].body.vx).toBeCloseTo(vx, 9);
      expect(g.buddies[1].body.vy).toBeCloseTo(vy, 9);
      expect(g.buddies[1].body).toMatchObject({ grounded: false, restTime: 0 });
      expect(tally(g, 0)).toMatchObject({ dealt: 15, best: { amount: 15, weapon: 'torch' } });
    }
  });

  it('rides the flame only while there is rock ahead of the tip', () => {
    const g = burning({ dy: -0.6 });
    g.terrain.fill((_x, y) => 39.2 - y);
    g.step(0);
    expect(g.buddies[0].walking).toBe(true);
    // 1.9 units per second along the burn.
    expect(g.buddies[0].body.vx).toBeCloseTo(1.52, 9);
    expect(g.buddies[0].body.vy).toBeCloseTo(-1.14, 9);
    const free = burning();
    free.terrain.fill((_x, y) => 39.2 - y);
    free.step(0);
    expect(free.buddies[0].walking).toBe(false);
  });

  it('cuts when the next bite is due, and ends exactly with its fuel', () => {
    const g = burning({ carveIn: 0.01, left: 0.01 });
    const { revision } = g.terrain;
    g.step(0);
    expect(g.terrain.revision).toBe(revision);
    expect(g.phase).toBe('torching');
    Object.assign(g.action ?? {}, { carveIn: 0, left: 0 });
    g.step(0);
    expect(g.terrain.revision).toBe(revision + 1);
    expect(g).toMatchObject({ action: null, phase: 'retreat' });
  });
});

describe('the drill', () => {
  function drilling(more: { left?: number; carveIn?: number } = {}): Game {
    const g = sky();
    g.action = { kind: 'drill', left: 3, carveIn: 1, hit: [], ...more };
    g.phase = 'drilling';
    return g;
  }

  it('hits what is within reach of its tip, 0.95 below the buddy, and throws it aside', () => {
    const thrown = (dx: number, dy: number) => {
      const g = drilling();
      put(g, 1, 50 + dx, 40 - 0.95 + dy);
      g.buddies[1].body.grounded = true;
      g.step(0);
      const { vx, vy, grounded } = g.buddies[1].body;
      return { hp: g.buddies[1].hp, vx, vy, grounded };
    };
    for (const [dx, dy, vx] of [
      [0, -1.35, 7],
      [0, 1.35, 7],
      [1.35, 0, 7],
      [-1.35, 0, -7],
    ]) {
      const hit = thrown(dx, dy);
      expect(hit).toMatchObject({ hp: 85, vx, grounded: false });
      expect(hit.vy).toBeCloseTo(2.8, 9);
    }
    for (const [dx, dy] of [
      [0, -1.45],
      [0, 1.45],
      [1.45, 0],
    ])
      expect(thrown(dx, dy)).toMatchObject({ hp: 100, vx: 0, vy: 0 });
  });

  it('is credited with the hit', () => {
    const g = drilling();
    put(g, 1, 50, 39);
    g.step(0);
    expect(tally(g, 0)).toMatchObject({ dealt: 15, best: { amount: 15, weapon: 'drill' } });
  });

  it('bites when the next bite is due, and ends exactly with its time', () => {
    const g = drilling({ carveIn: 0.01, left: 0.01 });
    const { revision } = g.terrain;
    g.step(0);
    expect(g.terrain.revision).toBe(revision);
    expect(g.phase).toBe('drilling');
    Object.assign(g.action ?? {}, { carveIn: 0, left: 0 });
    g.step(0);
    expect(g.terrain.revision).toBe(revision + 1);
    expect(g).toMatchObject({ action: null, phase: 'retreat' });
  });
});

describe('the self-destruct countdown', () => {
  it('counts down by the second and goes off at zero', () => {
    const g = use(sky(), 'selfdestruct');
    // 5.3 away, so its near side is 5 away: half of a blast of 10.
    put(g, 1, 55.3, 40);
    g.step(0.5);
    // Pressing it announces the 3; the first frame must not announce it again.
    expect(only(g, 'panic').map((e) => e.seconds)).toEqual([3]);
    const seconds: number[][] = [];
    for (let k = 0; k < 4; k++) {
      g.step(0.5);
      seconds.push(only(g, 'panic').map((e) => e.seconds));
    }
    expect(seconds).toEqual([[2], [], [1], []]);
    expect(g.buddies[0].alive).toBe(true);
    g.step(0.5);
    const [me, them] = g.buddies;
    expect(g.drainEvents()).toEqual([
      { type: 'panic', buddy: me.id, seconds: 0 },
      { type: 'death', buddy: me.id },
      { type: 'explosion', x: 50, y: 40, radius: 10 },
      { type: 'damage', buddy: them.id, amount: 50 },
      { type: 'grave', grave: g.graves[0].id, buddy: me.id, x: 50, y: 40.3 },
    ]);
    expect(g.phase).toBe('settling');
    expect(g.summary().deaths).toEqual({ drowned: 0, blasted: 0, selfDestructed: 1 });
    expect(tally(g, 0)).toMatchObject({ dealt: 50, best: { amount: 50, weapon: 'selfdestruct' } });
  });
});

describe('the rope', () => {
  /** On the ground at 20 under a ceiling at 30, with the hook on its way straight up. */
  function hooked(): Game {
    const g = sky();
    g.terrain.fill((_x, y) => Math.max(20 - y, y - 30));
    put(g, 0, 50, 20.6);
    g.buddies[0].aim = Math.PI / 2;
    use(g, 'rope');
    g.drainEvents();
    return g;
  }

  const between = (x: number, y: number) => {
    const g = sky();
    g.action = { kind: 'rope', rope: null, paid: true };
    g.phase = 'roping';
    put(g, 0, x, y);
    return g;
  };

  it('costs a use when it bites, and says so once', () => {
    const g = hooked();
    const bites: GameEvent[] = [];
    for (let k = 0; k < 30; k++) {
      g.step();
      bites.push(...only(g, 'ropeBite'));
    }
    expect(g.rope).toMatchObject({ state: 'attached', paid: true });
    expect(bites).toEqual([{ type: 'ropeBite', buddy: g.buddies[0].id, x: g.rope?.hook.x, y: g.rope?.hook.y }]);
    expect(g.rope?.hook.y).toBeCloseTo(30, 0);
    expect(g.teams[0].ammo.rope).toBe(1);
  });

  it('lets go when its anchor is blasted away, but not when it never bit', () => {
    const g = hooked();
    for (let k = 0; k < 20; k++) g.step();
    if (!g.rope) throw new Error('rope did not bite');
    g.drainEvents();
    g.terrain.carve(g.rope.hook.x, g.rope.hook.y, 2);
    g.step();
    expect(g.rope).toBeNull();
    expect(only(g, 'ropeRelease')).toEqual([{ type: 'ropeRelease', buddy: g.buddies[0].id }]);

    const miss = use(sky(), 'rope');
    for (let k = 0; k < 60 && miss.rope; k++) miss.step();
    expect(miss.rope).toBeNull();
    expect(only(miss, 'ropeRelease')).toEqual([]);
  });

  it('does not keep a buddy from drowning while it hangs on', () => {
    const g = hooked();
    for (let k = 0; k < 20; k++) g.step();
    expect(g.rope?.state).toBe('attached');
    g.terrain.waterLevel = 28;
    g.step();
    expect(g.buddies[0].alive).toBe(false);
    expect(g.action).toBeNull();
  });

  it('loses a buddy just below the water and thirty units beside the map', () => {
    const alive = (x: number, y: number) => {
      const g = between(x, y);
      g.step(0);
      return g.buddies[0].alive;
    };
    for (const [x, y] of [
      [50, 3 - 0.4],
      [50, 2.9],
      [-30, 40],
      [110, 40],
      [158, 40],
    ])
      expect(alive(x, y)).toBe(true);
    for (const [x, y] of [
      [50, 2.59],
      [-30.01, 40],
      [158.01, 40],
    ])
      expect(alive(x, y)).toBe(false);
  });

  it('hands the turn back once the buddy has stood still for more than 0.2 seconds', () => {
    const phase = (y: number, restTime: number) => {
      const g = between(50, y);
      g.terrain.fill((_x, height) => 20 - height);
      g.buddies[0].body.restTime = restTime;
      g.step(0);
      return g.phase;
    };
    expect(phase(20.6, 0.2)).toBe('roping');
    expect(phase(20.6, 0.21)).toBe('aiming');
    expect(phase(40, 1)).toBe('roping');
  });
});

describe('the jetpack', () => {
  const flown = (phase: Game['phase'], keys: Partial<Game['input']>) => {
    const g = sky();
    g.action = { kind: 'jetpack', left: 3, airborne: true, thrust: false, coasting: false };
    g.phase = phase;
    Object.assign(g.input, keys);
    g.step(0.1);
    return g.buddies[0].body;
  };

  it('is steered by one key of each pair, and not at all by both', () => {
    expect(flown('jetpacking', { right: true }).vx).toBeCloseTo(2, 9);
    expect(flown('jetpacking', { left: true }).vx).toBeCloseTo(-2, 9);
    expect(flown('jetpacking', { left: true, right: true }).vx).toBe(0);
    expect(flown('jetpacking', { up: true }).vy).toBeCloseTo(2, 9);
    expect(flown('jetpacking', { down: true }).vy).toBeCloseTo(-1.4, 9);
    expect(flown('jetpacking', { up: true, down: true }).vy).toBeCloseTo(-0.8, 9);
  });

  it('stops answering once the turn is over', () => {
    const body = flown('settling', { right: true, up: true });
    expect(body.vx).toBe(0);
    expect(body.vy).toBeCloseTo(-0.8, 9);
  });
});

describe('a tool in use', () => {
  const TIMED = ['torch', 'drill', 'rope', 'minigun', 'flamer'] as const;

  it.each(TIMED)('%s is put away when its phase is over', (weapon) => {
    const g = use(sky(), weapon);
    expect(g.action).not.toBeNull();
    g.phase = 'settling';
    g.step(0);
    expect(g.action).toBeNull();
  });

  it.each([...TIMED, 'jetpack', 'selfdestruct'] as const)('%s is put away without a buddy to hold it', (weapon) => {
    const g = use(sky(), weapon);
    g.activeBuddy = null;
    g.step(0);
    expect(g.action).toBeNull();
  });

  it('starts from a clean slate', () => {
    expect(use(sky(), 'drill').action).toEqual({ kind: 'drill', left: 3, carveIn: 0, hit: [] });
    expect(use(sky(), 'torch').action).toEqual({ kind: 'torch', dx: 1, dy: 0, left: 3, carveIn: 0, burnt: [] });
  });

  it('gives way to gravity once a rope is no longer swung', () => {
    const g = use(sky(), 'rope');
    g.terrain.gravityScale = 1;
    g.phase = 'settling';
    g.step(0.1);
    expect(g.buddies[0].body.vy).toBeCloseTo(-2.5, 9);
  });
});

describe('numbers of things on the map', () => {
  const nextProjectile = (g: Game) => {
    Object.assign(g, { phase: 'aiming', action: null, shotsLeft: 2 });
    g.selectWeapon('bazooka');
    g.pressFire();
    g.releaseFire();
    return g.projectiles[0].id;
  };

  it('are never used twice, whatever took the last one', () => {
    const sheep = use(sky(), 'sheep');
    const sheepId = sheep.sheep?.id ?? NaN;
    expect(nextProjectile(sheep)).toBe(sheepId + 1);
    const flyer = use(sky(), 'flysheep');
    const flyerId = flyer.flyer?.id ?? NaN;
    expect(nextProjectile(flyer)).toBe(flyerId + 1);
    const mine = use(sky(), 'mine');
    expect(mine.drainEvents().at(-1)).toEqual({ type: 'mineLaid', mine: mine.mines[0].id, buddy: mine.buddies[0].id, x: 50.5, y: 40 });
    expect(nextProjectile(mine)).toBe(mine.mines[0].id + 1);
  });

  it('go on counting after a mystery box and after a crate drop', () => {
    const g = sky();
    Object.assign(g, { crateRng: () => 0.9 });
    g.crates.push({ id: 300, kind: 'mystery', weapon: null, body: createBody(90, 40, 0.45) });
    g.step(0);
    const [mine] = g.mines;
    expect(g.drainEvents().slice(0, 2)).toEqual([
      { type: 'mineArmed', mine: mine.id, x: 90, y: 40 },
      { type: 'cratePickup', crate: 300, buddy: g.buddies[1].id, kind: 'mine', weapon: null, amount: 1, x: 90, y: 40, mystery: true },
    ]);
    expect(nextProjectile(g)).toBe(mine.id + 1);

    const crates = flatGame([20, 60], [team('A', 1), team('B', 1)], { crates: 2 });
    crates.phase = 'deaths';
    crates.step(0);
    expect(crates.crates).toHaveLength(2);
    expect(crates.crates[1].id).toBe(crates.crates[0].id + 1);
  });
});

describe('the contents of crates', () => {
  const opened = (kind: 'mystery' | 'weapon', weapon: WeaponId | null, rolls: number[], walled = false) => {
    const g = sky();
    g.terrain.walled = walled;
    let k = 0;
    Object.assign(g, { crateRng: () => rolls[k++] });
    g.crates.push({ id: 300, kind, weapon, body: createBody(90, 40, 0.45) });
    g.step(0);
    return only(g, 'cratePickup')[0].weapon;
  };

  it('of a mystery box are the weapon it rolled', () => {
    // 0.5 is a weapon, and 0 the first special weapon of the list.
    expect(opened('mystery', null, [0.5, 0])).toBe('banana');
  });

  it('are swapped for something without a plane inside walls', () => {
    expect(opened('weapon', 'airstrike', [])).toBe('airstrike');
    // Twelve special weapons need no plane; the mule is the sixth of them.
    expect(opened('weapon', 'airstrike', [5.5 / 12], true)).toBe('mule');
    expect(opened('weapon', 'airstrike', [0], true)).toBe('banana');
    expect(opened('weapon', 'airstrike', [0.999], true)).toBe('homing');
    expect(opened('weapon', 'holy', [], true)).toBe('holy');
  });
});

describe('the clock', () => {
  it.each([null, 'torch', 'drill', 'flamer', 'jetpack', 'rope'] as const)('ends the turn exactly at zero, even with %s in use', (weapon) => {
    const g = sky();
    if (weapon) use(g, weapon);
    const { phase } = g;
    g.turnTimeLeft = 0.01;
    g.step(0);
    expect(g.phase).toBe(phase);
    g.turnTimeLeft = 0;
    g.step(0);
    expect(g.phase).toBe('settling');
  });

  it('sets off a guided sheep at zero, and leaves the retreat to run', () => {
    const g = use(sky(), 'sheep');
    if (g.sheep) Object.assign(g.sheep.body, { x: 70, y: 40 });
    g.drainEvents();
    g.turnTimeLeft = 0.01;
    g.step(0);
    expect(g.phase).toBe('guiding');
    g.turnTimeLeft = 0;
    g.step(0);
    expect(g.phase).toBe('retreat');
    expect(g.drainEvents()).toEqual([{ type: 'explosion', x: 70, y: 40, radius: 4 }]);
    g.retreatLeft = 0.01;
    g.step(0);
    expect(g.phase).toBe('retreat');
    g.retreatLeft = 0;
    g.step(0);
    expect(g.phase).toBe('settling');
  });

  it('is cut short by a wound, which sets off the sheep as well', () => {
    const g = use(sky(), 'sheep');
    if (g.sheep) Object.assign(g.sheep.body, { x: 70, y: 40 });
    g.drainEvents();
    g.explode(50, 40, 1, 10, 0);
    expect(g).toMatchObject({ phase: 'settling', action: null });
    expect(g.drainEvents()).toEqual([
      { type: 'explosion', x: 50, y: 40, radius: 1 },
      { type: 'damage', buddy: g.buddies[0].id, amount: 10 },
      { type: 'explosion', x: 70, y: 40, radius: 4 },
    ]);
  });

  it('copes with a turn that has lost its team or its buddy', () => {
    const teamless = sky();
    teamless.activeTeam = -1;
    teamless.step();
    expect(teamless.phase).toBe('aiming');
    const alone = sky();
    alone.action = { kind: 'jetpack', left: 3, airborne: true, thrust: false, coasting: false };
    alone.activeBuddy = null;
    alone.skipTurn();
    expect(alone).toMatchObject({ phase: 'settling', action: null });
  });
});

describe('a settled map', () => {
  /** Everything has lain still for just over a quarter of a second. */
  function still(): Game {
    const g = sky();
    for (const b of g.buddies) b.body.restTime = 0.26;
    g.crates.push({ id: 300, kind: 'health', weapon: null, body: { ...createBody(20, 40, 0.45), restTime: 0.26 } });
    g.graves.push({ id: 301, buddy: 9, team: 0, name: 'Ash', body: { ...createBody(30, 40, 0.45), restTime: 0.26 } });
    g.mines.push({ id: 302, owner: 1, team: 0, body: { ...createBody(70, 40, 0.28), restTime: 0.26 }, state: 'armed', age: 9, fuse: 1 });
    return g;
  }

  const flying = (g: Game) => {
    g.projectiles.push({ id: 303, weapon: 'grenade', x: 60, y: 40, vx: 0, vy: 0, radius: 0.15, bounces: 0, fuse: 9, age: 0, owner: 1 });
  };

  it.each<{ what: string; stir: (g: Game) => void }>([
    { what: 'a projectile is in the air', stir: flying },
    { what: 'a bomb is still to be dropped', stir: (g) => g.drops.push({ weapon: 'airbomb', x: 60, y: 40, vx: 0, at: 99, owner: 1 }) },
    { what: 'a crate has only just stopped', stir: (g) => (g.crates[0].body.restTime = 0.25) },
    { what: 'a tombstone has only just stopped', stir: (g) => (g.graves[0].body.restTime = 0.25) },
    { what: 'a mine has only just stopped', stir: (g) => (g.mines[0].body.restTime = 0.25) },
    { what: 'a mine is about to go off', stir: (g) => (g.mines[0].state = 'triggered') },
    { what: 'one of the buddies has only just stopped', stir: (g) => (g.buddies[1].body.restTime = 0.25) },
  ])('is not settled while $what', ({ stir }) => {
    const g = still();
    expect(g.isSettled()).toBe(true);
    stir(g);
    expect(g.isSettled()).toBe(false);
  });

  it('does not wait for the dead', () => {
    const g = still();
    Object.assign(g.buddies[1], { alive: false });
    g.buddies[1].body.restTime = 0;
    expect(g.isSettled()).toBe(true);
  });

  it('is left after 0.6 seconds, or after fifteen when something will not lie still', () => {
    const next = (phaseTime: number, stir: (g: Game) => void = () => undefined) => {
      const g = still();
      stir(g);
      Object.assign(g, { phase: 'settling', phaseTime });
      g.step(0);
      return g.phase;
    };
    expect(next(0.59)).toBe('settling');
    expect(next(0.6)).toBe('deaths');
    expect(next(14.99, flying)).toBe('settling');
    expect(next(15, flying)).toBe('deaths');
    // A buddy still coming down on its jetpack is always waited for.
    expect(next(15, (g) => (g.action = { kind: 'jetpack', left: 0, airborne: true, thrust: false, coasting: true }))).toBe('settling');
  });
});

describe('tombstones', () => {
  it('sink just below the water and thirty units beside the map, taking no other with them', () => {
    const fate = (x: number, y: number) => {
      const g = sky();
      g.graves.push({ id: 1, buddy: 9, team: 0, name: 'Ash', body: createBody(x, y, 0.45) });
      g.graves.push({ id: 2, buddy: 8, team: 0, name: 'Bulb', body: createBody(60, 40, 0.45) });
      g.step(0);
      expect(g.graves.at(-1)?.id).toBe(2);
      return g.graves.length === 2 ? 'kept' : g.drainEvents();
    };
    expect(fate(50, 3 - 0.3)).toBe('kept');
    expect(fate(-30, 40)).toBe('kept');
    expect(fate(158, 40)).toBe('kept');
    expect(fate(50, 2.69)).toEqual([{ type: 'splash', x: 50, y: 3 }]);
    expect(fate(-30.01, 3)).toEqual([]);
    expect(fate(158.01, 3)).toEqual([]);
  });
});

describe('the start of a turn', () => {
  function flooded(waterLevel: number): Game {
    const g = sky();
    g.terrain.waterLevel = waterLevel;
    for (const b of g.buddies) b.body.y = 70;
    Object.assign(g, { waterRising: true, phase: 'deaths' });
    g.step(0);
    return g;
  }

  it('shows the rising water at the buddy whose turn begins', () => {
    const g = flooded(3);
    expect(g.terrain.waterLevel).toBe(4);
    expect(g.drainEvents()).toEqual([
      { type: 'waterRise', level: 4, x: 90 },
      { type: 'turnStart', team: 1, buddy: g.buddies[1].id },
    ]);
    expect(g.introTime).toBeCloseTo(1.2 + 1.4, 9);
  });

  it('goes on as usual once the water can rise no further', () => {
    const g = flooded(63);
    expect(g.terrain.waterLevel).toBe(63);
    expect(g.drainEvents()).toEqual([{ type: 'turnStart', team: 1, buddy: g.buddies[1].id }]);
    expect(g.introTime).toBeCloseTo(1.2, 9);
  });
});

describe('a hard landing', () => {
  it('is announced with its speed and costs 2.2 health per unit beyond 17', () => {
    const g = sky();
    g.terrain.fill((_x, y) => 20 - y);
    put(g, 1, 90, 20.65);
    g.buddies[1].body.vy = -27;
    g.step();
    const [land, damage] = g.drainEvents();
    expect(land).toMatchObject({ type: 'land', buddy: g.buddies[1].id });
    if (land.type === 'land') expect(land.speed).toBeCloseTo(27, 4);
    expect(damage).toEqual({ type: 'damage', buddy: g.buddies[1].id, amount: 22 });
  });
});
