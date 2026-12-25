// SPDX-FileCopyrightText: 2026 Marcel Petrick <mail@marcelpetrick.it>
// SPDX-License-Identifier: GPL-3.0-or-later

import { describe, expect, it } from 'vitest';
import { planStrike, strikeWindShift } from '../src/core/strike';
import { WEAPONS, type WeaponDef } from '../src/core/weapons';
import { flatTerrain } from './helpers';

describe('the plan of a strike', () => {
  it('drops several things without a plane from left to right, 0.3 seconds apart', () => {
    const three: WeaponDef = { ...WEAPONS.mule, strike: { weapon: 'mulebody', count: 3, spacing: 2, plane: false } };
    const { drops } = planStrike(flatTerrain(20), three, 60, 1, 0);
    expect(drops.map((d) => d.x)).toEqual([58, 60, 62]);
    for (const [k, delay] of [0.5, 0.8, 1.1].entries()) expect(drops[k].delay).toBeCloseTo(delay, 9);
  });

  it('allows for the pull of a heavier world, whichever way the plane flies', () => {
    const t = flatTerrain(20);
    t.gravityScale = 2;
    for (const dir of [1, -1] as const) {
      const plan = planStrike(t, WEAPONS.airstrike, 60, dir, 0);
      // The bombs keep 35% of the plane's 26 units per second and fall at 50 per second squared.
      expect(plan.bombVx).toBeCloseTo(dir * 9.1, 9);
      const fall = Math.sqrt((plan.altitude - plan.ground) / 25);
      expect(plan.drops[2].x + plan.bombVx * fall).toBeCloseTo(60, 9);
    }
  });

  it('expects the wind to carry napalm less far in a heavier world', () => {
    const t = flatTerrain(20);
    const normal = strikeWindShift(t, WEAPONS.napalm, 60, 1);
    t.gravityScale = 2;
    // Half the time squared in the air, half the drift.
    expect(strikeWindShift(t, WEAPONS.napalm, 60, 1)).toBeCloseTo(normal / 2, 9);
  });
});
