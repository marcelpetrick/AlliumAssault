// SPDX-FileCopyrightText: 2026 Marcel Petrick <mail@marcelpetrick.it>
// SPDX-License-Identifier: GPL-3.0-or-later

/** Writes a fake Web Audio graph down as one line per source, so a sound's recipe can be compared. */

import { FakeAudioContext, FakeNode, FakeParam } from './webAudio';

const PARAMS = ['frequency', 'detune', 'Q', 'gain'] as const;

const num = (v: number) => String(Math.round(v * 10000) / 10000);

/** `=v` for a value assigned directly, then each scheduled call as `method value@time`. */
const param = (p: FakeParam): string =>
  p.events.length
    ? p.events.map(([method, value, time, constant]) => `${method} ${num(value)}@${num(time)}${constant === undefined ? '' : `~${num(constant)}`}`).join(', ')
    : `=${num(p.value)}`;

/** The usual pluck: silent, up to the peak a hundredth later, back to silence at the end. */
function envelope(node: FakeNode): string | null {
  const [a, b, c] = node.gain.events;
  if (node.gain.events.length !== 3) return null;
  const shaped = a[0] === 'set' && b[0] === 'exp' && c[0] === 'exp' && a[1] === 0.0001 && c[1] === 0.0001 && num(b[2] - a[2]) === '0.01';
  return shaped ? `env ${num(b[1])} ${num(a[2])}..${num(c[2])}` : null;
}

function settings(node: FakeNode): string {
  const env = node.kind === 'gain' ? envelope(node) : null;
  if (env) return env;
  const set = PARAMS.filter((name) => node[name].events.length > 0 || node[name].value !== 0).map((name) => `${name} ${param(node[name])}`);
  return [node.kind, node.type, ...set, node.loop ? 'loop' : ''].filter(Boolean).join(' ');
}

function outputs(context: FakeAudioContext, master: FakeNode, node: FakeNode): string {
  const to = node.outputs.map((out) => {
    if (out === master) return 'master';
    if (out instanceof FakeNode) return `${settings(out)}${outputs(context, master, out)}`;
    const owner = context.nodes.find((n) => PARAMS.some((name) => n[name] === out))!;
    return `${PARAMS.find((name) => owner[name] === out)!} of ${owner.kind} ${owner.type}`.trim();
  });
  if (to.length === 0) return ' -> nowhere';
  return to.length === 1 ? ` -> ${to[0]}` : ` -> [${to.join(' & ')}]`;
}

/** One line per oscillator or noise player made from the `mark`th source on. */
export function graph(context: FakeAudioContext, mark = 0): string[] {
  const master = context.nodes.find((n) => n.kind === 'gain')!;
  return context.sources.slice(mark).map((source) => {
    const when = `${source.startedAt === null ? '-' : num(source.startedAt)}..${source.stoppedAt === null ? '-' : num(source.stoppedAt)}`;
    const offset = source.offset === null ? '' : ` from ${num(source.offset)}`;
    return `${settings(source)} ${when}${offset}${outputs(context, master, source)}`;
  });
}
