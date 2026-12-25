// SPDX-FileCopyrightText: 2026 Marcel Petrick <mail@marcelpetrick.it>
// SPDX-License-Identifier: GPL-3.0-or-later

import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

const SCRIPT = resolve('scripts/mutation-report.mjs');
let dir: string;

/** Five lines, each with exactly one possible mutant: true becomes false. */
const LINES = 5;

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'mutation-report-'));
  mkdirSync(join(dir, 'src'));
  writeFileSync(join(dir, 'src/a.ts'), Array.from({ length: LINES }, (_, i) => `export const v${i} = true;\n`).join(''));
});

afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
});

/** Write one shard report holding the mutants of the given lines, and return its name. */
function shard(name: string, statuses: Record<number, string>) {
  const mutants = Object.entries(statuses).map(([line, status], id) => ({
    id: String(id),
    mutatorName: 'BooleanLiteral',
    replacement: 'false',
    status,
    location: { start: { line: Number(line), column: 19 }, end: { line: Number(line), column: 23 } },
  }));
  writeFileSync(join(dir, name), JSON.stringify({ files: { 'src/a.ts': { language: 'typescript', source: '', mutants } } }));
  return name;
}

const check = (...reports: string[]) => spawnSync(process.execPath, [SCRIPT, ...reports], { cwd: dir, encoding: 'utf8' });

// Each test starts a Node process that loads the TypeScript parser, slow on a busy machine.
describe('the mutation gate', { timeout: 60_000 }, () => {
  it('merges the shards and passes at exactly 80%', () => {
    const { status, stdout, stderr } = check(shard('1.json', { 1: 'Killed', 2: 'Survived' }), shard('2.json', { 3: 'Killed', 4: 'Timeout', 5: 'Killed' }));
    expect(stderr).toBe('');
    expect(status).toBe(0);
    expect(stdout).toContain('80.00% = (killed + timeout)');
    expect(stdout).toContain('60.00% = killed');
    const merged = JSON.parse(readFileSync(join(dir, 'reports/mutation/mutation.json'), 'utf8')) as { files: Record<string, { mutants: { id: string }[] }> };
    expect(merged.files['src/a.ts'].mutants.map((m) => m.id)).toEqual(['0', '1', '2', '3', '4']);
  });

  it.each(['Survived', 'NoCoverage'])('counts %s against the score', (outcome) => {
    const { status, stderr } = check(shard('1.json', { 1: outcome, 2: outcome, 3: 'Killed', 4: 'Killed', 5: 'Killed' }));
    expect(status).toBe(1);
    expect(stderr).toContain('mutation score 60.00% is below 80%');
  });

  it('fails when a shard is lost, however good the rest is', () => {
    const { status, stderr } = check(shard('1.json', { 1: 'Killed', 2: 'Killed', 3: 'Killed' }));
    expect(status).toBe(1);
    expect(stderr).toContain('2 of 5 mutants in scope are missing');
  });

  it('fails on ignored mutants and on a shard counted twice', () => {
    const all = shard('1.json', { 1: 'Killed', 2: 'Killed', 3: 'Killed', 4: 'Killed', 5: 'Ignored' });
    const { status, stderr } = check(all, shard('2.json', { 1: 'Killed' }));
    expect(status).toBe(1);
    expect(stderr).toContain('1 mutants were ignored or never finished');
    expect(stderr).toContain('1 mutants in the report are duplicates');
  });
});
