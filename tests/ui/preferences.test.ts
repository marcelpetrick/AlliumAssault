// @vitest-environment happy-dom
// SPDX-FileCopyrightText: 2026 Marcel Petrick <mail@marcelpetrick.it>
// SPDX-License-Identifier: GPL-3.0-or-later

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { WEAPONS, type WeaponId } from '../../src/core/weapons';
import { THEME_IDS } from '../../src/render/themes';
import { query, queryAs } from '../../src/ui/dom';
import { language, setLanguage, t } from '../../src/ui/i18n';
import { weaponBlurb, weaponDamage, weaponName } from '../../src/ui/i18nWeapons';
import { BUDDY_NAMES, demoMatch, makeTeam, quickMatch, randomSeed, setBuddyCount, TEAM_COLORS, TEAM_NAMES } from '../../src/ui/presets';
import {
  applyLanguage,
  applyTextSize,
  clearSettings,
  defaultSettings,
  loadSettings,
  parseSettings,
  saveSettings,
  SETTINGS_VERSION,
  type TextSize,
} from '../../src/ui/settings';
import { seedRandom } from '../support/random';

beforeEach(() => {
  localStorage.clear();
  setLanguage('en');
  seedRandom();
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('element lookup', () => {
  it('returns the element, and names the selector when the markup does not have it', () => {
    document.body.innerHTML = '<p class="a">x</p><svg><circle class="ring"/></svg>';
    expect(query(document, '.a').textContent).toBe('x');
    expect(queryAs(document, '.ring', SVGCircleElement).tagName.toLowerCase()).toBe('circle');
    expect(() => query(document, '.gone')).toThrow('UI element .gone is missing');
    // The right selector with the wrong kind of element is just as much a bug.
    expect(() => query(document, '.ring')).toThrow('UI element .ring is missing');
  });
});

describe('stored settings', () => {
  it('come back after a reload with everything but the map seed', () => {
    const saved = defaultSettings();
    saved.match.turnTime = 90;
    saved.match.seed = 'my-island';
    saved.textSize = 'huge';
    saved.quality = 'low';
    saved.language = 'de';
    saveSettings(saved);

    const loaded = loadSettings();
    expect(loaded).toMatchObject({ textSize: 'huge', quality: 'low', language: 'de' });
    expect(loaded.match.turnTime).toBe(90);
    expect(loaded.match.teams).toEqual(saved.match.teams);
    expect(loaded.match.seed).toMatch(/^[a-z0-9]+$/);
    expect(loaded.match.seed).not.toBe('my-island');
  });

  it('are the defaults when nothing or nothing readable was stored', () => {
    expect(loadSettings()).toMatchObject({ textSize: 'normal', quality: 'high' });
    localStorage.setItem('allium.settings', '{not json');
    expect(loadSettings()).toMatchObject({ textSize: 'normal', quality: 'high' });
  });

  it('speak English where there is no browser to ask', () => {
    vi.stubGlobal('navigator', undefined);
    expect(defaultSettings().language).toBe('en');
    vi.unstubAllGlobals();
  });

  it('are gone once cleared', () => {
    saveSettings({ ...defaultSettings(), quality: 'low' });
    clearSettings();
    expect(localStorage.getItem('allium.settings')).toBeNull();
    expect(loadSettings().quality).toBe('high');
  });

  it('never stop the game when the browser blocks storage', () => {
    const blocked = () => {
      throw new Error('blocked');
    };
    vi.stubGlobal('localStorage', { getItem: blocked, setItem: blocked, removeItem: blocked });
    expect(loadSettings().match.teams).toHaveLength(2);
    expect(() => {
      saveSettings(defaultSettings());
    }).not.toThrow();
    expect(clearSettings).not.toThrow();
  });
});

describe('stored teams and factions', () => {
  const restore = (match: object) => parseSettings(JSON.stringify({ version: SETTINGS_VERSION, match }))!.match;
  const saved = (over: object = {}) => ({ name: 'Reds', color: '#ff0000', controller: 'human', aiLevel: 'normal', buddyNames: ['Ruby'], ...over });

  it('keep faction names and alliances', () => {
    const match = restore({ tagTeams: true, factions: ['  The Pact ', 7], teams: [saved({ faction: 0 }), saved({ faction: 3 })] });
    expect(match.factions).toEqual(['The Pact', '', '', '']);
    expect(match.teams.map((team) => team.faction)).toEqual([0, 3]);
  });

  it.each([1.5, -1, 4, '2'])('drop an impossible alliance slot (%s) but keep the team', (faction) => {
    const [team] = restore({ teams: [saved({ faction }), saved()] }).teams;
    expect(team.name).toBe('Reds');
    expect(team.faction).toBeUndefined();
  });

  it.each([
    ['a list entry that is no team', 'Reds'],
    ['a team without a list of buddies', saved({ buddyNames: 'Ruby' })],
  ])('fall back to the default teams for %s', (_what, broken) => {
    const names = restore({ teams: [broken, saved()] }).teams.map((team) => team.name);
    expect(names).toEqual([TEAM_NAMES[0], TEAM_NAMES[1]]);
  });
});

describe('interface preferences', () => {
  it('scale the whole overlay, falling back to normal for a size that does not exist', () => {
    const scale = () => document.documentElement.style.getPropertyValue('--ui-scale');
    applyTextSize('large');
    expect(scale()).toBe('1.25');
    expect(document.documentElement.dataset.textSize).toBe('large');
    applyTextSize('enormous' as TextSize);
    expect(scale()).toBe('1');
  });

  it('switch the language of the texts and of the document', () => {
    applyLanguage('hr');
    expect(language()).toBe('hr');
    expect(document.documentElement.lang).toBe('hr');
    expect(t('hud.gravity')).toBe('Gravitacija');
  });
});

describe('weapon texts', () => {
  it('use the weapon table in English and the catalogue elsewhere', () => {
    expect(weaponName('grenade')).toBe('Grenade');
    expect(weaponBlurb('grenade')).toBe(WEAPONS.grenade.blurb);
    setLanguage('de');
    expect(weaponName('grenade')).toBe('Granate');
    expect(weaponBlurb('grenade')).not.toBe(WEAPONS.grenade.blurb);
  });

  it.each<[WeaponId, string]>([
    ['bazooka', '50 dmg'],
    ['shotgun', '2 × 22 dmg'],
    ['minigun', '14 × 5 dmg'],
    ['cluster', '25 + 5 × 10 dmg'],
    ['airstrike', '5 × 25 dmg'],
    ['mule', '6 × 35 dmg'],
  ])('describes the damage of the %s as %s', (id, text) => {
    expect(weaponDamage(id)).toBe(text);
  });

  it('describes weapons whose harm is not one number', () => {
    expect(weaponDamage('selfdestruct')).toBe(t('help.healthDamage'));
    expect(weaponDamage('rope')).toBe(t('help.utility'));
    expect(weaponDamage('flamer')).toBe(`${t('help.damagePerProjectile', { n: 7 })} + ${t('help.burning')}`);
    expect(weaponDamage('napalm')).toBe(`4 × 5 ${t('help.damage')} + ${t('help.burning')}`);
  });
});

describe('match presets', () => {
  it('make seeds and teams that fit a match', () => {
    expect(randomSeed()).toMatch(/^[a-z0-9]{1,6}$/);
    const quick = quickMatch();
    expect(quick.teams.map((team) => team.controller)).toEqual(['human', 'ai']);
    const demo = demoMatch();
    expect(demo.teams.every((team) => team.controller === 'ai')).toBe(true);
    expect(THEME_IDS).toContain(demo.theme);
    for (const match of [quick, demo]) {
      const names = match.teams.flatMap((team) => team.buddyNames);
      expect(new Set(names).size).toBe(6);
    }
  });

  it('wrap around the lists of names and colours', () => {
    const fifth = makeTeam(4, 'ai', 'easy', 1);
    expect(fifth.name).toBe(TEAM_NAMES[0]);
    expect(fifth.color).toBe(TEAM_COLORS[4]);
  });

  it('resize a team, keeping its buddies and never repeating a name', () => {
    const match = quickMatch();
    const team = match.teams[0];
    const before = [...team.buddyNames];
    setBuddyCount(match, team, 4);
    expect(team.buddyNames.slice(0, 3)).toEqual(before);
    expect(new Set(match.teams.flatMap((x) => x.buddyNames)).size).toBe(7);
    setBuddyCount(match, team, 1);
    expect(team.buddyNames).toEqual([before[0]]);
  });

  it('invent a name once every known one is taken', () => {
    const match = quickMatch();
    match.teams[1].buddyNames = [...BUDDY_NAMES];
    match.teams[0].buddyNames = ['Solo'];
    setBuddyCount(match, match.teams[0], 2);
    expect(match.teams[0].buddyNames).toEqual(['Solo', 'Clove 2']);
  });
});
