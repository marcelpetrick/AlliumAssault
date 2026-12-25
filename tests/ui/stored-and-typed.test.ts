// @vitest-environment happy-dom
// SPDX-FileCopyrightText: 2026 Marcel Petrick <mail@marcelpetrick.it>
// SPDX-License-Identifier: GPL-3.0-or-later

/** What is stored and read back, what typing into the setup screen changes, and the HUD's fixed parts. */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { MatchConfig } from '../../src/core/game';
import { WEAPON_ORDER } from '../../src/core/weapons';
import type { World } from '../../src/render/world';
import { query, queryAs } from '../../src/ui/dom';
import { Hud } from '../../src/ui/hud';
import { setLanguage } from '../../src/ui/i18n';
import { Menu } from '../../src/ui/menu';
import { defaultSettings, loadSettings, parseSettings, saveSettings, TEXT_SIZES } from '../../src/ui/settings';
import { flatGame, team } from '../helpers';
import { installCanvas2d } from '../support/canvas2d';
import { seedRandom } from '../support/random';

vi.mock('../../src/ui/mapPreview', () => ({ drawMapPreview: vi.fn() }));

let root: HTMLElement;
beforeEach(() => {
  localStorage.clear();
  seedRandom();
  installCanvas2d();
  setLanguage('en');
  document.body.innerHTML = '<div id="ui"></div>';
  root = query(document, '#ui');
});
afterEach(() => {
  vi.restoreAllMocks();
});

describe('the settings store', () => {
  it('keeps them under its own key', () => {
    saveSettings(defaultSettings());
    expect(Object.keys(localStorage)).toEqual(['allium.settings']);
  });

  it('offers the text sizes by their names', () => {
    expect(TEXT_SIZES.map((s) => [s.key, s.value, s.scale])).toEqual([
      ['opt.normal', 'normal', 1],
      ['opt.large', 'large', 1.25],
      ['opt.huge', 'huge', 1.5],
    ]);
  });

  it('starts in the browser’s language, and keeps a stored one', () => {
    vi.spyOn(navigator, 'languages', 'get').mockReturnValue(['de-DE']);
    expect(defaultSettings().language).toBe('de');
    for (const version of [undefined, 1, 3]) expect(parseSettings(JSON.stringify({ version, language: 'hr' }))!.language).toBe('hr');
  });
});

describe('typing into the setup screen', () => {
  const start = vi.fn<(config: MatchConfig) => void>();
  let menu: Menu;

  beforeEach(() => {
    start.mockReset();
    menu = new Menu(root, '1.0.0', {
      start,
      resume: vi.fn(),
      restart: vi.fn(),
      rematch: vi.fn(),
      quit: vi.fn(),
      toggleMute: () => false,
      isMuted: () => false,
      click: vi.fn(),
    });
    menu.showSetup();
  });

  const type = (selector: string, value: string) => {
    const input = queryAs(root, selector, HTMLInputElement);
    input.value = value;
    input.dispatchEvent(new Event('input', { bubbles: true }));
  };
  const click = (selector: string) => {
    query(root, selector).click();
  };
  const match = () => {
    click('[data-action="start"]');
    return start.mock.lastCall![0];
  };

  it('a team name changes only that name, and is stored at once', () => {
    const { seed, factions } = match();
    type('[data-field="team-name"]', 'Cloves');
    expect(loadSettings().match.teams[0].name).toBe('Cloves');
    expect([match().seed, match().factions]).toEqual([seed, factions]);
  });

  it('a faction name is trimmed to 24 letters and leaves the others unnamed', () => {
    menu.setDraft({ ...match(), factions: undefined });
    click('[data-action="tag-teams"][data-value="1"]');
    type('[data-field="faction-name"][data-faction="1"]', ` ${'b'.repeat(30)} `);
    expect(match().factions).toEqual(['', 'b'.repeat(24), '', '']);
  });

  it('leaving the painter with Escape forgets a refusal', () => {
    click('[data-action="paint-open"]');
    click('[data-action="paint-apply"]');
    menu.back();
    expect(root.querySelector('[role="alert"]')).toBeNull();
  });
});

describe('the fixed parts of the screens', () => {
  it('a draw is shown in grey under a garlic bulb, with no scoreboard button', () => {
    const menu = new Menu(root, '1.0.0', {
      start: vi.fn(),
      resume: vi.fn(),
      restart: vi.fn(),
      rematch: vi.fn(),
      quit: vi.fn(),
      toggleMute: () => false,
      isMuted: () => false,
      click: vi.fn(),
    });
    menu.showVictory(null, 3, null);
    expect(query(root, '.victory').style.getPropertyValue('--team')).toBe('#999');
    expect(query(root, '.trophy').textContent).toBe('🧄');
    expect(query(root, '.victory .stack').textContent.replace(/\s+/g, ' ').trim()).toBe('Rematch on a new map Change setup Title screen');
    menu.showHelp('title');
    const between = [...query(root, '.weapon-list').childNodes].filter((n) => !(n instanceof HTMLElement));
    expect(between.map((n) => n.textContent!.trim()).join('')).toBe('');
  });

  it('the weapon bar has two rows and nothing between its slots', () => {
    new Hud(root, vi.fn(), vi.fn());
    const slots = query(root, '.slots');
    expect(slots.style.getPropertyValue('--slot-columns')).toBe(String(Math.ceil(WEAPON_ORDER.length / 2)));
    expect([...slots.childNodes].filter((n) => !(n instanceof HTMLElement) && n.textContent!.trim() !== '')).toEqual([]);
  });

  it('banners and floating words take the colour of their team, and settled text is left alone', () => {
    const hud = new Hud(root, vi.fn(), vi.fn());
    const game = flatGame([30, 60], [team('Red', 1), team('Blue', 1)]);
    hud.attach(game, { project: () => null } as unknown as World);
    const buddy = game.buddies[1];
    hud.handleEvents([
      { type: 'turnStart', team: 1, buddy: buddy.id },
      { type: 'damage', buddy: buddy.id, amount: 5 },
    ]);
    const colour = game.teams[1].config.color;
    expect(query(root, '.banner').style.getPropertyValue('--team')).toBe(colour);
    expect(query(root, '.floater').style.getPropertyValue('--team')).toBe(colour);
    const observer = new MutationObserver(() => undefined);
    observer.observe(query(root, '.turn-card'), { childList: true, subtree: true });
    hud.update(0);
    expect(observer.takeRecords()).toEqual([]);
  });
});
