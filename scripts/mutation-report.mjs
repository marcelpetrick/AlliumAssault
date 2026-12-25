// SPDX-FileCopyrightText: 2026 Marcel Petrick <mail@marcelpetrick.it>
// SPDX-License-Identifier: GPL-3.0-or-later

/**
 * The mutation gate: counts every outcome separately and enforces the score over the whole scope.
 *
 *   node scripts/mutation-report.mjs                 check reports/mutation/mutation.json
 *   node scripts/mutation-report.mjs shard-*.json    merge shard reports into it first, then check
 *
 * Fails below the threshold, and also when the report leaves out a mutant the sources contain, so a
 * lost shard or a narrowed run cannot pass as a full one.
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { listMutants, mutantKey } from './mutation-plan.mjs';

export const REPORT = 'reports/mutation/mutation.json';
/** Lowest acceptable score in percent; `stryker.config.mjs` breaks on the same number. */
export const BREAK_SCORE = 80;

/** Merge reports of disjoint shards. Ids restart in every shard, so they are renumbered. */
export function mergeReports(reports) {
  const merged = { ...reports[0], files: {}, testFiles: {} };
  const testIds = new Map();
  let nextMutant = 0;
  for (const report of reports) {
    const local = new Map();
    for (const [file, { tests, ...rest }] of Object.entries(report.testFiles ?? {})) {
      const target = (merged.testFiles[file] ??= { ...rest, tests: [] });
      for (const test of tests) {
        const key = JSON.stringify([file, test.name]);
        if (!testIds.has(key)) {
          testIds.set(key, String(testIds.size));
          target.tests.push({ ...test, id: testIds.get(key) });
        }
        local.set(test.id, testIds.get(key));
      }
    }
    const renumber = (ids) => ids?.map((id) => local.get(id) ?? id);
    for (const [file, { mutants, ...rest }] of Object.entries(report.files)) {
      const target = (merged.files[file] ??= { ...rest, mutants: [] });
      for (const m of mutants) {
        target.mutants.push({ ...m, id: String(nextMutant++), killedBy: renumber(m.killedBy), coveredBy: renumber(m.coveredBy) });
      }
    }
  }
  return merged;
}

/** Outcome counts and scores. Survivors and uncovered mutants both count against the score. */
export function summarize(report) {
  const mutants = Object.values(report.files).flatMap((f) => f.mutants);
  const of = (...statuses) => mutants.filter((m) => statuses.includes(m.status)).length;
  const killed = of('Killed');
  const timeout = of('Timeout');
  const survived = of('Survived');
  const noCoverage = of('NoCoverage');
  const invalid = of('CompileError', 'RuntimeError');
  const valid = killed + timeout + survived + noCoverage;
  const percent = (n) => (valid ? (100 * n) / valid : 0);
  return {
    total: mutants.length,
    killed,
    timeout,
    survived,
    noCoverage,
    invalid,
    // Ignored, pending or anything a later StrykerJS invents: nothing the score accounts for.
    unresolved: mutants.length - valid - invalid,
    score: percent(killed + timeout),
    scoreWithoutTimeouts: percent(killed),
  };
}

/** Reasons to reject a report; empty when it passes. `expected` lists the mutants it must contain. */
export function findProblems(report, expected, threshold = BREAK_SCORE) {
  const { score, unresolved } = summarize(report);
  const problems = [];
  const left = new Map();
  for (const m of expected) {
    const key = mutantKey(m.file, m);
    left.set(key, (left.get(key) ?? 0) + 1);
  }
  let unexpected = 0;
  for (const [file, { mutants }] of Object.entries(report.files)) {
    for (const m of mutants) {
      const key = mutantKey(file, m);
      const count = left.get(key) ?? 0;
      if (count > 0) left.set(key, count - 1);
      else unexpected++;
    }
  }
  const missing = [...left.values()].reduce((sum, n) => sum + n, 0);
  if (missing) problems.push(`${missing} of ${expected.length} mutants in scope are missing from the report`);
  if (unexpected) problems.push(`${unexpected} mutants in the report are duplicates or do not match the sources`);
  if (unresolved) problems.push(`${unresolved} mutants were ignored or never finished`);
  if (score < threshold) problems.push(`mutation score ${score.toFixed(2)}% is below ${threshold}%`);
  return problems;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const read = (path) => JSON.parse(readFileSync(path, 'utf8'));
  const inputs = process.argv.slice(2);
  const report = inputs.length ? mergeReports(inputs.map(read)) : read(REPORT);
  if (inputs.length) {
    mkdirSync(dirname(REPORT), { recursive: true });
    writeFileSync(REPORT, JSON.stringify(report));
  }
  const s = summarize(report);
  console.log(
    [
      `Mutants      ${s.total}`,
      `  killed       ${s.killed}`,
      `  timeout      ${s.timeout}`,
      `  survived     ${s.survived}`,
      `  no coverage  ${s.noCoverage}`,
      `  invalid      ${s.invalid} (compile or runtime errors, not in the score)`,
      `Score                   ${s.score.toFixed(2)}% = (killed + timeout) / (killed + timeout + survived + no coverage)`,
      `Score without timeouts  ${s.scoreWithoutTimeouts.toFixed(2)}% = killed / the same total`,
    ].join('\n'),
  );
  const problems = findProblems(report, await listMutants());
  for (const problem of problems) console.error(`Mutation gate: ${problem}`);
  if (problems.length) process.exitCode = 1;
  else console.log(`Mutation gate passed: at least ${BREAK_SCORE}%`);
}
