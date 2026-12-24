// @vitest-environment happy-dom
// SPDX-FileCopyrightText: 2026 Marcel Petrick <mail@marcelpetrick.it>
// SPDX-License-Identifier: GPL-3.0-or-later

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import pkg from '../../package.json';
import type { MatchConfig } from '../../src/core/game';
import { EMPTY_PAINT, PAINT_HEIGHT, PAINT_WIDTH, paintedPlayable } from '../../src/core/paintedTerrain';
import type { BuddyRecord, MatchSummary, TeamRecord } from '../../src/core/stats';
import { WEAPON_ORDER } from '../../src/core/weapons';
import { THEME_IDS } from '../../src/render/themes';
import { query, queryAs } from '../../src/ui/dom';
import { language, setLanguage, t } from '../../src/ui/i18n';
import * as preview from '../../src/ui/mapPreview';
import { Menu } from '../../src/ui/menu';
import { CRATE_OPTIONS, TEAM_COLORS } from '../../src/ui/presets';
import { loadSettings } from '../../src/ui/settings';
import { contextOf, installCanvas2d } from '../support/canvas2d';
import { seedRandom } from '../support/random';

vi.mock('../../src/ui/mapPreview', () => ({ drawMapPreview: vi.fn() }));
const drawn = vi.mocked(preview.drawMapPreview);

let root: HTMLElement;
let menu: Menu;
let muted = false;
const actions = {
  start: vi.fn<(config: MatchConfig) => void>(),
  resume: vi.fn(),
  restart: vi.fn(),
  rematch: vi.fn(),
  quit: vi.fn(),
  toggleMute: vi.fn(() => (muted = !muted)),
  isMuted: () => muted,
  click: vi.fn(),
};

const find = (selector: string) => query(root, selector);
const count = (selector: string) => root.querySelectorAll(selector).length;
const click = (action: string, value?: string | number, team?: number) => {
  find(
    `[data-action="${action}"]${value === undefined ? '' : `[data-value="${String(value)}"]`}${team === undefined ? '' : `[data-team="${String(team)}"]`}`,
  ).click();
};
const on = (action: string, team?: number) =>
  find(`.on[data-action="${action}"]${team === undefined ? '' : `[data-team="${String(team)}"]`}`).getAttribute('data-value');
const type = (selector: string, value: string) => {
  const input = queryAs(root, selector, HTMLInputElement);
  input.value = value;
  input.dispatchEvent(new Event('input', { bubbles: true }));
};
/** The match the Start button hands over. */
const started = (): MatchConfig => {
  actions.start.mockClear();
  click('start');
  expect(actions.start).toHaveBeenCalledTimes(1);
  return actions.start.mock.calls[0][0];
};
const stored = () => loadSettings();

/** The lower half of the canvas filled: one broad island with room for everybody. */
const ISLAND = Array.from(EMPTY_PAINT, (_, k) => (Math.floor(k / PAINT_WIDTH) >= PAINT_HEIGHT / 2 ? '1' : '0')).join('');

beforeEach(() => {
  localStorage.clear();
  seedRandom();
  installCanvas2d();
  muted = false;
  setLanguage('en');
  document.body.innerHTML = '<div id="ui"></div>';
  root = query(document, '#ui');
  menu = new Menu(root, '9.8.7', actions);
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.clearAllMocks();
});

describe('moving between screens', () => {
  it('leads from the title to every screen and back', () => {
    menu.showTitle();
    expect(find('footer.version').textContent).toContain('v9.8.7');
    click('setup');
    expect(menu.screen).toBe('setup');
    click('title');
    click('help');
    expect(menu.screen).toBe('help');
    click('help-back');
    expect(menu.screen).toBe('title');
    click('about');
    expect(menu.screen).toBe('about');
    click('title');
    expect(menu.screen).toBe('title');
    menu.hide();
    expect(menu.screen).toBeNull();
    expect(find('.menu').innerHTML).toBe('');
  });

  it('goes one step back on Escape from wherever it is', () => {
    const back = (show: () => void) => {
      show();
      menu.back();
      return menu.screen;
    };
    expect(back(() => { menu.showSetup(); })).toBe('title'); // prettier-ignore
    expect(back(() => { menu.showAbout(); })).toBe('title'); // prettier-ignore
    expect(back(() => { menu.showHelp('title'); })).toBe('title'); // prettier-ignore
    expect(back(() => { menu.showHelp('pause'); })).toBe('pause'); // prettier-ignore
    // The pause screen is closed by the app, not by the menu.
    menu.back();
    expect(menu.screen).toBe('pause');
    menu.showSetup();
    click('paint-open');
    menu.back();
    expect(menu.screen).toBe('setup');
  });

  it('clicks audibly on buttons only', () => {
    menu.showTitle();
    find('.tagline').click();
    expect(actions.click).not.toHaveBeenCalled();
    click('help');
    expect(actions.click).toHaveBeenCalledTimes(1);
  });

  it('says on the title whether the sound is on', () => {
    menu.showTitle();
    expect(find('footer.version').textContent).toContain(`${t('title.sound')} ${t('title.on')}`);
    muted = true;
    menu.showTitle();
    expect(find('footer.version').textContent).toContain(`${t('title.sound')} ${t('title.off')}`);
  });

  it('starts a quick match without a setup screen', () => {
    menu.showTitle();
    click('quick');
    expect(actions.start.mock.calls[0][0].teams).toHaveLength(2);
  });
});

describe('help and about', () => {
  it('explains every selectable weapon', () => {
    menu.showHelp('title');
    expect(count('.weapon-row')).toBe(WEAPON_ORDER.length);
    const text = find('.weapon-list').textContent;
    expect(text).toContain(t('help.unlimited'));
    expect(text).toContain(t('help.perTeam', { n: 2 }));
  });

  it('lists the exact versions the game is built with', () => {
    menu.showAbout();
    const table = find('.licenses').textContent;
    expect(table).toContain(pkg.dependencies['@babylonjs/core']);
    expect(table).toContain(pkg.devDependencies.vite);
    expect(find('.about .lead').textContent).toContain('9.8.7');
  });
});

describe('the setup screen', () => {
  beforeEach(() => {
    menu.showSetup();
  });

  it.each<[string, string, keyof MatchConfig, unknown]>([
    ['turn', '90', 'turnTime', 90],
    ['wind', '1', 'windMax', 1],
    ['crates', '0.7', 'crates', 0.7],
    ['sudden-death', '20', 'suddenDeath', 20],
    ['walled', '1', 'walled', true],
    ['gravity', '0.5', 'gravity', 0.5],
    ['arsenal', 'infinite', 'arsenal', 'infinite'],
    ['theme', 'candy', 'theme', 'candy'],
  ])('sets %s to %s, shows it and remembers it', (action, value, field, expected) => {
    click(action, value);
    expect(on(action)).toBe(value);
    expect(started()[field]).toEqual(expected);
    expect(stored().match[field]).toEqual(expected);
  });

  it('offers every scenery', () => {
    expect(count('.theme-card')).toBe(THEME_IDS.length);
  });

  it('turns crates on when weapons can only be found in them, and leaves a chosen rate alone', () => {
    click('crates', 0);
    click('arsenal', 'crates');
    expect(started().crates).toBe(CRATE_OPTIONS[1].value);
    click('crates', 2);
    click('arsenal', 'crates');
    expect(started().crates).toBe(2);
  });

  it('applies language, text size and graphics straight away', () => {
    click('language', 'de');
    expect(language()).toBe('de');
    expect(find('.setup-screen h2').textContent).toBe(t('setup.heading'));
    click('text-size', 'huge');
    expect(document.documentElement.dataset.textSize).toBe('huge');
    click('quality', 'low');
    expect(menu.renderQuality).toBe('low');
    expect(stored()).toMatchObject({ language: 'de', textSize: 'huge', quality: 'low' });
  });

  it('edits teams: colour, player, size, and names that never end up empty', () => {
    click('color', TEAM_COLORS[4], 0);
    click('controller', 'hard', 0);
    click('buddies', 1, 0);
    click('buddies', 1, 0);
    type('[data-field="team-name"][data-team="0"]', 'The Cloves & Co');
    type('[data-field="buddy-name"][data-team="0"][data-buddy="1"]', 'Rosie');
    type('[data-field="buddy-name"][data-team="0"][data-buddy="2"]', '');
    type('[data-field="team-name"][data-team="1"]', '');
    const [first, second] = started().teams;
    expect(first).toMatchObject({ color: TEAM_COLORS[4], controller: 'ai', aiLevel: 'hard', name: 'The Cloves & Co' });
    expect(first.buddyNames).toHaveLength(4);
    expect(first.buddyNames.slice(1, 3)).toEqual(['Rosie', 'The Cl 3']);
    expect(second.name).toBe('Team');
    menu.showSetup();
    expect(queryAs(root, '[data-field="team-name"]', HTMLInputElement).value).toBe('The Cloves & Co');
    expect(on('controller', 0)).toBe('hard');
    for (let k = 0; k < 5; k++) click('buddies', -1, 0);
    expect(started().teams[0].buddyNames).toHaveLength(1);
    click('controller', 'human', 0);
    expect(on('controller', 0)).toBe('human');
  });

  it('adds up to four teams in colours of their own and removes them again', () => {
    expect(count('[data-action="remove-team"]')).toBe(0);
    click('color', TEAM_COLORS[2], 0);
    click('add-team');
    click('add-team');
    expect(count('[data-action="add-team"]')).toBe(0);
    const teams = started().teams;
    expect(new Set(teams.map((x) => x.color)).size).toBe(4);
    expect(new Set(teams.flatMap((x) => x.buddyNames)).size).toBe(12);
    click('remove-team', undefined, 1);
    expect(started().teams.map((x) => x.name)).toEqual([teams[0], teams[2], teams[3]].map((x) => x.name));
  });

  it('refuses to start while everybody is on one side', () => {
    click('tag-teams', 1);
    type('[data-field="faction-name"][data-faction="0"]', '  Garlic Pact ');
    expect(find('[data-action="faction"][data-value="0"]').textContent).toBe('Garlic Pact');
    click('faction', 0, 1);
    const start = queryAs(root, '[data-action="start"]', HTMLButtonElement);
    expect(start.disabled).toBe(true);
    // Even a click that gets through a disabled button must not start a one-sided match.
    start.disabled = false;
    start.click();
    expect(actions.start).not.toHaveBeenCalled();
    click('faction', 2, 1);
    const match = started();
    expect(match).toMatchObject({ tagTeams: true, factions: ['Garlic Pact', '', '', ''] });
    expect(match.teams[1].faction).toBe(2);
    click('tag-teams', 0);
    expect(count('.faction-names')).toBe(0);
  });

  it('redraws the map for a typed seed only after a pause in the typing', () => {
    vi.useFakeTimers();
    drawn.mockClear();
    type('[data-field="seed"]', 'isl');
    vi.advanceTimersByTime(200);
    type('[data-field="seed"]', ' island ');
    vi.advanceTimersByTime(200);
    expect(drawn).not.toHaveBeenCalled();
    vi.advanceTimersByTime(60);
    expect(drawn).toHaveBeenCalledTimes(1);
    expect(drawn.mock.calls[0][1]).toBe('island');
    expect(started().seed).toBe('island');
    // Leaving the screen before the pause ends must not draw on a canvas that is gone.
    type('[data-field="seed"]', '');
    menu.showTitle();
    vi.advanceTimersByTime(300);
    expect(drawn).toHaveBeenCalledTimes(1);
  });

  it('rolls a new seed with the dice, and for an empty field', () => {
    const before = started().seed;
    click('dice');
    const rolled = started().seed;
    expect(rolled).not.toBe(before);
    type('[data-field="seed"]', '   ');
    expect(started().seed).toMatch(/^[a-z0-9]+$/);
  });

  it('resets everything to the defaults', () => {
    click('turn', 90);
    click('language', 'de');
    click('quality', 'low');
    click('reset');
    expect(on('turn')).toBe('45');
    expect(language()).toBe('en');
    expect(menu.renderQuality).toBe('high');
    expect(localStorage.getItem('allium.settings')).toBeNull();
  });

  it('starts from the match just played without storing it', () => {
    const match = started();
    menu.setDraft({ ...match, turnTime: 30, seed: 'played' });
    menu.showSetup();
    expect(on('turn')).toBe('30');
    expect(stored().match.turnTime).toBe(45);
  });

  it('shows the standard rules for a match that leaves the optional ones out', () => {
    const { seed, teams, turnTime, retreatTime, windMax, theme } = started();
    menu.setDraft({ seed, teams, turnTime, retreatTime, windMax, theme });
    menu.showSetup();
    expect(['crates', 'arsenal', 'gravity', 'walled', 'sudden-death'].map((action) => on(action))).toEqual(['0', 'all', '1', '0', '0']);
  });

  it('ignores a player type it does not know', () => {
    const button = find('[data-action="controller"][data-value="hard"][data-team="0"]');
    button.dataset.value = 'robot';
    button.click();
    expect(started().teams[0].controller).toBe('human');
  });
});

describe('the landscape painter', () => {
  const pointer = (name: string, x: number, y: number) => {
    paper().dispatchEvent(new PointerEvent(name, { clientX: x, clientY: y, pointerId: 1 }));
  };
  function paper(): HTMLCanvasElement {
    return queryAs(root, 'canvas[data-paint]', HTMLCanvasElement);
  }
  /** Give the canvas the size it has on screen, and pointer capture, neither of which a DOM without layout has. */
  function layOut(): void {
    const el = paper();
    let captured = false;
    el.getBoundingClientRect = () => new DOMRect(100, 50, 640, 320);
    el.setPointerCapture = () => (captured = true);
    el.hasPointerCapture = () => captured;
  }
  const LAND = '#7bbf70';
  const land = () => contextOf(paper()).rects.filter((r) => r.fill === LAND);

  beforeEach(() => {
    menu.showSetup();
    click('paint-open');
    layOut();
  });

  it('refuses an empty canvas and says so', () => {
    expect(land()).toEqual([]);
    click('paint-apply');
    expect(menu.screen).toBe('paint');
    expect(find('[role="alert"]').textContent).toBe(t('paint.invalid'));
    click('paint-clear');
    expect(count('[role="alert"]')).toBe(0);
    click('paint-cancel');
    expect(menu.screen).toBe('setup');
    expect(count('[data-action="paint-remove"]')).toBe(0);
  });

  it('paints a joined stroke only while the pointer is held, and erases it', () => {
    pointer('pointermove', 300, 200);
    expect(land()).toEqual([]);
    pointer('pointerdown', 200, 200);
    const dab = land().length;
    expect(dab).toBeGreaterThan(8);
    pointer('pointermove', 400, 200);
    const cells = new Set(land().map((r) => `${String(r.x)},${String(r.y)}`));
    // A fast move leaves no gap between the two points it reports.
    for (let x = 100; x < 300; x += 10) expect(cells.has(`${String(x)},150`), `cell at ${String(x)}`).toBe(true);
    pointer('pointerup', 400, 200);

    click('paint-erase');
    layOut();
    expect(find('[data-action="paint-erase"]').getAttribute('aria-pressed')).toBe('true');
    contextOf(paper()).rects.length = 0;
    pointer('pointerdown', 200, 200);
    pointer('pointercancel', 200, 200);
    contextOf(paper()).rects.length = 0;
    pointer('pointerdown', 400, 200);
    expect(land().some((r) => r.x === 100 && r.y === 150)).toBe(false);
    expect(land().some((r) => r.x === 200 && r.y === 150)).toBe(true);
    click('paint-brush');
    expect(find('[data-action="paint-brush"]').getAttribute('aria-pressed')).toBe('true');
  });

  it('starts a new stroke after the pointer was lifted instead of joining the two', () => {
    pointer('pointerdown', 200, 100);
    pointer('pointerup', 200, 100);
    pointer('pointerdown', 600, 100);
    expect(land().some((r) => r.x === 300)).toBe(false);
  });

  it('keeps strokes that leave the canvas on its edge', () => {
    pointer('pointerdown', -500, -500);
    pointer('pointermove', 5000, 5000);
    expect(land().every((r) => r.x >= 0 && r.x < 640 && r.y >= 0 && r.y < 320)).toBe(true);
    expect(land().some((r) => r.x === 630 && r.y === 310)).toBe(true);
  });

  it('plays a painted island, reopens it for changes and lets go of it', () => {
    for (let y = 220; y <= 370; y += 30) {
      pointer('pointerdown', 100, y);
      pointer('pointermove', 740, y);
      pointer('pointerup', 740, y);
    }
    click('paint-apply');
    expect(menu.screen).toBe('setup');
    const mask = started().painted!;
    expect(paintedPlayable(mask, 6)).toBe(true);
    expect(stored().match.painted).toBe(mask);
    click('paint-open');
    expect(land()).toHaveLength(mask.replaceAll('0', '').length);
    click('paint-cancel');
    click('paint-remove');
    expect(started().painted).toBeUndefined();
  });

  it('will not start on an island that has become too small for the teams', () => {
    menu.setDraft({ ...startedFrom(), painted: ISLAND });
    menu.showSetup();
    expect(started().painted).toBe(ISLAND);
    menu.setDraft({ ...startedFrom(), painted: EMPTY_PAINT });
    menu.showSetup();
    actions.start.mockClear();
    click('start');
    expect(actions.start).not.toHaveBeenCalled();
    expect(find('.preview-field [role="alert"]').textContent).toBe(t('paint.invalid'));
  });

  function startedFrom(): MatchConfig {
    click(menu.screen === 'paint' ? 'paint-cancel' : 'dice');
    return started();
  }
});

describe('the pause screen', () => {
  it('passes its buttons on to the app', () => {
    menu.showPause();
    click('resume');
    click('restart');
    click('quit');
    for (const action of [actions.resume, actions.restart, actions.quit]) expect(action).toHaveBeenCalledTimes(1);
    click('mute');
    expect(find('[data-action="mute"]').textContent).toBe(`${t('pause.sound')}: ${t('title.off')}`);
    click('mute');
    expect(find('[data-action="mute"]').textContent).toBe(`${t('pause.sound')}: ${t('title.on')}`);
    click('help-pause');
    expect(menu.screen).toBe('help');
    click('help-back');
    expect(menu.screen).toBe('pause');
  });

  it('changes the text size without storing the running match as the saved setup', () => {
    menu.setDraft({ ...stored().match, turnTime: 30 });
    menu.showPause();
    click('text-size', 'large');
    expect(menu.screen).toBe('pause');
    expect(on('text-size')).toBe('large');
    expect(stored()).toMatchObject({ textSize: 'large', match: { turnTime: 45 } });
  });
});

describe('the end of a match', () => {
  const teamRecord = (over: Partial<TeamRecord>): TeamRecord => ({
    index: 0,
    name: 'Reds',
    colour: '#ff0000',
    dealt: 120,
    taken: 30,
    friendly: 0,
    shots: 4,
    hits: 3,
    lost: 0,
    survivors: 2,
    ...over,
  });
  const buddyRecord = (over: Partial<BuddyRecord>): BuddyRecord => ({
    id: 1,
    name: 'Ruby',
    team: 0,
    dealt: 80,
    friendly: 5,
    taken: 10,
    shots: 3,
    hits: 2,
    best: { amount: 50, weapon: 'bazooka' },
    crates: 1,
    kills: 1,
    alive: true,
    drowned: false,
    selfDestructed: false,
    ...over,
  });
  const summary = (over: Partial<MatchSummary> = {}): MatchSummary => ({
    teams: [teamRecord({}), teamRecord({ index: 1, name: 'Blues', shots: 0, hits: 0, friendly: 7, lost: 2, survivors: 0 })],
    buddies: [buddyRecord({}), buddyRecord({ id: 2, name: 'Blu', alive: false, dealt: 0, crates: 0 })],
    awards: [
      { id: 'mvp', icon: '🏅', who: 'Ruby', values: { damage: 80 }, tone: 'good' },
      { id: 'favourite', icon: '🚀', who: 'bazooka', values: { weapon: 'bazooka', uses: 4 }, tone: 'neutral' },
    ],
    blunders: [{ id: 'owngoal', icon: '🤦', who: 'Blu', values: { damage: 7 }, tone: 'bad' }],
    turns: 12,
    seconds: 200,
    groundLost: 0.1,
    favourites: [{ weapon: 'bazooka', uses: 4 }],
    tools: [{ weapon: 'rope', uses: 2 }],
    deaths: { drowned: 1, blasted: 0, selfDestructed: 1 },
    ...over,
  });

  it('names the winner and the allies who shared the victory', () => {
    menu.showVictory({ name: 'Garlic <Pact>', color: '#ff0000', members: ['Reds', 'Greens'] }, 12, summary());
    expect(find('.victory h2').textContent).toBe(t('victory.wins', { name: 'Garlic <Pact>' }));
    expect(find('.faction-members').textContent).toBe('Reds · Greens');
    expect(find('.victory .lead').textContent).toBe(t('victory.after', { turns: 12 }));
    click('rematch');
    expect(actions.rematch).toHaveBeenCalledTimes(1);
  });

  it('calls a draw a draw, and offers no scoreboard when there is none', () => {
    menu.showVictory(null, 3, null);
    expect(find('.victory h2').textContent).toBe(t('victory.draw'));
    expect(count('.faction-members')).toBe(0);
    expect(count('[data-action="stats"]')).toBe(0);
    menu.showStats();
    expect(menu.screen).toBe('victory');
  });

  it('shows the scoreboard and returns to the same result', () => {
    menu.showVictory({ name: 'Reds', color: '#ff0000' }, 12, summary());
    click('stats');
    expect(menu.screen).toBe('stats');
    const cells = [...root.querySelectorAll('.stats-table')][0].querySelectorAll('tr');
    expect([...cells[1].children].map((c) => c.textContent)).toEqual(['Reds', '120', '30', '0', '4', '75%', '0', '2']);
    // No shots is no accuracy, rather than a division by zero.
    expect([...cells[2].children].map((c) => c.textContent)).toEqual(['Blues', '120', '30', '7', '0', '—', '2', '0']);
    expect(cells[2].children[3].className).toBe('bad');
    expect([...root.querySelectorAll('.award-who')].map((e) => e.textContent)).toEqual(['Ruby', 'Bazooka', 'Blu']);
    expect(find('tr.out').textContent).toContain('Blu');
    expect(count('.tally')).toBe(3);
    expect(root.textContent).toContain(t('stats.blunders'));
    click('victory');
    expect(find('.victory h2').textContent).toBe(t('victory.wins', { name: 'Reds' }));
  });

  it('leaves out the sections nobody earned', () => {
    menu.showVictory(null, 1, summary({ blunders: [], tools: [], favourites: [] }));
    click('stats');
    expect(root.textContent).not.toContain(t('stats.blunders'));
    expect(count('.tally')).toBe(1);
  });
});
