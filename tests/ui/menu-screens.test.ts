// @vitest-environment happy-dom
// SPDX-FileCopyrightText: 2026 Marcel Petrick <mail@marcelpetrick.it>
// SPDX-License-Identifier: GPL-3.0-or-later

/** What each menu screen says, offers and remembers, down to the class on a button. */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import pkg from '../../package.json';
import { WATER_LEVEL, WORLD_HEIGHT } from '../../src/core/constants';
import type { MatchConfig } from '../../src/core/game';
import { PAINT_HEIGHT, PAINT_WIDTH } from '../../src/core/paintedTerrain';
import type { MatchSummary } from '../../src/core/stats';
import { query, queryAs } from '../../src/ui/dom';
import { language, setLanguage } from '../../src/ui/i18n';
import { drawMapPreview } from '../../src/ui/mapPreview';
import { Menu } from '../../src/ui/menu';
import { TEAM_COLORS } from '../../src/ui/presets';
import { loadSettings, saveSettings } from '../../src/ui/settings';
import { contextOf, installCanvas2d } from '../support/canvas2d';
import { seedRandom } from '../support/random';

vi.mock('../../src/ui/mapPreview', () => ({ drawMapPreview: vi.fn() }));

const actions = {
  start: vi.fn<(config: MatchConfig) => void>(),
  resume: vi.fn(),
  restart: vi.fn(),
  rematch: vi.fn(),
  quit: vi.fn(),
  toggleMute: vi.fn(() => false),
  isMuted: () => false,
  click: vi.fn(),
};

let root: HTMLElement;
let menu: Menu;

const MATCH: MatchConfig = {
  seed: 'abc',
  turnTime: 45,
  retreatTime: 3,
  windMax: 0.7,
  theme: 'meadow',
  teams: [
    { name: 'Reds', color: '#ff0000', controller: 'human', aiLevel: 'normal', buddyNames: ['Ann', 'Bo'] },
    { name: 'Blues', color: '#0000ff', controller: 'ai', aiLevel: 'easy', buddyNames: ['Cy'] },
  ],
};

const make = () => {
  document.body.innerHTML = '<div id="ui"></div>';
  root = query(document, '#ui');
  menu = new Menu(root, '9.8.7', actions);
};
const find = (selector: string) => query(root, selector);
const click = (action: string, value?: string | number, team?: number) => {
  find(
    `[data-action="${action}"]${value === undefined ? '' : `[data-value="${String(value)}"]`}${team === undefined ? '' : `[data-team="${String(team)}"]`}`,
  ).click();
};
/** Every run of text on the screen, in reading order: nothing missing and nothing extra. */
function words(): string[] {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const out: string[] = [];
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const text = node.textContent!.trim();
    if (text) out.push(text);
  }
  return out;
}
/** Attributes that do not belong in markup are the trace of a broken template. */
const oddAttributes = () =>
  [...root.querySelectorAll('*')]
    .flatMap((el) => el.getAttributeNames())
    .filter((name) => !/^(class|style|title|value|maxlength|spellcheck|width|height|href|target|rel|type|disabled|role|data-[a-z-]+|aria-[a-z]+)$/.test(name));
/** The pressed buttons of one group of choices. */
const pressed = (action: string, team?: number) =>
  [...root.querySelectorAll<HTMLElement>(`button.on[data-action="${action}"]${team === undefined ? '' : `[data-team="${String(team)}"]`}`)].map(
    (b) => b.dataset.value,
  );
const alerts = () => [...root.querySelectorAll('[role="alert"]')].map((e) => e.textContent);
const PAINT_REFUSED = 'Not enough safe starting positions. Paint more level land above the water.';

beforeEach(() => {
  localStorage.clear();
  seedRandom();
  installCanvas2d();
  setLanguage('en');
  make();
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.clearAllMocks();
});

const PLAYERS = ['Human', 'AI Easy', 'AI Normal', 'AI Hard'];
const SEGMENTS: [action: string, values: string[], labels: string[], on: string][] = [
  ['tag-teams', ['0', '1'], ['Off', 'on'], '0'],
  ['turn', ['30', '45', '60', '90'], ['30s', '45s', '60s', '90s'], '45'],
  ['wind', ['0', '0.35', '0.7', '1'], ['Off', 'Light', 'Normal', 'Strong'], '0.7'],
  ['crates', ['0', '0.35', '0.7', '2'], ['Off', 'Normal', 'Lots', 'Cratyness'], '0'],
  ['quality', ['high', 'low'], ['Full', 'Low (weak GPU)'], 'high'],
  ['language', ['en', 'de', 'hr', 'zh'], ['English', 'Deutsch', 'Hrvatski', '中文'], 'en'],
  ['text-size', ['normal', 'large', 'huge'], ['Normal', 'Large', 'Huge'], 'normal'],
  ['arsenal', ['all', 'crates', 'infinite'], ['All weapons', 'Find in crates', 'Infinite supplies'], 'all'],
  ['gravity', ['0.5', '1', '1.5', '2.5'], ['Moon', 'Normal', 'Heavy', 'Superheavy'], '1'],
  ['walled', ['0', '1'], ['Open', 'Walled'], '0'],
  ['sudden-death', ['0', '10', '20', '30'], ['Off', 'Turn 10', 'Turn 20', 'Turn 30'], '0'],
];

describe('the setup screen as a whole', () => {
  beforeEach(() => {
    menu.setDraft(MATCH);
    menu.showSetup();
  });

  it('reads in order, with nothing between the pieces', () => {
    const team = (size: string, buddies: number) => ['Player', ...PLAYERS, 'Buddies', '−', size, '+', ...Array<string>(buddies).fill('🧄')];
    const headings = ['Tag-team factions', 'Turn time', 'Wind', 'Crates', 'Graphics', 'Language', 'Text size', 'Arsenal', 'Gravity'];
    expect(words()).toEqual([
      '← Back',
      'Custom Match',
      ...team('2', 2),
      ...team('1', 1),
      '＋',
      'Add team',
      ...[...headings, 'Walled Landscape ⓘ', 'Sudden Death'].flatMap((heading, k) => [heading, ...SEGMENTS[k][2]]),
      'Map seed',
      '🎲',
      'Map preview',
      'Paint landscape',
      'Scenery',
      'Garlic Meadow',
      'Golden Sunset',
      'Moonlit Grove',
      'Candy Shop',
      'Frosty Peaks',
      '↺ Reset all',
      'Start Battle ▶',
    ]);
    expect(oddAttributes()).toEqual([]);
  });

  it.each(SEGMENTS)('offers %s with exactly one choice pressed', (action, values, labels, on) => {
    const buttons = [...root.querySelectorAll<HTMLElement>(`button[data-action="${action}"]`)];
    expect(buttons.map((b) => [b.dataset.value, b.textContent, b.className, b.getAttribute('data-team')])).toEqual(
      values.map((value, k) => [value, labels[k], value === on ? 'on' : '', null]),
    );
  });

  it('presses each team’s own player type and colour', () => {
    expect([pressed('controller', 0), pressed('controller', 1)]).toEqual([['human'], ['easy']]);
    click('color', TEAM_COLORS[4], 1);
    expect(pressed('color', 1)).toEqual([TEAM_COLORS[4]]);
    const swatches = [...root.querySelectorAll('[data-action="color"][data-team="1"]')].map((b) => b.className);
    expect(new Set(swatches)).toEqual(new Set(['swatch ', 'swatch on']));
  });

  it.each([
    ['human', 'human', 'normal'],
    ['easy', 'ai', 'easy'],
    ['normal', 'ai', 'normal'],
    ['hard', 'ai', 'hard'],
  ])('turns the %s button into a %s player of %s level', (id, controller, aiLevel) => {
    click('controller', 'hard', 0);
    click('controller', id, 0);
    click('start');
    expect(actions.start.mock.calls[0][0].teams[0]).toMatchObject({ controller, aiLevel });
  });

  it('adds a computer player of normal strength with three buddies', () => {
    click('add-team');
    click('start');
    const added = actions.start.mock.calls[0][0].teams[2];
    expect([added.controller, added.aiLevel, added.buddyNames.length]).toEqual(['ai', 'normal', 3]);
  });

  it('labels each name field with the buddy’s number', () => {
    const labels = [...root.querySelectorAll('[data-field="buddy-name"]')].map((e) => e.getAttribute('aria-label'));
    expect(labels).toEqual(['Buddy 1', 'Buddy 2', 'Buddy 1']);
  });

  it('names four factions and presses the one each team is in', () => {
    click('tag-teams', 1);
    expect([pressed('tag-teams'), pressed('faction', 0), pressed('faction', 1)]).toEqual([['1'], ['0'], ['1']]);
    const names = ['Faction 1', 'Faction 2', 'Faction 3', 'Faction 4'];
    expect([...root.querySelectorAll('.faction-names label')].map((l) => l.textContent)).toEqual(names);
    expect([...root.querySelectorAll<HTMLInputElement>('[data-field="faction-name"]')].map((i) => i.value)).toEqual(names);
    expect([...root.querySelectorAll('[data-action="faction"][data-team="0"]')].map((b) => b.textContent)).toEqual(names);
    const said = words();
    expect(said.slice(said.indexOf('Faction'), said.indexOf('Faction') + 6)).toEqual(['Faction', ...names, 'Buddies']);
    click('faction', 3, 0);
    expect(pressed('faction', 0)).toEqual(['3']);
    expect(oddAttributes()).toEqual([]);
  });

  it('explains why a one-sided match cannot start', () => {
    click('tag-teams', 1);
    click('faction', 0, 1);
    expect(words().slice(-3)).toEqual(['↺ Reset all', 'Choose at least two opposing factions.', 'Start Battle ▶']);
    expect(oddAttributes()).toEqual([]);
  });

  it.each([
    ['walled', 'walled'],
    ['tag-teams', 'tagTeams'],
  ] as const)('can switch %s back off', (action, field) => {
    click(action, 1);
    click(action, 0);
    click('start');
    expect(actions.start.mock.calls[0][0][field]).toBe(false);
  });

  it('only switches crates on for a crates-only arsenal', () => {
    click('arsenal', 'infinite');
    expect(pressed('crates')).toEqual(['0']);
  });

  it('previews the island of the current seed, scenery, wall and painting', () => {
    vi.mocked(drawMapPreview).mockClear();
    click('walled', 1);
    expect(vi.mocked(drawMapPreview).mock.lastCall).toEqual([root.querySelector('canvas[data-preview]'), 'abc', 'meadow', true, undefined]);
  });
});

describe('the corners of the setup screens', () => {
  it('leaves nothing where the add-team button or the unpressed marks would be', () => {
    menu.setDraft(MATCH);
    menu.showSetup();
    click('add-team');
    click('add-team');
    const said = words();
    // The last buddy of the fourth team is followed by the first option heading.
    expect(said[said.indexOf('Tag-team factions') - 1]).toBe('🧄');
    expect([...root.querySelectorAll('.theme-card')].map((b) => b.className)).toEqual(['theme-card on', ...Array<string>(4).fill('theme-card ')]);
  });

  it('runs the faction names straight into the options', () => {
    menu.setDraft(MATCH);
    menu.showSetup();
    click('tag-teams', 1);
    const said = words();
    const from = said.indexOf('Tag-team factions');
    expect(said.slice(from - 5, from)).toEqual(['＋', 'Add team', 'Faction 1', 'Faction 2', 'Faction 3', 'Faction 4'].slice(1));
  });

  it('shows the painter with only its instructions and buttons', () => {
    menu.showSetup();
    click('paint-open');
    expect(words()).toEqual([
      '← Back',
      'Paint landscape',
      'Draw land with the brush; erase to carve air. Draw wide, level areas for the teams.',
      'Brush',
      'Eraser',
      'Clear',
      'Use landscape',
    ]);
  });
});

describe('what the menu remembers', () => {
  it('speaks the saved language and text size from the start', () => {
    saveSettings({ ...loadSettings(), language: 'de', textSize: 'huge' });
    make();
    expect([document.documentElement.lang, document.documentElement.dataset.textSize]).toEqual(['de', 'huge']);
  });

  it('restores the normal text size and English on reset', () => {
    menu.showSetup();
    click('text-size', 'huge');
    click('language', 'zh');
    click('reset');
    expect([document.documentElement.dataset.textSize, language()]).toEqual(['normal', 'en']);
  });

  it('stores a custom setup as it starts', () => {
    menu.setDraft(MATCH);
    menu.showSetup();
    click('start');
    expect(loadSettings().match.teams.map((t) => t.name)).toEqual(['Reds', 'Blues']);
  });

  it('does not store the last match just because "Change setup" opens it', () => {
    menu.setDraft({ ...MATCH, turnTime: 30 });
    menu.showVictory(null, 2, null);
    click('setup');
    expect(menu.screen).toBe('setup');
    expect(loadSettings().match.turnTime).toBe(45);
  });
});

describe('the title, help and about screens', () => {
  it('reads in order', () => {
    menu.showTitle();
    expect(words()).toEqual([
      '🧄',
      'Allium',
      'Assault',
      'Turn-based garlic warfare on destructible islands',
      '▶ Quick Match',
      'You vs AI',
      '⚙ Custom Match',
      '❔ How to Play',
      'ℹ About',
      'v9.8.7 · sound on (M)',
    ]);
    expect(oddAttributes()).toEqual([]);
  });

  it('credits every part of the stack with its version, license and home', () => {
    menu.showAbout();
    const rows = [...root.querySelectorAll('.licenses tr')]
      .slice(1)
      .map((tr) => [...[...tr.children].map((td) => td.textContent), query(tr, 'a').getAttribute('href')]);
    const { dependencies: run, devDependencies: dev } = pkg;
    expect(rows).toEqual([
      ['Babylon.js (3D engine)', run['@babylonjs/core'], 'Apache-2.0', 'https://www.babylonjs.com/'],
      ['simplex-noise (terrain)', run['simplex-noise'], 'MIT', 'https://github.com/jwagner/simplex-noise.js'],
      ['Fredoka (font)', 'Google Fonts', 'OFL-1.1', 'https://fonts.google.com/specimen/Fredoka'],
      ['TypeScript', dev.typescript, 'Apache-2.0', 'https://www.typescriptlang.org/'],
      ['Vite (build)', dev.vite, 'MIT', 'https://vite.dev/'],
      ['Vitest (unit tests)', dev.vitest, 'MIT', 'https://vitest.dev/'],
      ['Playwright (browser tests)', dev['@playwright/test'], 'Apache-2.0', 'https://playwright.dev/'],
      ['ESLint + typescript-eslint', dev.eslint, 'MIT', 'https://eslint.org/'],
    ]);
    expect(find('.about .lead').textContent).toBe('Allium Assault v9.8.7 — turn-based garlic warfare, free to play in your browser.');
    expect([...root.querySelectorAll('.about-facts a')].map((a) => a.getAttribute('href'))).toEqual([
      'mailto:mail@marcelpetrick.it',
      'https://marcelpetrick.github.io/AlliumAssault/',
      'https://github.com/marcelpetrick/AlliumAssault',
    ]);
    expect(oddAttributes()).toEqual([]);
  });

  it('lists a key cap for every letter shortcut', () => {
    menu.showHelp('title');
    const row = [...root.querySelectorAll('.keys tr')].find((tr) => tr.textContent.includes('Tab'))!;
    const caps = [...row.querySelectorAll('kbd')].map((k) => k.textContent);
    expect(caps).toEqual(['1', '9', '0', '⇧1', '⇧9', '⇧0', 'T', 'K', 'V', 'F', 'J', 'H', 'Tab']);
    expect(row.children[0].textContent).toContain('T K V F J H Tab');
  });
});

describe('the landscape painter canvas', () => {
  /** Laid out at ten pixels a cell from (100, 50). */
  const open = () => {
    menu.setDraft(MATCH);
    menu.showSetup();
    click('paint-open');
    const paper = queryAs(root, 'canvas[data-paint]', HTMLCanvasElement);
    paper.getBoundingClientRect = () => new DOMRect(100, 50, PAINT_WIDTH * 10, PAINT_HEIGHT * 10);
    paper.setPointerCapture = () => undefined;
    paper.hasPointerCapture = () => true;
    return paper;
  };
  const pointer = (paper: HTMLCanvasElement, name: string, x: number, y: number) => {
    paper.dispatchEvent(new PointerEvent(name, { clientX: 100 + x * 10, clientY: 50 + y * 10, pointerId: 1 }));
  };
  /** Cells drawn as land, as "column,row". */
  const land = (paper: HTMLCanvasElement) =>
    [
      ...new Set(
        contextOf(paper)
          .rects.filter((r) => r.fill === '#7bbf70')
          .map((r) => `${String(r.x / 10)},${String(r.y / 10)}`),
      ),
    ].sort();
  /** The cells whose centres the rule `inside` accepts. */
  const cells = (inside: (x: number, y: number) => boolean) => {
    const out: string[] = [];
    for (let y = 0; y < PAINT_HEIGHT; y++) for (let x = 0; x < PAINT_WIDTH; x++) if (inside(x + 0.5, y + 0.5)) out.push(`${String(x)},${String(y)}`);
    return out.sort();
  };

  it('draws the sky first and the water line over it', () => {
    const paper = open();
    const water = (320 * WATER_LEVEL) / WORLD_HEIGHT;
    const [sky, sea, ...rest] = contextOf(paper).rects;
    expect(rest).toEqual([]);
    expect(sky).toMatchObject({ fill: '#273b5d', x: 0, y: 0, w: 640, h: 320 });
    expect(sea).toMatchObject({ fill: 'rgba(36, 150, 220, 0.65)', x: 0, w: 640 });
    expect(sea.y).toBeCloseTo(320 - water, 6);
    expect(sea.h).toBeCloseTo(water, 6);
  });

  it.each([
    [10, 15],
    [10.5, 15.5],
    [0.5, 10.5],
  ])('dabs a round brush of radius two at %d, %d', (cx, cy) => {
    const paper = open();
    pointer(paper, 'pointerdown', cx, cy);
    expect(land(paper)).toEqual(cells((x, y) => Math.hypot(x - cx, y - cy) <= 2));
  });

  it('sweeps the brush along a fast stroke without narrowing it', () => {
    const paper = open();
    pointer(paper, 'pointerdown', 10.5, 15.5);
    pointer(paper, 'pointermove', 20.5, 15.5);
    // Everything within two cells of the segment from 10.5 to 20.5.
    expect(land(paper)).toEqual(cells((x, y) => Math.hypot(x - Math.min(20.5, Math.max(10.5, x)), y - 15.5) <= 2));
  });

  it('forgets a refusal when the painter is left or the painting removed', () => {
    open();
    click('paint-apply');
    expect(alerts()).toEqual([PAINT_REFUSED]);
    click('paint-cancel');
    expect(alerts()).toEqual([]);
    menu.setDraft({ ...MATCH, painted: '0'.repeat(PAINT_WIDTH * PAINT_HEIGHT) });
    menu.showSetup();
    click('start');
    expect(alerts()).toEqual([PAINT_REFUSED]);
    expect(oddAttributes()).toEqual([]);
    click('paint-remove');
    expect(alerts()).toEqual([]);
  });

  it('stores an accepted painting at once', () => {
    const paper = open();
    for (let y = 22.5; y <= 30; y += 3) {
      pointer(paper, 'pointerdown', 0, y);
      pointer(paper, 'pointermove', 64, y);
    }
    click('paint-apply');
    expect(loadSettings().match.painted).toContain('1');
  });
});

describe('the scoreboard', () => {
  const summary: MatchSummary = {
    teams: [
      { index: 0, name: 'Reds', colour: '#ff0000', dealt: 120, taken: 30, friendly: 0, shots: 3, hits: 2, lost: 0, survivors: 2 },
      { index: 1, name: 'Blues', colour: '#0000ff', dealt: 0, taken: 0, friendly: 4, shots: 0, hits: 0, lost: 1, survivors: 0 },
    ],
    buddies: [
      {
        ...{ id: 1, name: 'Ann', team: 0, dealt: 80, friendly: 0, taken: 10, shots: 3, hits: 2, crates: 1, kills: 1 },
        ...{ best: { amount: 50, weapon: 'bazooka' }, alive: true, drowned: false, selfDestructed: false },
      },
      {
        ...{ id: 2, name: 'Bo', team: 0, dealt: 0, friendly: 4, taken: 0, shots: 0, hits: 0, crates: 0, kills: 0 },
        ...{ best: { amount: 0, weapon: null }, alive: false, drowned: true, selfDestructed: false },
      },
    ],
    awards: [
      { id: 'mvp', icon: '🏅', who: 'Ann', values: { damage: 80 }, tone: 'good' },
      { id: 'favourite', icon: '🚀', who: 'bazooka', values: { weapon: 'bazooka', uses: 4 }, tone: 'neutral' },
    ],
    blunders: [
      { id: 'owngoal', icon: '🤦', who: 'Bo', values: { damage: 4 }, tone: 'bad' },
      { id: 'owngoal', icon: '🤦', who: 'Ann', values: { damage: 2 }, tone: 'bad' },
    ],
    turns: 12,
    seconds: 200,
    groundLost: 0.1,
    favourites: [
      { weapon: 'bazooka', uses: 4 },
      { weapon: 'grenade', uses: 1 },
    ],
    tools: [
      { weapon: 'rope', uses: 2 },
      { weapon: 'jetpack', uses: 1 },
    ],
    deaths: { drowned: 1, blasted: 0, selfDestructed: 2 },
  };
  /** Each row as its class and the text of its cells, marked with a cell's class where it has one. */
  const table = (k: number) =>
    [...root.querySelectorAll('.stats-table')[k].querySelectorAll('tr')]
      .slice(1)
      .map((tr) => [tr.className, ...[...tr.children].map((td) => `${td.textContent}${td.className ? ` [${td.className}]` : ''}`)]);

  beforeEach(() => {
    menu.showVictory({ name: 'Reds', color: '#ff0000' }, 12, summary);
    click('stats');
  });

  it('colours only the numbers that are worth remarking on', () => {
    expect(table(0)).toEqual([
      ['', 'Reds', '120 [good]', '30 [bad]', '0', '3', '67%', '0', '2 [good]'],
      ['', 'Blues', '0 [good]', '0 [bad]', '4 [bad]', '0', '—', '1 [bad]', '0'],
    ]);
    expect(table(1)).toEqual([
      ['alive', '🧄 Ann', '80 [good]', '10', '0', '3', '1 [good]', '50 [good]'],
      ['out', '🪦 Bo', '0', '0', '4 [bad]', '0', '0', '0'],
    ]);
    expect([...root.querySelectorAll('.tally')[0].querySelectorAll('b')].map((b) => [b.textContent, b.className])).toEqual([
      ['1', 'bad'],
      ['0', ''],
      ['2', 'bad'],
    ]);
  });

  it('lists what was used, how often', () => {
    const lists = [...root.querySelectorAll('.tally')]
      .slice(1)
      .map((ul) => [...ul.querySelectorAll('li')].map((li) => [...li.children].map((c) => c.textContent)));
    expect(lists).toEqual([
      [
        ['🪝', 'Rope', '×2'],
        ['🎒', 'Jetpack', '×1'],
      ],
      [
        ['🚀', 'Bazooka', '×4'],
        ['💣', 'Grenade', '×1'],
      ],
    ]);
  });

  const TEAM_HEADS = ['Team', 'Damage dealt', 'Taken', 'Own goals', 'Shots', 'On target', 'Lost', 'Standing'];
  const BUDDY_HEADS = ['Buddy', 'Dealt', 'Taken', 'Own goals', 'Shots', 'Crates', 'Best hit'];
  const DEATHS = ['How they went', '🌊', 'Drowned', '1', '💣', 'Blown up', '0', '🤯', 'Self-destructed', '2'];

  /** Every run of text, table cells and card lines included, with anything stray between them. */
  const expected = () => {
    const cards = [...root.querySelectorAll('.award')].map((card) => [...card.querySelectorAll('span, b, .award-who, small')].map((e) => e.textContent));
    const [mvp, favourite, ...blunders] = cards;
    return { honours: [...mvp, ...favourite], blunders: blunders.flat() };
  };

  it('has nothing between its pieces', () => {
    const cards = expected();
    const rows = [...root.querySelectorAll('.stats-table td')].map((td) => td.textContent);
    expect(words()).toEqual([
      '← Back',
      'Match statistics',
      ...TEAM_HEADS,
      ...rows.slice(0, 16),
      'Honours',
      ...cards.honours,
      'Blunders',
      ...cards.blunders,
      ...DEATHS,
      'Tools reached for',
      ...['🪝', 'Rope', '×2', '🎒', 'Jetpack', '×1'],
      'Weapons used',
      ...['🚀', 'Bazooka', '×4', '💣', 'Grenade', '×1'],
      'Every buddy',
      ...BUDDY_HEADS,
      ...rows.slice(16),
    ]);
    expect(oddAttributes()).toEqual([]);
  });

  it('leaves no trace of a section nobody earned', () => {
    menu.showVictory(null, 1, { ...summary, teams: [], buddies: [], awards: [], blunders: [], tools: [], favourites: [] });
    click('stats');
    expect(words()).toEqual(['← Back', 'Match statistics', ...TEAM_HEADS, 'Honours', ...DEATHS, 'Every buddy', ...BUDDY_HEADS]);
  });

  it('falls back to the result when there is nothing to tally', () => {
    menu.showVictory(null, 1, null);
    menu.showTitle();
    menu.showStats();
    expect(menu.screen).toBe('victory');
  });
});
