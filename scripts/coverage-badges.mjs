// SPDX-FileCopyrightText: 2026 Marcel Petrick <mail@marcelpetrick.it>
// SPDX-License-Identifier: GPL-3.0-or-later

/**
 * Turns the Vitest coverage summary of the rules core into Shields.io endpoint files, so the README
 * badges show the line and branch coverage measured for the build GitHub Pages serves.
 *
 *   npm run coverage && npm run build && node scripts/coverage-badges.mjs
 *
 * Reads coverage/coverage-summary.json and writes dist/badges/core-lines.json and
 * dist/badges/core-branches.json. Nothing is committed: the files ship with the Pages deployment.
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';

const { total } = JSON.parse(readFileSync('coverage/coverage-summary.json', 'utf8'));

/** Shields colour for a percentage: green at the enforced threshold and above. */
function color(pct) {
  if (pct >= 99) return 'brightgreen';
  if (pct >= 95) return 'green';
  if (pct >= 90) return 'yellow';
  return 'red';
}

mkdirSync('dist/badges', { recursive: true });
for (const [file, label, metric] of [
  ['core-lines', 'core line coverage', total.lines],
  ['core-branches', 'core branch coverage', total.branches],
]) {
  if (typeof metric?.pct !== 'number') throw new Error(`coverage summary has no ${label}`);
  const badge = { schemaVersion: 1, label, message: `${metric.pct.toFixed(2)}%`, color: color(metric.pct) };
  writeFileSync(`dist/badges/${file}.json`, `${JSON.stringify(badge)}\n`);
  console.log(`${label}: ${badge.message} (${metric.covered}/${metric.total})`);
}
