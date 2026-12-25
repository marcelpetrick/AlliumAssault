// SPDX-FileCopyrightText: 2026 Marcel Petrick <mail@marcelpetrick.it>
// SPDX-License-Identifier: GPL-3.0-or-later

/**
 * What is mutated, and how that work is divided. Nothing here runs a mutant: the instrumenter only
 * parses the sources and lists the changes it would make.
 *
 *   node scripts/mutation-plan.mjs 12    print the mutants per file and per shard
 */
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * Files and directories under mutation: everything the game ships, like the coverage scope. The
 * shards, the completeness check and the score all follow this list.
 */
export const MUTATION_SCOPE = ['src'];

/** Mutants per contiguous piece of a file: small enough to spread a big module over all shards. */
const CHUNK_SIZE = 40;

/** Every TypeScript source in scope, as repository-relative paths with forward slashes. */
export function scopeFiles(scope = MUTATION_SCOPE) {
  return scope
    .flatMap((entry) =>
      statSync(entry).isDirectory()
        ? readdirSync(entry, { recursive: true, encoding: 'utf8' })
            .filter((name) => name.endsWith('.ts') && !name.endsWith('.d.ts'))
            .map((name) => join(entry, name).replaceAll('\\', '/'))
        : [entry],
    )
    .sort();
}

/** List every mutant StrykerJS generates for `files`; lines and columns count from 1, as in a report. */
export async function listMutants(files = scopeFiles(), mutate = () => true) {
  const { Instrumenter } = await import('@stryker-mutator/instrumenter');
  const logger = { debug: () => undefined, info: () => undefined, warn: console.warn, isDebugEnabled: () => false };
  const input = files.map((name) => ({ name, mutate: mutate(name), content: readFileSync(name, 'utf8') }));
  const { mutants } = await new Instrumenter(logger).instrument(input, { plugins: null, excludedMutations: [], ignorers: [] });
  const position = ({ line, column }) => ({ line: line + 1, column: column + 1 });
  return mutants.map((m) => ({
    file: m.fileName,
    mutatorName: m.mutatorName,
    replacement: m.replacement,
    location: { start: position(m.location.start), end: position(m.location.end) },
  }));
}

/** Identity of a mutant across runs: ids are only unique within one report. */
export function mutantKey(file, { mutatorName, replacement, location: { start, end } }) {
  return JSON.stringify([file, start.line, start.column, end.line, end.column, mutatorName, replacement]);
}

/**
 * Divide the mutants into `total` lists of `file:first-last` line ranges.
 *
 * StrykerJS drops a mutant that is not entirely inside a range, so a file is only ever cut where no
 * mutant spans the cut: every mutant lands in exactly one shard. Pieces are dealt out in turn, which
 * gives each shard the same mix of cheap and expensive modules.
 */
export function planShards(mutants, total) {
  const byFile = Map.groupBy(mutants, (m) => m.file);
  const chunks = [];
  for (const [file, own] of byFile) {
    const sorted = own.toSorted((a, b) => a.location.start.line - b.location.start.line);
    let first = 1;
    let reach = 0;
    let count = 0;
    for (const { location } of sorted) {
      if (count >= CHUNK_SIZE && location.start.line > reach) {
        chunks.push({ range: `${file}:${first}-${reach}`, count });
        first = reach + 1;
        count = 0;
      }
      reach = Math.max(reach, location.end.line);
      count++;
    }
    chunks.push({ range: `${file}:${first}-${reach}`, count });
  }
  const shards = Array.from({ length: total }, () => ({ ranges: [], count: 0 }));
  // Largest piece first, always to the emptiest shard.
  for (const chunk of chunks.toSorted((a, b) => b.count - a.count)) {
    const shard = shards.reduce((least, s) => (s.count < least.count ? s : least));
    shard.ranges.push(chunk.range);
    shard.count += chunk.count;
  }
  return shards;
}

/** Parse `MUTATION_SHARD`, for example `3/12`. */
export function parseShard(text) {
  const match = /^([1-9]\d*)\/([1-9]\d*)$/.exec(text);
  if (!match || Number(match[1]) > Number(match[2])) throw new Error(`MUTATION_SHARD must look like 3/12, got "${text}"`);
  return { index: Number(match[1]), total: Number(match[2]) };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const mutants = await listMutants();
  for (const [file, own] of Map.groupBy(mutants, (m) => m.file)) console.log(`${String(own.length).padStart(6)}  ${file}`);
  console.log(`${String(mutants.length).padStart(6)}  total`);
  for (const [k, shard] of planShards(mutants, Number(process.argv[2] ?? 1)).entries()) {
    console.log(`shard ${k + 1}: ${shard.count} mutants in ${shard.ranges.length} ranges`);
  }
}
