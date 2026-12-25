// @vitest-environment happy-dom
// SPDX-FileCopyrightText: 2026 Marcel Petrick <mail@marcelpetrick.it>
// SPDX-License-Identifier: GPL-3.0-or-later

import type { DirectionalLight } from '@babylonjs/core/Lights/directionalLight';
import type { HemisphericLight } from '@babylonjs/core/Lights/hemisphericLight';
import type { CascadedShadowGenerator } from '@babylonjs/core/Lights/Shadows/cascadedShadowGenerator';
import { GlowLayer } from '@babylonjs/core/Layers/glowLayer';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { DefaultRenderingPipeline } from '@babylonjs/core/PostProcesses/RenderPipeline/Pipelines/defaultRenderingPipeline';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Game, GameEvent } from '../../src/core/game';
import type { WeaponId } from '../../src/core/weapons';
import { Effects } from '../../src/render/effects';
import { onViewRay } from '../../src/render/geometry';
import { THEMES } from '../../src/render/themes';
import { World } from '../../src/render/world';
import type { Quality } from '../../src/render/quality';
import { flatGame, runUntil, team } from '../helpers';
import { installCanvas2d } from '../support/canvas2d';
import { HeadlessEngine, VIEW } from '../support/headlessEngine';
import { partsList, xyz } from '../support/looks';

/** The scenery has tests of its own; here it only has to be told what is going on. */
const scenery = vi.hoisted(() => {
  const calls: Record<string, unknown[][]> = {};
  const stub = (name: string, ...methods: string[]) => {
    const note =
      (method: string) =>
      (...given: unknown[]) => {
        (calls[`${name}.${method}`] ??= []).push(given);
      };
    // Called with `new`: whatever it returns takes the place of the instance.
    return function (...args: unknown[]) {
      note('new')(...args);
      return Object.fromEntries(methods.map((method) => [method, note(method)]));
    };
  };
  return { calls, stub };
});
vi.mock('../../src/render/terrainView', () => ({ TerrainView: scenery.stub('terrain', 'update', 'dispose') }));
vi.mock('../../src/render/platformView', () => ({ PlatformView: scenery.stub('platforms', 'update', 'dispose') }));
vi.mock('../../src/render/environment', () => ({ Environment: scenery.stub('environment', 'update', 'dispose') }));
vi.mock('../../src/render/decorations', () => ({ Decorations: scenery.stub('decorations', 'clearAround', 'dispose') }));

let engine: HeadlessEngine;
let game: Game;
let world: World;
let jitter: number[];

const near = (...values: number[]) => values.map((v) => expect.closeTo(v, 4) as number);
const start = (quality: Quality = 'low') => {
  for (const key of Object.keys(scenery.calls)) scenery.calls[key] = [];
  world = new World(engine, game, THEMES.meadow, quality);
};
const send = (...events: GameEvent[]) => {
  world.handleEvents(events);
};
/**
 * Where the camera is being drawn to, from one step of its easing. Following something quick it
 * covers 1 - e^-0.5 of the way in a tenth of a second, otherwise 1 - e^-0.3.
 */
const drawnTo = (rate: 5 | 3 = 5) => {
  const from = world.focusPoint;
  world.update(0.1);
  const share = 1 - Math.exp(-0.1 * rate);
  return [(world.focusPoint.x - from.x) / share + from.x, (world.focusPoint.y - from.y) / share + from.y];
};
const buddy = () => {
  const { x, y } = game.activeBuddy!.body;
  return near(x, y);
};
const blast = (x: number, y: number, radius: number): GameEvent => ({ type: 'explosion', x, y, radius });

beforeAll(() => {
  engine = new HeadlessEngine();
});
afterAll(() => {
  engine.dispose();
});
beforeEach(() => {
  installCanvas2d();
  jitter = [];
  vi.spyOn(Math, 'random').mockImplementation(() => jitter.shift() ?? 0.5);
  game = flatGame([30, 60, 90], [team('A', 2), team('B', 1)], { arsenal: 'infinite' });
  runUntil(game, () => game.phase === 'aiming');
  start();
});
afterEach(() => {
  world.dispose();
  vi.restoreAllMocks();
});

describe('the set', () => {
  it('opens on the whole map from 80 away, with no controls of the engine’s own', () => {
    const middle = [game.terrain.width / 2, game.terrain.height * 0.4];
    expect([world.focusPoint.x, world.focusPoint.y]).toEqual(middle);
    expect(xyz(world.camera.position)).toEqual([...middle, -80].map((v) => Math.round(v * 1000) / 1000));
    expect([world.camera.name, Object.keys(world.camera.inputs.attached)]).toEqual(['camera', []]);
    // With nobody to look at it stays there.
    vi.spyOn(game, 'activeBuddy', 'get').mockReturnValue(null);
    world.update(1);
    expect([world.focusPoint.x, world.focusPoint.y]).toEqual(middle);
  });

  it('is lit by the sky and by a sun far up its own direction', () => {
    const sky = world.scene.getLightByName('ambient') as HemisphericLight;
    const sun = world.scene.getLightByName('sun') as DirectionalLight;
    expect(xyz(sky.direction)).toEqual([0.2, 1, -0.4]);
    // -0.45 / -0.8 / 0.55 brought to length one, 150 units back from the middle of the map.
    const length = Math.hypot(0.45, 0.8, 0.55);
    const { width, height } = game.terrain;
    expect(sun.position.asArray()).toEqual(near(width / 2 + (150 * 0.45) / length, height / 2 + (150 * 0.8) / length, (-150 * 0.55) / length));
  });

  it('casts steady shadows of single meshes on full graphics', () => {
    world.dispose();
    start('high');
    const shadows = world.scene.getLightByName('sun')!.getShadowGenerator() as CascadedShadowGenerator;
    expect(shadows.stabilizeCascades).toBe(true);
    const addCaster = scenery.calls['terrain.new'][0][3] as (mesh: Mesh) => void;
    const [parent, child] = ['parent', 'child'].map((name) => new Mesh(name, world.scene));
    child.parent = parent;
    addCaster(parent);
    const casting = shadows.getShadowMap()!.renderList!.map((m) => m.name);
    expect([casting.includes('parent'), casting.includes('child')]).toEqual([true, false]);
  });

  it('has bloom only on full graphics, and the same grading on both', () => {
    const post = () => {
      const [pipeline] = world.scene.postProcessRenderPipelineManager.supportedPipelines;
      if (!(pipeline instanceof DefaultRenderingPipeline)) throw new TypeError('no default pipeline');
      const { imageProcessing: grading } = pipeline;
      return [pipeline._name, pipeline.bloomEnabled, pipeline.fxaaEnabled, grading.toneMappingEnabled, grading.vignetteEnabled];
    };
    expect(post()).toEqual(['post', false, true, true, true]);
    world.dispose();
    start('high');
    expect(post()).toEqual(['post', true, true, true, true]);
  });

  it('lets the marker and the aiming aids glow, and nothing that did not ask for it', () => {
    const [glow] = world.scene.effectLayers;
    if (!(glow instanceof GlowLayer)) throw new TypeError('no glow layer');
    const glows = (name: string) => glow.hasMesh(world.scene.getMeshByName(name)!);
    expect(['marker', 'reticle', 'strikeBeam', 'bulb'].map(glows)).toEqual([true, true, false, false]);
    expect([glow.name, glow.blurKernelSize]).toEqual(['glow', 32]);
  });

  it('is struck completely', () => {
    world.dispose();
    const struck = ['terrain', 'platforms', 'decorations', 'environment'].map((name) => scenery.calls[`${name}.dispose`].length);
    expect(struck).toEqual([1, 1, 1, 1]);
    start();
  });
});

describe('every frame', () => {
  it('the marker bobs and turns above the active buddy', () => {
    world.update(Math.PI / 10);
    const marker = world.scene.getMeshByName('marker')!;
    const { x, y } = game.activeBuddy!.body;
    expect(marker.position.asArray()).toEqual(near(x, y + 2.35 + 0.18, 0));
    expect(marker.rotation.y).toBeCloseTo(Math.PI / 4, 6);
    // Upside down: a point below and half a unit across on top.
    expect(partsList([marker])[0]).toMatch(/^marker \| 0\.5 0\.55 0\.5 \| .* \| markerMat$/);
    expect(marker.isPickable).toBe(false);
  });

  it('buddies and scenery hear about it', () => {
    const [first] = game.buddies;
    first.body.x = 33;
    world.update(0.25);
    expect(world.scene.getTransformNodeByName(`buddy-${first.id}`)!.position.x).toBe(33);
    const [[time, eye, dt, water]] = scenery.calls['environment.update'];
    expect([time, eye === world.camera.position, dt, water]).toEqual([0.25, true, 0.25, game.terrain.waterLevel]);
  });

  it('the camera backs away and eases in on its distance', () => {
    world.update(0.1);
    const distance = 80 - 50 * (1 - Math.exp(-0.25));
    expect(world.camera.position.z).toBeCloseTo(-distance, 5);
    expect(world.camera.position.y).toBeCloseTo(world.focusPoint.y + distance / 5, 5);
  });

  it('a blast shakes the camera more than what it looks at', () => {
    const aim = vi.spyOn(world.camera, 'setTarget');
    send(blast(30, 20, 5));
    jitter = [0.75, 0.25];
    // The dice are read by the camera last; the sparks have been rolled already.
    world.update(0);
    // Half of the full swing either way: 0.25 + 5 x 0.15 = 1.
    const { x, y } = world.focusPoint;
    expect([world.camera.position.x - x, world.camera.position.y - y - 16]).toEqual(near(0.25, -0.25));
    const target = aim.mock.lastCall![0];
    expect([target.x - x, target.y - y]).toEqual(near(0.125, 1 - 0.125));
  });
});

describe('what the camera looks at', () => {
  it('the active buddy, without haste', () => {
    expect(drawnTo(3)).toEqual(buddy());
  });

  it('anything in flight, quickly', () => {
    game.projectiles.push({ id: 9, weapon: 'grenade', x: 100, y: 40, vx: 0, vy: 0, radius: 0.2, bounces: 0, fuse: 3, age: 0, owner: 1 });
    expect(drawnTo()).toEqual(near(100, 40));
  });

  it.each<[string, GameEvent, [number, number]]>([
    ['a blast', blast(100, 30, 1.6), [100, 30]],
    ['a buddy batted away', { type: 'punch', weapon: 'bat', buddy: 1, x: 70, y: 21, dx: 1, dy: 0, hit: true }, [78, 24]],
    ['a strike', { type: 'airstrike', weapon: 'airstrike', plane: false, target: 90, ground: 20, dir: 1, altitude: 60, startX: 0, speed: 30 }, [90, 32]],
    ['napalm catching fire', { type: 'ignite', x: 90, y: 25, flames: 4 }, [90, 26]],
    ['a teleport', { type: 'teleport', weapon: 'teleport', buddy: 1, fromX: 10, fromY: 21, x: 40, y: 27 }, [40, 27]],
    ['rising water', { type: 'waterRise', level: 20, x: 15 }, [15, 22]],
    ['a new crate', { type: 'crateSpawn', crate: 1, x: 110, y: 40 }, [110, 40]],
  ])('%s', (_name, event, at) => {
    send(event);
    expect(drawnTo()).toEqual(near(...at));
  });

  it('no pop of 1.5 or less', () => {
    send(blast(100, 30, 1.5));
    expect(drawnTo(3)).toEqual(buddy());
  });

  it('a blast for 1.8 s, or until the next turn starts', () => {
    send(blast(100, 30, 3));
    world.update(1.7);
    expect(drawnTo(3)).toEqual(buddy());
    send(blast(100, 30, 3), { type: 'turnStart', team: 0, buddy: 1 });
    expect(drawnTo(3)).toEqual(buddy());
  });

  it('the buddy again as soon as a turn starts, even after a drag', () => {
    world.pan(-50, 0);
    send({ type: 'turnStart', team: 0, buddy: 1 });
    expect(drawnTo(3)).toEqual(buddy());
  });

  it('water at once, even after a drag', () => {
    world.pan(-50, 0);
    send({ type: 'waterRise', level: 20, x: 15 });
    expect(drawnTo()).toEqual(near(15, 22));
  });

  it('what was dragged into view for four seconds', () => {
    vi.spyOn(game, 'activeBuddy', 'get').mockReturnValue(game.buddies[1]);
    world.pan(1e6, -1e6);
    // The goal stops five units outside the map and three above the sea.
    expect(drawnTo(3)).toEqual(near(-5, game.terrain.waterLevel + 3));
    world.pan(1e6, -1e6);
    const { x } = world.focusPoint;
    world.update(3.9);
    expect(world.focusPoint.x).toBeLessThan(x);
  });

  it('what a drag pulls under it: a quarter of the screen moves the view by a quarter of what it shows', () => {
    const { x, y } = world.focusPoint;
    // From 80 away with a lens of 0.72 rad the screen is 2 x 80 x tan 0.36 high.
    const seen = 160 * Math.tan(0.36);
    world.pan(VIEW.height / 4, VIEW.height / 8);
    expect(drawnTo(3)).toEqual(near(x - seen / 4, y + seen / 8));
  });

  it('the same stretch of a drag on a high-density screen, which renders several pixels for each of it', () => {
    const { x, y } = world.focusPoint;
    const seen = 160 * Math.tan(0.36);
    // Twice the density: the canvas is as large as before, so half as many CSS pixels cover it.
    vi.spyOn(world.scene.getEngine(), 'getHardwareScalingLevel').mockReturnValue(0.5);
    world.pan(VIEW.height / 8, VIEW.height / 16);
    expect(drawnTo(3)).toEqual(near(x - seen / 4, y + seen / 8));
  });

  it('a doomed buddy calmly, a tumbling one quickly, and nothing new once the match is over', () => {
    const [, second, third] = game.buddies;
    game.phase = 'deaths';
    third.hp = 0;
    expect(drawnTo(3)).toEqual(near(third.body.x, third.body.y));
    game.phase = 'settling';
    second.body.vx = 9;
    expect(drawnTo()).toEqual(near(second.body.x, second.body.y));
    second.body.vx = 0;
    game.phase = 'gameOver';
    expect(drawnTo(3)).toEqual(near(second.body.x, second.body.y));
  });
});

describe('events', () => {
  it('a blast looks for ground on two circles just outside its crater', () => {
    const asked = vi.spyOn(game.terrain, 'isSolid').mockReturnValue(false);
    send(blast(60, 30, 2));
    const reach = asked.mock.calls.map(([x, y]) => Math.round(Math.hypot(x - 60, y - 30) * 1000) / 1000);
    expect(reach).toEqual([...Array<number>(8).fill(2.4), ...Array<number>(8).fill(3.2)]);
    expect(new Set(asked.mock.calls.map(([x, y]) => `${x.toFixed(3)} ${y.toFixed(3)}`)).size).toBe(16);
  });

  it('napalm burns the plants within two units', () => {
    send({ type: 'ignite', x: 90, y: 25, flames: 4 });
    expect(scenery.calls['decorations.clearAround']).toEqual([[90, 25, 2]]);
  });

  it('punches and arriving crates sparkle', () => {
    const punch = vi.spyOn(Effects.prototype, 'punch');
    const teleport = vi.spyOn(Effects.prototype, 'teleport');
    send({ type: 'punch', weapon: 'punch', buddy: 1, x: 70, y: 21, dx: 1, dy: 0, hit: true }, { type: 'crateSpawn', crate: 1, x: 110, y: 40 });
    expect(punch.mock.calls).toEqual([[70, 21]]);
    expect(teleport.mock.calls).toEqual([[110, 40]]);
  });

  it('a strike keeps the view wide for 4.5 s and not a moment longer', () => {
    const before = world.zoomDistance;
    send({ type: 'airstrike', weapon: 'airstrike', plane: false, target: 90, ground: 20, dir: 1, altitude: 60, startX: 0, speed: 30 });
    world.update(2);
    expect(world.zoomDistance).toBe(44);
    world.update(2.5);
    expect(world.zoomDistance).toBe(44);
    world.update(0.01);
    expect(world.zoomDistance).toBe(before);
  });
});

describe('map cursors', () => {
  const shown = () => {
    const strike = vi.spyOn(Effects.prototype, 'setStrikeCursor');
    const teleport = vi.spyOn(Effects.prototype, 'setTeleportCursor');
    world.setPointer(900, 200);
    world.update(0);
    return { strike: strike.mock.lastCall![0], teleport: teleport.mock.lastCall!.slice(0, 2) };
  };
  const nothing = { strike: null, teleport: [null, false] };

  it.each<WeaponId>(['airstrike', 'teleport', 'homing'])('%s shows none unless a human is aiming', (weapon) => {
    game.weapon = weapon;
    game.homingTarget = game.buddies[2].id;
    game.phase = 'settling';
    expect(shown()).toEqual(nothing);
    game.phase = 'aiming';
    vi.spyOn(game, 'isHumanTurn', 'get').mockReturnValue(false);
    expect(shown()).toEqual(nothing);
  });

  it('other weapons show none either, not even with a target still locked', () => {
    game.weapon = 'bazooka';
    game.homingTarget = game.buddies[2].id;
    expect(shown()).toEqual(nothing);
  });

  it('a teleport cross is drawn on the line of sight, in front of the point it means', () => {
    game.weapon = 'teleport';
    const { teleport } = shown();
    world.scene.updateTransformMatrix(true);
    const { x, y } = onViewRay(world.camera.globalPosition, world.pick(900, 200)!, -0.6);
    expect(teleport[0]).toEqual({ x: expect.closeTo(x, 3) as number, y: expect.closeTo(y, 3) as number });
  });
});

describe('the board preview', () => {
  const preview = () => {
    world.setPointer(600, 200);
    world.update(0);
    return scenery.calls['platforms.update'].at(-1)!;
  };

  it('is shown to a human who is about to place a board', () => {
    game.weapon = 'platform';
    const shown = preview();
    // Under the mouse as it is now that the camera has moved.
    const { x, y } = world.pick(600, 200)!;
    expect(shown).toEqual([{ x: expect.closeTo(x, 3) as number, y: expect.closeTo(y, 3) as number, angle: 0 }, game.buddies.map((b) => b.body)]);
  });

  it.each<[string, () => void]>([
    ['with another weapon', () => (game.weapon = 'bazooka')],
    ['when it is too late to aim', () => (game.phase = 'settling')],
    ['to anybody watching the computer', () => vi.spyOn(game, 'isHumanTurn', 'get').mockReturnValue(false)],
  ])('is not shown %s', (_name, change) => {
    game.weapon = 'platform';
    change();
    expect(preview()).toEqual([null, []]);
  });
});

it('nothing right in front of the lens has a place on screen', () => {
  world.update(0.1);
  world.scene.updateTransformMatrix(true);
  const { x, y, z } = world.camera.position;
  expect(world.project(x, y - 0.02, z + 0.1)).toBeNull();
  expect(world.project(world.focusPoint.x, world.focusPoint.y)).not.toBeNull();
});
