// SPDX-FileCopyrightText: 2026 Marcel Petrick <mail@marcelpetrick.it>
// SPDX-License-Identifier: GPL-3.0-or-later

import { describe, expect, it } from 'vitest';
import { planAttack, scoreWeapon, simulateSheep, simulateShot, type AttackPlan } from '../src/core/ai';
import type { AiLevel, Buddy, Game } from '../src/core/game';
import { WEAPONS, type WeaponId } from '../src/core/weapons';
import { arena, arm, FLAT, FLOOR, OPEN_SKY, SOLID, STAND, steady, type Rock } from './support/aiArena';

/** The best attack without any hand shake, so aim, power and score are the planner's own numbers. */
const plan = (game: Game, me: Buddy, level: AiLevel = 'easy', only?: WeaponId, history?: Map<WeaponId, number>): AttackPlan =>
  planAttack(game, me, level, steady, only, history);

/** Damage of a blast at this centre distance: linear falloff, measured from halfway into the buddy. */
const hurt = (distance: number, radius: number, damage: number): number => damage * Math.max(0, 1 - Math.max(0, distance - 0.3) / radius);

const KILL = 40;
/** A limited weapon costs 12, plus half its whole payload shared over the uses left. */
const TORCH_COST = 12 + 7.5 / 2;
const FLYSHEEP_COST = 12 + 37.5;

describe('when the AI has nothing to use', () => {
  it('names no attack, and falls back to a level bazooka towards the nearest enemy', () => {
    // An enemy the torch could burn to, one the drill could reach, and no weapon in stock at all.
    const { game, me } = arena(SOLID, [
      [0, 40, 30],
      [1, 36, 30],
      [1, 40, 25],
    ]);
    expect(plan(game, me)).toMatchObject({ weapon: 'bazooka', facing: 1, aim: 0.8, power: 0.7, score: -Infinity, delay: undefined });
    game.buddies[2].alive = false;
    expect(plan(game, me).facing).toBe(-1);
  });

  it('keeps the weapon in use, and only points a second shotgun barrel at the enemy', () => {
    const { game, me, buddies } = arena(SOLID, [
      [0, 40, 30],
      [1, 80, 60],
    ]);
    expect(plan(game, me, 'easy', 'torch')).toMatchObject({ weapon: 'torch', aim: 0.8, score: -Infinity });
    const second = plan(game, me, 'easy', 'shotgun');
    expect(second).toMatchObject({ weapon: 'shotgun', facing: 1, power: 0.7, score: -Infinity });
    expect(second.aim).toBeCloseTo(Math.atan2(30, 40), 12);
    buddies[1].alive = false;
    expect(plan(game, me, 'easy', 'shotgun')).toMatchObject({ aim: 0.8, facing: 1 });
  });
});

describe('blowtorch and drill', () => {
  /** Score of the single weapon against one enemy, or -Infinity when it was ruled out. */
  const dig = (weapon: WeaponId, rock: Rock, from: [number, number], to: [number, number], hp = 100) => {
    const { game, me, buddies } = arena(rock, [
      [0, ...from],
      [1, ...to],
    ]);
    arm(game, { [weapon]: 2 });
    buddies[1].hp = hp;
    return plan(game, me);
  };

  it.each(['torch', 'drill'] as const)('values the %s at its damage, a kill at forty more, less six and its price', (weapon) => {
    const to: [number, number] = weapon === 'torch' ? [45, 30] : [40, 25];
    expect(dig(weapon, SOLID, [40, 30], to)).toMatchObject({ weapon, facing: 1, power: 1 });
    expect(dig(weapon, SOLID, [40, 30], to).score).toBeCloseTo(15 - 6 - TORCH_COST, 10);
    expect(dig(weapon, SOLID, [40, 30], to, 15).score).toBeCloseTo(15 + KILL - 6 - TORCH_COST, 10);
    expect(dig(weapon, SOLID, [40, 30], to, 15.01).score).toBeCloseTo(15 - 6 - TORCH_COST, 10);
  });

  it('burns level, towards the enemy, only as far as the flame reaches and only through rock', () => {
    const reach = 1.9 * 3 + 0.9;
    expect(dig('torch', SOLID, [0, 30], [reach, 30])).toMatchObject({ weapon: 'torch', facing: 1, aim: 0 });
    expect(dig('torch', SOLID, [reach, 30], [0, 30])).toMatchObject({ weapon: 'torch', facing: -1, aim: 0 });
    expect(dig('torch', SOLID, [0, 30], [reach + 0.01, 30]).score).toBe(-Infinity);
    // One unit up or down is still the same level; more is not.
    expect(dig('torch', SOLID, [40, 30], [45, 31]).weapon).toBe('torch');
    expect(dig('torch', SOLID, [40, 30], [45, 31.01]).score).toBe(-Infinity);
    expect(dig('torch', SOLID, [40, 30], [45, 28.9]).score).toBe(-Infinity);
    expect(dig('torch', OPEN_SKY, [40, 30], [45, 30]).score).toBe(-Infinity);
  });

  it('drills only onto an enemy buried one to eight units right below', () => {
    const aside = 0.8 + 0.6;
    expect(dig('drill', SOLID, [40, 38], [40, 30]).weapon).toBe('drill');
    expect(dig('drill', SOLID, [40, 38.01], [40, 30]).score).toBe(-Infinity);
    expect(dig('drill', SOLID, [0, 31], [aside, 30]).weapon).toBe('drill');
    expect(dig('drill', SOLID, [0, 30.99], [aside, 30]).score).toBe(-Infinity);
    expect(dig('drill', SOLID, [0, 35], [aside + 0.01, 30]).score).toBe(-Infinity);
    expect(dig('drill', SOLID, [40, 30], [40, 35]).score).toBe(-Infinity);
    expect(dig('drill', OPEN_SKY, [40, 35], [40, 30]).score).toBe(-Infinity);
  });

  it('keeps the first of two equally good victims', () => {
    const { game, me } = arena(SOLID, [
      [0, 40, 30],
      [1, 45, 30],
      [1, 35, 30],
    ]);
    arm(game, { torch: 2 });
    expect(plan(game, me).facing).toBe(1);
  });

  it('would rather finish a weak enemy than scratch the next one, for either tool', () => {
    for (const [weapon, near, far] of [
      ['torch', 45, 35],
      ['drill', 40, 41],
    ] as const) {
      const y = weapon === 'torch' ? 30 : 25;
      const { game, me, buddies } = arena(SOLID, [
        [0, 40, 30],
        [1, near, y],
        [1, far, y],
      ]);
      arm(game, { [weapon]: 2 });
      buddies[1].hp = 15;
      expect(plan(game, me).score, weapon).toBeCloseTo(15 + KILL - 6 - TORCH_COST, 10);
    }
  });
});

describe('proximity mine', () => {
  const lay = (spots: [number, number, number][], from: [number, number] = [40, 30]) => {
    const made = arena(OPEN_SKY, [[0, ...from], ...spots]);
    arm(made.game, { mine: 2 });
    return made;
  };

  it('is worth more the closer the bait, never less than its own cost', () => {
    const near = lay([[1, 43, 34]]);
    // Five units away of a bait range of fifteen: two thirds of forty damage, less eighteen.
    expect(plan(near.game, near.me)).toMatchObject({ weapon: 'mine', facing: 1, power: 1, aim: near.me.aim });
    expect(plan(near.game, near.me).score).toBeCloseTo(40 * (2 / 3) - 18, 10);
    const far = lay([[1, 80, 30]]);
    expect(plan(far.game, far.me).score).toBe(-18);
  });

  it('is laid towards the enemy, and to the right when it stands exactly above', () => {
    const left = lay([[1, 35, 30]]);
    expect(plan(left.game, left.me).facing).toBe(-1);
    const above = lay([[1, 40, 35]]);
    expect(plan(above.game, above.me).facing).toBe(1);
  });

  it('is kept away from a living team-mate, but not from anybody else', () => {
    const score = (spots: [number, number, number][], alive = true) => {
      const { game, me, buddies } = lay([[1, 43, 30], ...spots]);
      if (buddies.length > 2) buddies[2].alive = alive;
      return plan(game, me).score;
    };
    const free = 40 * 0.8 - 18;
    expect(score([])).toBeCloseTo(free, 10);
    expect(score([[0, 37.5, 30]])).toBeCloseTo(free - 40, 10);
    // Exactly three units, one and a half trigger ranges, is far enough.
    expect(score([[0, 37, 30]])).toBeCloseTo(free, 10);
    expect(score([[0, 38, 30]], false)).toBeCloseTo(free, 10);
    expect(score([[1, 43, 31]])).toBeCloseTo(free, 10);
  });

  it('baits the enemy nearest along the ground, the first one on a tie', () => {
    const score = (xs: [number, number][]) => {
      const { game, me } = lay(xs.map(([x, y]) => [1, x, y]));
      return plan(game, me);
    };
    expect(
      score([
        [50, 30],
        [46, 30],
        [55, 30],
      ]).score,
    ).toBeCloseTo(40 * 0.6 - 18, 10);
    expect(
      score([
        [46, 30],
        [34, 30],
      ]).facing,
    ).toBe(1);
  });

  it('does not replace a better attack found before it', () => {
    const { game, me, buddies } = arena(SOLID, [
      [0, 40, 30],
      [1, 40, 25],
    ]);
    arm(game, { mine: 2, drill: 2 });
    buddies[1].hp = 15;
    expect(plan(game, me).weapon).toBe('drill');
  });
});

describe('flying sheep', () => {
  const launch = (x: number, hp = 100, rock: Rock = OPEN_SKY) => {
    const { game, me, buddies } = arena(rock, [
      [0, 40, 30],
      [1, x, 30],
    ]);
    arm(game, { flysheep: 1 });
    buddies[1].hp = hp;
    return plan(game, me);
  };

  it('is a likely hit for just over half its damage, at the price of a rare weapon', () => {
    const likely = 75 * 0.55;
    expect(launch(60)).toMatchObject({ weapon: 'flysheep', facing: 1, aim: 0.8, power: 1 });
    expect(launch(60).score).toBeCloseTo(41.25 - FLYSHEEP_COST, 10);
    expect(launch(60, likely).score).toBeCloseTo(41.25 + KILL - FLYSHEEP_COST, 10);
    expect(launch(60, likely + 0.01).score).toBeCloseTo(41.25 - FLYSHEEP_COST, 10);
  });

  it('takes off towards the enemy', () => {
    expect(launch(20).facing).toBe(-1);
    expect(launch(40).facing).toBe(1);
  });

  it('picks the first launch angle that stays clear of rock for blast radius plus two', () => {
    // 1.05 to the muzzle and six units of flight. A wall just inside that range on one axis.
    const wall = (aim: number): Rock => {
      const x = 40 + Math.cos(aim) * 7;
      return (px) => px - x;
    };
    const roof = (aim: number): Rock => {
      const y = 30 + Math.sin(aim) * 7;
      return (_px, py) => py - y;
    };
    expect(launch(60, 100, wall(0.8)).aim).toBe(1.2);
    expect(launch(60, 100, wall(1.2)).aim).toBe(1.45);
    expect(launch(60, 100, roof(0.8)).aim).toBe(0.4);
    expect(launch(60, 100, roof(0.4)).score).toBe(-Infinity);
  });

  it('does not replace a better attack found before it', () => {
    const { game, me } = arena(FLAT, [
      [0, 40, STAND],
      [1, 80, STAND],
    ]);
    arm(game, { flysheep: 1, mule: 1 });
    expect(plan(game, me).weapon).toBe('mule');
  });
});

describe('self-destruct', () => {
  const blow = (spots: [number, number, number][], tweak: (b: Buddy[]) => void = () => undefined) => {
    const { game, me, buddies } = arena(OPEN_SKY, [[0, 40, 30], ...spots]);
    arm(game, { selfdestruct: 1 });
    tweak(buddies);
    return plan(game, me);
  };

  it('weighs the buddy it costs and thirty more against everybody in the blast', () => {
    const at5 = 100 * (1 - 4.7 / 10);
    expect(blow([[1, 43, 34]])).toMatchObject({ weapon: 'selfdestruct', facing: 1, power: 1 });
    expect(blow([[1, 43, 34]]).score).toBeCloseTo(-130 + at5, 10);
    expect(blow([[1, 43, 34]], (b) => (b[1].hp = at5 - 1e-9)).score).toBeCloseTo(-130 + at5 + KILL, 6);
    expect(blow([[1, 43, 34]], (b) => (b[1].hp = at5 + 0.01)).score).toBeCloseTo(-130 + at5, 10);
    // Two enemies cost it nothing extra, a friend counts one and a half times against it.
    expect(
      blow([
        [1, 43, 34],
        [0, 37, 34],
      ]).score,
    ).toBeCloseTo(-130 + at5 - 1.5 * at5, 10);
  });

  it('counts a kill when the damage exactly matches the health left', () => {
    // Standing in the same spot, the whole hundred lands.
    expect(blow([[1, 40, 30]]).score).toBe(-130 + 100 + KILL);
  });

  it('ignores the dead and everybody outside the blast', () => {
    expect(
      blow(
        [
          [1, 60, 30],
          [1, 43, 34],
        ],
        (b) => (b[2].alive = false),
      ).score,
    ).toBe(-130);
  });
});

describe('melee', () => {
  const swing = (weapon: WeaponId, to: [number, number], hp = 100, from: [number, number] = [40, STAND], rock: Rock = FLAT) => {
    const { game, me, buddies } = arena(rock, [
      [0, ...from],
      [1, ...to],
    ]);
    arm(game, { [weapon]: weapon === 'punch' ? Infinity : 2 });
    buddies[1].hp = hp;
    return plan(game, me);
  };
  const BAT_COST = 12 + 12.5 / 2;

  it('is worth its damage plus five, and everything the victim has left when it kills', () => {
    expect(swing('punch', [41.5, STAND])).toMatchObject({ weapon: 'punch', facing: 1, aim: 0, power: 1, score: 50 });
    expect(swing('punch', [38.5, STAND])).toMatchObject({ weapon: 'punch', facing: -1, aim: 0 });
    expect(swing('punch', [41.5, STAND], 45).score).toBe(45 + 45 + KILL + 5);
    expect(swing('punch', [41.5, STAND], 45.5).score).toBe(50);
    expect(swing('bat', [41.5, STAND]).score).toBeCloseTo(25 + 5 - BAT_COST, 10);
  });

  it('aims at the victim, and faces right for one exactly overhead', () => {
    expect(swing('punch', [41, STAND + 1]).aim).toBeCloseTo(Math.PI / 4, 12);
    expect(swing('punch', [40, STAND + 1.5])).toMatchObject({ facing: 1, aim: 1.45 });
  });

  it('reaches its range plus one and a half body radii', () => {
    const limit = 1.3 + 0.6 * 1.5;
    expect(swing('punch', [limit - 0.01, STAND], 100, [0, STAND]).weapon).toBe('punch');
    expect(swing('punch', [limit, STAND], 100, [0, STAND]).score).toBe(-Infinity);
  });

  it('keeps the first of two equally good victims', () => {
    const { game, me } = arena(FLAT, [
      [0, 40, STAND],
      [1, 41.5, STAND],
      [1, 38.5, STAND],
    ]);
    arm(game, { punch: Infinity });
    expect(plan(game, me).facing).toBe(1);
  });

  it('hits the buddy it can kill rather than the healthy one checked after it', () => {
    const { game, me, buddies } = arena(FLAT, [
      [0, 40, STAND],
      [1, 38.5, STAND],
      [1, 41.5, STAND],
    ]);
    arm(game, { punch: Infinity });
    buddies[1].hp = 10;
    expect(plan(game, me)).toMatchObject({ facing: -1, score: 45 + 10 + KILL + 5 });
  });
});

describe('knocking somebody out with a hit', () => {
  /** Whether a baseball bat counts as a knockout: a hundred health and a kill on top of its damage. */
  const batted = (rock: Rock, x: number, y: number, facing: 1 | -1, gravity = 1) => {
    const { game, me } = arena(
      rock,
      [
        [0, x - facing * 1.5, y],
        [1, x, y],
      ],
      { gravity },
    );
    arm(game, { bat: Infinity });
    const { score } = plan(game, me);
    expect([30, 170]).toContain(score);
    return score === 170;
  };

  it('needs water, or an edge of the map, where the victim comes down', () => {
    for (const facing of [1, -1] as const) {
      // The throw carries about nineteen units. Fifteen metres from the edge on solid ground: safe.
      expect(batted(FLAT, facing > 0 ? 20 : 108, STAND, facing)).toBe(false);
      expect(batted(FLAT, 64, STAND, facing)).toBe(false);
      const island: Rock = (x, y) => Math.min(FLOOR - y, 8 - Math.abs(x - 64));
      expect(batted(island, 64, STAND, facing)).toBe(true);
    }
  });

  it('follows a victim that touches down close to the edge and slides off', () => {
    // The first landing is eighteen units away and still fast, half a body short of the drop.
    for (const side of [1, -1] as const) {
      const spit: Rock = (x, y) => Math.min(FLOOR - y, 17.75 - side * (x - 64));
      expect(batted(spit, 64, STAND, side)).toBe(true);
      const longer: Rock = (x, y) => Math.min(FLOOR - y, 22 - side * (x - 64));
      expect(batted(longer, 64, STAND, side)).toBe(false);
    }
  });

  it('counts leaving the map sideways even when it never reaches the water in time', () => {
    // At a tenth of the usual pull a victim batted off a high ledge drifts for longer than the check.
    const ledge: Rock = (_x, y) => 50 - y;
    expect(batted(ledge, 3, 50.6, -1, 0.1)).toBe(true);
    expect(batted(ledge, 125, 50.6, 1, 0.1)).toBe(true);
  });

  it('looks five seconds ahead and no further', () => {
    // So light that the victim is still sailing over the sea when the check ends.
    const island: Rock = (x, y) => Math.min(FLOOR - y, 3 - Math.abs(x - 10));
    expect(batted(island, 10, STAND, 1, 0.02)).toBe(false);
  });

  it('does not take a shallow landing for drowning', () => {
    // The sea bed lies half a unit under the surface, so the victim lands with its head above water.
    const shallows: Rock = (x, y) => Math.max(Math.min(FLOOR - y, 6 - Math.abs(x - 64)), 2.5 - y);
    expect(batted(shallows, 64, STAND, 1)).toBe(false);
  });
});

describe('minigun', () => {
  const COST = 12 + 2.5;
  const spray = (rock: Rock, from: [number, number], to: [number, number], hp = 100) => {
    const { game, me, buddies } = arena(rock, [
      [0, ...from],
      [1, ...to],
    ]);
    arm(game, { minigun: 1 });
    buddies[1].hp = hp;
    return plan(game, me);
  };

  it('expects seven in ten of its fourteen bullets to hit', () => {
    expect(spray(FLAT, [40, STAND], [50, STAND])).toMatchObject({ weapon: 'minigun', facing: 1, aim: 0, power: 1 });
    expect(spray(FLAT, [40, STAND], [50, STAND]).score).toBeCloseTo(49 - 10 - COST, 10);
    expect(spray(FLAT, [40, STAND], [50, STAND], 48.9).score).toBeCloseTo(49 + 48.9 + KILL - 10 - COST, 10);
    expect(spray(FLAT, [40, STAND], [50, STAND], 49.1).score).toBeCloseTo(49 - 10 - COST, 10);
  });

  it('stops at its range', () => {
    expect(spray(OPEN_SKY, [0, 40], [39.99, 40]).weapon).toBe('minigun');
    expect(spray(OPEN_SKY, [0, 40], [40, 40]).score).toBe(-Infinity);
  });

  it('knows the burst lifts its victim and carries it far across the map', () => {
    // Thirty-five units a second along the shot and twenty-two up: far more than twenty units.
    const shore: Rock = (x, y) => Math.min(FLOOR - y, 70 - x);
    const knockout = 49 + 100 + KILL - 10 - COST;
    expect(spray(shore, [40, STAND], [50, STAND]).score).toBeCloseTo(knockout, 10);
    const westShore: Rock = (x, y) => Math.min(FLOOR - y, x - 58);
    expect(spray(westShore, [88, STAND], [78, STAND]).score).toBeCloseTo(knockout, 10);
    // Straight up from below it adds the push of the shot itself to the lift.
    const tower: Rock = (x, y) => Math.min(FLOOR - y, 65 - x);
    expect(spray(tower, [30, STAND], [31, STAND + 3]).score).toBeCloseTo(knockout, 10);
  });

  it('keeps the first of two equally good victims', () => {
    const { game, me, buddies } = arena(FLAT, [
      [0, 40, STAND],
      [1, 50, STAND],
      [1, 30, STAND],
    ]);
    arm(game, { minigun: 1 });
    buddies[1].hp = buddies[2].hp = 20;
    expect(plan(game, me).facing).toBe(1);
  });
});

describe('shotgun', () => {
  const COST = 12 + 11 / 2;
  const shoot = (rock: Rock, from: [number, number], to: [number, number], hp = 100, others: [number, number, number][] = []) => {
    const { game, me, buddies } = arena(rock, [[0, ...from], [1, ...to], ...others]);
    arm(game, { shotgun: 2 });
    buddies[1].hp = hp;
    return { game, me, buddies, plan: plan(game, me) };
  };

  it('is worth nine tenths of both barrels', () => {
    expect(shoot(OPEN_SKY, [40, 30], [43, 34]).plan).toMatchObject({ weapon: 'shotgun', facing: 1, power: 1, aim: Math.atan2(4, 3) });
    expect(shoot(OPEN_SKY, [40, 30], [43, 34]).plan.score).toBeCloseTo(44 * 0.9 - COST, 10);
    expect(shoot(OPEN_SKY, [40, 30], [43, 34], 44).plan.score).toBeCloseTo(44 * 0.9 + KILL - COST, 10);
    expect(shoot(OPEN_SKY, [40, 30], [43, 34], 44.5).plan.score).toBeCloseTo(44 * 0.9 - COST, 10);
    expect(shoot(OPEN_SKY, [40, 30], [37, 34]).plan.facing).toBe(-1);
  });

  it('stops at its range and at the first rock, but not at rock behind the target', () => {
    expect(shoot(OPEN_SKY, [0, 40], [31.99, 40]).plan.weapon).toBe('shotgun');
    expect(shoot(OPEN_SKY, [0, 40], [32, 40]).plan.score).toBe(-Infinity);
    expect(shoot((x) => x - 45.3, [40, 30], [45, 30]).plan.weapon).toBe('shotgun');
    expect(shoot((x) => 0.5 - Math.abs(x - 43), [40, 30], [45, 30]).plan.score).toBe(-Infinity);
    // A shelf across a steep line of fire.
    expect(shoot((_x, y) => 0.5 - Math.abs(y - 34), [40, 30], [46, 38]).plan.score).toBe(-Infinity);
  });

  it.each<[string, [number, number, number], boolean]>([
    ['halfway along the line', [0, 43, 34], false],
    ['a little off the line', [0, 43.32, 33.76], false],
    ['well off the line', [0, 43.64, 33.52], true],
    ['just behind the shooter', [0, 39.5, 30.35], true],
    ['past the target', [0, 49, 42], true],
    ['halfway, but an enemy', [1, 43, 34], true],
  ])('holds fire for a team-mate %s', (_where, spot, fires) => {
    expect(shoot(OPEN_SKY, [40, 30], [46, 38], 100, [spot]).plan.score > -Infinity).toBe(fires);
  });

  it('shoots past a fallen team-mate', () => {
    const { game, me, buddies } = shoot(OPEN_SKY, [40, 30], [46, 38], 100, [[0, 43, 34]]);
    buddies[2].alive = false;
    expect(plan(game, me).weapon).toBe('shotgun');
  });

  it('clears a team-mate level with the shooter or the target, and one just brushing the line', () => {
    const clear = (x: number, y: number) => shoot(OPEN_SKY, [0, 40], [10, 40], 100, [[0, x, y]]).plan.score > -Infinity;
    expect(clear(0, 40.5)).toBe(true);
    expect(clear(10, 40.5)).toBe(true);
    expect(clear(5, 40.65)).toBe(false);
    expect(clear(5, 40.75)).toBe(true);
  });

  it('keeps the first of two equally good victims', () => {
    expect(shoot(OPEN_SKY, [40, 30], [45, 30], 100, [[1, 35, 30]]).plan.facing).toBe(1);
  });
});

describe('air strikes', () => {
  /** The planner takes the first rock below the sky in quarter steps: a quarter under the floor. */
  const DROP = STAND - (FLOOR - 0.25);
  const mule = hurt(DROP, 3.2, 35) * 3 - 20;
  const MULE_COST = 12 + (35 + 35 / 2) / 2;

  it('counts every second smash of the mule', () => {
    const { game, me } = arena(FLAT, [
      [0, 40, STAND],
      [1, 80, STAND],
    ]);
    arm(game, { mule: 1 });
    const chosen = plan(game, me);
    expect(chosen).toMatchObject({ weapon: 'mule', target: 80, facing: 1, strikeDir: 1, power: 1, aim: me.aim });
    expect(chosen.score).toBeCloseTo(mule - MULE_COST, 10);
  });

  it('spreads five bombs evenly around the enemy', () => {
    const { game, me } = arena(FLAT, [
      [0, 40, STAND],
      [1, 80, STAND],
    ]);
    arm(game, { airstrike: 1 });
    const chosen = plan(game, me);
    // The outer two miss and count as far off as they land.
    const near = Math.hypot(1.7, DROP);
    const far = Math.hypot(3.4, DROP) - 0.3;
    expect(chosen.target).toBe(80);
    expect(chosen.score).toBeCloseTo(-20 + hurt(DROP, 2.4, 25) + 2 * hurt(near, 2.4, 25) - 2 * far - (12 + (25 + 62.5) / 2), 8);
  });

  it.each([-1, 1] as const)('shifts the row of bombs by one away from a team-mate on side %s', (side) => {
    const { game, me } = arena(FLAT, [
      [0, 20, STAND],
      [1, 80, STAND],
      [0, 80 + side * 3.4, STAND],
    ]);
    arm(game, { airstrike: 1 });
    expect(plan(game, me).target).toBeCloseTo(80 - side * 1.7, 10);
  });

  it('flies in from its own side, and from the left when the target is exactly level', () => {
    const { game, me, buddies } = arena(FLAT, [
      [0, 80, STAND],
      [1, 40, STAND],
    ]);
    arm(game, { mule: 1 });
    expect(plan(game, me)).toMatchObject({ target: 40, facing: -1, strikeDir: -1 });
    me.body.y = 60;
    buddies[1].body.x = 80;
    expect(plan(game, me)).toMatchObject({ target: 80, facing: 1, strikeDir: 1 });
  });

  it('keeps the first of two equally good targets, and the better of two others', () => {
    const { game, me, buddies } = arena(FLAT, [
      [0, 20, STAND],
      [1, 80, STAND],
      [1, 100, STAND],
    ]);
    arm(game, { mule: 1 });
    expect(plan(game, me).target).toBe(80);
    buddies[1].hp = 10;
    expect(plan(game, me).target).toBe(80);
  });

  it.each([0.5, -0.5])('aims napalm upwind by the drift of its light canisters in wind %s', (wind) => {
    const { game, me } = arena(FLAT, [
      [0, 10, STAND],
      [1, 64, STAND],
    ]);
    game.wind = wind;
    arm(game, { napalm: 1 });
    const chosen = plan(game, me);
    // Twenty-two units above the highest ground: acceleration 10.8 sideways against 15 down.
    const drift = (22 * (wind * 12 * 1.8)) / (25 * 0.6);
    // Four canisters 2.4 apart. Shifting by one still puts two of them next to the enemy.
    const offsets = [-3.6, -1.2, 1.2, 3.6];
    const worth = offsets.reduce((sum, dx) => {
      const d = Math.hypot(dx, DROP);
      return sum + (hurt(d, 1.3, 5) || 0.3 - d);
    }, -20);
    expect(chosen.target).toBeCloseTo(64 - drift, 8);
    expect(chosen.score).toBeCloseTo(worth - (12 + 13 / 2), 8);
  });
});

describe('the price of reaching for a weapon', () => {
  /** What the open choice loses against being stuck with the weapon: exactly its price. */
  const price = (weapon: WeaponId, stock: number, used = 0) => {
    const { game, me } = arena(FLAT, [
      [0, 40, STAND],
      [1, 41.5, STAND],
      [1, 80, STAND],
    ]);
    arm(game, { [weapon]: stock });
    const history = new Map<WeaponId, number>([[weapon, used]]);
    return plan(game, me, 'easy', weapon, history).score - plan(game, me, 'easy', undefined, history).score;
  };

  it('grows with the payload and shrinks with the stock', () => {
    expect(price('punch', Infinity)).toBe(0);
    expect(price('bat', 1)).toBeCloseTo(12 + 25 / 2, 10);
    expect(price('bat', 5)).toBeCloseTo(12 + 25 / 10, 10);
    expect(price('airstrike', 1)).toBeCloseTo(12 + (25 + 5 * 25 * 0.5) / 2, 10);
    expect(price('napalm', 2)).toBeCloseTo(12 + (3 + 4 * 5 * 0.5) / 4, 10);
  });

  it('grows with every use up to the fourth, faster for a limited weapon', () => {
    expect(price('punch', Infinity, 1)).toBeCloseTo(3.5, 10);
    expect(price('punch', Infinity, 4)).toBeCloseTo(14, 10);
    expect(price('punch', Infinity, 9)).toBeCloseTo(14, 10);
    expect(price('bat', 1, 1)).toBeCloseTo(24.5 + 9, 10);
    expect(price('bat', 1, 9)).toBeCloseTo(24.5 + 36, 10);
  });

  it('counts half of what the fragments of a cluster weapon add up to', () => {
    const open = (stock: number) => {
      const { game, me } = arena(FLAT, [
        [0, 40, STAND],
        [1, 60, STAND],
      ]);
      arm(game, { cluster: stock });
      return plan(game, me).score;
    };
    // Twenty-five of its own and half of five times ten; the last one carries all of it.
    expect(open(2) - open(1)).toBeCloseTo((25 + 25) / 2 / 2, 10);
  });
});

describe('the holy grenade', () => {
  it('is thrown at an enemy within reach on every level', () => {
    const { game, me } = arena(FLAT, [
      [0, 40, STAND],
      [1, 65, STAND],
    ]);
    arm(game, { holy: 1 });
    for (const level of ['easy', 'normal', 'hard'] as const) {
      const chosen = plan(game, me, level);
      expect([chosen.weapon, chosen.facing]).toEqual(['holy', 1]);
      expect(chosen.score).toBeGreaterThan(0);
    }
  });
});

describe('searching a throw', () => {
  /** Best score over a level's whole grid of angles and powers, walked with the given stride. */
  const exhaustive = (game: Game, me: Buddy, weapon: WeaponId, angles: number, powers: number, stride: number) => {
    let best = -Infinity;
    for (const facing of [1, -1] as const) {
      for (let a = 0; a < angles; a += stride) {
        for (let s = 0; s < powers; s += stride) {
          const hit = simulateShot(game, me, weapon, facing, -0.35 + (1.75 * a) / (angles - 1), 0.3 + (0.7 * s) / (powers - 1));
          if (hit) best = Math.max(best, scoreWeapon(game, me, hit.x, hit.y, WEAPONS[weapon]));
        }
      }
    }
    return best;
  };

  it('tries ten angles and five powers on Easy, and every other one for a weapon in short supply', () => {
    // Out of range, so the furthest throw is the best one and a coarser grid is measurably worse.
    const { game, me } = arena(FLAT, [
      [0, 10, STAND],
      [1, 100, STAND],
    ]);
    arm(game, { bazooka: Infinity });
    expect(plan(game, me).score).toBeCloseTo(exhaustive(game, me, 'bazooka', 10, 5, 1), 10);
    expect(plan(game, me).power).toBe(1);
    arm(game, { grenade: 3 });
    expect(plan(game, me).score).toBeCloseTo(exhaustive(game, me, 'grenade', 10, 5, 2) - 12 - 25 / 3, 10);
    expect(plan(game, me, 'easy', 'grenade').score).toBeCloseTo(exhaustive(game, me, 'grenade', 10, 5, 1), 10);
  });

  it('never throws steeper than its steepest angle', () => {
    // Behind a tall wall right next door, only a throw past the vertical would come down closer.
    const { game, me } = arena(
      (x, y) => Math.max(FLOOR - y, Math.min(0.6 - Math.abs(x - 41.8), 45 - y)),
      [
        [0, 40, STAND],
        [1, 43.3, STAND],
      ],
    );
    arm(game, { bazooka: Infinity });
    expect(plan(game, me).score).toBeCloseTo(exhaustive(game, me, 'bazooka', 10, 5, 1), 10);
  });

  it('keeps the first of two mirrored throws', () => {
    const { game, me } = arena(FLAT, [
      [0, 40, STAND],
      [1, 52, STAND],
      [1, 28, STAND],
    ]);
    arm(game, { bazooka: Infinity });
    expect(plan(game, me).facing).toBe(1);
  });
});

describe('releasing a sheep', () => {
  it('leaves time to think and to aim before the turn ends', () => {
    const { game, me } = arena(FLAT, [
      [0, 20, STAND],
      [1, 120, STAND],
    ]);
    arm(game, { sheep: 1 });
    // The sheep never arrives, so the last allowed moment is the best one: 7.75 less 1.2 and 1.5.
    game.turnTimeLeft = 7.75;
    const chosen = plan(game, me);
    expect(chosen).toMatchObject({ weapon: 'sheep', facing: 1, power: 1 });
    expect(chosen.delay).toBeCloseTo(5, 10);
    expect(chosen.score).toBeCloseTo(simulateSheep(game, me, 1, 5.05).score - 12 - 75 / 2, 10);
  });

  it('keeps the first of two mirrored runs', () => {
    const { game, me } = arena(FLAT, [
      [0, 40, STAND],
      [1, 48, STAND],
      [1, 32, STAND],
    ]);
    arm(game, { sheep: 1 });
    expect(simulateSheep(game, me, 1, 5)).toEqual(simulateSheep(game, me, -1, 5));
    expect(plan(game, me).facing).toBe(1);
  });
});

describe('how much each level shakes', () => {
  /** Draws that make the Gaussian exactly +1 or -1: one standard deviation. */
  const deviation = (sign: 1 | -1) => {
    let draw = 0;
    return () => (draw++ % 2 === 0 ? Math.exp(-0.5) : sign > 0 ? 0 : 0.5);
  };

  it.each([
    ['easy', 0.12, 0.1],
    ['normal', 0.025, 0.025],
    ['hard', 0.012, 0.012],
  ] as const)('%s misses by its own aim and power error', (level, aimError, powerError) => {
    const { game, me } = arena(FLAT, [
      [0, 40, STAND],
      [1, 41.5, STAND],
    ]);
    arm(game, { punch: Infinity });
    const low = planAttack(game, me, level, deviation(-1));
    expect(low.aim).toBeCloseTo(-aimError, 10);
    expect(low.power).toBeCloseTo(1 - powerError, 10);
    expect(low.delay).toBeUndefined();
    const high = planAttack(game, me, level, deviation(1));
    expect(high.aim).toBeCloseTo(aimError, 10);
    expect(high.power).toBe(1);
  });

  it('shakes the moment of detonation five times as much', () => {
    const { game, me } = arena(FLAT, [
      [0, 40, STAND],
      [1, 60, STAND],
    ]);
    arm(game, { sheep: 1 });
    const { time } = simulateSheep(game, me, 1, 45 - 1.2 - 1.5);
    expect(planAttack(game, me, 'easy', deviation(1)).delay).toBeCloseTo(time + 0.5, 10);
    expect(planAttack(game, me, 'easy', deviation(-1)).delay).toBeCloseTo(time - 0.5, 10);
  });
});

describe('with several opponents', () => {
  /** Team B is one buddy with 100 of 400 health, team C three with the rest. */
  const crowd = (rock: Rock, from: [number, number], b: [number, number], stock: Partial<Record<WeaponId, number>>) => {
    const made = arena(rock, [
      [0, ...from],
      [1, ...b],
      [2, 100, 50],
      [2, 105, 50],
      [2, 110, 50],
    ]);
    arm(made.game, stock);
    return plan(made.game, made.me, 'normal');
  };
  /** A quarter of the health where half would be even, and only one buddy left to finish. */
  const weight = 1 + (0.25 - 0.5) + 0.35;

  it.each<[WeaponId, number, Rock, [number, number], [number, number], number]>([
    ['torch', 2, SOLID, [40, 30], [45, 30], 15 * weight - 6 - TORCH_COST],
    ['drill', 2, SOLID, [40, 30], [40, 25], 15 * weight - 6 - TORCH_COST],
    ['mine', 2, OPEN_SKY, [40, 30], [43, 30], 32 * weight - 18],
    ['flysheep', 1, OPEN_SKY, [40, 30], [50, 30], 41.25 * weight - FLYSHEEP_COST],
    ['selfdestruct', 1, OPEN_SKY, [40, 30], [43, 34], 53 * weight - 130],
    ['punch', Infinity, FLAT, [40, STAND], [41.5, STAND], 45 * weight + 5],
    ['minigun', 1, FLAT, [40, STAND], [50, STAND], 49 * weight - 10 - 14.5],
    ['shotgun', 2, OPEN_SKY, [40, 30], [43, 34], 39.6 * weight - 17.5],
  ])('weighs the %s by how much the victim matters', (weapon, stock, rock, from, to, score) => {
    const chosen = crowd(rock, from, to, { [weapon]: stock });
    expect(chosen.weapon).toBe(weapon);
    expect(chosen.score).toBeCloseTo(score, 8);
  });
});
