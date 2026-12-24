// SPDX-FileCopyrightText: 2026 Marcel Petrick <mail@marcelpetrick.it>
// SPDX-License-Identifier: GPL-3.0-or-later

import { NullEngine, NullEngineOptions } from '@babylonjs/core/Engines/nullEngine';
import { InternalTexture, InternalTextureSource } from '@babylonjs/core/Materials/Textures/internalTexture';
import { Logger } from '@babylonjs/core/Misc/logger';

export const VIEW = { width: 1280, height: 720 };

/**
 * Babylon's NullEngine runs the real scene graph, cameras, particles and materials without a GPU.
 * It leaves out the depth textures shadow maps ask for and reports no canvas; both are filled in
 * here so the renderer can be built at either quality and can map CSS pixels to the world.
 */
export class HeadlessEngine extends NullEngine {
  constructor(private readonly canvas: HTMLCanvasElement = viewCanvas()) {
    Logger.LogLevels = Logger.ErrorLogLevel | Logger.WarningLogLevel;
    super(Object.assign(new NullEngineOptions(), { renderWidth: VIEW.width, renderHeight: VIEW.height }));
    this._features.supportCSM = true;
  }

  override getRenderingCanvas(): HTMLCanvasElement {
    return this.canvas;
  }

  /** NullEngine always answers 1, whatever was set. */
  override getHardwareScalingLevel(): number {
    return this._hardwareScalingLevel;
  }

  override _createDepthStencilTexture(size: number | { width: number; height: number }): InternalTexture {
    const texture = new InternalTexture(this, InternalTextureSource.DepthStencil);
    texture.width = typeof size === 'number' ? size : size.width;
    texture.height = typeof size === 'number' ? size : size.height;
    texture.isReady = true;
    return texture;
  }
}

/** A canvas laid out at the size of the view; a DOM without layout reports zero for every element. */
export function viewCanvas(canvas = document.createElement('canvas')): HTMLCanvasElement {
  Object.defineProperty(canvas, 'clientWidth', { value: VIEW.width, configurable: true });
  Object.defineProperty(canvas, 'clientHeight', { value: VIEW.height, configurable: true });
  return canvas;
}
