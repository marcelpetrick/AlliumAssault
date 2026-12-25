// SPDX-FileCopyrightText: 2026 Marcel Petrick <mail@marcelpetrick.it>
// SPDX-License-Identifier: GPL-3.0-or-later

/**
 * Writes the software bill of materials of a release, in SPDX 2.3 and CycloneDX 1.5 JSON.
 *
 *   node scripts/sbom.mjs allium-assault-1.2.3-web.zip
 *
 * Puts allium-assault-1.2.3.spdx.json and allium-assault-1.2.3.cdx.json next to the archive. Both
 * list what is compiled into the game: the runtime dependencies, not the build tools. `npm sbom`
 * reads them from the installed tree; this script then describes the game itself properly (npm takes
 * its CycloneDX name from the checkout directory and calls it a library in SPDX) and names the
 * archive with its SHA-256. It fails when a runtime dependency of the lockfile is missing from
 * either document, or is listed without a version, license or checksum.
 */
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';

const REPOSITORY = 'https://github.com/marcelpetrick/AlliumAssault';

const archive = process.argv[2];
if (!archive) throw new Error('usage: node scripts/sbom.mjs <release archive>');

const { name, version } = JSON.parse(readFileSync('package.json', 'utf8'));
const sha256 = createHash('sha256').update(readFileSync(archive)).digest('hex');
const download = `${REPOSITORY}/releases/download/v${version}/${basename(archive)}`;

const generate = (format) =>
  JSON.parse(execFileSync('npm', ['sbom', '--omit=dev', '--sbom-type=application', `--sbom-format=${format}`], { encoding: 'utf8', maxBuffer: 2 ** 26 }));

const spdx = generate('spdx');
// SPDX wants whole seconds; npm writes milliseconds, which the official validator rejects.
spdx.creationInfo.created = spdx.creationInfo.created.replace(/\.\d+Z$/, 'Z');
const game = spdx.packages.find((p) => p.SPDXID === spdx.documentDescribes[0]);
Object.assign(game, {
  packageFileName: basename(archive),
  primaryPackagePurpose: 'APPLICATION',
  supplier: 'Person: Marcel Petrick',
  downloadLocation: download,
  homepage: REPOSITORY,
  checksums: [{ algorithm: 'SHA256', checksumValue: sha256 }],
});

const cyclonedx = generate('cyclonedx');
Object.assign(cyclonedx.metadata.component, {
  name,
  hashes: [{ alg: 'SHA-256', content: sha256 }],
  externalReferences: [
    { type: 'distribution', url: download },
    { type: 'vcs', url: `${REPOSITORY}.git` },
  ],
});

/** Every package the lockfile installs for the game itself, as name@version. */
const expected = Object.entries(JSON.parse(readFileSync('package-lock.json', 'utf8')).packages)
  .filter(([path, entry]) => path !== '' && !entry.dev && !entry.devOptional)
  .map(([path, entry]) => `${path.replace(/^.*node_modules\//, '')}@${entry.version}`)
  .sort();

const listed = {
  SPDX: spdx.packages
    .filter((p) => p !== game && p.licenseDeclared && p.licenseDeclared !== 'NOASSERTION' && p.checksums?.length)
    .map((p) => `${p.name}@${p.versionInfo}`),
  CycloneDX: cyclonedx.components.filter((c) => c.licenses?.length && c.hashes?.length).map((c) => `${c.name}@${c.version}`),
};
for (const [format, found] of Object.entries(listed)) {
  if (found.sort().join() !== expected.join()) {
    throw new Error(`${format} lists [${found.join(', ')}] with license and checksum, the lockfile has [${expected.join(', ')}]`);
  }
}

for (const [extension, document] of [
  ['spdx', spdx],
  ['cdx', cyclonedx],
]) {
  const path = join(dirname(archive), `${name}-${version}.${extension}.json`);
  writeFileSync(path, `${JSON.stringify(document, null, 2)}\n`);
  console.log(`${path}: ${expected.length} runtime dependencies`);
}
