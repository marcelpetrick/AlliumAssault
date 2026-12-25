// SPDX-FileCopyrightText: 2026 Marcel Petrick <mail@marcelpetrick.it>
// SPDX-License-Identifier: GPL-3.0-or-later

import { describe, expect, it } from 'vitest';
import { WATER_LEVEL, WORLD_HEIGHT, WORLD_WIDTH } from '../src/core/constants';
import { Game, type Projectile } from '../src/core/game';
import { createBody } from '../src/core/physics';
import { Terrain } from '../src/core/terrain';
import type { WeaponId } from '../src/core/weapons';
import { config, team } from './helpers';

/**
 * Two buddies high up in empty air, at x = 10 and x = 90. Nothing touches anything, so `step(0)`
 * applies the rules to exactly the positions a test has written down.
 */
function sky(): Game {
  const g = new Game(config([team('A', 1), team('B', 1)]), {
    terrain: new Terrain(WORLD_WIDTH, WORLD_HEIGHT, WATER_LEVEL),
    spawns: [10, 90].map((x) => ({ x, y: 50 })),
  });
  g.phase = 'aiming';
  g.drainEvents();
  return g;
}

function launch(g: Game, weapon: WeaponId, x: number, y: number, more: Partial<Projectile> = {}): Projectile {
  const p: Projectile = { id: 900, weapon, x, y, vx: 0, vy: 0, radius: 0.25, bounces: 0, fuse: 0, age: 0, owner: g.buddies[0].id, ...more };
  g.projectiles.push(p);
  return p;
}

const put = (g: Game, buddy: number, x: number, y: number, radius = 0.6) => Object.assign(g.buddies[buddy].body, { x, y, radius });

const box = (g: Game, id: number, x: number, y: number, radius = 0.45) => {
  g.crates.push({ id, kind: 'health', weapon: null, body: createBody(x, y, radius) });
};

const mineAt = (g: Game, x: number, y: number, state: 'unarmed' | 'armed' | 'triggered' = 'armed', fuse = 1) => {
  g.mines.push({ id: 700, owner: g.buddies[0].id, team: 0, body: createBody(x, y, 0.28), state, age: 1.5, fuse });
};

const tally = (g: Game, buddy: number) => g.summary().buddies.find((b) => b.id === g.buddies[buddy].id);

describe('a contact fuse', () => {
  const goesOff = (arrange: (g: Game) => void): boolean => {
    const g = sky();
    arrange(g);
    g.step(0);
    return g.projectiles.length === 0;
  };

  it('needs the rims of buddy and projectile to overlap', () => {
    const at = (dx: number) =>
      goesOff((g) => {
        put(g, 1, 60, 40, 0.5);
        launch(g, 'bazooka', 60 + dx, 40);
      });
    expect(at(0.74)).toBe(true);
    expect(at(0.75)).toBe(false);
  });

  it('needs the rims of crate and projectile to overlap', () => {
    const at = (dx: number) =>
      goesOff((g) => {
        box(g, 1, 60, 40, 0.5);
        launch(g, 'bazooka', 60 + dx, 40);
      });
    expect(at(0.74)).toBe(true);
    expect(at(0.75)).toBe(false);
  });

  it('spares the shooter for 0.3 seconds, and flies through the dead', () => {
    const own = (age: number) =>
      goesOff((g) => {
        put(g, 0, 60, 40);
        launch(g, 'bazooka', 60, 40, { age });
      });
    expect(own(0.3)).toBe(false);
    expect(own(0.31)).toBe(true);
    const corpse = goesOff((g) => {
      put(g, 1, 60, 40);
      g.buddies[1].alive = false;
      launch(g, 'bazooka', 60, 40, { age: 1 });
    });
    expect(corpse).toBe(false);
  });

  it('credits the hit to the shooter and the weapon', () => {
    const g = sky();
    put(g, 1, 60, 40);
    launch(g, 'bazooka', 60, 40);
    g.step(0);
    expect(g.buddies[1].hp).toBe(50);
    expect(tally(g, 0)).toMatchObject({ dealt: 50, best: { amount: 50, weapon: 'bazooka' } });
  });

  it('leaves the fuse of a weapon that has none alone', () => {
    const g = sky();
    const p = launch(g, 'bazooka', 60, 40);
    g.step(0.1);
    expect(p.fuse).toBe(0);
  });
});

describe('projectiles in flight', () => {
  it('home in from exactly one second on, and only on a target with health', () => {
    const speed = (age: number, hp: number) => {
      const g = sky();
      put(g, 1, 63, 44);
      g.buddies[1].hp = hp;
      const p = launch(g, 'homing', 60, 40, { vx: 10, age, fuse: 9, target: g.buddies[1].id });
      g.step(0);
      return [p.vx, p.vy];
    };
    // Along (0.6, 0.8) at 24 units per second.
    expect(speed(1, 1)[0]).toBeCloseTo(14.4, 9);
    expect(speed(1, 1)[1]).toBeCloseTo(19.2, 9);
    expect(speed(0.99, 1)).toEqual([10, 0]);
    expect(speed(1, 0)).toEqual([10, 0]);
  });

  it('go off the moment the fuse reaches zero', () => {
    const g = sky();
    launch(g, 'grenade', 60, 40, { fuse: 0.01 });
    g.step(0);
    expect(g.drainEvents()).toEqual([]);
    g.projectiles[0].fuse = 0;
    g.step(0);
    expect(g.projectiles).toHaveLength(0);
    expect(g.drainEvents()).toEqual([{ type: 'explosion', x: 60, y: 40, radius: 2.8 }]);
  });

  it('report a hard bounce with the speed they leave it at, and no soft one', () => {
    const drop = (vy: number) => {
      const g = sky();
      g.terrain.fill((_x, y) => 20 - y);
      const p = launch(g, 'grenade', 60, 20.2, { vy, fuse: 3, radius: 0.15 });
      g.step();
      return { p, events: g.drainEvents() };
    };
    const { p, events } = drop(-10);
    expect(events).toEqual([{ type: 'bounce', x: p.x, y: p.y, speed: Math.hypot(p.vx, p.vy) }]);
    // Restitution 0.45 and the 8% a contact costs, with gravity acting for half a frame on either side.
    expect(p.vy).toBeCloseTo((10 + 25 / 120) * 0.45 * 0.92 - 25 / 120, 5);
    expect(drop(-1).events).toEqual([]);
  });

  it('vanish quietly beyond the map, and with a splash in the water', () => {
    const lost = (x: number, y: number) => {
      const g = sky();
      launch(g, 'bazooka', x, y);
      g.step(0);
      expect(g.projectiles).toHaveLength(0);
      return g.drainEvents();
    };
    expect(lost(169, 30)).toEqual([]);
    expect(lost(60, 2.9)).toEqual([{ type: 'splash', x: 60, y: 3 }]);
  });

  it('are released by the plane exactly on time', () => {
    const g = sky();
    g.time = 5;
    const drop = { weapon: 'airbomb' as const, x: 60, y: 40, vx: 3, owner: g.buddies[0].id };
    g.drops = [
      { ...drop, at: 5 },
      { ...drop, x: 70, at: 5.01 },
    ];
    g.step(0);
    expect(g.drops.map((d) => d.x)).toEqual([70]);
    expect(g.projectiles).toHaveLength(1);
    expect(g.projectiles[0]).toMatchObject({ weapon: 'airbomb', x: 60, y: 40, vx: 3, vy: 0, owner: g.buddies[0].id });
  });
});

describe('the holy grenade', () => {
  const after = (state: Partial<Projectile>) => {
    const g = sky();
    const p = launch(g, 'holy', 60, 40, state);
    g.step(0);
    return { p, events: g.drainEvents() };
  };

  it('counts as resting only below 0.6 units per second', () => {
    expect(after({ vx: 0.6, rest: 0.2 }).p.rest).toBe(0);
    expect(after({ vx: 0.59, rest: 0.2 }).p.rest).toBe(0.2);
  });

  it('sings after 0.3 seconds of rest, or once it is more than ten seconds old', () => {
    const song = [{ type: 'hallelujah', x: 60, y: 40 }];
    expect(after({ rest: 0.29 }).events).toEqual([]);
    expect(after({ rest: 0.3 })).toMatchObject({ p: { armed: true, fuse: 1.6 }, events: song });
    expect(after({ vx: 5, age: 10 }).events).toEqual([]);
    expect(after({ vx: 5, age: 10.01 })).toMatchObject({ p: { armed: true, fuse: 1.6 }, events: song });
  });
});

describe('the concrete mule', () => {
  const smash = (bounces: number) => {
    const g = sky();
    g.terrain.fill((_x, y) => 20 - y);
    // Standing 1.3 from the impact, so its near side is 1 away: 1 - 1 / 3.2 of 35 damage is 24.
    put(g, 1, 61.2, 20.6);
    const p = launch(g, 'mulebody', 60, 20.1, { vx: 10, vy: -20, bounces });
    g.step(0);
    return { g, p };
  };

  it('blasts and rebounds five times, and is spent on the sixth', () => {
    const first = smash(0);
    expect(first.g.projectiles).toEqual([first.p]);
    expect(first.p.bounces).toBe(1);
    expect(first.p.vx).toBeCloseTo(3, 9);
    expect(first.p.vy).toBe(6);
    expect(smash(4).g.projectiles).toHaveLength(1);
    expect(smash(5).g.projectiles).toHaveLength(0);
  });

  it('hurts less towards the edge of each smash, in the name of its owner', () => {
    const { g } = smash(0);
    expect(tally(g, 0)).toMatchObject({ dealt: 24, best: { amount: 24, weapon: 'mulebody' } });
  });

  it('does nothing before it lands', () => {
    const g = sky();
    launch(g, 'mulebody', 60, 40);
    g.step(0);
    expect(g.projectiles).toHaveLength(1);
    expect(g.drainEvents()).toEqual([]);
  });
});

describe('fragments', () => {
  const burst = (weapon: WeaponId) => {
    const g = sky();
    launch(g, weapon, 60, 40);
    g.step(0);
    return g.projectiles;
  };

  it('of a cluster bomb leave in a fan around the vertical at uneven speeds', () => {
    const bomblets = burst('cluster');
    // Radians to the right of straight up; the first fragment leans furthest that way.
    const fan = [
      { lean: 0.95, speed: 7.65 },
      { lean: 0.475, speed: 8.73 },
      { lean: 0, speed: 9.81 },
      { lean: -0.475, speed: 8.19 },
      { lean: -0.95, speed: 9.27 },
    ];
    expect(bomblets).toHaveLength(fan.length);
    for (const [k, { lean, speed }] of fan.entries()) {
      expect(bomblets[k]).toMatchObject({ weapon: 'bomblet', x: 60, y: 40.3, fuse: 0, id: bomblets[0].id + k });
      expect(Math.atan2(bomblets[k].vx, bomblets[k].vy)).toBeCloseTo(lean, 9);
      expect(Math.hypot(bomblets[k].vx, bomblets[k].vy)).toBeCloseTo(speed, 9);
    }
  });

  it('of a banana go off a quarter of a second apart, while shards keep no fuse at all', () => {
    for (const [k, fuse] of [1.4, 1.65, 1.9, 2.15, 2.4].entries()) expect(burst('banana')[k].fuse).toBeCloseTo(fuse, 9);
    expect(burst('ming').map((p) => p.fuse)).toEqual([0, 0, 0, 0, 0, 0, 0, 0]);
  });
});

describe('crates', () => {
  it('are picked up within a tenth of a unit of touching', () => {
    const taken = (dx: number) => {
      const g = sky();
      put(g, 1, 60, 40, 0.5);
      box(g, 1, 60 + dx, 40, 0.4);
      g.step(0);
      return g.crates.length === 0;
    };
    expect(taken(0.99)).toBe(true);
    expect(taken(1.01)).toBe(false);
  });

  it('are lost just below the water and thirty units beside the map', () => {
    const fate = (x: number, y: number) => {
      const g = sky();
      box(g, 1, x, y);
      g.step(0);
      return g.crates.length ? 'kept' : g.drainEvents();
    };
    expect(fate(60, 3 - 0.3)).toBe('kept');
    expect(fate(60, 2.69)).toEqual([{ type: 'splash', x: 60, y: 3 }]);
    expect(fate(-30, 40)).toBe('kept');
    expect(fate(158, 40)).toBe('kept');
    expect(fate(-30.01, 3)).toEqual([]);
    expect(fate(158.01, 3)).toEqual([]);
  });

  it('say whether they came out of a mystery box', () => {
    const g = sky();
    put(g, 1, 60, 40);
    box(g, 5, 60, 40);
    g.step(0);
    expect(g.buddies[1].hp).toBe(125);
    expect(g.drainEvents()).toEqual([
      { type: 'cratePickup', crate: 5, buddy: g.buddies[1].id, kind: 'health', weapon: null, amount: 25, x: 60, y: 40, mystery: false },
    ]);
  });
});

describe('a flying sheep', () => {
  function flying(x: number, y: number, age = 0) {
    const g = sky();
    const flyer = { id: 800, owner: g.buddies[0].id, x, y, angle: Math.atan2(3, 4), age };
    g.action = { kind: 'flyer', flyer };
    g.phase = 'guiding';
    return { g, flyer };
  }

  /** Five units from (50, 30) to (54, 33): `along` is the share of the way, `off` the distance to its left. */
  const beside = (along: number, off: number): [number, number] => [50 + 4 * along - 0.6 * off, 30 + 3 * along + 0.8 * off];

  it('collects what lies within reach of its path, in the order it passes', () => {
    const { g } = flying(50, 30);
    box(g, 9, ...beside(0.2, 0.7));
    box(g, 5, ...beside(0.8, 0.7));
    box(g, 6, ...beside(0.5, 0.8));
    box(g, 7, ...beside(-0.2, 0));
    box(g, 8, ...beside(1.2, 0));
    g.step(5 / 9);
    expect(g.drainEvents().flatMap((e) => (e.type === 'cratePickup' ? [e.crate] : []))).toEqual([9, 5]);
    expect(g.crates.map((c) => c.id)).toEqual([6, 7, 8]);
  });

  it('collects a crate it hovers in, but not one it merely touches', () => {
    const left = (dx: number) => {
      const { g } = flying(50, 30);
      box(g, 1, 50 + dx, 30, 0.2);
      g.step(0);
      return g.crates.length;
    };
    expect(left(0.49)).toBe(0);
    expect(left(0.5)).toBe(1);
  });

  it('goes off on a living buddy, and on its launcher only after 0.4 seconds', () => {
    const hits = (buddy: number, dx: number, age: number, alive = true) => {
      const { g } = flying(50, 30, age);
      put(g, buddy, 50 + dx, 30, 0.5);
      g.buddies[buddy].alive = alive;
      g.step(0);
      return g.action === null;
    };
    expect(hits(1, 0.79, 0)).toBe(true);
    expect(hits(1, 0.81, 0)).toBe(false);
    expect(hits(1, 0, 1, false)).toBe(false);
    expect(hits(0, 0, 0.4)).toBe(false);
    expect(hits(0, 0, 0.41)).toBe(true);
  });

  it('runs out of breath after fifteen seconds', () => {
    const young = flying(50, 30, 14.99);
    young.g.step(0);
    expect(young.g.action).not.toBeNull();
    const old = flying(50, 30, 15);
    old.g.step(0);
    expect(old.g).toMatchObject({ action: null, phase: 'retreat' });
    expect(old.g.drainEvents()).toEqual([{ type: 'explosion', x: 50, y: 30, radius: 4 }]);
  });

  it('keeps its heading when opposite keys are held', () => {
    const { g, flyer } = flying(50, 30);
    Object.assign(g.input, { left: true, right: true });
    g.step(0.1);
    expect(flyer.angle).toBe(Math.atan2(3, 4));
  });

  it('and a walking one are told apart on the scoreboard', () => {
    for (const weapon of ['flysheep', 'sheep'] as const) {
      const { g } = flying(50, 30, 15);
      if (weapon === 'sheep')
        g.action = {
          kind: 'sheep',
          sheep: { id: 800, owner: g.buddies[0].id, body: createBody(50, 30, 0.4), facing: 1, age: 10, grounded: 0, hopFrom: 50, blocked: 0 },
        };
      // A quarter of the way into the blast.
      put(g, 1, 51.3, 30);
      g.step(0);
      expect(tally(g, 0)).toMatchObject({ dealt: 56, best: { amount: 56, weapon } });
    }
  });
});

describe('a hopping sheep', () => {
  it('announces each hop, and nothing in between', () => {
    const g = sky();
    g.terrain.fill((_x, y) => 20 - y);
    const body = createBody(50, 20.4, 0.4);
    body.grounded = true;
    g.action = { kind: 'sheep', sheep: { id: 800, owner: g.buddies[0].id, body, facing: 1, age: 0, grounded: 0, hopFrom: 45, blocked: 0 } };
    g.phase = 'guiding';
    g.step(0.1);
    expect(g.drainEvents()).toEqual([]);
    g.step(0.1);
    expect(g.drainEvents()).toEqual([{ type: 'sheepHop', x: body.x, y: body.y }]);
  });
});

describe('a mine', () => {
  const events = (g: Game) => {
    g.step(0);
    return g.drainEvents();
  };

  it('reports being armed, being set off and going off', () => {
    const g = sky();
    mineAt(g, 60, 40, 'unarmed');
    expect(events(g)).toEqual([{ type: 'mineArmed', mine: 700, x: 60, y: 40 }]);
    // Half a blast of 3 away from where it goes off.
    put(g, 1, 61.8, 40);
    expect(events(g)).toEqual([{ type: 'mineTriggered', mine: 700, x: 60, y: 40 }]);
    g.mines[0].fuse = 0;
    expect(events(g)).toEqual([
      { type: 'explosion', x: 60, y: 40, radius: 3 },
      { type: 'damage', buddy: g.buddies[1].id, amount: 20 },
    ]);
    expect(tally(g, 0)).toMatchObject({ dealt: 20, best: { amount: 20, weapon: 'mine' } });
  });

  it('is set off within two units by a living buddy with health left', () => {
    const triggered = (dx: number, state: { alive?: boolean; hp?: number } = {}) => {
      const g = sky();
      mineAt(g, 60, 40);
      put(g, 1, 60 + dx, 40);
      Object.assign(g.buddies[1], state);
      g.step(0);
      return g.mines[0].state === 'triggered';
    };
    expect(triggered(1.99)).toBe(true);
    expect(triggered(2)).toBe(false);
    expect(triggered(1, { alive: false })).toBe(false);
    expect(triggered(1, { hp: 0 })).toBe(false);
  });

  it('notices a buddy that rushed past between two frames', () => {
    // From (50, 30) to (54, 33) in one frame, without gravity.
    const passed = (along: number, off: number) => {
      const g = sky();
      g.terrain.gravityScale = 0;
      put(g, 1, 50, 30);
      Object.assign(g.buddies[1].body, { vx: 40, vy: 30 });
      mineAt(g, 50 + 4 * along - 0.6 * off, 30 + 3 * along + 0.8 * off);
      g.step(0.1);
      return g.mines[0].state === 'triggered';
    };
    for (const along of [0.2, 0.5, 0.8]) {
      expect(passed(along, 1.9)).toBe(true);
      expect(passed(along, -1.9)).toBe(true);
      expect(passed(along, 2.1)).toBe(false);
    }
    expect(passed(-0.42, 0)).toBe(false);
    expect(passed(1.42, 0)).toBe(false);
  });
});

describe('flames', () => {
  function burning(x: number, y: number, more: Partial<Game['flames'][number]> = {}) {
    const g = sky();
    const flame = { id: 600, x, y, life: 5, bite: 1, bitesLeft: 3, ...more };
    g.flames.push(flame);
    return { g, flame };
  }

  it('take a bite when it is due, as long as they have one left', () => {
    const due = burning(60, 40, { bite: 0 });
    due.g.step(0);
    expect(due.flame).toMatchObject({ bite: 1.1, bitesLeft: 2 });
    const spent = burning(60, 40, { bite: 0, bitesLeft: 0 });
    spent.g.step(0);
    expect(spent.flame).toMatchObject({ bite: 0, bitesLeft: 0 });
  });

  it('go out when their time is up, and just above the water', () => {
    const left = (y: number, life: number) => {
      const { g } = burning(60, y, { life });
      g.step(0);
      return g.flames.length;
    };
    expect(left(40, 0.01)).toBe(1);
    expect(left(40, 0)).toBe(0);
    expect(left(3.11, 5)).toBe(1);
    expect(left(3 + 0.1, 5)).toBe(0);
    expect(left(3.05, 5)).toBe(0);
  });

  it('scorch whoever has a foot within 0.8 units, sideways and upwards', () => {
    const scorched = (dx: number, dy: number, alive = true) => {
      const { g } = burning(dx, dy);
      // Feet at the origin, with the sea far below, so that the distances are exact.
      g.terrain.waterLevel = -10;
      put(g, 1, 0, 0.5, 0.5);
      g.buddies[1].alive = alive;
      g.step(0);
      return g.buddies[1].hp < 100;
    };
    expect(scorched(0.79, 0)).toBe(true);
    expect(scorched(0.8, 0)).toBe(false);
    expect(scorched(0, 0.79)).toBe(true);
    expect(scorched(0, 0.8)).toBe(false);
    expect(scorched(0, 0, false)).toBe(false);
  });

  it('make their victim hop away, to the right when it stands right in them', () => {
    for (const [x, vx] of [
      [60.5, 4],
      [60, 4],
      [59.5, -4],
    ]) {
      const { g } = burning(60, 40);
      put(g, 1, x, 40.6);
      Object.assign(g.buddies[1].body, { grounded: true, restTime: 2 });
      g.step(0);
      expect(g.buddies[1].body).toMatchObject({ vx, vy: 9, grounded: false, restTime: 0 });
      expect(g.drainEvents()).toEqual([
        { type: 'scorch', buddy: g.buddies[1].id, x, y: 40.6 },
        { type: 'damage', buddy: g.buddies[1].id, amount: 3 },
      ]);
    }
  });

  it('scorch the same buddy again only 0.6 seconds later', () => {
    const { g } = burning(60, 40);
    put(g, 1, 60, 40.6);
    g.time = 0;
    g.step(0);
    g.time = 0.59;
    g.step(0);
    expect(g.buddies[1].hp).toBe(97);
    g.time = 0.6;
    g.step(0);
    expect(g.buddies[1].hp).toBe(94);
  });
});
