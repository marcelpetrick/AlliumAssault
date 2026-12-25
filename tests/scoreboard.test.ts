// SPDX-FileCopyrightText: 2026 Marcel Petrick <mail@marcelpetrick.it>
// SPDX-License-Identifier: GPL-3.0-or-later

import { describe, expect, it } from 'vitest';
import { MatchStats, type StatsRoster } from '../src/core/stats';

const TEAMS = [
  { index: 0, name: 'Cloves', colour: '#ef4b3c' },
  { index: 1, name: 'Leeks', colour: '#3d8bfd' },
];

const ROSTER: StatsRoster = {
  buddies: [
    { id: 1, name: 'Ann', team: 0, alive: true },
    { id: 2, name: 'Ben', team: 0, alive: false },
    { id: 3, name: 'Cem', team: 1, alive: false },
    { id: 4, name: 'Dan', team: 1, alive: false },
    { id: 5, name: 'Eve', team: 1, alive: true },
    { id: 6, name: 'Fay', team: 1, alive: false },
  ],
  teams: TEAMS,
  turns: 12,
  seconds: 400,
  groundLost: 0.05,
};

/** A match in which nearly every award finds somebody to go to. */
function eventfulMatch(): MatchStats {
  const stats = new MatchStats();
  const cem = { id: 3, team: 1 };
  // Ann: four shots, three hits, and two equally hard blows of which the first counts.
  stats.fired(1, 'grenade', ROSTER);
  stats.fired(1, 'bazooka', ROSTER);
  stats.damaged({ buddy: 1, weapon: 'bazooka' }, cem, 50, ROSTER);
  stats.fired(1, 'grenade', ROSTER);
  stats.damaged({ buddy: 1, weapon: 'grenade' }, cem, 50, ROSTER);
  stats.fired(1, 'bazooka', ROSTER);
  stats.damaged({ buddy: 1, weapon: 'bazooka' }, cem, 30, ROSTER);
  // Ben: four shots, one hit.
  stats.fired(2, 'torch', ROSTER);
  stats.damaged({ buddy: 2, weapon: 'torch' }, { id: 5, team: 1 }, 10, ROSTER);
  for (const weapon of ['drill', 'rope', 'rope'] as const) stats.fired(2, weapon, ROSTER);
  // Eve: ten shots, four hits, and one blow against her own side.
  for (let k = 0; k < 10; k++) {
    stats.fired(5, 'shotgun', ROSTER);
    if (k < 4) stats.damaged({ buddy: 5, weapon: 'shotgun' }, { id: 1, team: 0 }, 1, ROSTER);
  }
  stats.damaged({ buddy: 5, weapon: 'bat' }, { id: 4, team: 1 }, 7, ROSTER);
  stats.collected(3, ROSTER);
  stats.collected(3, ROSTER);
  stats.died(2, null, true, ROSTER);
  stats.died(6, null, true, ROSTER);
  stats.died(3, { buddy: 1, weapon: 'bazooka' }, false, ROSTER);
  stats.died(4, { buddy: 4, weapon: 'selfdestruct' }, false, ROSTER);
  return stats;
}

describe('the scoreboard of an eventful match', () => {
  const summarise = () => eventfulMatch().summary(ROSTER);

  it('honours the best of it', () => {
    expect(summarise().awards).toEqual([
      { id: 'mvp', icon: '🏅', who: 'Ann', values: { damage: 130 }, tone: 'good' },
      { id: 'biggest', icon: '💥', who: 'Ann', values: { damage: 50 }, tone: 'good' },
      { id: 'kills', icon: '💀', who: 'Ann', values: { kills: 1 }, tone: 'good' },
      { id: 'deadeye', icon: '🎯', who: 'Ann', values: { percent: '75.0%', shots: 4 }, tone: 'good' },
      { id: 'crates', icon: '📦', who: 'Cem', values: { crates: 2 }, tone: 'good' },
      { id: 'blasted', icon: '💣', who: 'Cem', values: { count: 1 }, tone: 'neutral' },
      { id: 'favourite', icon: '💥', who: 'shotgun', values: { uses: 10, weapon: 'shotgun' }, tone: 'neutral' },
      { id: 'handy', icon: '🪝', who: 'rope', values: { uses: 2, weapon: 'rope' }, tone: 'neutral' },
      { id: 'ground', icon: '🗿', who: '5.0%', values: { percent: '5.0%' }, tone: 'neutral' },
      { id: 'length', icon: '\u23f1', who: '12', values: { turns: 12, minutes: 6, seconds: 40 }, tone: 'neutral' },
    ]);
  });

  it('remembers the worst of it', () => {
    expect(summarise().blunders).toEqual([
      { id: 'owngoal', icon: '🤦', who: 'Eve', values: { damage: 7 }, tone: 'bad' },
      { id: 'butterfingers', icon: '🧤', who: 'Ben', values: { missed: 3, shots: 4 }, tone: 'bad' },
      { id: 'swim', icon: '🌊', who: 'Ben, Fay', values: { count: 2 }, tone: 'bad' },
      { id: 'martyr', icon: '🤯', who: 'Dan', values: { count: 1 }, tone: 'bad' },
      { id: 'worst', icon: '📉', who: 'Leeks', values: { taken: 147, dealt: 4 }, tone: 'bad' },
    ]);
  });

  it('counts the ways to go, and keeps the first of two equally hard blows', () => {
    expect(summarise().deaths).toEqual({ drowned: 2, blasted: 1, selfDestructed: 1 });
    expect(summarise().buddies.find((b) => b.id === 1)?.best).toEqual({ amount: 50, weapon: 'bazooka' });
  });

  it('ranks weapons by use and then by name', () => {
    expect(summarise().favourites.map((f) => [f.weapon, f.uses])).toEqual([
      ['shotgun', 10],
      ['bazooka', 2],
      ['grenade', 2],
      ['rope', 2],
      ['drill', 1],
      ['torch', 1],
    ]);
  });
});

describe('awards that would be unfair', () => {
  it('do not call the only marksman clumsy as well', () => {
    const stats = new MatchStats();
    for (let k = 0; k < 4; k++) {
      stats.fired(1, 'bazooka', ROSTER);
      if (k < 2) stats.damaged({ buddy: 1, weapon: 'bazooka' }, { id: 3, team: 1 }, 5, ROSTER);
    }
    const { awards, blunders } = stats.summary(ROSTER);
    expect(awards.find((a) => a.id === 'deadeye')?.values).toEqual({ percent: '50.0%', shots: 4 });
    expect(blunders.map((a) => a.id)).not.toContain('butterfingers');
  });

  it('do not call the only team the worst', () => {
    const alone: StatsRoster = { ...ROSTER, buddies: ROSTER.buddies.slice(0, 2), teams: TEAMS.slice(0, 1) };
    const stats = new MatchStats();
    stats.damaged(null, { id: 1, team: 0 }, 10, alone);
    expect(stats.summary(alone).blunders.map((a) => a.id)).not.toContain('worst');
  });
});

describe('credit for a death', () => {
  const killsOf = (killer: number, victim: number, factions: (number | undefined)[] = []) => {
    const roster: StatsRoster = { ...ROSTER, teams: TEAMS.map((t, k) => ({ ...t, faction: factions[k] })) };
    const stats = new MatchStats();
    stats.died(victim, { buddy: killer, weapon: 'bazooka' }, false, roster);
    return stats.summary(roster).buddies.find((b) => b.id === killer)?.kills;
  };

  it('goes to an enemy, never to a team-mate or an ally', () => {
    expect(killsOf(1, 3)).toBe(1);
    expect(killsOf(1, 3, [0, 1])).toBe(1);
    expect(killsOf(1, 2)).toBe(0);
    expect(killsOf(1, 3, [2, 2])).toBe(0);
  });

  it('is no self-destruction when the buddy merely fell to its own rocket', () => {
    const stats = new MatchStats();
    stats.died(4, { buddy: 4, weapon: 'bazooka' }, false, ROSTER);
    const { deaths, buddies } = stats.summary(ROSTER);
    expect(buddies.find((b) => b.id === 4)).toMatchObject({ selfDestructed: false, kills: 0 });
    expect(deaths.selfDestructed).toBe(0);
  });

  it('may go to somebody the match no longer knows', () => {
    const stats = new MatchStats();
    stats.died(3, { buddy: 99, weapon: 'bazooka' }, false, ROSTER);
    expect(stats.summary(ROSTER).buddies.map((b) => b.id)).not.toContain(99);
  });
});
