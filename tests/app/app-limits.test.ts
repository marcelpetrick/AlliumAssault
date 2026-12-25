// @vitest-environment happy-dom
// SPDX-FileCopyrightText: 2026 Marcel Petrick <mail@marcelpetrick.it>
// SPDX-License-Identifier: GPL-3.0-or-later

/** The app's frame loop, resets and event sounds on both sides of each limit. */

import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../../src/app';
import type { Game, GameEvent, MatchConfig } from '../../src/core/game';
import { query } from '../../src/ui/dom';
import { config, team } from '../helpers';
import { installCanvas2d } from '../support/canvas2d';
import { AppEngine, openPage, type Page } from '../support/headlessBrowser';
import { seedRandom } from '../support/random';
import { onceBeforeTests } from '../support/once';

vi.mock('@babylonjs/core/Engines/engine', async () => ({ Engine: (await import('../support/headlessBrowser')).AppEngine }));
// Nothing here looks at the picture, so the scene is a stand-in: building a real one takes a hundred
// times as long as anything under test.
vi.mock('../../src/render/world', () => ({
  World: class {
    readonly quality = 'low';
    readonly update = vi.fn();
    readonly render = vi.fn();
    readonly dispose = vi.fn();
    readonly handleEvents = vi.fn();
    readonly setPointer = vi.fn();
    readonly project = () => null;
  },
}));
vi.setConfig({ testTimeout: 60_000, hookTimeout: 60_000 });

const STEP = 1 / 60;
let page: Page;
let app: App;

const game = (): Game => app.game!;
const el = (selector: string) => query(page.ui, selector);
const press = (code: string) => window.dispatchEvent(new KeyboardEvent('keydown', { code, bubbles: true, cancelable: true }));
/** Run one frame too short for a step of the rules. */
const frame = () => {
  app.stepFrames(1, 0.0001);
};
/** Hand the app these events as if the rules had just reported them. */
const report = (...events: GameEvent[]) => {
  vi.spyOn(game(), 'drainEvents').mockReturnValueOnce(events);
  frame();
};

function duel(overrides: Partial<MatchConfig> = {}): Game {
  app.startMatch(config([team('Red', 2), team('Blue', 2)], { arsenal: 'infinite', ...overrides }));
  for (let k = 0; k < 40 && game().phase !== 'aiming'; k++) app.fastForward(0.1);
  expect(game().phase).toBe('aiming');
  return game();
}

onceBeforeTests(() => {
  page = openPage();
  app = new App(page.canvas, page.ui);
});
afterAll(() => {
  app.world?.dispose();
  page.close();
});
beforeEach(() => {
  installCanvas2d();
  seedRandom();
  app.speed = 1;
  app.manual = false;
  if (app.audio.muted) app.audio.toggleMute();
});
afterEach(() => {
  vi.restoreAllMocks();
});

describe('a new match', () => {
  it('starts with no held keys, no running sounds and a HUD of its own', () => {
    duel();
    press('ArrowRight');
    press('Space');
    app.stepFrames(3);
    expect(app.state().sound.charge).toBe(true);
    app.startMatch(config([team('Green', 1), team('Pink', 1)]));
    expect(app.state().sound.charge).toBe(false);
    expect(el('.turn-team').textContent).toBe('Green');
    app.stepFrames(1, STEP * 1.01);
    expect(game().input.right).toBe(false);
  });

  it('is what "Change setup" starts from afterwards', () => {
    duel({ turnTime: 30 });
    app.pause();
    el('[data-action="quit"]').click();
    el('[data-action="setup"]').click();
    expect(el('.on[data-action="turn"]').dataset.value).toBe('30');
  });

  it('sizes the drawing buffer again', () => {
    const resized = vi.spyOn(app.engine, 'setHardwareScalingLevel');
    app.startMatch(config([team('A', 1), team('B', 1)]));
    expect(resized).toHaveBeenCalled();
  });
});

describe('pause and resume', () => {
  it('lets go of every direction and hands the keyboard back', () => {
    const g = duel();
    Object.assign(g.input, { left: true, right: true, up: true, down: true });
    app.pause();
    expect(g.input).toMatchObject({ left: false, right: false, up: false, down: false });
    const focus = vi.spyOn(page.canvas, 'focus');
    app.resume();
    expect(focus).toHaveBeenCalledTimes(1);
  });
});

describe('time', () => {
  const taken = (run: () => void) => {
    const { time } = game();
    run();
    return Math.round((game().time - time) / STEP);
  };

  it('skips ahead by exactly the steps asked for, and reports what happened', () => {
    duel();
    expect(
      taken(() => {
        app.fastForward(3 * STEP);
      }),
    ).toBe(3);
    const heard = vi.spyOn(app.audio, 'play');
    vi.spyOn(game(), 'drainEvents').mockReturnValueOnce([{ type: 'suddenDeath', turn: 1 }]);
    app.fastForward(STEP);
    expect(heard).toHaveBeenCalledWith('siren');
    expect(el('.banner-title').textContent).toBe('Sudden Death!');
  });

  it('captures at thirty frames a second unless told otherwise', () => {
    duel();
    expect(
      taken(() => {
        app.stepFrames(1);
      }),
    ).toBe(2);
    expect(
      taken(() => {
        app.stepFrames(1, STEP);
      }),
    ).toBe(1);
  });

  it('advances by the real time between frames', () => {
    duel();
    app.manual = false;
    let now = 2e6;
    vi.spyOn(performance, 'now').mockImplementation(() => now);
    AppEngine.last.loop();
    now += 20;
    expect(
      taken(() => {
        AppEngine.last.loop();
      }),
    ).toBe(1);
    // Paused, a frame is due after exactly 1000 / 20 - 1 milliseconds.
    app.pause();
    const { frames } = app;
    now += 49;
    AppEngine.last.loop();
    expect(app.frames).toBe(frames + 1);
  });

  it('keeps a backlog of up to four steps', () => {
    duel();
    app.speed = 0;
    Reflect.set(app, 'accumulator', 4 * STEP);
    frame();
    app.speed = 1;
    expect(
      taken(() => {
        app.stepFrames(1, 0);
      }),
    ).toBe(4);
  });

  it('keeps the HUD clock current, and its announcements frozen while paused', () => {
    const g = duel();
    g.turnTimeLeft = 7.5;
    frame();
    expect(el('.timer-value').textContent).toBe('8');
    report({ type: 'suddenDeath', turn: 1 });
    app.pause();
    app.stepFrames(1, 10);
    expect(el('.banner').classList.contains('show')).toBe(true);
  });

  it('does without a picture until there is one', () => {
    duel();
    const { world } = app;
    app.world = null;
    expect(() => {
      app.stepFrames(1);
      vi.spyOn(game(), 'drainEvents').mockReturnValueOnce([{ type: 'suddenDeath', turn: 1 }]);
      app.fastForward(STEP);
    }).not.toThrow();
    app.world = world;
  });
});

describe('the demo behind the title', () => {
  const end = () => {
    const over = game();
    vi.spyOn(over, 'drainEvents').mockReturnValueOnce([{ type: 'gameOver', winner: 0 }]);
    // Four seconds pass to the last instant; the frame after that starts the next demo. Compared as
    // a truth value: printing two whole games on a failure takes minutes.
    app.stepFrames(4, 1);
    expect(game() === over).toBe(true);
    app.stepFrames(1, 0.001);
    expect(game() === over).toBe(false);
  };

  it('plays on after four seconds and redraws the title', () => {
    app.showTitle();
    press('KeyM');
    end();
    expect(app.state()).toMatchObject({ demo: true, screen: 'title' });
    expect(el('footer.version').textContent).toContain('sound off');
  });

  it('stays silent whatever its players are doing', () => {
    app.showTitle();
    const charge = vi.spyOn(app.audio, 'setCharge');
    Object.defineProperty(game(), 'charge', { get: () => 0.5, configurable: true });
    frame();
    expect(charge).not.toHaveBeenCalledWith(0.5);
  });
});

describe('a faction victory', () => {
  const win = (factions: string[] | undefined, tagTeams: boolean) => {
    app.startMatch(config([team('Red', 1), team('Blue', 1)], { tagTeams, factions }));
    game().winner = 1;
    game().winnerTeams = [1];
    game().phase = 'gameOver';
    report({ type: 'gameOver', winner: 1 });
    app.stepFrames(3, 1);
    return el('.victory h2').textContent;
  };

  it.each([
    [['', 'Bulbs'], true, 'Bulbs wins!'],
    [undefined, true, 'Faction 2 wins!'],
    [['', 'Bulbs'], false, 'Blue wins!'],
  ])('with factions %j and tag teams %s reads "%s"', (factions, tagTeams, heading) => {
    expect(win(factions, tagTeams)).toBe(heading);
  });
});

describe('how loud an event is', () => {
  it.each<[string, GameEvent, unknown[][]]>([
    ['the smallest big blast', { type: 'explosion', radius: 1.2, x: 1, y: 1 }, [['explosion', 1.2 / 2.8]]],
    ['a pop', { type: 'explosion', radius: 0.7, x: 1, y: 1 }, [['pop', 0.25]]],
    ['the largest puff', { type: 'explosion', radius: 0.5, x: 1, y: 1 }, []],
    ['a hard landing', { type: 'land', buddy: 1, speed: 9 }, [['land', 0.6]]],
    ['the hardest soft landing', { type: 'land', buddy: 1, speed: 5 }, []],
    ['a bounce', { type: 'bounce', speed: 6, x: 1, y: 1 }, [['bounce', 0.5]]],
  ])('%s', (_name, event, calls) => {
    duel();
    const play = vi.spyOn(app.audio, 'play');
    report(event);
    expect(play.mock.calls).toEqual(calls);
  });
});

describe('the sounds of what is going on', () => {
  it('roars like the torch while fuel sprays', () => {
    duel().phase = 'spraying';
    frame();
    expect(app.state().sound.torch).toBe(true);
  });

  it('gives a bazooka rocket its whistling voice', () => {
    const g = duel();
    const flights = vi.spyOn(app.audio, 'setFlights');
    g.pressFire();
    g.releaseFire();
    frame();
    expect(flights.mock.lastCall![0].map((f) => f.kind)).toEqual(['rocket']);
  });
});

describe('footsteps', () => {
  function walker() {
    const buddy = duel().activeBuddy!;
    const play = vi.spyOn(app.audio, 'play');
    const at = (x: number, walking = true, grounded = true) => {
      Object.assign(buddy, { walking });
      Object.assign(buddy.body, { x, grounded });
      frame();
      return play.mock.calls.filter(([sfx]) => sfx === 'step').length;
    };
    return at;
  }

  it('fall every 0.55 units walked', () => {
    const at = walker();
    expect([at(0), at(0.54), at(0.55)]).toEqual([0, 0, 1]);
  });

  it('need both walking and ground underfoot', () => {
    const at = walker();
    expect([at(0, false), at(5, false), at(10, true, false), at(15, true, false)]).toEqual([0, 0, 0, 0]);
  });

  it('start afresh after a halt', () => {
    const at = walker();
    expect([at(0), at(0, false), at(5), at(5.6)]).toEqual([0, 0, 0, 1]);
  });

  it('are silent without a walker', () => {
    const g = duel();
    g.activeBuddy = null;
    expect(frame).not.toThrow();
  });
});

describe('what the test hook reports', () => {
  it('passes the match on', () => {
    const g = duel();
    Object.assign(g, { wind: 0.4, waterRising: true });
    vi.spyOn(g, 'charge', 'get').mockReturnValue(0.3);
    vi.spyOn(g, 'strikeDir', 'get').mockReturnValue(-1);
    vi.spyOn(g, 'choosingApproach', 'get').mockReturnValue(true);
    g.turnTimeLeft = 12;
    g.terrain.waterLevel = 3;
    expect(app.state()).toMatchObject({
      turnTimeLeft: 12,
      activeTeam: g.activeTeam,
      activeBuddy: g.activeBuddy!.name,
      humanTurn: true,
      charge: 0.3,
      wind: 0.4,
      strikeDir: -1,
      choosingApproach: true,
      terrainRevision: g.terrain.revision,
      waterLevel: 3,
      waterRising: true,
    });
    g.activeBuddy = null;
    expect(app.state().activeBuddy).toBeNull();
  });

  it('has neutral answers before there is a match', () => {
    const { game: match, world } = app;
    app.game = null;
    app.world = null;
    expect(app.state()).toMatchObject({
      phase: null,
      turn: 0,
      turnTimeLeft: 0,
      activeTeam: -1,
      activeBuddy: null,
      humanTurn: false,
      charge: null,
      wind: 0,
      strikeDir: 1,
      choosingApproach: false,
      platforms: [],
      winnerTeams: [],
      graves: [],
      terrainRevision: 0,
      waterLevel: 0,
      waterRising: false,
    });
    app.game = match;
    app.world = world;
  });
});

describe('the drawing buffer at full quality', () => {
  it('never exceeds its pixel budget', () => {
    app.world!.dispose();
    page.close();
    page = openPage('');
    app = new App(page.canvas, page.ui);
    Object.defineProperty(page.canvas, 'clientWidth', { value: 4000, configurable: true });
    Object.defineProperty(page.canvas, 'clientHeight', { value: 2100, configurable: true });
    vi.spyOn(window, 'devicePixelRatio', 'get').mockReturnValue(3);
    window.dispatchEvent(new Event('resize'));
    // Two device pixels each way, shrunk until 8.3 million remain.
    expect(app.engine.getHardwareScalingLevel()).toBeCloseTo(Math.sqrt((4000 * 2100 * 4) / 8_300_000) / 2, 6);
  });
});
