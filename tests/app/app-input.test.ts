// @vitest-environment happy-dom
// SPDX-FileCopyrightText: 2026 Marcel Petrick <mail@marcelpetrick.it>
// SPDX-License-Identifier: GPL-3.0-or-later

/** Keys and pointer: who may steer, what counts as a click, and where on the map it lands. */

import { afterAll, afterEach, beforeEach, describe, expect, it, vi, type Mock } from 'vitest';
import { App } from '../../src/app';
import type { Game } from '../../src/core/game';
import type { WeaponId } from '../../src/core/weapons';
import { query } from '../../src/ui/dom';
import { config, team } from '../helpers';
import { installCanvas2d } from '../support/canvas2d';
import { openPage, type Page } from '../support/headlessBrowser';
import { seedRandom } from '../support/random';
import { onceBeforeTests } from '../support/once';

const engineArgs = vi.hoisted(() => [] as unknown[][]);
vi.mock('@babylonjs/core/Engines/engine', async () => {
  const { AppEngine } = await import('../support/headlessBrowser');
  return {
    Engine: class extends AppEngine {
      constructor(canvas: HTMLCanvasElement, ...options: unknown[]) {
        super(canvas);
        engineArgs.push(options);
      }
    },
  };
});
// The picture is a stand-in that reports ten pixels a unit, so clicks can be aimed exactly.
const scale = vi.hoisted(() => ({ value: 10 }));
vi.mock('../../src/render/world', () => ({
  World: class {
    readonly quality = 'low';
    readonly platformAngle = 0;
    readonly update = vi.fn();
    readonly render = vi.fn();
    readonly dispose = vi.fn();
    readonly handleEvents = vi.fn();
    readonly setPointer = vi.fn();
    readonly pan = vi.fn();
    readonly zoom = vi.fn();
    readonly rotatePlatform = vi.fn();
    readonly pick = vi.fn(() => null);
    readonly project = vi.fn((x: number, y: number): { x: number; y: number } | null => ({ x: x * scale.value, y: y * scale.value }));
  },
}));
vi.setConfig({ testTimeout: 60_000, hookTimeout: 60_000 });

let page: Page;
let app: App;
let freshlyBuilt: { demo: boolean; paused: boolean; manual: boolean };

const game = (): Game => app.game!;
/** The stand-in picture's spies, as plain properties. */
const world = () => app.world as unknown as Record<'setPointer' | 'zoom' | 'rotatePlatform' | 'project', Mock>;
const el = (selector: string) => query(page.ui, selector);
const press = (code: string, init: KeyboardEventInit = {}) => {
  const e = new KeyboardEvent('keydown', { code, bubbles: true, cancelable: true, ...init });
  window.dispatchEvent(e);
  return e;
};
const release = (code: string) => window.dispatchEvent(new KeyboardEvent('keyup', { code }));
const pointer = (type: string, x: number, y: number) => page.canvas.dispatchEvent(new PointerEvent(type, { clientX: x, clientY: y, button: 0, bubbles: true }));
const wheel = () => page.canvas.dispatchEvent(new WheelEvent('wheel', { deltaY: 100, cancelable: true }));
const step = () => {
  app.stepFrames(1, 0.02);
};

function duel(controller: 'human' | 'ai' = 'human'): Game {
  app.startMatch(config([team('Red', 2, controller), team('Blue', 2, controller)], { arsenal: 'infinite' }));
  for (let k = 0; k < 40 && game().phase !== 'aiming'; k++) app.fastForward(0.1);
  expect(game().phase).toBe('aiming');
  return game();
}
function armed(weapon: WeaponId): Game {
  const g = duel();
  g.selectWeapon(weapon);
  expect(g.weapon).toBe(weapon);
  return g;
}
/** The canvas sits 100 pixels from the left and 50 from the top of the page. */
const offsetCanvas = () => vi.spyOn(page.canvas, 'getBoundingClientRect').mockReturnValue(new DOMRect(100, 50, 1280, 720));

onceBeforeTests(() => {
  page = openPage();
  app = new App(page.canvas, page.ui);
  freshlyBuilt = { demo: app.demo, paused: app.paused, manual: app.manual };
});
afterAll(() => {
  page.close();
});
beforeEach(() => {
  installCanvas2d();
  seedRandom();
  scale.value = 10;
});
afterEach(() => {
  vi.restoreAllMocks();
});

describe('start-up', () => {
  it('runs the demo live, unpaused and not stepped by hand', () => {
    expect(freshlyBuilt).toEqual({ demo: true, paused: false, manual: false });
  });

  it('asks for an antialiased, fast drawing surface that can be captured', () => {
    expect(engineArgs[0]).toEqual([true, { preserveDrawingBuffer: true, stencil: true, antialias: true, powerPreference: 'high-performance' }, true]);
  });

  it('follows a resized window', () => {
    const resize = vi.spyOn(app.engine, 'resize');
    window.dispatchEvent(new Event('resize'));
    // Once for the window itself; setting the render scale resizes once more.
    expect(resize).toHaveBeenCalledTimes(2);
  });

  it('shows a muted game as muted', () => {
    app.audio.toggleMute();
    app.showTitle();
    expect(el('footer.version').textContent).toContain('sound off');
    app.audio.toggleMute();
  });
});

describe('the HUD', () => {
  it('lets only a playing, unpaused human pick a weapon, and returns focus to the map', () => {
    const g = duel();
    const focus = vi.spyOn(page.canvas, 'focus');
    const select = vi.spyOn(g, 'selectWeapon');
    el('[data-weapon="grenade"]').click();
    expect(select).toHaveBeenCalledWith('grenade');
    expect(focus).toHaveBeenCalledTimes(1);
    app.pause();
    el('[data-weapon="shotgun"]').click();
    app.resume();
    app.demo = true;
    el('[data-weapon="shotgun"]').click();
    expect(select).toHaveBeenCalledTimes(1);
  });

  it('wakes the sound and clicks when its menu buttons are used', () => {
    duel();
    const unlock = vi.spyOn(app.audio, 'unlock');
    const play = vi.spyOn(app.audio, 'play');
    el('[data-menu="pause"]').click();
    expect(unlock).toHaveBeenCalled();
    expect(play).toHaveBeenCalledWith('click');
  });
});

describe('keys', () => {
  it.each(['Space', 'Tab', 'Backspace', 'Enter', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'])('%s is kept from scrolling the page', (code) => {
    duel();
    expect(press(code).defaultPrevented).toBe(true);
    release(code);
  });

  it('leave other keys to the browser, and wake the sound', () => {
    duel();
    const unlock = vi.spyOn(app.audio, 'unlock');
    expect(press('F5').defaultPrevented).toBe(false);
    expect(unlock).toHaveBeenCalled();
  });

  it.each([
    ['ArrowUp', 'up'],
    ['KeyS', 'down'],
  ] as const)('%s steers %s', (code, direction) => {
    const g = duel();
    press(code);
    step();
    expect(g.input[direction]).toBe(true);
    release(code);
  });

  it('do not steer the computer’s buddies', () => {
    const g = duel('ai');
    g.input.left = false;
    vi.spyOn(g, 'step').mockImplementation(() => undefined);
    press('ArrowLeft');
    step();
    expect(g.input.left).toBe(false);
    release('ArrowLeft');
  });

  it('releasing another key keeps the charge building', () => {
    const g = duel();
    press('Space');
    const fire = vi.spyOn(g, 'releaseFire');
    release('KeyA');
    expect(fire).not.toHaveBeenCalled();
    release('Space');
    expect(fire).toHaveBeenCalledTimes(1);
  });
});

describe('the pointer', () => {
  it('wakes the sound when it goes down', () => {
    duel();
    const unlock = vi.spyOn(app.audio, 'unlock');
    pointer('pointerdown', 0, 0);
    pointer('pointerup', 0, 0);
    expect(unlock).toHaveBeenCalled();
  });

  it.each<WeaponId>(['teleport', 'homing'])('shows the map cursor for the %s, measured from the canvas', (weapon) => {
    armed(weapon);
    offsetCanvas();
    pointer('pointermove', 300, 200);
    expect(world().setPointer).toHaveBeenLastCalledWith(200, 150);
  });

  it('shows no cursor for other weapons, while paused or in the computer’s turn', () => {
    const cursor = () => {
      pointer('pointermove', 300, 200);
      return world().setPointer.mock.lastCall;
    };
    armed('bazooka');
    expect(cursor()).toEqual([null]);
    armed('teleport');
    app.pause();
    expect(cursor()).toEqual([null]);
    app.resume();
    expect(cursor()).not.toEqual([null]);
    game().phase = 'settling';
    expect(cursor()).toEqual([null]);
    game().phase = 'aiming';
    vi.spyOn(game(), 'isHumanTurn', 'get').mockReturnValue(false);
    expect(cursor()).toEqual([null]);
  });

  it('tilts only a board that is being placed; otherwise the wheel zooms', () => {
    for (const weapon of ['bazooka', 'teleport'] as const) {
      armed(weapon);
      wheel();
      expect(world().zoom, weapon).toHaveBeenCalledWith(100);
      expect(world().rotatePlatform).not.toHaveBeenCalled();
    }
    armed('platform');
    wheel();
    expect(world().rotatePlatform).toHaveBeenCalledWith(100);
    expect(world().zoom).not.toHaveBeenCalled();
  });

  it('cannot zoom the demo', () => {
    app.showTitle();
    wheel();
    expect(world().zoom).not.toHaveBeenCalled();
  });

  it('can be used before there is a picture', () => {
    armed('platform');
    const { world: picture } = app;
    app.world = null;
    const errors = vi.fn();
    window.addEventListener('error', errors);
    pointer('pointermove', 10, 10);
    wheel();
    expect(() => {
      app.clickMap(1, 1);
    }).not.toThrow();
    expect(errors).not.toHaveBeenCalled();
    app.world = picture;
  });

  it.each([
    [5, 1],
    [6, 0],
  ])('after %d pixels of travel counts as %d clicks', (travel, clicks) => {
    armed('teleport');
    offsetCanvas();
    const click = vi.spyOn(app, 'clickMap');
    pointer('pointerdown', 300, 200);
    pointer('pointermove', 300 + travel, 200);
    pointer('pointerup', 300 + travel, 200);
    expect(click).toHaveBeenCalledTimes(clicks);
    if (clicks) expect(click).toHaveBeenCalledWith(200 + travel, 150);
  });

  it('adds up the travel of a drag in both directions', () => {
    armed('teleport');
    const click = vi.spyOn(app, 'clickMap');
    pointer('pointerdown', 300, 200);
    pointer('pointermove', 300, 202);
    pointer('pointermove', 302, 202);
    pointer('pointerup', 302, 202);
    expect(click).toHaveBeenCalledTimes(1);
  });
});

describe('locking a homing rocket', () => {
  /** One enemy at (20, 30), everybody else far away. */
  function range() {
    const g = armed('homing');
    const enemies = g.buddies.filter((b) => b.team !== g.activeTeam);
    for (const b of g.buddies) Object.assign(b.body, { x: 900, y: 900 });
    const [first, second] = enemies;
    Object.assign(first.body, { x: 20, y: 30 });
    const lock = vi.spyOn(g, 'targetBuddy');
    const clickBy = (dx: number, dy = 0) => {
      lock.mockClear();
      app.clickMap(20 * scale.value + dx, (30 + 0.35) * scale.value + dy);
      return lock.mock.calls.map(([id]) => id);
    };
    return { g, first, second, clickBy };
  }

  it('reaches 1.8 body radii from the middle of the body', () => {
    scale.value = 100;
    const { first, clickBy } = range();
    const reach = first.body.radius * 100 * 1.8;
    expect(clickBy(0, reach - 0.5)).toEqual([first.id]);
    expect(clickBy(0, -reach + 0.5)).toEqual([first.id]);
    expect(clickBy(reach + 0.5)).toEqual([]);
    expect(clickBy(0, reach + 0.5)).toEqual([]);
  });

  it('never reaches less than 18 pixels, that edge included', () => {
    const { first, clickBy } = range();
    expect(clickBy(18)).toEqual([first.id]);
    expect(clickBy(19)).toEqual([]);
  });

  it('keeps the first of two equally near, and passes over one without health', () => {
    const { first, second, clickBy } = range();
    Object.assign(second.body, { x: 20, y: 30 });
    expect(clickBy(3)).toEqual([first.id]);
    first.hp = 0;
    expect(clickBy(3)).toEqual([second.id]);
    first.hp = 100;
    first.alive = false;
    expect(clickBy(3)).toEqual([second.id]);
  });

  it('needs both sides of a body in front of the camera', () => {
    const { first, clickBy } = range();
    world().project.mockImplementation((x: number, y: number) => (x > first.body.x && x < 100 ? null : { x: x * 10, y: y * 10 }));
    expect(clickBy(0)).toEqual([]);
  });

  it('asks the name tags where they are on the page', () => {
    const { clickBy } = range();
    offsetCanvas();
    const tags = vi.spyOn(app.hud, 'buddyAt');
    clickBy(0);
    expect(tags).toHaveBeenCalledWith(20 * 10 + 100, 30.35 * 10 + 50);
  });
});
