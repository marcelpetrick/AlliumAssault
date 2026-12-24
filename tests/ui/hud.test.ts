// @vitest-environment happy-dom
// SPDX-FileCopyrightText: 2026 Marcel Petrick <mail@marcelpetrick.it>
// SPDX-License-Identifier: GPL-3.0-or-later

import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Game, GameEvent } from '../../src/core/game';
import { placeMine } from '../../src/core/mines';
import { WEAPON_ORDER, type WeaponId } from '../../src/core/weapons';
import type { World } from '../../src/render/world';
import { query, queryAs } from '../../src/ui/dom';
import { Hud } from '../../src/ui/hud';
import { setLanguage, t } from '../../src/ui/i18n';
import { flatGame, runUntil, team } from '../helpers';

/** Ten CSS pixels a unit, y downwards; points left of the world count as behind the camera. */
const world = { project: (x: number, y: number) => (x < 0 ? null : { x: x * 10, y: 700 - y * 10 }) } as unknown as World;

let root: HTMLElement;
let hud: Hud;
const onWeapon = vi.fn();
const onMenu = vi.fn();
const text = (selector: string) => query(root, selector).textContent;
const all = (selector: string) => [...root.querySelectorAll<HTMLElement>(selector)];
const texts = (selector: string) => all(selector).map((el) => el.textContent);

type Setup = Parameters<typeof flatGame>[2];
function play(overrides: Setup = {}, controller: 'human' | 'ai' = 'human'): Game {
  const game = flatGame([30, 60], [team('Red', 1, controller), { ...team('Blue', 1), color: '#0000ff' }], { arsenal: 'infinite', ...overrides });
  hud.attach(game, world);
  return game;
}
function aiming(weapon: WeaponId = 'bazooka', overrides: Setup = {}): Game {
  const game = play(overrides);
  expect(runUntil(game, () => game.phase === 'aiming')).toBe(true);
  game.selectWeapon(weapon);
  hud.update(0);
  return game;
}
function launch(game: Game): void {
  game.pressFire();
  game.releaseFire();
  expect(game.projectiles).toHaveLength(1);
}

beforeEach(() => {
  setLanguage('en');
  document.documentElement.style.removeProperty('--ui-scale');
  document.body.innerHTML = '<div id="ui"></div>';
  root = query(document, '#ui');
  onWeapon.mockReset();
  onMenu.mockReset();
  hud = new Hud(root, onWeapon, onMenu);
});

describe('the HUD chrome', () => {
  it('reports the weapon slot and the menu button that was clicked, and nothing in between', () => {
    query(root, '[data-weapon="grenade"] .slot-icon').click();
    expect(onWeapon).toHaveBeenCalledExactlyOnceWith('grenade');
    query(root, '[data-menu="help"]').click();
    query(root, '[data-menu="pause"]').click();
    expect(onMenu.mock.calls).toEqual([['help'], ['pause']]);
    query(root, '.weapons').click();
    query(root, '.hud-menu').click();
    expect(onWeapon).toHaveBeenCalledTimes(1);
    expect(onMenu).toHaveBeenCalledTimes(2);
  });

  it('can be hidden behind the title screen', () => {
    hud.setVisible(false);
    expect(query(root, '.hud').classList.contains('hidden')).toBe(true);
    hud.setVisible(true);
    expect(query(root, '.hud').classList.contains('hidden')).toBe(false);
  });

  it('ignores frames and events before a match is attached', () => {
    hud.update(1);
    hud.handleEvents([{ type: 'suddenDeath', turn: 3 }]);
    expect(text('.banner-title')).toBe('');
  });

  it('is rebuilt in the language the next match starts in', () => {
    setLanguage('de');
    play();
    expect(text('.gravity .wind-label')).toBe('Schwerkraft');
    query(root, '[data-menu="pause"]').click();
    expect(onMenu).toHaveBeenCalledWith('pause');
  });

  it('writes names as text, never as markup', () => {
    const game = flatGame([30, 60], [{ ...team('<b>&"', 1), buddyNames: ['<i>x</i>'] }, team('B', 1)]);
    hud.attach(game, world);
    expect(text('.team-bar-name')).toBe('<b>&"');
    expect(text('.tag-name')).toBe('<i>x</i>');
    expect(root.querySelector('.tag-name i')).toBeNull();
  });
});

describe('the status cards', () => {
  it('show whose turn it is, with the faction in a tag-team match', () => {
    play();
    expect(text('.turn-team')).toBe('Red');
    expect(text('.turn-buddy')).toBe('Red1 · 100 HP');
    play({ tagTeams: true, factions: ['The Bulbs'] });
    expect(text('.turn-team')).toBe('Red · The Bulbs');
    play({ tagTeams: true });
    expect(text('.turn-team')).toBe(`Red · ${t('setup.factionNumber', { n: 1 })}`);
  });

  it('count the turn down, turn urgent at the end and dash while things settle', () => {
    const game = aiming();
    game.turnTimeLeft = 12.3;
    hud.update(0);
    expect(text('.timer-value')).toBe('13');
    expect(query(root, '.timer').classList.contains('urgent')).toBe(false);
    game.turnTimeLeft = 4.2;
    hud.update(0);
    expect(query(root, '.timer').classList.contains('urgent')).toBe(true);
    const ring = 2 * Math.PI * 26;
    expect(Number(queryAs(root, '.progress', SVGCircleElement).style.strokeDashoffset)).toBeCloseTo(ring * (1 - 4.2 / 45), 3);
    for (const phase of ['settling', 'deaths'] as const) {
      game.phase = phase;
      hud.update(0);
      expect(text('.timer-value')).toBe('…');
    }
  });

  it('switch to the retreat clock and announce it for a moment', () => {
    const game = aiming('mine');
    game.pressFire();
    expect(game.phase).toBe('retreat');
    hud.update(0);
    expect(text('.banner-title')).toBe('Retreat!');
    expect(text('.timer-value')).toBe('5');
    expect(text('.timer-caption')).toBe('retreat');
    expect(text('.hint')).toBe(t('hud.retreatNow'));
    expect(query(root, '.banner').classList.contains('show')).toBe(true);
    hud.update(2);
    expect(query(root, '.banner').classList.contains('show')).toBe(false);
  });

  it('draw the wind from the middle towards the side it blows to', () => {
    const game = play();
    const bar = () => {
      hud.update(0);
      const fill = query(root, '.wind-fill');
      return [fill.style.left, fill.style.width, fill.classList.contains('left')];
    };
    game.wind = 0.5;
    expect(bar()).toEqual(['50%', '25%', false]);
    game.wind = -0.4;
    expect(bar()).toEqual(['30%', '20%', true]);
  });

  it('mention gravity only when it is not the usual one', () => {
    play();
    expect(query(root, '.gravity').hidden).toBe(true);
    play({ gravity: 0.5 });
    expect(query(root, '.gravity').hidden).toBe(false);
    expect(text('.gravity-value')).toBe('🌙 50%');
    play({ gravity: 2.5 });
    expect(text('.gravity-value')).toBe('⬇ 250%');
  });

  it('show ammo and the selected weapon', () => {
    const game = play({ arsenal: 'crates' });
    const slot = (id: WeaponId) => query(root, `[data-weapon="${id}"]`);
    expect(query(slot('bazooka'), '.slot-ammo').textContent).toBe('∞');
    expect(slot('bazooka').classList.contains('on')).toBe(true);
    expect(text('.weapon-name')).toBe('🚀 Bazooka');
    expect(slot('sheep').classList.contains('empty')).toBe(true);
    game.selectWeapon('cluster');
    hud.update(0);
    expect(query(slot('cluster'), '.slot-ammo').textContent).toBe('×3');
    expect(text('.weapon-name')).toBe('🧨 Cluster Bomb ×3');
    expect(slot('bazooka').classList.contains('on')).toBe(false);
  });

  it('measure team health over the living buddies', () => {
    const game = play();
    game.buddies[0].hp = 40;
    game.buddies[1].alive = false;
    hud.update(0);
    const [red, blue] = all('.team-bar');
    expect(query(red, '.team-bar-fill').style.width).toBe('40%');
    expect(red.classList.contains('active')).toBe(true);
    expect(blue.classList.contains('out')).toBe(true);
  });
});

describe('the hint line', () => {
  it.each<[WeaponId, Parameters<typeof t>[0]]>([
    ['bazooka', 'hud.useCharge'],
    ['sheep', 'hud.useSheep'],
    ['torch', 'hud.useTorch'],
    ['drill', 'hud.useDrill'],
    ['flamer', 'hud.useFlamer'],
    ['rope', 'hud.useRope'],
    ['mine', 'hud.useMine'],
    ['punch', 'hud.useStrike'],
    ['jetpack', 'hud.useJetpack'],
    ['platform', 'hud.platform'],
    ['teleport', 'hud.teleport'],
  ])('explains how to use the %s', (weapon, key) => {
    aiming(weapon);
    expect(text('.hint')).toContain(t(key));
  });

  it.each<[WeaponId, Parameters<typeof t>[0]]>([
    ['torch', 'hud.torching'],
    ['drill', 'hud.drilling'],
    ['flamer', 'hud.spraying'],
    ['minigun', 'hud.firing'],
    ['sheep', 'hud.guidingSheep'],
    ['flysheep', 'hud.guidingFlyer'],
    ['rope', 'hud.ropeHanging'],
  ])('says what is going on while the %s is in use', (weapon, key) => {
    const game = aiming(weapon);
    game.pressFire();
    hud.update(0);
    expect(text('.hint')).toBe(t(key));
  });

  it('offers another hook between two ropes', () => {
    const game = aiming('rope');
    game.pressFire();
    game.action = { kind: 'rope', rope: null, paid: true };
    hud.update(0);
    expect(text('.hint')).toBe(t('hud.ropeBetween'));
  });

  it('counts the jetpack fuel', () => {
    const game = aiming('jetpack');
    game.pressFire();
    hud.update(0);
    expect(text('.hint')).toBe(t('hud.jetpacking', { seconds: 6 }));
  });

  it('names the side a plane comes from, and none for the mule', () => {
    const game = aiming('airstrike');
    const approach = query(root, '.approach');
    expect(approach.hidden).toBe(false);
    game.setStrikeDir(1);
    hud.update(0);
    expect(text('.hint')).toContain(t('hud.approachLeft'));
    expect(text('.approach-arrow')).toBe(t('hud.fromLeft'));
    game.setStrikeDir(-1);
    hud.update(0);
    expect(text('.hint')).toContain(t('hud.approachRight'));
    expect(text('.approach-arrow')).toBe(t('hud.fromRight'));
    game.selectWeapon('mule');
    hud.update(0);
    expect(approach.hidden).toBe(true);
    expect(text('.hint')).toBe(`${t('hud.clickStrike', { weapon: 'Concrete Mule' })} · ${t('hud.esc')}`);
  });

  it('asks for a homing target, then names it', () => {
    const game = aiming('homing');
    expect(text('.hint')).toBe(t('hud.homingTarget', { seconds: 1 }));
    expect(game.targetBuddy(game.buddies[1].id)).toBe(true);
    hud.update(0);
    expect(text('.hint')).toBe(t('hud.homingLocked', { name: 'Blue1' }));
  });

  it('leaves the computer to its plotting and ends with the match', () => {
    const game = play({}, 'ai');
    expect(text('.hint')).toBe(t('hud.plotting', { team: 'Red' }));
    game.phase = 'gameOver';
    hud.update(0);
    expect(text('.hint')).toBe(t('hud.matchOver'));
  });
});

describe('labels in the world', () => {
  it('follow the buddies at the chosen text size', () => {
    document.documentElement.style.setProperty('--ui-scale', '1.5');
    const game = play();
    const [red, blue] = all('.tag');
    const { x, y } = game.buddies[0].body;
    expect(red.style.transform).toBe(`translate(${String(x * 10)}px, ${String(700 - (y + 1.75) * 10)}px) scale(1.5) translate(-50%, -100%)`);
    expect(red.classList.contains('active')).toBe(true);
    expect(blue.classList.contains('active')).toBe(false);
  });

  it('disappear for the dead and for buddies behind the camera', () => {
    const game = play();
    const [red, blue] = all('.tag');
    game.buddies[0].alive = false;
    game.buddies[1].body.x = -3;
    hud.update(0);
    expect([red.style.display, blue.style.display]).toEqual(['none', 'none']);
    game.buddies[1].body.x = 50;
    hud.update(0);
    expect(blue.style.display).toBe('');
  });

  it('count health down gradually but jump up when healed', () => {
    const game = play();
    game.buddies[0].hp = 60;
    hud.update(0.5);
    expect(text('.tag-hp')).toBe('80');
    hud.update(5);
    expect(text('.tag-hp')).toBe('60');
    game.buddies[0].hp = 85;
    hud.update(0);
    expect(text('.tag-hp')).toBe('85');
  });

  it('exist only for the buddies the match was attached with', () => {
    const game = play();
    game.buddies.push({ ...game.buddies[0], id: 999 });
    hud.update(0);
    expect(all('.tag')).toHaveLength(2);
  });

  it('can be clicked: the last drawn label under the mouse wins', () => {
    const game = play();
    const box = (left: number, width: number) => () => new DOMRect(left, 10, width, 20);
    const [red, blue] = all('.tag');
    red.getBoundingClientRect = box(0, 50);
    blue.getBoundingClientRect = box(40, 50);
    expect(hud.buddyAt(10, 15)).toBe(game.buddies[0].id);
    expect(hud.buddyAt(45, 15)).toBe(game.buddies[1].id);
    expect(hud.buddyAt(200, 15)).toBeNull();
    expect(hud.buddyAt(10, 5)).toBeNull();
    expect(hud.buddyAt(10, 35)).toBeNull();
    // A hidden label has no size and cannot be hit.
    red.getBoundingClientRect = box(0, 0);
    expect(hud.buddyAt(0, 15)).toBeNull();
  });
});

describe('fuses', () => {
  it('tick over a grenade and vanish with it', () => {
    const game = aiming('grenade');
    launch(game);
    hud.update(0);
    expect(texts('.fuse')).toEqual(['3']);
    game.projectiles[0].fuse = 1.4;
    hud.update(0);
    expect(texts('.fuse')).toEqual(['2']);
    game.projectiles = [];
    hud.update(0);
    expect(texts('.fuse')).toEqual([]);
  });

  it('show for a resting holy grenade only once it is armed', () => {
    const game = aiming('holy');
    launch(game);
    hud.update(0);
    expect(texts('.fuse')).toEqual([]);
    Object.assign(game.projectiles[0], { armed: true, fuse: 1.6 });
    hud.update(0);
    expect(texts('.fuse')).toEqual(['2']);
  });

  it('show for a triggered mine but not for a waiting one', () => {
    const game = play();
    game.mines.push(placeMine(70, 1, 0, 40, 21, true), { ...placeMine(71, 1, 0, 45, 21, true), state: 'triggered', fuse: 0.8 });
    hud.update(0);
    expect(texts('.fuse')).toEqual(['1']);
  });

  it.each<WeaponId>(['sheep', 'flysheep'])('never promise a %s more time than the turn has', (weapon) => {
    const game = aiming(weapon);
    game.pressFire();
    game.turnTimeLeft = 2.5;
    hud.update(0);
    expect(texts('.fuse')).toEqual(['3']);
  });

  it('are not placed while their projectile is behind the camera', () => {
    const game = aiming('grenade');
    launch(game);
    game.projectiles[0].x = -5;
    hud.update(0);
    expect(query(root, '.fuse').style.transform).toBe('');
  });
});

describe('announcements', () => {
  const pickup = (over: Partial<Extract<GameEvent, { type: 'cratePickup' }>> = {}): GameEvent => ({
    type: 'cratePickup',
    crate: 1,
    buddy: 1,
    kind: 'health',
    weapon: null,
    amount: 25,
    x: 5,
    y: 5,
    mystery: false,
    ...over,
  });
  const banner = (event: GameEvent) => {
    hud.handleEvents([event]);
    return [text('.banner-title'), text('.banner-sub')];
  };

  it('introduce every turn, marking the computer', () => {
    const game = play();
    expect(banner({ type: 'turnStart', team: 0, buddy: game.buddies[0].id })).toEqual(['Red', 'Red1 is up']);
    play({}, 'ai');
    expect(banner({ type: 'turnStart', team: 0, buddy: 12345 })).toEqual(['Red', ' is up · 🤖']);
  });

  it('report sudden death, drownings and deaths', () => {
    const game = play();
    const buddy = game.buddies[1].id;
    expect(banner({ type: 'suddenDeath', turn: 10 })).toEqual(['Sudden Death!', t('banner.suddenDeathSub')]);
    expect(banner({ type: 'drown', buddy })).toEqual(['Splash!', 'Blue1 went for a swim']);
    expect(banner({ type: 'death', buddy })).toEqual(['Peeled!', 'Blue1 is out']);
    // An unknown buddy leaves the last banner alone.
    expect(banner({ type: 'drown', buddy: 999 })).toEqual(['Peeled!', 'Blue1 is out']);
    expect(banner({ type: 'suddenDeath', turn: 10 })[0]).toBe('Sudden Death!');
    expect(banner({ type: 'death', buddy: 999 })[0]).toBe('Sudden Death!');
  });

  it('float numbers and warnings over the map', () => {
    const game = play();
    const buddy = game.buddies[0].id;
    hud.handleEvents([
      { type: 'damage', buddy, amount: 25 },
      { type: 'panic', buddy, seconds: 3 },
      { type: 'panic', buddy, seconds: 2 },
      { type: 'waterRise', level: 4, x: 20 },
      { type: 'mineTriggered', mine: 1, x: 20, y: 20 },
      { type: 'damage', buddy: 999, amount: 1 },
      { type: 'panic', buddy: 999, seconds: 3 },
    ]);
    expect(texts('.floater')).toEqual(['−25', 'Oh no!', '2', t('float.rising'), '⚠']);
  });

  it('say what was in a crate, over whoever got it', () => {
    const game = play();
    const buddy = game.buddies[0];
    hud.handleEvents([
      pickup({ buddy: buddy.id }),
      pickup({ buddy: buddy.id, kind: 'weapon', weapon: 'holy', amount: 1 }),
      pickup({ buddy: buddy.id, kind: 'mine', mystery: true }),
      pickup({ buddy: 999 }),
    ]);
    expect(texts('.floater')).toEqual(['+25 HP', '+1 ✨ Holy Garlic Grenade', `❓ ${t('float.liveMine')}`, '+25 HP']);
    hud.update(0);
    const at = all('.floater').map((el) => /translate\(([\d.]+)px, ([\d.]+)px\)/.exec(el.style.transform)!.slice(1).map(Number));
    expect(at[0][0]).toBeCloseTo(buddy.body.x * 10, 5);
    expect(at[0][1]).toBeCloseTo(700 - (buddy.body.y + 1.6) * 10, 5);
    expect(at[3][0]).toBeCloseTo(50, 5);
    expect(at[3][1]).toBeCloseTo(638, 5);
  });

  it('rise, fade and go', () => {
    play();
    hud.handleEvents([
      { type: 'mineTriggered', mine: 1, x: 20, y: 20 },
      { type: 'mineTriggered', mine: 2, x: -20, y: 20 },
    ]);
    hud.update(1.2);
    const [seen, behind] = all('.floater');
    expect(Number(seen.style.opacity)).toBeCloseTo(0.5, 5);
    expect(behind.style.transform).toBe('');
    hud.update(0.4);
    expect(texts('.floater')).toEqual([]);
  });

  it('survive a match without an active team', () => {
    const game = play();
    game.activeTeam = -1;
    game.activeBuddy = null;
    hud.update(0);
    expect(text('.hint')).toBe(t('hud.plotting', { team: 'AI' }));
    expect(all('.slot.empty')).toHaveLength(WEAPON_ORDER.length);
  });
});
