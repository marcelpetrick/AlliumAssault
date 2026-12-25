// SPDX-FileCopyrightText: 2026 Marcel Petrick <mail@marcelpetrick.it>
// SPDX-License-Identifier: GPL-3.0-or-later

/**
 * Turns the Stryker JSON report into a Shields.io endpoint file, so the README badge shows the
 * mutation score measured for the release GitHub Pages serves.
 *
 *   npm run mutation && node scripts/mutation-badge.mjs
 *
 * Reads reports/mutation/mutation.json (mutation-testing-report-schema) and writes
 * dist/badges/mutation-score.json. The score is detected / valid: detected mutants are the killed
 * and the timed out ones, valid ones add the survivors and those no test covered. Compile errors,
 * runtime errors, ignored and pending mutants are not counted. Timeouts are also named separately,
 * because a mutant that hung the suite was not caught by an assertion.
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';

const { files } = JSON.parse(readFileSync('reports/mutation/mutation.json', 'utf8'));

const count = {};
for (const { mutants } of Object.values(files)) {
  for (const { status } of mutants) count[status] = (count[status] ?? 0) + 1;
}
const { Killed: killed = 0, Timeout: timeout = 0, Survived: survived = 0, NoCoverage: noCoverage = 0 } = count;
const detected = killed + timeout;
const valid = detected + survived + noCoverage;
if (valid === 0) throw new Error('mutation report has no valid mutants');
const score = (detected / valid) * 100;

/** Shields colour for a mutation score: green from the 80% the project aims for. */
function color(pct) {
  if (pct >= 80) return 'brightgreen';
  if (pct >= 60) return 'yellow';
  return 'red';
}

const timedOut = timeout ? ` (${timeout} timed out)` : '';
const badge = { schemaVersion: 1, label: 'mutation score', message: `${score.toFixed(2)}%${timedOut}`, color: color(score) };
mkdirSync('dist/badges', { recursive: true });
writeFileSync('dist/badges/mutation-score.json', `${JSON.stringify(badge)}\n`);
console.log(
  `mutation score: ${score.toFixed(2)}% (${detected}/${valid} detected: ${killed} killed, ${timeout} timed out; ${survived} survived, ${noCoverage} without coverage)`,
);
