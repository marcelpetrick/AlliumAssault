// SPDX-FileCopyrightText: 2026 Marcel Petrick <mail@marcelpetrick.it>
// SPDX-License-Identifier: GPL-3.0-or-later

import { describe, expect, it } from 'vitest';
import { WATER_LEVEL, WORLD_HEIGHT, WORLD_WIDTH } from '../src/core/constants';
import { Game, type Phase } from '../src/core/game';
import { Terrain } from '../src/core/terrain';
import type { WeaponId } from '../src/core/weapons';
import { config, flatGame, team } from './helpers';

/** Two single-buddy teams in open air: nothing falls into anything while time stands still. */
function ready(weapon: WeaponId = 'bazooka'): Game {
  const g = new Game(config([team('A', 1), team('B', 1)]), {
    terrain: new Terrain(WORLD_WIDTH, WORLD_HEIGHT, WATER_LEVEL),
    spawns: [30, 90].map((x) => ({ x, y: 20.65 })),
  });
  g.phase = 'aiming';
  g.phaseTime = 0;
  g.teams[0].ammo[weapon] = 2;
  g.selectWeapon(weapon);
  g.drainEvents();
  return g;
}

/** Every single reason for which a command has to be refused, each one on its own. */
const REFUSALS: { reason: string; spoil: (g: Game) => void }[] = [
  { reason: 'outside the aiming phase', spoil: (g) => void (g.phase = 'retreat') },
  { reason: 'when the buddy is dead', spoil: (g) => void (g.buddies[0].alive = false) },
  { reason: 'without an active buddy', spoil: (g) => void (g.activeBuddy = null) },
  { reason: 'without an active team', spoil: (g) => void (g.activeTeam = -1) },
  { reason: 'while a shot is charging', spoil: (g) => void (g.charge = 0.5) },
  { reason: 'without ammunition', spoil: (g) => void (g.teams[0].ammo[g.weapon] = 0) },
];

describe('commands that point at the map', () => {
  const COMMANDS: { weapon: WeaponId; use: (g: Game) => unknown; refused: unknown }[] = [
    {
      weapon: 'airstrike',
      use: (g) => {
        g.strike(60);
      },
      refused: undefined,
    },
    { weapon: 'platform', use: (g) => g.placePlatform({ x: 60, y: 30, angle: 0 }), refused: false },
    { weapon: 'teleport', use: (g) => g.teleportTo(60, 30), refused: false },
  ];

  for (const { weapon, use, refused } of COMMANDS) {
    it.each(REFUSALS)(`refuse the ${weapon} $reason`, ({ spoil }) => {
      const g = ready(weapon);
      spoil(g);
      const { phase, charge } = g;
      const ammo = g.teams[0].ammo[weapon];
      expect(use(g)).toBe(refused);
      expect(g.drainEvents()).toEqual([]);
      expect(g.teams[0].ammo[weapon]).toBe(ammo);
      expect(g).toMatchObject({ phase, charge, drops: [], shotsLeft: 1 });
      expect(g.terrain.platforms).toHaveLength(0);
      expect(g.buddies[0].body.x).toBe(30);
    });

    it(`refuse the ${weapon} while another weapon is in hand, and accept it otherwise`, () => {
      const other = ready('bazooka');
      other.teams[0].ammo[weapon] = 2;
      expect(use(other)).toBe(refused);
      expect(other.phase).toBe('aiming');
      const g = ready(weapon);
      use(g);
      expect(g).toMatchObject({ phase: 'retreat', retreatLeft: 5, shotsLeft: 0 });
      expect(g.teams[0].ammo[weapon]).toBe(1);
      const { buddies, favourites } = g.summary();
      expect(buddies.find((b) => b.id === g.buddies[0].id)?.shots).toBe(1);
      expect(favourites).toEqual([{ weapon, uses: 1 }]);
    });
  }

  it('announce a teleport with both of its ends', () => {
    const g = ready('teleport');
    const { x, y } = g.buddies[0].body;
    expect(g.teleportTo(60, 30)).toBe(true);
    expect(g.drainEvents()).toEqual([{ type: 'teleport', weapon: 'teleport', buddy: g.buddies[0].id, fromX: x, fromY: y, x: 60, y: 30 }]);
    expect(g.buddies[0].body).toMatchObject({ x: 60, y: 30, vx: 0, vy: 0, grounded: false, restTime: 0, impact: 0 });
  });

  it('let a board be set where only a dead buddy lies', () => {
    const g = ready('platform');
    Object.assign(g.buddies[1].body, { x: 60, y: 30 });
    expect(g.placePlatform({ x: 60, y: 30, angle: 0 })).toBe(false);
    g.buddies[1].alive = false;
    expect(g.placePlatform({ x: 60, y: 30, angle: 0 })).toBe(true);
  });
});

describe('the places a teleport may lead to', () => {
  it('end exactly one unit from the sides and the top, and at the bottom of the map', () => {
    const g = ready('teleport');
    const { width, height } = g.terrain;
    for (const [x, y] of [
      [1, 30],
      [width - 1, 30],
      [60, 0],
      [60, height - 1],
    ])
      expect(g.canTeleportTo(x, y)).toBe(true);
    for (const [x, y] of [
      [0.99, 30],
      [width - 0.99, 30],
      [60, -0.01],
      [60, height - 0.99],
      [NaN, 30],
      [60, NaN],
    ])
      expect(g.canTeleportTo(x, y)).toBe(false);
  });

  it('need room for the whole buddy, and somebody to send', () => {
    const g = ready('teleport');
    g.terrain.fill((_x, y) => 20 - y);
    g.buddies[0].body.radius = 0.5;
    // A straight field makes the distance exact: half a unit above the ground is just enough.
    expect(g.canTeleportTo(60, 20.5)).toBe(true);
    expect(g.canTeleportTo(60, 20.4375)).toBe(false);
    g.activeBuddy = null;
    expect(g.canTeleportTo(60, 30)).toBe(false);
  });
});

describe('the fire button', () => {
  it.each(REFUSALS)('does nothing $reason', ({ spoil }) => {
    for (const weapon of ['bazooka', 'minigun'] as const) {
      const g = ready(weapon);
      spoil(g);
      const { phase, charge } = g;
      g.pressFire();
      expect(g).toMatchObject({ phase, charge, action: null, projectiles: [], shotsLeft: 1 });
      expect(g.drainEvents()).toEqual([]);
    }
  });

  it('fires the second barrel although the first took the last cartridge', () => {
    const g = ready('shotgun');
    g.teams[0].ammo.shotgun = 1;
    g.pressFire();
    expect(g.teams[0].ammo.shotgun).toBe(0);
    expect(g).toMatchObject({ shotsLeft: 1, phase: 'aiming' });
    g.pressFire();
    expect(g).toMatchObject({ shotsLeft: 0, phase: 'retreat' });
    expect(g.teams[0].ammo.shotgun).toBe(0);
  });

  it('only charges a homing rocket while its target still has health', () => {
    const g = ready('homing');
    expect(g.targetBuddy(g.buddies[1].id)).toBe(true);
    g.buddies[1].hp = 0;
    g.pressFire();
    expect(g.charge).toBeNull();
    g.buddies[1].hp = 1;
    g.pressFire();
    expect(g.charge).toBe(0);
    // The target may still be lost before the button is released.
    g.buddies[1].hp = 0;
    g.releaseFire();
    expect(g).toMatchObject({ charge: null, projectiles: [], phase: 'aiming', shotsLeft: 1 });
    expect(g.teams[0].ammo.homing).toBe(2);
  });

  it('gives only a homing rocket a target', () => {
    const locked = ready('homing');
    locked.targetBuddy(locked.buddies[1].id);
    locked.pressFire();
    locked.releaseFire();
    expect(locked.projectiles[0].target).toBe(locked.buddies[1].id);
    const plain = ready('bazooka');
    plain.homingTarget = plain.buddies[1].id;
    plain.pressFire();
    plain.releaseFire();
    expect(plain.projectiles).toHaveLength(1);
    expect(plain.projectiles[0].target).toBeUndefined();
  });

  it.each([
    { reason: 'without a buddy', spoil: (g: Game) => void (g.activeBuddy = null) },
    { reason: 'without a team', spoil: (g: Game) => void (g.activeTeam = -1) },
    { reason: 'outside the aiming phase', spoil: (g: Game) => void (g.phase = 'settling') },
  ])('drops a charge released $reason', ({ spoil }) => {
    const g = ready('bazooka');
    g.charge = 0.5;
    spoil(g);
    g.releaseFire();
    expect(g).toMatchObject({ charge: null, projectiles: [], shotsLeft: 1 });
    expect(g.drainEvents()).toEqual([]);
  });

  it('does not cut the engine of a jetpack that is no longer flown', () => {
    const g = ready('jetpack');
    g.pressFire();
    expect(g.phase).toBe('jetpacking');
    if (g.action?.kind !== 'jetpack') throw new Error('jetpack did not start');
    g.phase = 'settling';
    g.pressFire();
    expect(g.action.left).toBe(6);
    g.phase = 'jetpacking';
    g.pressFire();
    expect(g.action.left).toBe(0);
  });

  it('ignores the rope button without a rope or a living buddy', () => {
    const g = ready('rope');
    g.phase = 'roping';
    g.pressFire();
    expect(g.action).toBeNull();
    for (const spoil of [(x: Game) => void (x.activeBuddy = null), (x: Game) => void (x.buddies[0].alive = false)]) {
      const h = ready('rope');
      h.pressFire();
      h.drainEvents();
      const rope = h.rope;
      spoil(h);
      h.pressFire();
      expect(h.rope).toBe(rope);
      expect(h.drainEvents()).toEqual([]);
    }
  });

  it('lets go of the rope and shoots the next hook from the muzzle', () => {
    const g = ready('rope');
    const b = g.buddies[0];
    b.aim = 0;
    const shot = { type: 'ropeShot', buddy: b.id, x: b.body.x + 1.05, y: b.body.y };
    g.pressFire();
    expect(g.drainEvents().at(-1)).toEqual(shot);
    expect(g.rope?.paid).toBe(false);
    g.pressFire();
    expect(g.rope).toBeNull();
    expect(g.drainEvents()).toEqual([{ type: 'ropeRelease', buddy: b.id }]);
    g.pressFire();
    expect(g.rope?.state).toBe('flying');
    expect(g.drainEvents()).toEqual([shot]);
  });
});

describe('locking a homing target', () => {
  it.each([
    ...REFUSALS.filter((r) => !/team|ammunition/.test(r.reason)),
    { reason: 'with an ordinary weapon', spoil: (g: Game) => void (g.weapon = 'bazooka') },
    { reason: 'on a dead buddy', spoil: (g: Game) => void (g.buddies[1].alive = false) },
    { reason: 'on a buddy without health', spoil: (g: Game) => void (g.buddies[1].hp = 0) },
    { reason: 'on an ally', spoil: (g: Game) => void (g.buddies[1].team = 0) },
  ])('is refused $reason', ({ spoil }) => {
    const g = ready('homing');
    spoil(g);
    expect(g.targetBuddy(g.buddies[1].id)).toBe(false);
    expect(g.homingTarget).toBeNull();
  });

  it('takes a living enemy, but nobody unknown', () => {
    const g = ready('homing');
    expect(g.targetBuddy(999)).toBe(false);
    expect(g.targetBuddy(g.buddies[1].id)).toBe(true);
    expect(g.homingTarget).toBe(g.buddies[1].id);
  });
});

describe('moving the buddy', () => {
  it('jumps along its facing with the documented speeds, and only when it may', () => {
    const g = ready();
    const b = g.buddies[0];
    b.body.grounded = true;
    b.facing = -1;
    g.jump();
    expect(b.body).toMatchObject({ vx: -5.5, vy: 9, grounded: false });
    b.body.grounded = true;
    g.jump(true);
    expect(b.body).toMatchObject({ vx: 2.2, vy: 13, grounded: false });
    expect(g.drainEvents()).toEqual([
      { type: 'jump', buddy: b.id },
      { type: 'jump', buddy: b.id },
    ]);
  });

  it('does not jump in a phase that belongs to the weapon, nor without a buddy', () => {
    const g = ready();
    g.buddies[0].body.grounded = true;
    g.phase = 'settling';
    g.jump();
    g.phase = 'aiming';
    g.activeBuddy = null;
    g.jump();
    expect(g.buddies[0].body).toMatchObject({ vx: 0, vy: 0 });
    expect(g.drainEvents()).toEqual([]);
  });

  it('turns to the side it walks to', () => {
    const g = ready();
    const b = g.buddies[0];
    b.body.grounded = true;
    g.input.left = true;
    g.step();
    expect(b.facing).toBe(-1);
    expect(b.body.x).toBeCloseTo(30 - 3.2 / 60, 6);
  });

  it('puts the muzzle 1.05 units along the aim, whichever way the buddy faces', () => {
    const g = ready();
    const b = g.buddies[0];
    Object.assign(b.body, { x: 30, y: 40 });
    b.aim = Math.asin(0.6);
    for (const facing of [1, -1] as const) {
      b.facing = facing;
      const m = g.muzzle(b);
      expect(m.x).toBeCloseTo(30 + facing * 0.84, 9);
      expect(m.y).toBeCloseTo(40.63, 9);
    }
  });
});

describe('choosing the side an air strike comes from', () => {
  const after = (weapon: WeaponId, phase: Phase) => {
    const g = ready(weapon);
    g.phase = phase;
    expect(g.strikeDir).toBe(1);
    g.setStrikeDir(-1);
    return g.strikeDir;
  };

  it('works only while a strike that needs a plane is aimed', () => {
    expect(after('airstrike', 'aiming')).toBe(-1);
    expect(after('airstrike', 'retreat')).toBe(1);
    expect(after('mule', 'aiming')).toBe(1);
    expect(after('bazooka', 'aiming')).toBe(1);
  });

  it('is offered under the same conditions', () => {
    expect(ready('airstrike').choosingApproach).toBe(true);
    expect(ready('mule').choosingApproach).toBe(false);
    expect(ready('bazooka').choosingApproach).toBe(false);
    const g = ready('airstrike');
    g.activeBuddy = null;
    expect(g.choosingApproach).toBe(false);
  });
});

describe('what a match is set up with', () => {
  it('reports the burst only while a burst runs', () => {
    const g = ready('torch');
    g.pressFire();
    expect(g.action?.kind).toBe('torch');
    expect(g.burst).toBeNull();
  });

  it('knows four factions, and every other team stands alone', () => {
    const teams = [0, 3, 4, -1, 1.5, undefined].map((faction, k) => ({ ...team(`T${k}`, 1), faction }));
    const g = flatGame([10, 30, 50, 70, 90, 110], teams, { tagTeams: true });
    expect(teams.map((_, k) => g.factionOf(k))).toEqual([0, 3, 2, 3, 4, 5]);
  });

  it('finds separate places on the ground itself when none are given', () => {
    const [a, b] = flatGame([], [team('A', 1), team('B', 1)]).buddies;
    expect(Math.abs(a.body.x - b.body.x)).toBeGreaterThanOrEqual(7);
    // Ground at 20, a buddy's radius of 0.6 and the documented 0.05 of air below it.
    for (const { body } of [a, b]) expect(body.y).toBeCloseTo(20.65, 5);
  });
});
