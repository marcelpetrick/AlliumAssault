// SPDX-FileCopyrightText: 2026 Marcel Petrick <mail@marcelpetrick.it>
// SPDX-License-Identifier: GPL-3.0-or-later

import { vi } from 'vitest';

export interface Rect {
  fill: unknown;
  alpha: number;
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface Gradient {
  stops: [number, string][];
  addColorStop(at: number, colour: string): void;
}

/** A 2D context that remembers what was drawn on it, in place of a rasterizer. */
export class RecordingContext {
  fillStyle: unknown = '#000000';
  globalAlpha = 1;
  font = '';
  textAlign = 'start';
  readonly rects: Rect[] = [];
  readonly texts: { text: string; x: number; y: number }[] = [];
  readonly images: { data: Uint8ClampedArray; width: number; height: number }[] = [];

  fillRect(x: number, y: number, w: number, h: number): void {
    this.rects.push({ fill: this.fillStyle, alpha: this.globalAlpha, x, y, w, h });
  }
  clearRect(): void {
    this.rects.length = 0;
  }
  fillText(text: string, x: number, y: number): void {
    this.texts.push({ text, x, y });
  }
  createImageData(width: number, height: number) {
    return { width, height, data: new Uint8ClampedArray(width * height * 4) };
  }
  putImageData(image: { data: Uint8ClampedArray; width: number; height: number }): void {
    this.images.push(image);
  }
  createLinearGradient(): Gradient {
    const stops: [number, string][] = [];
    return { stops, addColorStop: (at, colour) => stops.push([at, colour]) };
  }
  createRadialGradient(): Gradient {
    return this.createLinearGradient();
  }
}

const contexts = new WeakMap<object, RecordingContext>();

export function contextOf(canvas: object): RecordingContext {
  const known = contexts.get(canvas);
  if (known) return known;
  const made = new RecordingContext();
  contexts.set(canvas, made);
  return made;
}

/** Give every canvas, on screen or not, a recording 2D context. */
export function installCanvas2d(): void {
  const getContext = function (this: object, kind: string) {
    return kind === '2d' ? contextOf(this) : null;
  };
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(getContext as never);
  if (typeof OffscreenCanvas !== 'undefined') vi.spyOn(OffscreenCanvas.prototype, 'getContext').mockImplementation(getContext as never);
}
