// SPDX-FileCopyrightText: 2026 Marcel Petrick <mail@marcelpetrick.it>
// SPDX-License-Identifier: GPL-3.0-or-later

import { vi } from 'vitest';
import { mulberry32 } from '../../src/core/rng';

/** Replace Math.random with a repeatable sequence, so a test never takes a different path by luck. */
export function seedRandom(seed = 1): void {
  vi.spyOn(Math, 'random').mockImplementation(mulberry32(seed));
}
