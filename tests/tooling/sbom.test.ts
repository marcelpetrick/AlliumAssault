// SPDX-FileCopyrightText: 2026 Marcel Petrick <mail@marcelpetrick.it>
// SPDX-License-Identifier: GPL-3.0-or-later

import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

interface Manifest {
  name: string;
  version: string;
  license: string;
  dependencies: Record<string, string>;
  devDependencies: Record<string, string>;
}
interface Spdx {
  spdxVersion: string;
  creationInfo: { created: string };
  documentDescribes: string[];
  packages: {
    SPDXID: string;
    name: string;
    versionInfo: string;
    packageFileName: string;
    primaryPackagePurpose?: string;
    licenseDeclared: string;
    checksums: { algorithm: string; checksumValue: string }[];
  }[];
}
interface CycloneDx {
  bomFormat: string;
  specVersion: string;
  metadata: { component: { name: string; version: string; type: string; hashes: { alg: string; content: string }[] } };
  components: { name: string; version: string; licenses: unknown[] }[];
}

const manifest = JSON.parse(readFileSync('package.json', 'utf8')) as Manifest;
const archive = `allium-assault-${manifest.version}-web.zip`;
const digest = createHash('sha256').update('the build').digest('hex');
let dir: string;

const read = (extension: string): unknown => JSON.parse(readFileSync(join(dir, `allium-assault-${manifest.version}.${extension}.json`), 'utf8'));

describe('the release bill of materials', () => {
  beforeAll(() => {
    dir = mkdtempSync(join(tmpdir(), 'sbom-'));
    writeFileSync(join(dir, archive), 'the build');
    const { status, stderr } = spawnSync(process.execPath, ['scripts/sbom.mjs', join(dir, archive)], { encoding: 'utf8' });
    expect(stderr).toBe('');
    expect(status).toBe(0);
  }, 60_000);

  afterAll(() => {
    rmSync(dir, { recursive: true, force: true });
  });

  it('describes the game and its archive in SPDX', () => {
    const { spdxVersion, creationInfo, documentDescribes, packages } = read('spdx') as Spdx;
    expect(spdxVersion).toBe('SPDX-2.3');
    // Fractions of a second are not valid SPDX.
    expect(creationInfo.created).toMatch(/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$/);
    const game = packages.find((p) => p.SPDXID === documentDescribes[0]);
    expect(game).toMatchObject({
      name: 'allium-assault',
      versionInfo: manifest.version,
      packageFileName: archive,
      primaryPackagePurpose: 'APPLICATION',
      licenseDeclared: manifest.license,
      checksums: [{ algorithm: 'SHA256', checksumValue: digest }],
    });
  });

  it('describes the game and its archive in CycloneDX', () => {
    const { bomFormat, specVersion, metadata } = read('cdx') as CycloneDx;
    expect([bomFormat, specVersion]).toEqual(['CycloneDX', '1.5']);
    expect(metadata.component).toMatchObject({
      name: 'allium-assault',
      version: manifest.version,
      type: 'application',
      hashes: [{ alg: 'SHA-256', content: digest }],
    });
  });

  it('lists every runtime dependency at its pinned version and no build tool', () => {
    const spdx = (read('spdx') as Spdx).packages.map((p) => [p.name, p.versionInfo]);
    const cyclonedx = (read('cdx') as CycloneDx).components.map((c) => [c.name, c.version]);
    for (const [name, version] of Object.entries(manifest.dependencies)) {
      expect(spdx).toContainEqual([name, version]);
      expect(cyclonedx).toContainEqual([name, version]);
    }
    const names = [...spdx, ...cyclonedx].map(([name]) => name);
    for (const tool of Object.keys(manifest.devDependencies)) expect(names).not.toContain(tool);
  });

  it('writes nothing without an archive to describe', () => {
    const before = readdirSync(dir);
    const { status, stderr } = spawnSync(process.execPath, ['scripts/sbom.mjs'], { encoding: 'utf8' });
    expect(status).not.toBe(0);
    expect(stderr).toContain('usage');
    expect(readdirSync(dir)).toEqual(before);
  });
});
