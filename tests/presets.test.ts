// SPDX-FileCopyrightText: 2026 Marcel Petrick <mail@marcelpetrick.it>
// SPDX-License-Identifier: GPL-3.0-or-later

import { afterEach, describe, expect, it, vi } from 'vitest';
import { THEME_IDS } from '../src/render/themes';
import { BUDDY_NAMES, demoMatch, makeTeam, quickMatch, setBuddyCount, TEAM_COLORS, TEAM_NAMES } from '../src/ui/presets';

afterEach(() => {
  vi.restoreAllMocks();
});

describe('the cast', () => {
  it('has six colours, four team names and twenty buddies', () => {
    expect(TEAM_COLORS).toEqual(['#ef4b3c', '#3d8bfd', '#2ecc71', '#f5b92e', '#a45ee5', '#ff7eb6']);
    expect(TEAM_NAMES).toEqual(['Garlic Gang', 'Clove Crew', 'Bulb Brigade', 'Stink Squad']);
    expect(BUDDY_NAMES).toEqual(
      'Clovis Allie Sprout Chive Aioli Pesto Toasty Bulby Stinky Peely Roasty Shallot Leeky Ramson Zesty Garly Crusher Minty Nibbles Pungent'.split(' '),
    );
  });

  it('is shuffled by chance when a team is made', () => {
    const chance = vi.spyOn(Math, 'random').mockReturnValue(0);
    const first = makeTeam(0, 'ai', 'easy', 3).buddyNames;
    chance.mockReturnValue(0.99);
    const second = makeTeam(0, 'ai', 'easy', 3).buddyNames;
    expect(second).not.toEqual(first);
    for (const name of [...first, ...second]) expect(BUDDY_NAMES).toContain(name);
  });

  it('lends free names to a growing team', () => {
    const match = quickMatch();
    const [team, other] = match.teams;
    setBuddyCount(match, team, 4);
    expect(BUDDY_NAMES).toContain(team.buddyNames[3]);
    expect([...team.buddyNames.slice(0, 3), ...other.buddyNames]).not.toContain(team.buddyNames[3]);
  });
});

describe('the built-in matches', () => {
  it('quick match: a person against a normal computer with every weapon', () => {
    const match = quickMatch();
    expect(match.arsenal).toBe('all');
    expect(match.teams.map((t) => [t.controller, t.aiLevel])).toEqual([
      ['human', 'normal'],
      ['ai', 'normal'],
    ]);
  });

  it('demo: a hard computer against a normal one on any of the sceneries', () => {
    const chance = vi.spyOn(Math, 'random').mockReturnValue(0.9999);
    const match = demoMatch();
    expect(match.teams.map((t) => t.aiLevel)).toEqual(['hard', 'normal']);
    expect(match.theme).toBe(THEME_IDS.at(-1));
    chance.mockReturnValue(0);
    expect(demoMatch().theme).toBe(THEME_IDS[0]);
  });
});
