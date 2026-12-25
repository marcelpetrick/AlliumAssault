// @vitest-environment happy-dom
// SPDX-FileCopyrightText: 2026 Marcel Petrick <mail@marcelpetrick.it>
// SPDX-License-Identifier: GPL-3.0-or-later

import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../../src/app';
import type { Sfx } from '../../src/audio';
import type { Game, GameEvent, MatchConfig } from '../../src/core/game';
import { placeMine } from '../../src/core/mines';
import { createBody } from '../../src/core/physics';
import { WEAPON_ORDER, type WeaponId } from '../../src/core/weapons';
import { THEMES } from '../../src/render/themes';
import { config, team } from '../helpers';
import { installCanvas2d } from '../support/canvas2d';
import { AppEngine, openPage, type Page } from '../support/headlessBrowser';
import { VIEW } from '../support/headlessEngine';
import { seedRandom } from '../support/random';
import { onceBeforeTests } from '../support/once';

vi.mock('@babylonjs/core/Engines/engine', async () => ({ Engine: (await import('../support/headlessBrowser')).AppEngine }));
// Building the ground mesh takes most of the time it takes to build a World. It has tests of its own in
// scenery.test.ts, and main.test.ts runs the app with everything in place.
vi.mock('../../src/render/terrainView', () => ({
  TerrainView: class {
    readonly update = vi.fn();
    readonly dispose = vi.fn();
  },
}));
vi.setConfig({ testTimeout: 60_000, hookTimeout: 60_000 });

const STEP = 1 / 60;
let page: Page;
let app: App;

const game = (): Game => app.game!;
const el = (selector: string) => page.ui.querySelector<HTMLElement>(selector)!;
const press = (code: string, init: KeyboardEventInit = {}, target: EventTarget = window) => {
  const e = new KeyboardEvent('keydown', { code, bubbles: true, cancelable: true, ...init });
  target.dispatchEvent(e);
  return e;
};
const release = (code: string) => window.dispatchEvent(new KeyboardEvent('keyup', { code }));
const pointer = (type: string, x: number, y: number, target: EventTarget = page.canvas, button = 0) =>
  target.dispatchEvent(new PointerEvent(type, { clientX: x, clientY: y, button, bubbles: true }));
const click = (x: number, y: number) => {
  pointer('pointerdown', x, y);
  pointer('pointerup', x, y);
};
const played = () => app.state().sound.played;

/** What restoring the mocks after each test takes away from the page. */
function browser(): void {
  installCanvas2d();
  seedRandom();
}

/** Two human teams with everything in the bag, on the first turn. */
function duel(overrides: Partial<MatchConfig> = {}, controllers: ('human' | 'ai')[] = ['human', 'human']): Game {
  app.startMatch(
    config(
      controllers.map((c, i) => team(i ? 'Blue' : 'Red', 2, c)),
      { arsenal: 'infinite', ...overrides },
    ),
  );
  for (let k = 0; k < 40 && game().phase !== 'aiming'; k++) app.fastForward(0.1);
  expect(game().phase).toBe('aiming');
  return game();
}
/** Same match, camera at rest over the active buddy, `weapon` in hand. */
function armed(weapon: WeaponId, overrides: Partial<MatchConfig> = {}): Game {
  const g = duel(overrides);
  g.selectWeapon(weapon);
  expect(g.weapon).toBe(weapon);
  app.stepFrames(16, 0.25);
  app.world!.scene.updateTransformMatrix(true);
  return g;
}
const screen = (x: number, y: number) => app.world!.project(x, y)!;

onceBeforeTests(() => {
  page = openPage();
  app = new App(page.canvas, page.ui);
});
afterAll(() => {
  app.world?.dispose();
  page.close();
});
beforeEach(() => {
  browser();
  app.speed = 1;
  app.manual = false;
  if (app.audio.muted) app.audio.toggleMute();
});
afterEach(() => {
  vi.restoreAllMocks();
});

describe('starting up', () => {
  it('plays a silent demo behind the title screen', () => {
    app.showTitle();
    expect(app.state()).toMatchObject({ demo: true, screen: 'title', humanTurn: false, quality: 'low', shadows: false });
    expect(el('.hud').classList.contains('hidden')).toBe(true);
    const sound = vi.spyOn(app.audio, 'play');
    const { time } = game();
    app.fastForward(3);
    app.stepFrames(5);
    expect(game().time).toBeGreaterThan(time + 3);
    expect(sound).not.toHaveBeenCalled();
    // The demo cannot be steered.
    press('Space');
    page.canvas.dispatchEvent(new WheelEvent('wheel', { deltaY: 100, cancelable: true }));
    pointer('pointerdown', 10, 10);
    const pan = vi.spyOn(app.world!, 'pan');
    pointer('pointermove', 60, 10);
    expect(pan).not.toHaveBeenCalled();
    app.pause();
    expect(app.paused).toBe(false);
  });

  it('starts a quick match from the title and hands the keyboard to the map', () => {
    app.showTitle();
    const focus = vi.spyOn(page.canvas, 'focus');
    el('[data-action="quick"]').click();
    expect(app.state()).toMatchObject({ demo: false, screen: null, paused: false });
    expect(el('.hud').classList.contains('hidden')).toBe(false);
    expect(focus).toHaveBeenCalled();
    expect(played().click).toBe(1);
  });

  it('falls back to the meadow for a theme it does not know', () => {
    duel({ theme: 'atlantis' });
    expect(app.world!.theme).toBe(THEMES.meadow);
  });
});

describe('the frame loop', () => {
  it('draws at most sixty frames a second, twenty while paused, none in manual mode', () => {
    duel();
    app.manual = false;
    let now = 1e6;
    vi.spyOn(performance, 'now').mockImplementation(() => now);
    const drawn = (elapsed: number) => {
      const before = app.frames;
      now += elapsed;
      AppEngine.last.loop();
      return app.frames - before;
    };
    drawn(1000);
    expect([drawn(8), drawn(8), drawn(16)]).toEqual([0, 1, 1]);
    app.pause();
    expect([drawn(16), drawn(16), drawn(18)]).toEqual([0, 0, 1]);
    app.resume();
    app.manual = true;
    expect(drawn(1000)).toBe(0);
  });

  it('runs the rules at a fixed step, faster when asked, and drops time it cannot make up', () => {
    const g = duel();
    const steps = (dt: number) => {
      const before = g.time;
      app.stepFrames(1, dt);
      return Math.round((g.time - before) / STEP);
    };
    expect([steps(STEP * 1.01), steps(STEP / 2), steps(STEP / 2)]).toEqual([1, 0, 1]);
    // Half a second behind: eight steps are taken and the rest is forgotten, not caught up later.
    expect([steps(0.5), steps(0.001)]).toEqual([8, 0]);
    app.speed = 4;
    expect(steps(0.1)).toBe(24);
  });

  it('stops skipping ahead when the match is over', () => {
    const g = duel();
    g.phase = 'gameOver';
    const { time } = g;
    app.fastForward(1);
    expect(g.time).toBe(time);
  });
});

describe('graphics', () => {
  const scale = () => {
    window.dispatchEvent(new Event('resize'));
    return AppEngine.last.getHardwareScalingLevel();
  };
  const sized = (canvas: HTMLCanvasElement, width: number, height: number) => {
    Object.defineProperty(canvas, 'clientWidth', { value: width, configurable: true });
    Object.defineProperty(canvas, 'clientHeight', { value: height, configurable: true });
  };

  it('low keeps to one device pixel and a pixel budget', () => {
    const density = vi.spyOn(window, 'devicePixelRatio', 'get');
    density.mockReturnValue(3);
    expect(scale()).toBe(1);
    // A browser that does not say counts as an ordinary display.
    density.mockReturnValue(0);
    expect(scale()).toBe(1);
    sized(page.canvas, 4000, 2100);
    expect(scale()).toBeCloseTo(2, 5);
    // Before layout the canvas has no size; the window stands in for it.
    sized(page.canvas, 0, 0);
    vi.spyOn(window, 'innerWidth', 'get').mockReturnValue(2000);
    vi.spyOn(window, 'innerHeight', 'get').mockReturnValue(4200);
    expect(scale()).toBeCloseTo(2, 5);
    sized(page.canvas, VIEW.width, VIEW.height);
    expect(scale()).toBe(1);
  });

  it('full follows a sharp display and casts shadows, unless the URL asks for low', () => {
    app.world!.dispose();
    page.close();
    const other = openPage('');
    const full = new App(other.canvas, other.ui);
    vi.spyOn(window, 'devicePixelRatio', 'get').mockReturnValue(3);
    window.dispatchEvent(new Event('resize'));
    expect(full.engine.getHardwareScalingLevel()).toBe(0.5);
    expect(full.state()).toMatchObject({ quality: 'high', shadows: true });
    full.world!.dispose();
    full.world = null;
    expect(full.state()).toMatchObject({ quality: 'high', shadows: false });
    other.close();
    page = openPage();
    app = new App(page.canvas, page.ui);
    expect(app.state()).toMatchObject({ quality: 'low', shadows: false });
  });
});

describe('pausing', () => {
  it('Escape pauses, drops held keys and the charge, and Escape resumes', () => {
    const g = duel();
    press('ArrowRight');
    press('Space');
    app.stepFrames(3);
    expect([g.input.right, g.charge !== null]).toEqual([true, true]);
    press('Escape');
    expect(app.state()).toMatchObject({ paused: true, screen: 'pause', charge: null });
    expect(g.input.right).toBe(false);
    const { time } = g;
    const { frames } = app;
    app.stepFrames(3);
    expect([g.time, app.frames]).toEqual([time, frames + 3]);
    expect(app.state().sound).toMatchObject({ charge: false, flights: 0 });
    // Keys are ignored behind the menu.
    press('Space');
    expect(g.charge).toBeNull();
    app.pause();
    expect(app.state().screen).toBe('pause');
    press('Escape');
    expect(app.state()).toMatchObject({ paused: false, screen: null });
    app.stepFrames(3);
    expect(g.time).toBeGreaterThan(time);
    expect(g.input.right).toBe(false);
  });

  it('the HUD buttons pause too, one of them straight into the help', () => {
    duel();
    el('[data-menu="pause"]').click();
    expect(app.state()).toMatchObject({ paused: true, screen: 'pause' });
    app.resume();
    el('[data-menu="help"]').click();
    expect(app.state()).toMatchObject({ paused: true, screen: 'help' });
    press('Escape');
    expect(app.state().screen).toBe('pause');
  });

  it('the pause menu resumes, restarts the same match, mutes and quits', () => {
    const g = duel({ seed: 'again' });
    app.pause();
    el('[data-action="mute"]').click();
    expect(app.audio.muted).toBe(true);
    el('[data-action="mute"]').click();
    expect(app.audio.muted).toBe(false);
    el('[data-action="resume"]').click();
    expect(app.paused).toBe(false);
    app.pause();
    el('[data-action="restart"]').click();
    expect(app.game).not.toBe(g);
    expect(app.state()).toMatchObject({ demo: false, paused: false, turn: 1 });
    expect(game().config.seed).toBe('again');
    app.pause();
    el('[data-action="quit"]').click();
    expect(app.state()).toMatchObject({ demo: true, screen: 'title' });
  });

  it('Escape leaves the title menus one level at a time', () => {
    app.showTitle();
    for (const open of ['help', 'about', 'setup']) {
      el(`[data-action="${open}"]`).click();
      expect(app.state().screen).toBe(open);
      press('Escape');
      expect(app.state().screen).toBe('title');
    }
    el('[data-action="setup"]').click();
    el('[data-action="paint-open"]').click();
    press('Escape');
    expect(app.state().screen).toBe('setup');
    app.showTitle();
    press('Escape');
    expect(app.state().screen).toBe('title');
  });
});

describe('the keyboard', () => {
  it('walks with arrows or letters and leaves footsteps', () => {
    const g = duel();
    press('KeyD');
    press('KeyW');
    app.stepFrames(1, STEP * 1.01);
    expect(g.input).toEqual({ left: false, right: true, up: true, down: false });
    release('KeyD');
    release('KeyW');
    press('KeyA');
    press('ArrowDown');
    app.stepFrames(1, STEP * 1.01);
    expect(g.input).toEqual({ left: true, right: false, up: false, down: true });
    release('KeyA');
    release('ArrowDown');
    const steps = played().step ?? 0;
    const from = g.activeBuddy!.body.x;
    press('ArrowLeft');
    app.stepFrames(60);
    release('ArrowLeft');
    app.stepFrames(5);
    const walked = Math.abs(g.activeBuddy!.body.x - from);
    expect(walked).toBeGreaterThan(0.6);
    expect((played().step ?? 0) - steps).toBeGreaterThanOrEqual(1);
    expect((played().step ?? 0) - steps).toBeLessThanOrEqual(Math.ceil(walked / 0.55));
  });

  it('Space charges a shot and fires it on release', () => {
    const g = duel();
    expect(press('Space').defaultPrevented).toBe(true);
    press('Space', { repeat: true });
    app.stepFrames(10);
    expect(g.charge).toBeGreaterThan(0.1);
    expect(app.state().sound.charge).toBe(true);
    release('Space');
    app.stepFrames(1);
    expect(app.state()).toMatchObject({ charge: null, projectiles: 1 });
    expect(app.state().sound.flights).toBe(1);
    expect(played().fire).toBeGreaterThan(0);
  });

  it('jumps, and picks weapons by digit, letter and Tab', () => {
    const g = duel();
    const jump = vi.spyOn(g, 'jump');
    press('Enter');
    press('NumpadEnter');
    press('Backspace');
    expect(jump.mock.calls).toEqual([[false], [false], [true]]);
    const picked = (code: string, init?: KeyboardEventInit) => {
      press(code, init);
      return g.weapon;
    };
    expect(picked('Digit2')).toBe('grenade');
    expect(picked('Tab')).toBe(WEAPON_ORDER[WEAPON_ORDER.indexOf('grenade') + 1]);
    expect(picked('KeyT')).toBe('teleport');
    expect(picked('KeyJ', { shiftKey: true })).toBe('teleport');
    expect(picked('KeyZ')).toBe('teleport');
    const shifted = picked('Digit1', { shiftKey: true });
    expect(['bazooka', 'grenade', 'teleport']).not.toContain(shifted);
    app.stepFrames(1);
    expect(played().select).toBeGreaterThan(0);
  });

  it('M mutes, but not while typing a name', () => {
    app.showTitle();
    el('[data-action="setup"]').click();
    press('KeyM', {}, el('.team-name'));
    expect(app.audio.muted).toBe(false);
    press('KeyM');
    expect(app.audio.muted).toBe(true);
  });

  it('losing the window lets go of everything', () => {
    const g = duel();
    press('Space');
    press('ArrowLeft');
    window.dispatchEvent(new Event('blur'));
    app.stepFrames(1);
    expect([g.charge, g.input.left]).toEqual([null, false]);
  });

  it('cannot play the computer’s turn', () => {
    const g = duel({}, ['ai', 'ai']);
    const fire = vi.spyOn(g, 'pressFire');
    const cancel = vi.spyOn(g, 'cancelCharge');
    const letGo = vi.spyOn(g, 'releaseFire');
    g.input.left = false;
    press('Space');
    press('ArrowLeft');
    release('Space');
    window.dispatchEvent(new Event('blur'));
    el('[data-weapon="grenade"]').click();
    expect(fire).not.toHaveBeenCalled();
    expect(letGo).not.toHaveBeenCalled();
    expect(cancel).not.toHaveBeenCalled();
    expect(g.weapon).not.toBe('grenade');
    // Its weapon changes are not announced either.
    const sound = vi.spyOn(app.audio, 'play');
    vi.spyOn(g, 'drainEvents').mockReturnValueOnce([{ type: 'weapon', weapon: 'grenade' }]);
    app.stepFrames(1, 0.001);
    expect(sound).not.toHaveBeenCalledWith('select');
  });

  it('the weapon bar selects for a human', () => {
    const g = duel();
    el('[data-weapon="shotgun"]').click();
    expect(g.weapon).toBe('shotgun');
  });
});

describe('the mouse', () => {
  it('drags the camera and zooms with the wheel', () => {
    armed('bazooka');
    const pan = vi.spyOn(app.world!, 'pan');
    pointer('pointermove', 90, 90);
    expect(pan).not.toHaveBeenCalled();
    pointer('pointerdown', 100, 100);
    pointer('pointermove', 130, 110);
    pointer('pointermove', 135, 90);
    expect(pan.mock.calls).toEqual([[30, 10], [5, -20]]); // prettier-ignore
    pointer('pointerup', 135, 90);
    pointer('pointermove', 200, 90);
    expect(pan).toHaveBeenCalledTimes(2);
    const { zoomDistance } = app.world!;
    const wheel = new WheelEvent('wheel', { deltaY: 100, cancelable: true });
    page.canvas.dispatchEvent(wheel);
    expect(wheel.defaultPrevented).toBe(true);
    expect(app.world!.zoomDistance).toBeGreaterThan(zoomDistance);
    const menu = new MouseEvent('contextmenu', { cancelable: true });
    page.canvas.dispatchEvent(menu);
    expect(menu.defaultPrevented).toBe(true);
  });

  it('calls an air strike where the map is clicked, and only for a real left click on it', () => {
    const g = armed('airstrike');
    const target = g.activeBuddy!.body.x + 5;
    const at = screen(target, 30);
    pointer('pointermove', at.x, at.y);
    app.stepFrames(1, 0.001);
    expect(app.world!.strikeCursorScreen()!.x).toBeCloseTo(at.x, 0);
    pointer('pointerleave', at.x, at.y);
    app.stepFrames(1, 0.001);
    expect(app.world!.strikeCursorScreen()).toBeNull();
    // Dragged too far, the wrong button, let go over the HUD.
    pointer('pointerdown', at.x, at.y);
    pointer('pointermove', at.x + 20, at.y);
    pointer('pointerup', at.x + 20, at.y);
    pointer('pointerdown', at.x, at.y);
    pointer('pointerup', at.x, at.y, page.canvas, 2);
    pointer('pointerdown', at.x, at.y);
    pointer('pointerup', at.x, at.y, page.ui);
    expect(g.phase).toBe('aiming');
    const aim = screen(target, 30);
    click(aim.x, aim.y);
    expect(g.phase).toBe('retreat');
    app.stepFrames(1);
    expect(app.state().lastStrike!.target).toBeCloseTo(target, 0);
    expect(played().plane).toBeGreaterThan(0);
  });

  it('teleports to the clicked spot', () => {
    const g = armed('teleport');
    const buddy = g.activeBuddy!;
    const to = { x: buddy.body.x + 3, y: buddy.body.y + 8 };
    const at = screen(to.x, to.y);
    click(at.x, at.y);
    expect(buddy.body.x).toBeCloseTo(to.x, 1);
    expect(buddy.body.y).toBeCloseTo(to.y, 1);
  });

  it('tilts a board with the wheel and sets it where the map is clicked', () => {
    const g = armed('platform');
    const { zoomDistance } = app.world!;
    page.canvas.dispatchEvent(new WheelEvent('wheel', { deltaY: 100, cancelable: true }));
    expect(app.world!.zoomDistance).toBe(zoomDistance);
    const { x, y } = g.activeBuddy!.body;
    const at = screen(x, y + 8);
    click(at.x, at.y);
    expect(app.state().platforms).toHaveLength(1);
    expect(app.state().platforms[0].angle).toBeCloseTo(0.08, 5);
  });

  it('does nothing for a click that misses the map, a weapon without a target or a closed match', () => {
    const g = armed('teleport');
    const teleport = vi.spyOn(g, 'teleportTo');
    const pick = vi.spyOn(app.world!, 'pick').mockReturnValue(null);
    app.clickMap(10, 10);
    expect(pick).toHaveBeenCalledTimes(1);
    g.selectWeapon('bazooka');
    app.clickMap(10, 10);
    g.selectWeapon('teleport');
    app.pause();
    app.clickMap(10, 10);
    expect(pick).toHaveBeenCalledTimes(1);
    expect(teleport).not.toHaveBeenCalled();
  });

  it('locks a homing target by name label or by body, nearest first, never thin air', () => {
    const g = armed('homing');
    const [mine, , ...rest] = g.buddies;
    const enemies = [mine, ...rest, g.buddies[1]].filter((b) => b.team !== g.activeTeam);
    const [near, far] = enemies;
    const label = vi.spyOn(app.hud, 'buddyAt').mockReturnValueOnce(near.id);
    app.clickMap(5, 5);
    expect(label).toHaveBeenCalledWith(5, 5);
    expect(app.state().homingTarget).toBe(near.id);
    // Two enemies side by side in front of the camera: the one closer to the click wins.
    const { x, y } = g.activeBuddy!.body;
    near.body.x = x + 6;
    far.body.x = x + 6.5;
    near.body.y = far.body.y = y + 6;
    const at = screen(near.body.x, near.body.y + 0.35);
    const beside = screen(far.body.x, far.body.y + 0.35);
    app.clickMap(beside.x, beside.y);
    expect(app.state().homingTarget).toBe(far.id);
    app.clickMap(at.x, at.y);
    expect(app.state().homingTarget).toBe(near.id);
    far.hp = 0;
    app.clickMap(beside.x + 1, beside.y);
    expect(app.state().homingTarget).toBe(near.id);
    far.hp = 100;
    app.clickMap(at.x, at.y - 200);
    expect(app.state().homingTarget).toBe(near.id);
    // Behind the camera there is nothing to click on.
    vi.spyOn(app.world!, 'project').mockReturnValue(null);
    app.clickMap(beside.x, beside.y);
    expect(app.state().homingTarget).toBe(near.id);
  });
});

describe('the sound of events', () => {
  const at = { x: 60, y: 30 };
  const strike = { type: 'airstrike', weapon: 'airstrike', target: 60, ground: 20, dir: 1, altitude: 60, startX: 0, speed: 30 } as const;
  const crate = { type: 'cratePickup', crate: 1, buddy: 1, weapon: null, amount: 1, mystery: false, ...at } as const;
  const punch = { type: 'punch', buddy: 1, dx: 1, dy: 0, ...at } as const;

  onceBeforeTests(() => {
    browser();
    duel();
  });

  it.each<[string, GameEvent, Sfx[]]>([
    ['a big blast', { type: 'explosion', radius: 2.8, ...at }, ['explosion']],
    ['a small blast', { type: 'explosion', radius: 0.8, ...at }, ['pop']],
    ['a mere puff', { type: 'explosion', radius: 0.4, ...at }, []],
    ['a minigun bullet', { type: 'shot', weapon: 'minigun', x0: 1, y0: 30, x1: 9, y1: 30 }, ['bullet']],
    ['a shotgun pellet', { type: 'shot', weapon: 'shotgun', x0: 1, y0: 30, x1: 9, y1: 30 }, []],
    ['a rocket', { type: 'fire', weapon: 'bazooka', dx: 1, dy: 0, power: 1, ...at }, ['fire']],
    ['a silent weapon', { type: 'fire', weapon: 'punch', dx: 1, dy: 0, power: 1, ...at }, []],
    ['sudden death', { type: 'suddenDeath', turn: 10 }, ['siren']],
    ['a new board', { type: 'platformPlaced', weapon: 'platform', angle: 0, ...at }, ['build']],
    ['beaming', { type: 'teleport', weapon: 'teleport', buddy: 1, fromX: 1, fromY: 30, ...at }, ['warp']],
    ['beaming without a sound', { type: 'teleport', weapon: 'punch', buddy: 1, fromX: 1, fromY: 30, ...at }, []],
    ['the first alarm', { type: 'panic', buddy: 1, seconds: 3 }, ['alarm']],
    ['a later alarm', { type: 'panic', buddy: 1, seconds: 2 }, ['beep']],
    ['burning fuel', { type: 'ignite', flames: 3, ...at }, ['ignite']],
    ['a scorched buddy', { type: 'scorch', buddy: 1, ...at }, ['yelp']],
    ['a tombstone', { type: 'grave', grave: 1, buddy: 1, ...at }, ['thud']],
    ['the holy grenade', { type: 'hallelujah', ...at }, ['hallelujah']],
    ['a hopping sheep', { type: 'sheepHop', ...at }, ['hop']],
    ['an air strike', { ...strike, plane: true }, ['plane']],
    ['the mule', { ...strike, plane: false }, ['bray']],
    ['the hook', { type: 'ropeShot', buddy: 1, ...at }, ['hookShot']],
    ['the hook biting', { type: 'ropeBite', buddy: 1, ...at }, ['hookBite']],
    ['letting go of the rope', { type: 'ropeRelease', buddy: 1 }, []],
    ['a live mine', { type: 'mineArmed', mine: 1, ...at }, ['armed']],
    ['a triggered mine', { type: 'mineTriggered', mine: 1, ...at }, ['beep']],
    ['a crate', { type: 'crateSpawn', crate: 1, ...at }, ['teleport']],
    ['a health crate', { ...crate, kind: 'health' }, ['heal']],
    ['a weapon crate', { ...crate, kind: 'weapon' }, ['pickup']],
    ['a home run', { ...punch, weapon: 'bat', hit: true }, ['bat', 'homerun']],
    ['a bat that misses', { ...punch, weapon: 'bat', hit: false }, ['bat']],
    ['a melee weapon without a sound', { ...punch, weapon: 'bazooka', hit: true }, ['punch']],
    ['a jump', { type: 'jump', buddy: 1 }, ['jump']],
    ['a hard landing', { type: 'land', buddy: 1, speed: 9 }, ['land']],
    ['a soft landing', { type: 'land', buddy: 1, speed: 3 }, []],
    ['a bounce', { type: 'bounce', speed: 6, ...at }, ['bounce']],
    ['a new weapon', { type: 'weapon', weapon: 'grenade' }, ['select']],
    ['a splash', { type: 'splash', ...at }, ['splash']],
    ['a new turn', { type: 'turnStart', team: 0, buddy: 1 }, ['turn']],
    ['a wound', { type: 'damage', buddy: 1, amount: 10 }, ['hurt']],
    ['a death', { type: 'death', buddy: 1 }, ['death']],
    ['drowning', { type: 'drown', buddy: 1 }, ['death']],
  ])('%s', (_name, event, sounds) => {
    const play = vi.spyOn(app.audio, 'play');
    vi.spyOn(game(), 'drainEvents').mockReturnValueOnce([event]);
    app.stepFrames(1, 0.0001);
    expect(play.mock.calls.map(([sfx]) => sfx)).toEqual(sounds);
  });
});

describe('continuous sounds', () => {
  const sound = () => {
    app.stepFrames(1, 0.0001);
    return app.state().sound;
  };

  it('follow the tool in hand, the fire on the ground and the things in the air', () => {
    const g = duel();
    expect(sound()).toMatchObject({ torch: false, drill: false, fire: false, flights: 0 });
    g.phase = 'torching';
    expect(sound()).toMatchObject({ torch: true, drill: false });
    g.phase = 'drilling';
    expect(sound()).toMatchObject({ torch: false, drill: true });
    g.phase = 'aiming';
    g.selectWeapon('jetpack');
    g.pressFire();
    if (g.action?.kind !== 'jetpack') throw new Error('no jetpack');
    g.action.thrust = false;
    expect(sound().torch).toBe(false);
    g.action.thrust = true;
    expect(sound().torch).toBe(true);
    expect(app.state().jetpack).toMatchObject({ thrust: true });
    g.action = { kind: 'flyer', flyer: { id: 900, owner: 1, x: 60, y: 40, angle: 0, age: 0 } };
    // A thing without a flight sound of its own still whooshes.
    g.projectiles.push({ id: 901, weapon: 'shotgun', x: 60, y: 45, vx: 1, vy: 0, radius: 0.2, bounces: 0, fuse: 3, age: 0, owner: 1 });
    g.flames = [{ id: 1, x: 60, y: 30, life: 3, bite: 1, bitesLeft: 1 }];
    expect(sound()).toMatchObject({ fire: true, flights: 2 });
    g.projectiles = [];
    g.flames = [];
    g.action = null;
    expect(sound()).toMatchObject({ fire: false, flights: 0, torch: false });
  });

  it('tick through the last five seconds of a turn, once a second', () => {
    const g = duel();
    const play = vi.spyOn(app.audio, 'play');
    const ticks = () => play.mock.calls.filter(([sfx]) => sfx === 'tick').length;
    const at = (left: number) => {
      g.turnTimeLeft = left;
      sound();
      return ticks();
    };
    expect([at(6.5), at(4.9), at(4.5), at(3.9)]).toEqual([0, 1, 1, 2]);
    g.phase = 'settling';
    expect(at(2.5)).toBe(2);
  });

  it('a second walker starts a new trail of footsteps', () => {
    const g = duel();
    const play = vi.spyOn(app.audio, 'play');
    const buddy = g.activeBuddy!;
    const other = g.buddies.find((b) => b !== buddy)!;
    for (const b of [buddy, other]) {
      b.walking = true;
      b.body.grounded = true;
    }
    const active = vi.spyOn(g, 'activeBuddy', 'get').mockReturnValue(buddy);
    const steps = () => {
      sound();
      return play.mock.calls.filter(([sfx]) => sfx === 'step').length;
    };
    expect(steps()).toBe(0);
    buddy.body.x += 0.6;
    expect(steps()).toBe(1);
    // Far away from the first one, but it has not taken a step yet.
    active.mockReturnValue(other);
    expect(steps()).toBe(1);
    other.body.x -= 0.6;
    expect(steps()).toBe(2);
  });
});

describe('the end of a match', () => {
  function finish(g: Game, winner: number | null, seconds: number): void {
    g.phase = 'gameOver';
    g.winner = winner;
    g.winnerTeams = winner === null ? [] : g.teams.map((t) => t.index).filter((i) => g.allied(i, winner));
    vi.spyOn(g, 'drainEvents').mockReturnValueOnce([{ type: 'gameOver', winner }]);
    app.stepFrames(Math.ceil(seconds * 10), 0.1);
  }

  it('waits a moment, then crowns the winner and offers a rematch on a new map', () => {
    const g = duel({ seed: 'first' });
    finish(g, 1, 1.5);
    expect(app.state().screen).toBeNull();
    app.stepFrames(8, 0.1);
    expect(app.state()).toMatchObject({ screen: 'victory', winner: 1, winnerTeams: [1] });
    expect(page.ui.textContent).toContain('Blue');
    expect(played().victory).toBeGreaterThan(0);
    el('[data-action="rematch"]').click();
    expect(app.state()).toMatchObject({ demo: false, screen: null, phase: 'turnStart' });
    expect(game().config.seed).not.toBe('first');
    expect(game().config.teams.map((t) => t.name)).toEqual(['Red', 'Blue']);
  });

  it('a draw has no winner to name', () => {
    finish(duel(), null, 2.5);
    expect(app.state()).toMatchObject({ screen: 'victory', winner: null });
    expect(page.ui.querySelector('.victory')?.textContent ?? page.ui.textContent).not.toContain('Red');
    // The setup opened from here belongs to a finished match, so Escape does not lead to the title.
    el('[data-action="setup"]').click();
    press('Escape');
    expect(app.state().screen).toBe('setup');
  });

  it('a faction wins under its own name, or its number when it has none', () => {
    const teams = [0, 1, 1].map((faction, i) => ({ ...team(['Red', 'Blue', 'Green'][i], 1), faction }));
    const tag = (factions?: string[]) => {
      app.startMatch(config(teams, { tagTeams: true, factions }));
      expect(app.state().factions!.map((f) => [f.faction, f.name])).toEqual([0, 1, 1].map((f) => [f, factions?.[f] ?? null]));
      finish(game(), 1, 2.5);
      return page.ui.textContent;
    };
    expect(tag(['', 'The Bulbs'])).toContain('The Bulbs');
    expect(app.state().winnerTeams).toEqual([1, 2]);
    expect(tag()).toMatch(/2/);
    expect(page.ui.textContent).toContain('Green');
  });

  it('the demo simply starts over, under whatever menu is open', () => {
    app.showTitle();
    let g = game();
    finish(g, 0, 3.5);
    expect(app.game).toBe(g);
    app.stepFrames(8, 0.1);
    expect(app.game).not.toBe(g);
    expect(app.state()).toMatchObject({ demo: true, screen: 'title' });
    el('[data-action="help"]').click();
    g = game();
    finish(g, 0, 4.5);
    expect(app.game).not.toBe(g);
    expect(app.state()).toMatchObject({ demo: true, screen: 'help' });
  });
});

describe('the state tests read', () => {
  it('lists everything on the map', () => {
    const g = duel();
    g.crates = [{ id: 7, kind: 'weapon', weapon: 'banana', body: createBody(45, 60, 0.45) }];
    g.mines = [placeMine(8, 1, 0, 50, 60)];
    g.graves = [{ id: 9, buddy: 1, team: 0, name: 'Ruby', body: createBody(55, 60, 0.45) }];
    const s = app.state();
    expect(s.crates).toEqual([{ id: 7, kind: 'weapon', weapon: 'banana', x: 45, y: 60 }]);
    expect(s.mines).toMatchObject([{ id: 8, owner: 1, team: 0, x: 50, y: 60 }]);
    expect(s.graves).toEqual([{ name: 'Ruby', x: 55, y: 60 }]);
    expect(s.buddies).toHaveLength(4);
    expect(s.activeBuddy).toBe(g.activeBuddy!.name);
    expect(s.camera).toEqual(app.world!.focusPoint);
    expect(s.ammo).toEqual(g.activeTeamData!.ammo);
    expect([s.sheep, s.rope]).toEqual([null, null]);
    g.selectWeapon('sheep');
    g.pressFire();
    expect(app.state().sheep).toEqual({ x: g.sheep!.body.x, y: g.sheep!.body.y });
    const next = duel();
    next.selectWeapon('rope');
    next.pressFire();
    expect(app.state().rope).toMatchObject({ pivots: 0 });
  });

  it('is empty without a match, and nothing trips over that', () => {
    duel();
    const { world } = app;
    app.game = null;
    app.world = null;
    expect(app.state()).toMatchObject({ phase: null, turn: 0, weapon: null, buddies: [], crates: [], mines: [], graves: [], camera: null, quality: 'low' });
    const { frames } = app;
    app.fastForward(1);
    app.stepFrames(1);
    app.clickMap(1, 1);
    app.pause();
    app.resume();
    press('Space');
    release('Space');
    window.dispatchEvent(new Event('blur'));
    pointer('pointerdown', 1, 1);
    pointer('pointermove', 9, 9);
    pointer('pointerup', 9, 9);
    pointer('pointerleave', 9, 9);
    page.canvas.dispatchEvent(new WheelEvent('wheel', { deltaY: 1, cancelable: true }));
    expect(app.frames).toBe(frames);
    world!.dispose();
  });
});
