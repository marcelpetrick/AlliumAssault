// SPDX-FileCopyrightText: 2026 Marcel Petrick <mail@marcelpetrick.it>
// SPDX-License-Identifier: GPL-3.0-or-later

import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const dir = 'src/render';
const scattering = readdirSync(dir).filter((name) => readFileSync(`${dir}/${name}`, 'utf8').includes('.thinInstance'));

describe('thin instances', () => {
  it('are used for the scenery', () => {
    expect(scattering).toEqual(['decorations.ts', 'environment.ts']);
  });

  // Babylon leaves stubs on Mesh that do nothing and say nothing until this module is imported, so a
  // missing import passes the typecheck and only shows as a forest with one tree in it.
  it.each(scattering)('%s asks for the module that implements them', (name) => {
    expect(readFileSync(`${dir}/${name}`, 'utf8')).toContain("import '@babylonjs/core/Meshes/thinInstanceMesh';");
  });
});
