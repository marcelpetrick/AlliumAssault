// @vitest-environment happy-dom
// SPDX-FileCopyrightText: 2026 Marcel Petrick <mail@marcelpetrick.it>
// SPDX-License-Identifier: GPL-3.0-or-later

import { afterAll, expect, it, vi } from 'vitest';
import type { AlliumHook } from '../../src/main';
import { config, team } from '../helpers';
import { AppEngine, openPage, type Page } from '../support/headlessBrowser';
import { VIEW } from '../support/headlessEngine';
import { onceBeforeTests } from '../support/once';

vi.mock('@babylonjs/core/Engines/engine', async () => ({ Engine: (await import('../support/headlessBrowser')).AppEngine }));
vi.setConfig({ testTimeout: 60_000, hookTimeout: 60_000 });

let page: Page;
let hook: AlliumHook;

onceBeforeTests(async () => {
  page = openPage();
  await import('../../src/main');
  hook = (window as unknown as { __allium: AlliumHook }).__allium;
});
afterAll(() => {
  page.close();
});

it('boots into the title screen and is ready once the first frame is drawn', () => {
  expect(hook.state()).toMatchObject({ demo: true, screen: 'title' });
  expect(page.ui.querySelector('.title-screen')).not.toBeNull();
  expect(hook.ready).toBe(false);
  AppEngine.last.endFrame();
  expect(hook.ready).toBe(true);
});

it('lets the browser suite start, advance and freeze a match', () => {
  hook.startMatch(config([team('A', 1), team('B', 1)]));
  expect(hook.state()).toMatchObject({ demo: false, screen: null, phase: 'turnStart' });
  hook.fastForward(3);
  expect(hook.state().phase).toBe('aiming');
  const { frames } = hook.state();
  hook.stepFrames(2);
  hook.stepFrames(1, 0.01);
  expect(hook.state().frames).toBe(frames + 3);
  expect(hook.app.manual).toBe(true);
  hook.setManual(false);
  expect(hook.app.manual).toBe(false);
});

it('tells the browser suite where things are on screen', () => {
  hook.stepFrames(60);
  const [buddy] = hook.state().buddies;
  const at = hook.project(buddy.x, buddy.y)!;
  expect(at.x).toBeGreaterThan(0);
  expect(at.x).toBeLessThan(VIEW.width);
  expect(hook.strikeCursorScreen()).toBeNull();
  hook.app.world!.dispose();
  hook.app.world = null;
  expect([hook.project(buddy.x, buddy.y), hook.strikeCursorScreen()]).toEqual([null, null]);
});
