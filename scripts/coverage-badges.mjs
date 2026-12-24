// SPDX-FileCopyrightText: 2026 Marcel Petrick <mail@marcelpetrick.it>
// SPDX-License-Identifier: GPL-3.0-or-later

/**
 * Turns the rules core's share of the Vitest coverage summary into Shields.io endpoint files, so the README
 * badges show the line and branch coverage measured for the build GitHub Pages serves.
 *
 *   npm run coverage && npm run build && node scripts/coverage-badges.mjs
 *
 * Reads coverage/coverage-summary.json and writes dist/badges/core-lines.json and
 * dist/badges/core-branches.json. Nothing is committed: the files ship with the Pages deployment.
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';

const summary = JSON.parse(readFileSync('coverage/coverage-summary.json', 'utf8'));
// The report covers all of src/; the badges promise the rules core, so only its files are counted.
const core = Object.entries(summary).filter(([file]) => /[\\/]src[\\/]core[\\/]/.test(file));

/** Core total of one metric, worked out the way Istanbul does: rounded down to two decimals. */
function sum(name) {
  const total = core.reduce((n, [, file]) => n + file[name].total, 0);
  const covered = core.reduce((n, [, file]) => n + file[name].covered, 0);
  if (!total) throw new Error(`coverage summary has no ${name} for src/core`);
  return { total, covered, pct: Math.floor((covered / total) * 10_000) / 100 };
}

/** Shields colour for a percentage: green at the enforced threshold and above. */
function color(pct) {
  if (pct >= 99) return 'brightgreen';
  if (pct >= 95) return 'green';
  if (pct >= 90) return 'yellow';
  return 'red';
}

mkdirSync('dist/badges', { recursive: true });
for (const [file, label, metric] of [
  ['core-lines', 'core line coverage', sum('lines')],
  ['core-branches', 'core branch coverage', sum('branches')],
]) {
  const badge = { schemaVersion: 1, label, message: `${metric.pct.toFixed(2)}%`, color: color(metric.pct) };
  writeFileSync(`dist/badges/${file}.json`, `${JSON.stringify(badge)}\n`);
  console.log(`${label}: ${badge.message} (${metric.covered}/${metric.total})`);
}
