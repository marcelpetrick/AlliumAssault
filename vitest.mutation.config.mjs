// SPDX-FileCopyrightText: 2026 Marcel Petrick <mail@marcelpetrick.it>
// SPDX-License-Identifier: GPL-3.0-or-later

import { configDefaults, mergeConfig } from 'vitest/config';
import base from './vite.config.ts';

/**
 * The normal unit tests, for StrykerJS. Instrumented code is much slower, so a test may take longer
 * than Vitest's five seconds without being stuck; StrykerJS has its own timeout for mutants that are.
 */
export default mergeConfig(base, {
  test: {
    testTimeout: 120_000,
    hookTimeout: 120_000,
    // These check the repository's documents and build scripts. No change in src/ can fail them.
    exclude: [...configDefaults.exclude, 'tests/docs.test.ts', 'tests/tooling/**'],
  },
});
