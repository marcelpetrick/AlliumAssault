// SPDX-FileCopyrightText: 2026 Marcel Petrick <mail@marcelpetrick.it>
// SPDX-License-Identifier: GPL-3.0-or-later

import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

const SCRIPT = resolve('scripts/mutation-badge.mjs');

let dir: string;

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'mutation-badge-'));
});

afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
});

/** Run the script against a report whose two files hold mutants with these statuses. */
function run(first: string[], second: string[] = []) {
  const file = (statuses: string[]) => ({ mutants: statuses.map((status) => ({ status })) });
  mkdirSync(join(dir, 'reports/mutation'), { recursive: true });
  writeFileSync(join(dir, 'reports/mutation/mutation.json'), JSON.stringify({ files: { 'a.ts': file(first), 'b.ts': file(second) } }));
  return spawnSync(process.execPath, [SCRIPT], { cwd: dir, encoding: 'utf8' });
}

const badge = (): unknown => JSON.parse(readFileSync(join(dir, 'dist/badges/mutation-score.json'), 'utf8'));

const repeat = (status: string, times: number) => Array<string>(times).fill(status);

describe('the mutation score badge', { timeout: 60_000 }, () => {
  it('counts timeouts as detected, names them, and leaves invalid mutants out', () => {
    const { status, stdout } = run(['Killed', 'Killed', 'Timeout', 'Survived'], ['NoCoverage', 'CompileError', 'RuntimeError', 'Ignored', 'Pending']);
    expect(status).toBe(0);
    expect(badge()).toEqual({ schemaVersion: 1, label: 'mutation score', message: '60.00% (1 timed out)', color: 'yellow' });
    expect(stdout).toContain('3/5 detected: 2 killed, 1 timed out; 1 survived, 1 without coverage');
  });

  it.each([
    [80, 'brightgreen'],
    [79, 'yellow'],
    [59, 'red'],
  ])('colours a score of %i%% %s', (killed, color) => {
    expect(run(repeat('Killed', killed), repeat('Survived', 100 - killed)).status).toBe(0);
    expect(badge()).toMatchObject({ message: `${killed.toFixed(2)}%`, color });
  });

  it('fails instead of publishing a score when no mutant is valid', () => {
    const { status, stderr } = run(['CompileError', 'Ignored']);
    expect(status).not.toBe(0);
    expect(stderr).toContain('no valid mutants');
    expect(existsSync(join(dir, 'dist'))).toBe(false);
  });
});
