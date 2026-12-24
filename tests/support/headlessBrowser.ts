// SPDX-FileCopyrightText: 2026 Marcel Petrick <mail@marcelpetrick.it>
// SPDX-License-Identifier: GPL-3.0-or-later

import { vi } from 'vitest';
import { installCanvas2d } from './canvas2d';
import { HeadlessEngine, viewCanvas } from './headlessEngine';
import { seedRandom } from './random';
import { FakeAudioContext } from './webAudio';

/**
 * Stands in for Babylon's `Engine` where the app creates one. The render loop is kept instead of
 * run, so a test decides when the browser draws a frame.
 */
export class AppEngine extends HeadlessEngine {
  static last: AppEngine;
  loop: () => void = () => undefined;

  constructor(canvas: HTMLCanvasElement) {
    super(canvas);
    AppEngine.last = this;
  }

  override runRenderLoop(loop: () => void): void {
    this.loop = loop;
  }
}

export interface Page {
  canvas: HTMLCanvasElement;
  ui: HTMLElement;
  /** Take the page down again: window listeners would otherwise outlive it and answer for it. */
  close(): void;
}

/** The markup of index.html in a browser without GPU, sound card or luck. */
export function openPage(search = '?quality=low'): Page {
  installCanvas2d();
  seedRandom();
  localStorage.clear();
  FakeAudioContext.reset();
  vi.stubGlobal('AudioContext', FakeAudioContext);
  history.replaceState(null, '', `/${search}`);
  document.body.innerHTML = '<canvas id="stage" tabindex="0"></canvas><div id="ui"></div>';
  const [canvas] = document.getElementsByTagName('canvas');
  viewCanvas(canvas);
  const undo: (() => void)[] = [];
  const add = window.addEventListener.bind(window);
  const spy = vi.spyOn(window, 'addEventListener').mockImplementation((type: string, listener: unknown, options?: unknown) => {
    add(type, listener as EventListener, options as AddEventListenerOptions);
    undo.push(() => {
      window.removeEventListener(type, listener as EventListener);
    });
  });
  return {
    canvas,
    ui: document.getElementById('ui')!,
    close: () => {
      for (const remove of undo) remove();
      spy.mockRestore();
      AppEngine.last.dispose();
      document.body.innerHTML = '';
      vi.unstubAllGlobals();
      vi.restoreAllMocks();
    },
  };
}
