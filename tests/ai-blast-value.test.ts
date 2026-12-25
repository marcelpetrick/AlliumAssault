// SPDX-FileCopyrightText: 2026 Marcel Petrick <mail@marcelpetrick.it>
// SPDX-License-Identifier: GPL-3.0-or-later

import { describe, expect, it } from 'vitest';
import { NO_KNOWLEDGE, planAttack, scoreBlast, scoreWeapon, type AiKnowledge } from '../src/core/ai';
import { placeMine } from '../src/core/mines';
import { WEAPONS, type WeaponDef } from '../src/core/weapons';
import { arena, arm, FLAT, FLOOR, lay, OPEN_SKY, STAND, steady, type Rock, type Spot } from './support/aiArena';

/** A plain blast with round numbers: forty damage at the centre, nothing four units further out. */
const BLAST: WeaponDef = { ...WEAPONS.bazooka, radius: 4, damage: 40, force: 10 };
const KILL = 40;
/** Damage at a centre distance, measured from halfway into the buddy. */
const at = (distance: number, radius = 4, damage = 40): number => damage * (1 - Math.max(0, distance - 0.3) / radius);
const knowing = (what: Partial<AiKnowledge>): AiKnowledge => ({ crates: false, knockback: false, focus: false, ...what });

describe('what a blast is worth', () => {
  const value = (spots: readonly Spot[], hp: number[] = []) => {
    const { game, me, buddies } = arena(OPEN_SKY, spots);
    hp.forEach((left, k) => {
      buddies[k].hp = left;
      buddies[k].alive = left > 0;
    });
    return scoreBlast(game, me, 40, 30, BLAST);
  };
  const FAR_ME: Spot = [0, 10, 30];

  it('is the damage it does, and forty more for a kill', () => {
    expect(value([FAR_ME, [1, 41.5, 32]])).toBeCloseTo(at(2.5), 10);
    // The whole blast lands on a buddy at its centre: exactly its last forty points is a kill.
    expect(value([FAR_ME, [1, 40, 30]], [100, 40])).toBe(40 + KILL);
    expect(value([FAR_ME, [1, 40, 30]], [100, 40.5])).toBe(40);
  });

  it('counts a hurt team-mate one and a half times and its own pain two and a half times', () => {
    const enemy: Spot = [1, 40, 30];
    expect(value([FAR_ME, enemy, [0, 42, 30]])).toBeCloseTo(40 - 1.5 * at(2), 10);
    expect(value([[0, 42, 30], enemy])).toBeCloseTo(40 - 2.5 * at(2), 10);
    expect(value([[0, 42, 30], enemy, [0, 40, 33]])).toBeCloseTo(40 - 2.5 * at(2) - 1.5 * at(3), 10);
  });

  it('is only a measure of how badly it missed when it hurts no enemy', () => {
    // Five times the harm done to its own side, and the distance to the nearest living enemy.
    expect(value([FAR_ME, [1, 46, 38], [1, 70, 30]])).toBeCloseTo(-9.7, 10);
    expect(
      value([
        [0, 42, 30],
        [1, 46, 38],
      ]),
    ).toBeCloseTo(-5 * 2.5 * at(2) - 9.7, 8);
  });

  it('forgets about the dead of either side', () => {
    expect(value([FAR_ME, [1, 40, 30], [0, 41, 30]], [100, 100, 0])).toBe(40);
    expect(value([FAR_ME, [1, 46, 38], [1, 41, 30]], [100, 100, 0])).toBeCloseTo(-9.7, 10);
  });
});

describe('fragments of a cluster weapon', () => {
  const cluster = WEAPONS.cluster;

  it('add a second, wider blast one unit above the impact', () => {
    const { game, me } = arena(OPEN_SKY, [
      [0, 10, 30],
      [1, 40, 33],
    ]);
    // Three units up, out of the first blast but two units from the centre of the second one.
    // Five bomblets of ten, of which two fifths are expected to hit within four and a half units.
    expect(scoreWeapon(game, me, 40, 30, cluster)).toBeCloseTo(-2.7 + at(2, 4.5, 20), 10);
    expect(scoreWeapon(game, me, 40, 30, BLAST)).toBeCloseTo(at(3), 10);
  });

  it('never count for worse than three times their damage', () => {
    const { game, me } = arena(OPEN_SKY, [
      [0, 40, 31],
      [1, 80, 31],
    ]);
    const first = -5 * 2.5 * at(1, 2.2, 25) - (Math.hypot(40, 1) - 0.3);
    expect(scoreWeapon(game, me, 40, 30, cluster)).toBeCloseTo(first - 60, 8);
  });
});

describe('knocking somebody into the water with a blast', () => {
  const SHOVE: WeaponDef = { ...WEAPONS.bazooka, radius: 10, damage: 10, force: 20 };
  const hard = knowing({ knockback: true });
  /** Solid ground with one narrow well down to the sea. */
  const well =
    (x0: number): Rock =>
    (x, y) =>
      Math.min(FLOOR - y, Math.abs(x - x0) - 0.4);
  const enemyAt = (rock: Rock, x: number, y: number, gravity = 1) =>
    arena(
      rock,
      [
        [0, 100, STAND],
        [1, x, y],
      ],
      { gravity },
    );

  it('foresees where the shove brings the victim down, under any gravity', () => {
    // Five units off, up and to the right. Falloff 0.53: 6.36 sideways and 8.48 + 3.71 up.
    const falloff = 1 - 4.7 / 10;
    const up = (0.8 + 0.35) * 20 * falloff;
    const flight = (up + Math.sqrt(up * up + 2 * 50)) / 50;
    const land = 20 + 0.6 * 20 * falloff * flight;
    expect(land).toBeCloseTo(23.557, 2);
    const inside = enemyAt(well(23.5), 20, 30, 2);
    expect(scoreBlast(inside.game, inside.me, 17, 26, SHOVE, hard)).toBe(100 + KILL);
    expect(scoreBlast(inside.game, inside.me, 17, 26, SHOVE)).toBeCloseTo(5.3, 10);
    for (const x of [23, 24]) {
      const beside = enemyAt(well(x), 20, 30, 2);
      expect(scoreBlast(beside.game, beside.me, 17, 26, SHOVE, hard)).toBeCloseTo(5.3, 10);
    }
  });

  it('is pushed straight up by a blast at its very centre, and comes down where it was', () => {
    const { game, me } = enemyAt(well(20), 20, 21);
    expect(scoreBlast(game, me, 20, 21, SHOVE, hard)).toBe(10);
    expect(scoreBlast(game, me, 20, 20, SHOVE, hard)).toBeCloseTo(at(1, 10, 10), 10);
  });

  // A push of two sideways and 0.7 up carries the victim 0.62 units: into the well next to it.
  it('is moved by a shove of two units a second but not by less', () => {
    const { game, me } = enemyAt(well(20.5), 20, 21);
    expect(scoreBlast(game, me, 19.75, 21, { ...SHOVE, force: 2 }, hard)).toBe(100 + KILL);
    expect(scoreBlast(game, me, 19.75, 21, { ...SHOVE, force: 1.99 }, hard)).toBe(10);
  });

  it('keeps the greater damage of a blast that kills outright', () => {
    const { game, me, buddies } = enemyAt(well(20.5), 20, 21);
    buddies[1].hp = 6;
    expect(scoreBlast(game, me, 19.75, 21, { ...SHOVE, force: 2 }, hard)).toBe(10 + KILL);
  });

  it('looks at the ground as it is now, in this arena', () => {
    const wet = enemyAt(well(20.5), 20, 21);
    const dry = enemyAt(FLAT, 20, 21);
    const shove = { ...SHOVE, force: 2 };
    expect(scoreBlast(wet.game, wet.me, 19.75, 21, shove, hard)).toBe(100 + KILL);
    expect(scoreBlast(dry.game, dry.me, 19.75, 21, shove, hard)).toBe(10);
    expect(scoreBlast(wet.game, wet.me, 19.75, 21, shove, hard)).toBe(100 + KILL);
    // A platform across the well catches the same victim.
    wet.game.terrain.addDisc(20.5, 12, 3);
    expect(scoreBlast(wet.game, wet.me, 19.75, 21, shove, hard)).toBe(10);
  });
});

describe('knocking somebody off the edge of the map with a blast', () => {
  const SHOVE: WeaponDef = { ...WEAPONS.bazooka, radius: 10, damage: 10, force: 20 };
  const hard = knowing({ knockback: true });
  /** Worth of a blast beside an enemy one unit from the given edge, pushing them outwards. */
  const push = (edge: 'left' | 'right', walled: boolean, rock: Rock = FLAT) => {
    const width = arena(rock, [[0, 40, STAND]]).game.terrain.width;
    const x = edge === 'left' ? 1 : width - 1;
    const { game, me } = arena(
      rock,
      [
        [0, 40, STAND],
        [1, x, STAND],
      ],
      { walled },
    );
    return scoreBlast(game, me, edge === 'left' ? x + 1 : x - 1, STAND, SHOVE, hard);
  };

  it('finishes them in an open arena', () => {
    expect([push('left', false), push('right', false)]).toEqual([100 + KILL, 100 + KILL]);
  });

  it('only hurts them where a wall holds them back', () => {
    expect([push('left', true), push('right', true)]).toEqual([expect.closeTo(at(1, 10, 10), 10), expect.closeTo(at(1, 10, 10), 10)]);
  });

  it('still drowns them where the sea reaches the foot of the wall', () => {
    const shore: Rock = (x, y) => Math.min(FLOOR - y, x - 0.8);
    expect(push('left', true, shore)).toBe(100 + KILL);
  });
});

describe('loose explosives in the blast', () => {
  const aware = knowing({ crates: true });

  it('set off a crate the blast touches: a second blast, and four points of lost supplies', () => {
    const value = (x: number, know = aware) => {
      const { game, me } = arena(OPEN_SKY, [
        [0, 100, 30],
        [1, x + 1, 30],
      ]);
      lay(game, 1, 'health', x, 30);
      return scoreBlast(game, me, 0, 30, { ...BLAST, radius: 2 }, know);
    };
    const chained = 10 * (1 - 0.7 / 1.8) - 4;
    const missed = (x: number) => -(x + 1 - 0.3);
    expect(value(2.4)).toBeCloseTo(chained, 10);
    expect(value(2.4, NO_KNOWLEDGE)).toBeCloseTo(missed(2.4), 10);
    // The blast has to reach the box itself, 0.45 across from its centre.
    expect(value(2 + 0.45)).toBeCloseTo(missed(2.45), 10);
    expect(value(2.6)).toBeCloseTo(missed(2.6), 10);
  });

  it('set off a mine the same way, with the mine’s own much bigger blast', () => {
    const value = (x: number, know = aware) => {
      const { game, me } = arena(OPEN_SKY, [
        [0, 100, 30],
        [1, x + 2, 30],
      ]);
      game.mines.push(placeMine(1, 1, 0, x, 30, true));
      return scoreBlast(game, me, 0, 30, { ...BLAST, radius: 2 }, know);
    };
    const missed = (x: number) => -(x + 2 - 0.3);
    expect(value(2.2)).toBeCloseTo(at(2, 3, 40), 10);
    expect(value(2.2, NO_KNOWLEDGE)).toBeCloseTo(missed(2.2), 10);
    expect(value(2 + 0.28)).toBeCloseTo(missed(2.28), 10);
    expect(value(2.5)).toBeCloseTo(missed(2.5), 10);
  });
});

describe('which opponent matters most', () => {
  const focused = knowing({ focus: true });
  const worth = (spots: readonly Spot[], hp: number[], factions?: number[]) => {
    const { game, me, buddies } = arena(OPEN_SKY, spots, {}, factions);
    hp.forEach((left, k) => {
      buddies[k].hp = left;
      buddies[k].alive = left > 0;
    });
    return { plain: scoreBlast(game, me, 40, 30, BLAST), focus: scoreBlast(game, me, 40, 30, BLAST, focused) };
  };

  it('is the team with the most health, and one down to its last buddy', () => {
    // B stands in the blast with 150 of 300 health in two buddies, C has the other half in two.
    const even: Spot[] = [
      [0, 10, 30],
      [1, 40, 30],
      [1, 90, 30],
      [2, 95, 30],
      [2, 99, 30],
    ];
    expect(worth(even, [100, 75, 75, 75, 75])).toEqual({ plain: 40, focus: 40 });
    expect(worth(even, [100, 80, 145, 50, 25]).focus).toBeCloseTo(40 * (1 + 0.75 - 0.5), 10);
    // Its team-mate is gone: a third of the health left, and one buddy from being wiped out.
    expect(worth(even, [100, 75, 0, 75, 75]).focus).toBeCloseTo(40 * (1 + 1 / 3 - 0.5 + 0.35), 10);
    // Only one opponent left in the match: nothing to compare.
    expect(worth(even, [100, 75, 0, 0, 0])).toEqual({ plain: 40, focus: 40 });
  });

  it('counts allied opponents as one', () => {
    // B and C are allies with 150 of 200 health between them, D has the rest and one buddy too.
    const spots: Spot[] = [
      [0, 10, 30],
      [1, 40, 30],
      [2, 90, 30],
      [3, 95, 30],
    ];
    expect(worth(spots, [100, 100, 50, 50], [0, 1, 1, 2]).focus).toBeCloseTo(40 * (1 + 0.75 - 0.5), 10);
  });
});

describe('what each level knows', () => {
  it('nothing, unless it is told', () => {
    expect(NO_KNOWLEDGE).toEqual({ crates: false, knockback: false, focus: false });
  });

  it('is nothing on Easy, crates and rivals on Normal, and shoves as well on Hard', () => {
    // One mule on an enemy beside a crate and a shore, with a second opponent far away.
    const shore: Rock = (x, y) => Math.min(FLOOR - y, x - 61.25);
    const { game, me } = arena(shore, [
      [0, 100, STAND],
      [1, 62, STAND],
      [2, 120, 50],
      [2, 125, 50],
    ]);
    lay(game, 1, 'health', 63);
    arm(game, { mule: 1 });
    const hit = (know: AiKnowledge) => scoreBlast(game, me, 62, FLOOR - 0.25, WEAPONS.mulebody, know);
    const levels = {
      easy: hit(NO_KNOWLEDGE),
      normal: hit(knowing({ crates: true, focus: true })),
      hard: hit({ crates: true, knockback: true, focus: true }),
    };
    // The crate pushes the victim off the cliff, so leaving out any piece of knowledge, or adding
    // one, makes this very blast worth something else.
    const others = [
      knowing({ crates: true }),
      knowing({ focus: true }),
      knowing({ crates: true, knockback: true }),
      knowing({ focus: true, knockback: true }),
    ].map(hit);
    expect(new Set([levels.easy, levels.normal, levels.hard]).size).toBe(3);
    expect(others).not.toContain(levels.normal);
    expect(others).not.toContain(levels.hard);
    for (const level of ['easy', 'normal', 'hard'] as const) {
      const chosen = planAttack(game, me, level, steady, 'mule');
      expect(chosen.target, level).toBe(62);
      expect(chosen.score, level).toBeCloseTo(3 * levels[level] - 20, 8);
    }
  });
});
