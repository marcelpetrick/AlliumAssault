// SPDX-FileCopyrightText: 2026 Marcel Petrick <mail@marcelpetrick.it>
// SPDX-License-Identifier: GPL-3.0-or-later

import { defineConfig } from 'vitest/config';

export default defineConfig({
  base: './',
  build: {
    target: 'es2022',
    // Vite 8.4 folds previously preloaded modules into one entry chunk, 1,953 kB with Babylon.js 9.40.
    // Keep the warning close enough to catch large regressions. See docs/PERFORMANCE.md.
    chunkSizeWarningLimit: 1960,
  },
  test: {
    include: ['tests/**/*.test.ts'],
    environment: 'node',
    passWithNoTests: true,
    // Vitest's five seconds are too few for whole matches under coverage on a busy or slow machine.
    testTimeout: 30_000,
    coverage: {
      provider: 'v8',
      reporter: ['text-summary', 'text', 'html', 'lcov', 'json-summary'],
      reportsDirectory: 'coverage',
      // Everything the game ships. The renderer runs on Babylon's NullEngine and the UI on a DOM
      // without a browser (see `tests/support`); how it looks is still for the suite in `e2e/`.
      include: ['src/**/*.ts'],
      thresholds: {
        statements: 99,
        branches: 99,
        functions: 99,
        lines: 99,
        // The rules core has to reach the mark on its own, not on the average with the rest.
        'src/core/**/*.ts': { statements: 99, branches: 99, functions: 99, lines: 99 },
      },
    },
  },
});
