// @vitest-environment happy-dom
// SPDX-FileCopyrightText: 2026 Marcel Petrick <mail@marcelpetrick.it>
// SPDX-License-Identifier: GPL-3.0-or-later

/** The HUD on both sides of each limit: when something shows, for how long, and where. */

import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Game } from '../../src/core/game';
import { placeMine } from '../../src/core/mines';
import { WEAPONS, type WeaponId } from '../../src/core/weapons';
import type { World } from '../../src/render/world';
import { query } from '../../src/ui/dom';
import { Hud } from '../../src/ui/hud';
import { setLanguage, t } from '../../src/ui/i18n';
import { flatGame, runUntil, team } from '../helpers';

/** Ten CSS pixels a unit, y downwards. */
const project = vi.fn((x: number, y: number) => ({ x: x * 10, y: 700 - y * 10 }));
const world = { project } as unknown as World;

let root: HTMLElement;
let hud: Hud;
const find = (selector: string) => query(root, selector);
const text = (selector: string) => find(selector).textContent;
const texts = (selector: string) => [...root.querySelectorAll(selector)].map((e) => e.textContent);
const has = (selector: string, name: string) => find(selector).classList.contains(name);

function play(overrides: Parameters<typeof flatGame>[2] = {}): Game {
  const game = flatGame([30, 60], [team('Red', 1), { ...team('Blue', 1), color: '#0000ff' }], { arsenal: 'infinite', ...overrides });
  hud.attach(game, world);
  return game;
}
function aiming(weapon: WeaponId = 'bazooka'): Game {
  const game = play();
  expect(runUntil(game, () => game.phase === 'aiming')).toBe(true);
  game.selectWeapon(weapon);
  hud.update(0);
  return game;
}

beforeEach(() => {
  setLanguage('en');
  project.mockClear();
  document.documentElement.style.removeProperty('--ui-scale');
  document.body.innerHTML = '<div id="ui"></div>';
  root = query(document, '#ui');
  hud = new Hud(root, vi.fn(), vi.fn());
});

describe('banners', () => {
  it('announce nothing when a match merely starts', () => {
    aiming();
    expect(text('.banner-title')).toBe('');
  });

  it('announce the retreat once, in yellow, for 1.8 seconds', () => {
    const game = aiming('mine');
    game.pressFire();
    hud.update(0);
    expect(find('.banner').style.getPropertyValue('--team')).toBe('#ffd166');
    expect(text('.banner-sub')).toBe('');
    expect(has('.timer', 'retreat')).toBe(true);
    hud.update(1);
    expect(has('.banner', 'show')).toBe(true);
    hud.update(0.8);
    expect(has('.banner', 'show')).toBe(false);
  });
});

describe('turn card and clock', () => {
  it('takes the team’s colour and survives a turn without a buddy', () => {
    const game = play();
    expect(find('.turn-card').style.getPropertyValue('--team')).toBe(game.teams[0].config.color);
    game.activeBuddy = null;
    expect(() => {
      hud.update(0);
    }).not.toThrow();
  });

  it('shows the full turn before it starts and nothing once the match is over', () => {
    const game = play();
    expect(game.phase).toBe('turnStart');
    expect(text('.timer-value')).toBe('45');
    game.phase = 'gameOver';
    hud.update(0);
    expect(text('.timer-value')).toBe('0');
    expect(has('.timer', 'retreat')).toBe(false);
  });

  it('turns urgent at exactly five seconds', () => {
    const game = aiming();
    game.turnTimeLeft = 5.01;
    hud.update(0);
    expect(has('.timer', 'urgent')).toBe(false);
    game.turnTimeLeft = 5;
    hud.update(0);
    expect(has('.timer', 'urgent')).toBe(true);
  });

  it('shows calm air and ordinary gravity as nothing at all', () => {
    const game = play();
    game.wind = 0;
    hud.update(0);
    expect(has('.wind-fill', 'left')).toBe(false);
    expect(text('.gravity-value')).toBe('');
  });
});

describe('weapons, teams and tags', () => {
  it('marks only what is empty, active or out', () => {
    play();
    expect(has('[data-weapon="bazooka"]', 'empty')).toBe(false);
    const bars = [...root.querySelectorAll('.team-bar')].map((b) => [b.classList.contains('active'), b.classList.contains('out')]);
    expect(bars).toEqual([
      [true, false],
      [false, false],
    ]);
  });

  it('highlights the tag of whoever is about to aim or aiming, and of nobody afterwards', () => {
    const game = play();
    const lit = () => {
      hud.update(0);
      return has('.tag', 'active');
    };
    expect(lit()).toBe(true);
    game.phase = 'aiming';
    expect(lit()).toBe(true);
    game.phase = 'settling';
    expect(lit()).toBe(false);
  });

  it('leaves the weapon slots and name tags alone while nothing changes', () => {
    aiming();
    const observer = new MutationObserver(() => undefined);
    for (const part of root.querySelectorAll('.weapons, .tag')) observer.observe(part, { childList: true, subtree: true, characterData: true });
    hud.update(0);
    expect(observer.takeRecords()).toEqual([]);
    observer.disconnect();
  });
});

describe('fuse countdowns', () => {
  it('count a sheep down from its own fuse', () => {
    const game = aiming('sheep');
    game.pressFire();
    game.turnTimeLeft = 40;
    game.sheep!.age = 3;
    hud.update(0);
    expect(texts('.fuse')).toEqual([String(WEAPONS.sheep.fuse - 3)]);
  });

  it('leave a waiting mine alone', () => {
    const game = play();
    game.mines.push({ ...placeMine(70, 1, 0, 40, 21, true), fuse: 5 }, { ...placeMine(71, 1, 0, 45, 21, true), state: 'triggered', fuse: 1.5 });
    hud.update(0);
    expect(texts('.fuse')).toEqual(['2']);
  });
});

describe('floating words', () => {
  const warn = () => {
    hud.handleEvents([{ type: 'mineTriggered', mine: 1, x: 20, y: 20 }]);
    return find('.floater');
  };

  it('start big, rise and settle to the text size', () => {
    document.documentElement.style.setProperty('--ui-scale', '2');
    play();
    const floater = warn();
    hud.update(0.1);
    const [, x, y, scale] = /translate\(([\d.]+)px, ([\d.]+)px\) scale\(([\d.]+)\)/.exec(floater.style.transform)!.map(Number);
    const [from] = project.mock.calls.filter(([px]) => px === 20);
    expect(x).toBeCloseTo(200, 5);
    // 1.4 units a second upwards.
    expect(from[1]).toBeGreaterThan(20);
    expect(y).toBeCloseTo(700 - from[1] * 10, 5);
    hud.update(0.4);
    expect(scale).toBeCloseTo(2.4, 5);
    expect(floater.style.transform).toContain('scale(2)');
  });

  it('rise 1.4 units a second', () => {
    play();
    const floater = warn();
    hud.update(0);
    const at = () => Number(/, ([\d.]+)px\)/.exec(floater.style.transform)![1]);
    const before = at();
    hud.update(0.5);
    expect(before - at()).toBeCloseTo(7, 5);
  });

  it('last a second and a half and are then forgotten', () => {
    play();
    warn();
    hud.update(1.5);
    expect(texts('.floater')).toEqual(['⚠']);
    hud.update(0.25);
    expect(texts('.floater')).toEqual([]);
    project.mockClear();
    hud.update(0);
    // Only the two name tags still ask where they are.
    expect(project).toHaveBeenCalledTimes(2);
  });
});

describe('clicking a label', () => {
  it('counts its edges as part of it', () => {
    const game = play();
    const [red, blue] = [...root.querySelectorAll<HTMLElement>('.tag')];
    red.getBoundingClientRect = () => new DOMRect(10, 20, 30, 40);
    blue.getBoundingClientRect = () => new DOMRect(100, 20, 30, 0);
    for (const [x, y] of [
      [10, 30],
      [40, 30],
      [20, 20],
      [20, 60],
    ])
      expect(hud.buddyAt(x, y), `${String(x)},${String(y)}`).toBe(game.buddies[0].id);
    // A label without height cannot be hit, even exactly on its line.
    expect(hud.buddyAt(110, 20)).toBeNull();
  });
});

describe('the hint outside aiming', () => {
  it('names the keys, with the letters of the weapons past the digits', () => {
    aiming();
    expect(text('.hint')).toBe(
      `${t('hud.useCharge')} · ↑↓ ${t('hud.keysAim')} · Enter ${t('hud.keysJump')} · 1–0, ⇧1–⇧0, T, K, V, F, J, H ${t('hud.keysWeapons')} · ${t('hud.esc')}`,
    );
  });

  it.each<[WeaponId, Parameters<typeof t>[0]]>([
    ['airstrike', 'hud.useStrike'],
    ['homing', 'hud.useCharge'],
    ['platform', 'hud.useStrike'],
    ['teleport', 'hud.useStrike'],
  ])('does not offer map clicks for the %s before the turn has started', (weapon, key) => {
    const game = aiming(weapon);
    game.phase = 'turnStart';
    hud.update(0);
    expect(text('.hint').startsWith(t(key))).toBe(true);
  });

  it('forgets the jetpack once the flight is over', () => {
    const game = aiming('jetpack');
    game.pressFire();
    game.phase = 'retreat';
    hud.update(0);
    expect(text('.hint')).toBe(t('hud.retreatNow'));
  });

  it('asks for a new target when the locked one has no health left', () => {
    const game = aiming('homing');
    expect(game.targetBuddy(game.buddies[1].id)).toBe(true);
    game.buddies[1].hp = 0;
    hud.update(0);
    expect(text('.hint')).toBe(t('hud.homingTarget', { seconds: 1 }));
  });
});

describe('what each event puts on screen', () => {
  /** Buddy Blue1 stands at (60, y). */
  function stage() {
    const game = play();
    const buddy = game.buddies[1];
    const shown = (event: Parameters<Hud['handleEvents']>[0][number]) => {
      hud.handleEvents([event]);
      project.mockClear();
      hud.update(0);
      const all = [...root.querySelectorAll<HTMLElement>('.floater')];
      const at = project.mock.calls.at(-1)!;
      const last = all.at(-1)!;
      return [last.textContent, last.style.getPropertyValue('--team'), at[0], at[1]];
    };
    return { buddy, x: buddy.body.x, y: buddy.body.y, shown };
  }

  it('floats each warning in its colour, at its own height', () => {
    const { buddy, x, y, shown } = stage();
    const id = buddy.id;
    expect(shown({ type: 'panic', buddy: id, seconds: 3 })).toEqual([t('float.ohNo'), '#ffd166', x, y + 2.1]);
    expect(shown({ type: 'panic', buddy: id, seconds: 2 })).toEqual(['2', '#ff5a3c', x, y + 2.4]);
    expect(shown({ type: 'damage', buddy: id, amount: 9 })).toEqual(['−9', '#0000ff', x, y + 1.6]);
    expect(shown({ type: 'waterRise', level: 4, x: 20 })).toEqual([t('float.rising'), '#7fd8ff', 20, 6.4]);
    expect(shown({ type: 'mineTriggered', mine: 1, x: 20, y: 30 })).toEqual(['⚠', '#ff5a5a', 20, 31]);
  });

  it.each([
    ['health', 'holy', '+25 HP', '#5ee27a'],
    ['weapon', 'holy', '+25 ✨ Holy Garlic Grenade', '#ffd166'],
    ['weapon', null, '+25 HP', '#ffd166'],
    ['mine', null, t('float.liveMine'), '#ff5a5a'],
  ] as const)('prints a %s crate holding %s', (kind, weapon, words, colour) => {
    const { buddy, x, y, shown } = stage();
    const crate = { type: 'cratePickup', crate: 1, kind, weapon, amount: 25, x: 5, y: 8, mystery: false } as const;
    expect(shown({ ...crate, buddy: buddy.id })).toEqual([words, colour, x, y + 1.6]);
    // Nobody to credit: over the crate instead.
    expect(shown({ ...crate, buddy: 999 })).toEqual([words, colour, 5, 9.2]);
  });

  it.each([
    ['suddenDeath', '#ff5a3c'],
    ['drown', '#4fc3f7'],
    ['death', '#0000ff'],
  ] as const)('announces %s in its colour', (type, colour) => {
    const { buddy } = stage();
    hud.handleEvents([type === 'suddenDeath' ? { type, turn: 3 } : { type, buddy: buddy.id }]);
    expect(find('.banner').style.getPropertyValue('--team')).toBe(colour);
  });
});
