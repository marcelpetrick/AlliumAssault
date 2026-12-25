// SPDX-FileCopyrightText: 2026 Marcel Petrick <mail@marcelpetrick.it>
// SPDX-License-Identifier: GPL-3.0-or-later

import { availableParallelism } from 'node:os';
import { listMutants, parseShard, planShards, scopeFiles } from './scripts/mutation-plan.mjs';
import { BREAK_SCORE, REPORT } from './scripts/mutation-report.mjs';

/** `MUTATION_SHARD=3/12` runs one part of the scope; the combined score is judged afterwards. */
const shard = process.env.MUTATION_SHARD ? parseShard(process.env.MUTATION_SHARD) : null;

/** @type {import('@stryker-mutator/api/core').PartialStrykerOptions} */
export default {
  mutate: shard ? planShards(await listMutants(), shard.total)[shard.index - 1].ranges : scopeFiles(),
  testRunner: 'vitest',
  vitest: { configFile: 'vitest.mutation.config.mjs' },
  // Run only the tests that reach a mutant.
  coverageAnalysis: 'perTest',
  // Half of a developer's machine, all of a CI runner.
  concurrency: process.env.CI ? 4 : Math.max(1, Math.floor(availableParallelism() / 2)),
  // The first run executes the whole suite once with every mutant's coverage counter in place.
  dryRunTimeoutMinutes: 20,
  // The documentation tests read the repository's own files, so docs/ has to be copied too.
  ignorePatterns: ['/dist', '/coverage', '/reports', '/test-results', '/playwright-report', '/.claude'],
  cleanTempDir: 'always',
  reporters: ['clear-text', 'progress-append-only', 'json'],
  clearTextReporter: { allowColor: false, reportTests: false },
  jsonReporter: { fileName: shard ? `reports/mutation/shard-${shard.index}.json` : REPORT },
  // One shard's score says nothing about the whole: scripts/mutation-report.mjs enforces that.
  thresholds: { high: 90, low: BREAK_SCORE, break: shard ? null : BREAK_SCORE },
};
