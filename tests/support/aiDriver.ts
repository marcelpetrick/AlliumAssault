// SPDX-FileCopyrightText: 2026 Marcel Petrick <mail@marcelpetrick.it>
// SPDX-License-Identifier: GPL-3.0-or-later

import { AiDriver, type AttackPlan } from '../../src/core/ai';
import type { AiLevel } from '../../src/core/game';
import type { WeaponId } from '../../src/core/weapons';
import { steady } from './aiArena';

interface Errand {
  lastX: number;
  stuck: number;
}

/** The driver's private state, so a test can start in the middle of a turn and see what it decided. */
export interface DriverState {
  stage: 'think' | 'move' | 'fetch' | 'swing' | 'aim' | 'fire' | 'wait';
  timer: number;
  plan: AttackPlan | null;
  fetch: (Errand & { crate: number }) | null;
  fetches: number;
  repositioned: boolean;
  destination: (Errand & { x: number; y: number }) | null;
  swing: { crate: number; spent: number } | null;
  readonly failedCrates: Set<number>;
  readonly history: Map<WeaponId, number>;
}

/** A driver whose hand never shakes, optionally dropped into the middle of a turn. */
export function driverAt(level: AiLevel, state: Partial<DriverState> = {}): { driver: AiDriver; state: DriverState } {
  const driver = new AiDriver(level, steady);
  const inner = driver as unknown as DriverState;
  Object.assign(inner, state);
  return { driver, state: inner };
}

/** An attack plan with the given fields; the rest is a level, full-power punch to the right. */
export const attack = (fields: Partial<AttackPlan> = {}): AttackPlan => ({ weapon: 'punch', facing: 1, aim: 0, power: 1, score: 50, ...fields });
