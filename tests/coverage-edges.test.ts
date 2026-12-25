// SPDX-FileCopyrightText: 2026 Marcel Petrick <mail@marcelpetrick.it>
// SPDX-License-Identifier: GPL-3.0-or-later

import { describe, expect, it } from 'vitest';
import { AiDriver, planAttack } from '../src/core/ai';
import { BUDDY_RADIUS, SETTLE_MAX, WATER_LEVEL, WORLD_HEIGHT, WORLD_WIDTH } from '../src/core/constants';
import { CRATE_RADIUS } from '../src/core/crates';
import { Game } from '../src/core/game';
import { createBody } from '../src/core/physics';
import { mulberry32, rngFor } from '../src/core/rng';
import { findSpawnCandidates, generateTerrain, pickSpawns } from '../src/core/terrain';
import { WEAPONS } from '../src/core/weapons';
import { config, flatGame, onlyWeapon, runUntil, team } from './helpers';

const aiming = (g: Game) => {
  expect(runUntil(g, () => g.phase === 'aiming', 5)).toBe(true);
};

const spawnCount = (seed: string, wanted: number) =>
  pickSpawns(
    findSpawnCandidates(generateTerrain({ seed, width: WORLD_WIDTH, height: WORLD_HEIGHT, waterLevel: WATER_LEVEL }), BUDDY_RADIUS),
    wanted,
    rngFor(seed, 'spawns'),
  ).length;

describe('match setup', () => {
  it('regenerates the island under a suffixed seed when the first one has too few safe spawns', () => {
    // Seed p7 offers 21 safe spots on its first island and 23 on its first retry.
    expect(spawnCount('p7', 23)).toBeLessThan(23);
    expect(spawnCount('p7#1', 23)).toBe(23);
    const first = generateTerrain({ seed: 'p7', width: WORLD_WIDTH, height: WORLD_HEIGHT, waterLevel: WATER_LEVEL });
    const retry = generateTerrain({ seed: 'p7#1', width: WORLD_WIDTH, height: WORLD_HEIGHT, waterLevel: WATER_LEVEL });
    const g = new Game(config([team('A', 12), team('B', 11)], { seed: 'p7' }));
    expect(g.terrain.solidFraction()).toBe(retry.solidFraction());
    expect(g.terrain.solidFraction()).not.toBe(first.solidFraction());
    // Every buddy got a spot of its own rather than sharing a wrapped-around one.
    expect(new Set(g.buddies.map((b) => `${b.body.x},${b.body.y}`)).size).toBe(23);
    // A roster the first island can hold keeps the seed as given.
    const small = new Game(config([team('A', 2), team('B', 2)], { seed: 'p7' }));
    expect(small.terrain.solidFraction()).toBe(first.solidFraction());
  }, 120_000);
});

describe('weapon actions at their edges', () => {
  it('exposes the flamethrower only while it sprays', () => {
    const g = flatGame([40, 100], [team('A', 1), team('B', 1)]);
    aiming(g);
    expect(g.flamer).toBeNull();
    g.selectWeapon('drill');
    g.pressFire();
    expect(g.phase).toBe('drilling');
    expect(g.drill).not.toBeNull();
    expect(g.flamer).toBeNull();
  });

  it('refuses every teleport target once the active buddy is dead', () => {
    const g = flatGame([40, 100], [team('A', 1), team('B', 1)]);
    aiming(g);
    expect(g.canTeleportTo(60, 30)).toBe(true);
    g.activeBuddy!.alive = false;
    expect(g.canTeleportTo(60, 30)).toBe(false);
  });

  it('the drill throws a buddy beside the bit away from it, to the left as well as to the right', () => {
    for (const side of [-1, 1] as const) {
      const g = flatGame([40, 100], [team('A', 1), team('B', 1)]);
      aiming(g);
      const enemy = g.buddies[1];
      enemy.body.x = 40 + side * 0.5;
      enemy.body.y = 15;
      g.terrain.carve(enemy.body.x, 15, 1.5);
      g.selectWeapon('drill');
      g.pressFire();
      expect(runUntil(g, () => enemy.hp < 100, 4)).toBe(true);
      expect(Math.sign(enemy.body.vx)).toBe(side);
      expect(enemy.body.vy).toBeGreaterThan(0);
    }
  });

  it('the flamethrower goes out at once when its buddy dies mid-spray', () => {
    const g = flatGame([40, 90], [team('A', 1), team('B', 1)]);
    aiming(g);
    g.selectWeapon('flamer');
    g.pressFire();
    g.simulate(0.3);
    const emitted = g.flamer!.emitted;
    expect(emitted).toBeGreaterThan(0);
    g.activeBuddy!.alive = false;
    const gobs = g.projectiles.length;
    g.step();
    expect(g.flamer).toBeNull();
    expect(g.action).toBeNull();
    expect(g.projectiles.length).toBeLessThanOrEqual(gobs);
  });
});

describe('guided sheep after the guiding phase', () => {
  const launched = (weapon: 'sheep' | 'flysheep') => {
    const g = flatGame([30, 90], [team('A', 1), team('B', 1)]);
    aiming(g);
    g.selectWeapon(weapon);
    g.pressFire();
    expect(g.phase).toBe('guiding');
    // The turn has already moved on to the retreat while the sheep is still out.
    g.phase = 'retreat';
    g.retreatLeft = 2;
    return g;
  };

  it('a sheep that drowns after the turn moved on leaves the running retreat alone', () => {
    for (const weapon of ['sheep', 'flysheep'] as const) {
      const g = launched(weapon);
      g.terrain.fill(() => -4);
      if (g.action?.kind === 'sheep') g.action.sheep.body.y = 2.5;
      else if (g.action?.kind === 'flyer') g.action.flyer.y = 2.5;
      g.step(0.1);
      expect(g.action).toBeNull();
      expect(g.drainEvents().some((e) => e.type === 'splash')).toBe(true);
      expect(g.phase).toBe('retreat');
      expect(g.retreatLeft).toBeLessThan(2);
    }
  });

  it('a flying sheep no longer answers the arrow keys once guiding is over', () => {
    const steered = (phase: 'guiding' | 'retreat') => {
      const g = launched('flysheep');
      g.phase = phase;
      const flyer = g.flyer!;
      const angle = flyer.angle;
      g.input.up = true;
      g.step(0.1);
      return g.flyer!.angle - angle;
    };
    expect(steered('guiding')).not.toBe(0);
    expect(steered('retreat')).toBe(0);
  });

  it('a sheep whose fuse runs out after guiding explodes without restarting the retreat', () => {
    const g = launched('sheep');
    if (g.action?.kind !== 'sheep') throw new Error('sheep did not launch');
    g.action.sheep.age = WEAPONS.sheep.fuse;
    // Well clear of its owner, so the blast does not end the turn by hurting the active buddy.
    g.action.sheep.body.x = 60;
    g.drainEvents();
    g.step(0.1);
    expect(g.action).toBeNull();
    expect(g.drainEvents().some((e) => e.type === 'explosion')).toBe(true);
    expect(g.phase).toBe('retreat');
    expect(g.retreatLeft).toBeLessThan(2);
  });
});

describe('rope and jetpack edges', () => {
  it('Space does nothing during a traversal whose buddy has died', () => {
    const g = flatGame([30, 90], [team('A', 1), team('B', 1)]);
    aiming(g);
    g.selectWeapon('rope');
    g.activeBuddy!.aim = Math.PI / 2;
    g.pressFire();
    expect(g.phase).toBe('roping');
    g.activeBuddy!.alive = false;
    g.drainEvents();
    g.pressFire();
    expect(g.drainEvents().filter((e) => e.type === 'ropeShot' || e.type === 'ropeRelease')).toHaveLength(0);
  });

  it('settling waits past its cap for a jetpack still coming down', () => {
    const g = flatGame([40, 100], [team('A', 1), team('B', 1)], { arsenal: 'crates' });
    aiming(g);
    g.selectWeapon('jetpack');
    g.pressFire();
    g.input.up = true;
    g.simulate(2);
    g.input.up = false;
    // The turn clock runs out high above the ground: the engine cuts and the buddy glides down.
    g.turnTimeLeft = 0.01;
    g.step();
    expect(g.phase).toBe('settling');
    expect(g.action?.kind).toBe('jetpack');
    g.phaseTime = SETTLE_MAX;
    g.step();
    expect(g.phase).toBe('settling');
    expect(runUntil(g, () => g.action === null, 20)).toBe(true);
    expect(runUntil(g, () => g.phase === 'deaths' || g.phase === 'turnStart' || g.phase === 'aiming', 2)).toBe(true);
  }, 120_000);
});

describe('chained crate blasts', () => {
  it('a crate already set off by its neighbour is not blown up a second time', () => {
    const g = flatGame([20, 110], [team('A', 1), team('B', 1)], { crates: 0 });
    aiming(g);
    g.crates.push({ id: 700, kind: 'health', weapon: null, body: createBody(60, 20.45, CRATE_RADIUS) });
    g.crates.push({ id: 701, kind: 'health', weapon: null, body: createBody(60.8, 20.45, CRATE_RADIUS) });
    g.drainEvents();
    g.projectiles.push({ id: 702, weapon: 'bazooka', x: 59.5, y: 21, vx: 0, vy: -10, radius: 0.15, bounces: 0, fuse: 0, age: 0, owner: 1 });
    g.step(0.1);
    expect(g.crates).toHaveLength(0);
    // The rocket and two crates: three blasts, not four.
    expect(g.drainEvents().filter((e) => e.type === 'explosion')).toHaveLength(3);
  });
});

describe('AI edge decisions', () => {
  it('counts a teammate caught in its own self-destruct against the blast', () => {
    const score = (allyX: number) => {
      const g = flatGame([40, 42, allyX], [team('A', 2, 'ai'), team('B', 1)]);
      aiming(g);
      expect(g.buddies[2].team).toBe(0);
      g.buddies[1].hp = 10;
      onlyWeapon(g, 0, 'selfdestruct');
      return planAttack(g, g.buddies[0], 'hard', mulberry32(7));
    };
    const alone = score(100);
    const crowded = score(44);
    expect(alone.weapon).toBe('selfdestruct');
    expect(crowded.score).toBeLessThan(alone.score - 10);
  });

  it('goes and opens a nearby mystery box', () => {
    const g = flatGame([40, 110], [team('A', 1, 'ai'), team('B', 1)], { turnTime: 40, crates: 0 });
    aiming(g);
    onlyWeapon(g, 0, 'bazooka');
    for (let y = 20; y <= 64; y += 2) g.terrain.addDisc(75, y, 3);
    const box = createBody(45, 20.45, CRATE_RADIUS);
    box.grounded = true;
    g.crates.push({ id: 903, kind: 'mystery', weapon: null, body: box });
    g.drainEvents();
    let opened = false;
    expect(
      runUntil(
        g,
        () => {
          opened ||= g.drainEvents().some((e) => e.type === 'cratePickup' && e.mystery);
          return opened;
        },
        12,
      ),
    ).toBe(true);
    expect(g.crates).toHaveLength(0);
  }, 120_000);

  it('detonates a hopping sheep it was handed without a plan of its own', () => {
    const g = flatGame([30, 90], [team('A', 1), team('B', 1)]);
    aiming(g);
    g.selectWeapon('sheep');
    g.pressFire();
    expect(g.phase).toBe('guiding');
    g.drainEvents();
    new AiDriver('normal', mulberry32(1)).update(g, 0.1);
    expect(g.action).toBeNull();
    expect(g.drainEvents().some((e) => e.type === 'explosion')).toBe(true);
  });

  it('fetches a crate to its right and jumps when stuck on the way', () => {
    const g = flatGame([40, 110], [team('A', 1, 'ai'), team('B', 1)], { turnTime: 40, crates: 0 });
    aiming(g);
    onlyWeapon(g, 0, 'bazooka');
    for (let y = 20; y <= 64; y += 2) g.terrain.addDisc(75, y, 3);
    const crate = createBody(45, 20.45, CRATE_RADIUS);
    crate.grounded = true;
    g.crates.push({ id: 904, kind: 'weapon', weapon: 'sheep', body: crate });
    g.activeBuddy!.facing = -1;
    const driver = new AiDriver('hard', mulberry32(4));
    driver.update(g, 1);
    driver.update(g, 0.1);
    expect(g.input.right).toBe(true);
    g.drainEvents();
    driver.update(g, 0.4);
    expect(g.drainEvents().some((e) => e.type === 'jump')).toBe(true);
    expect(g.activeBuddy!.facing).toBe(1);
  });

  it('gives up a rope fetch whose crate was taken mid-swing without hooking again', () => {
    const g = flatGame([40, 100], [team('A', 1, 'ai'), team('B', 1)], { crates: 0 });
    aiming(g);
    onlyWeapon(g, 0, 'rope');
    for (let x = 35; x <= 65; x += 1) g.terrain.addDisc(x, 32, 1.5);
    g.terrain.carve(47, 15, 8);
    const target = createBody(55, 20.45, CRATE_RADIUS);
    target.grounded = true;
    g.crates.push({ id: 905, kind: 'health', weapon: null, body: target });
    expect(runUntil(g, () => g.phase === 'roping', 10)).toBe(true);
    g.crates.length = 0;
    g.drainEvents();
    expect(runUntil(g, () => g.activeTeam === 1, 40)).toBe(true);
    expect(g.drainEvents().filter((e) => e.type === 'ropeShot')).toHaveLength(0);
  }, 120_000);
});
