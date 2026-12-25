// SPDX-FileCopyrightText: 2026 Marcel Petrick <mail@marcelpetrick.it>
// SPDX-License-Identifier: GPL-3.0-or-later

import { describe, expect, it } from 'vitest';
import type { TeamConfig } from '../src/core/game';
import { parseSettings, SETTINGS_VERSION } from '../src/ui/settings';

const REDS: TeamConfig = { name: 'Reds', color: '#AA0000', controller: 'ai', aiLevel: 'hard', buddyNames: ['Ann'] };
const BLUES: TeamConfig = { name: 'Blues', color: '#0000aa', controller: 'human', aiLevel: 'easy', buddyNames: ['Bo'] };

/** The match read back from a stored one holding these fields. */
const read = (match: Record<string, unknown>) => parseSettings(JSON.stringify({ version: SETTINGS_VERSION, match }))!.match;
const names = (teams: unknown[]) => read({ teams }).teams.map((t) => t.name);
const DEFAULT_NAMES = ['Garlic Gang', 'Clove Crew'];

describe('stored match limits', () => {
  it.each([
    [1, 1],
    [10, 10],
    [0.5, 3],
    [11, 3],
    ['5', 3],
  ])('reads a retreat time of %j as %d seconds', (stored, seconds) => {
    expect(read({ retreatTime: stored }).retreatTime).toBe(seconds);
  });

  it('cuts a long seed and replaces one that is not text', () => {
    expect(read({ seed: 'x'.repeat(30) }).seed).toBe('x'.repeat(24));
    expect(read({ seed: 7 }).seed).toMatch(/^[a-z0-9]+$/);
  });

  it('gives the standard rules for fields that were never stored', () => {
    expect(read({})).toMatchObject({ suddenDeath: 10, walled: false, gravity: 1, arsenal: 'all', tagTeams: false, factions: ['', '', '', ''] });
    expect(read({ walled: 'yes' }).walled).toBe(false);
    expect(read({ walled: true }).walled).toBe(true);
  });
});

describe('stored teams', () => {
  it('are kept as stored', () => {
    expect(read({ teams: [REDS, BLUES] }).teams).toEqual([
      { ...REDS, faction: undefined },
      { ...BLUES, faction: undefined },
    ]);
    expect(read({ teams: [{ ...REDS, aiLevel: 'normal' }, BLUES] }).teams[0].aiLevel).toBe('normal');
  });

  it('are two to four', () => {
    expect(names([REDS, BLUES, REDS, BLUES])).toEqual(['Reds', 'Blues', 'Reds', 'Blues']);
    expect(names([REDS, BLUES, REDS, BLUES, REDS])).toEqual(DEFAULT_NAMES);
    expect(names([null, null])).toEqual(DEFAULT_NAMES);
  });

  it.each<[string, Record<string, unknown>]>([
    ['a name that is a number', { name: 5 }],
    ['an empty name', { name: '' }],
    ['a colour wrapped in a list', { color: ['#aa0000'] }],
    ['text before the colour', { color: 'x#aa0000' }],
    ['text after the colour', { color: '#aa0000;x' }],
    ['no buddies', { buddyNames: [] }],
    ['five buddies', { buddyNames: ['a', 'b', 'c', 'd', 'e'] }],
    ['an unnamed buddy', { buddyNames: ['Ann', ''] }],
    ['a buddy name of 25 letters', { buddyNames: ['Ann', 'x'.repeat(25)] }],
    ['a buddy that is a number', { buddyNames: ['Ann', 4] }],
    ['something shaped like a list of buddies', { buddyNames: { length: 1 } }],
  ])('are all replaced when one has %s', (_, fault) => {
    expect(names([{ ...REDS, ...fault }, BLUES])).toEqual(DEFAULT_NAMES);
  });

  it('may have four buddies with names of 24 letters, and a long team name is cut', () => {
    const buddyNames = ['x'.repeat(24), 'b', 'c', 'd'];
    const [team] = read({ teams: [{ ...REDS, name: 'n'.repeat(30), buddyNames }, BLUES] }).teams;
    expect(team.name).toBe('n'.repeat(18));
    expect(team.buddyNames).toEqual(buddyNames);
  });
});
