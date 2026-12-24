// @vitest-environment happy-dom
// SPDX-FileCopyrightText: 2026 Marcel Petrick <mail@marcelpetrick.it>
// SPDX-License-Identifier: GPL-3.0-or-later

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Audio, type Sfx } from '../../src/audio';
import { seedRandom } from '../support/random';
import { FakeAudioContext, type FakeNode } from '../support/webAudio';

/** Every sound effect with the number of oscillators and noise players it is made of. */
const RECIPES: Record<Sfx, [oscillators: number, noises: number]> = {
  explosion: [1, 1],
  flap: [1, 2],
  fire: [1, 1],
  shot: [1, 1],
  punch: [1, 1],
  jump: [2, 1],
  land: [1, 1],
  bounce: [2, 1],
  splash: [0, 1],
  turn: [2, 0],
  hurt: [1, 0],
  death: [1, 0],
  victory: [4, 0],
  click: [1, 0],
  select: [2, 0],
  tick: [1, 0],
  baa: [2, 0],
  hop: [1, 0],
  plane: [2, 1],
  alarm: [4, 0],
  thud: [4, 1],
  ignite: [1, 1],
  yelp: [2, 0],
  bray: [6, 0],
  hallelujah: [48, 0],
  bullet: [1, 1],
  spinup: [1, 0],
  bat: [2, 2],
  homerun: [4, 2],
  step: [1, 1],
  teleport: [6, 1],
  pickup: [3, 0],
  heal: [4, 0],
  clunk: [1, 1],
  armed: [2, 0],
  beep: [1, 0],
  hookShot: [1, 1],
  hookBite: [1, 1],
  reel: [1, 0],
  throw: [2, 1],
  pop: [1, 1],
  build: [3, 1],
  warp: [3, 1],
  torchLight: [1, 1],
  siren: [6, 0],
};

let audio: Audio;
const context = () => FakeAudioContext.made[0];
const master = () => context().nodes.find((n) => n.kind === 'gain')!;
/** Follow a node's connections; true when its sound arrives at the speakers. */
const audible = (node: FakeNode, seen = new Set<unknown>()): boolean =>
  node.outputs.some((out) => {
    if (seen.has(out)) return false;
    seen.add(out);
    return out === context().destination || (typeof (out as FakeNode).kind === 'string' && audible(out as FakeNode, seen));
  });
/** The oscillators and noise players started since `mark`. */
const since = (mark: number) => context().sources.slice(mark);

beforeEach(() => {
  localStorage.clear();
  seedRandom();
  vi.useFakeTimers();
  FakeAudioContext.reset();
  vi.stubGlobal('AudioContext', FakeAudioContext);
  audio = new Audio();
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('unlocking', () => {
  it('stays silent until the first gesture and then makes a single context', () => {
    audio.play('click');
    audio.setCharge(0.5);
    audio.setFire(3);
    audio.setTool('torch');
    audio.setFlights([{ id: 1, kind: 'lob', vx: 1, vy: 1 }]);
    expect(FakeAudioContext.made).toHaveLength(0);
    expect(audio.voices).toEqual({ charge: false, torch: false, drill: false, fire: false, flights: 0, played: {} });
    audio.unlock();
    audio.unlock();
    expect(FakeAudioContext.made).toHaveLength(1);
    expect(audible(master())).toBe(true);
  });

  it('wakes a context the browser suspended', () => {
    FakeAudioContext.initialState = 'suspended';
    audio.unlock();
    expect(context().state).toBe('running');
  });
});

describe('sound effects', () => {
  it.each(Object.entries(RECIPES) as [Sfx, [number, number]][])('%s is synthesized, reaches the speakers and ends', (sfx, [oscillators, noises]) => {
    audio.unlock();
    audio.play(sfx);
    const made = since(0);
    expect([made.filter((n) => n.kind === 'oscillator').length, made.filter((n) => n.kind === 'noise').length]).toEqual([oscillators, noises]);
    // A modulator ends in a parameter instead of the speakers, but something has to be heard.
    expect(made.some((n) => audible(n))).toBe(true);
    for (const node of made) expect(node.stoppedAt).toBeGreaterThan(node.startedAt!);
    expect(audio.played).toEqual({ [sfx]: 1 });
  });

  it('are louder for a bigger impact, within limits', () => {
    audio.unlock();
    const loudness = (intensity: number) => {
      const mark = context().nodes.length;
      audio.play('bounce', intensity);
      return Math.max(
        ...context()
          .nodes.slice(mark)
          .filter((n) => n.kind === 'gain')
          .flatMap((n) => n.gain.targets),
      );
    };
    expect(loudness(1)).toBeGreaterThan(loudness(0.5));
    expect(loudness(50)).toBe(loudness(1.5));
    expect(loudness(0)).toBe(loudness(0.2));
  });
});

describe('muting', () => {
  it('is remembered, silences what is playing and is undone', () => {
    audio.unlock();
    const loud = master().gain.value;
    audio.setCharge(0.3);
    expect(audio.toggleMute()).toBe(true);
    expect(master().gain.value).toBe(0);
    expect(audio.voices.charge).toBe(false);
    audio.play('click');
    expect(audio.played.click).toBeUndefined();
    const reloaded = new Audio();
    expect(reloaded.muted).toBe(true);
    reloaded.unlock();
    expect(FakeAudioContext.made[1].nodes[0].gain.value).toBe(0);
    expect(audio.toggleMute()).toBe(false);
    expect(master().gain.value).toBe(loud);
    expect(new Audio().muted).toBe(false);
  });

  it('works before the sound was unlocked and without storage', () => {
    const blocked = () => {
      throw new Error('blocked');
    };
    vi.stubGlobal('localStorage', { getItem: blocked, setItem: blocked });
    const fresh = new Audio();
    expect(fresh.muted).toBe(false);
    expect(fresh.toggleMute()).toBe(true);
  });
});

describe('continuous sounds', () => {
  beforeEach(() => {
    audio.unlock();
  });

  it('the charge rises in pitch and loudness on one voice, then stops', () => {
    audio.setCharge(0.1);
    const [noise, osc] = since(0);
    const low = osc.frequency.value;
    audio.setCharge(0.9);
    expect(osc.frequency.value).toBeGreaterThan(low);
    expect(since(0)).toHaveLength(2);
    expect(audio.voices.charge).toBe(true);
    audio.setCharge(null);
    expect(audio.voices.charge).toBe(false);
    expect([noise.stoppedAt, osc.stoppedAt]).toEqual([1.3, 1.3]);
    // The voice is unplugged once it has faded, not cut off while it is still audible.
    const gain = context().nodes.find((n) => n.kind === 'gain' && n !== master())!;
    vi.advanceTimersByTime(300);
    expect(gain.disconnected).toBe(false);
    vi.advanceTimersByTime(200);
    expect(gain.disconnected).toBe(true);
  });

  it('the fire crackles louder the more there is of it, up to a ceiling', () => {
    vi.mocked(Math.random).mockReturnValue(1);
    const loudness = (flames: number) => {
      audio.setFire(flames);
      return context().nodes.find((n) => n.kind === 'gain' && n !== master())!.gain.value;
    };
    expect(loudness(10)).toBeGreaterThan(loudness(2));
    expect(loudness(100)).toBeCloseTo(0.55, 5);
    expect(audio.voices.fire).toBe(true);
    audio.setFire(0);
    expect(audio.voices.fire).toBe(false);
  });

  it('a tool keeps its voice until another one or none is in use', () => {
    audio.setTool('torch');
    audio.setTool('torch');
    expect(since(0)).toHaveLength(2);
    expect(audio.voices).toMatchObject({ torch: true, drill: false });
    audio.setTool('drill');
    expect(audio.voices).toMatchObject({ torch: false, drill: true });
    expect(since(0)).toHaveLength(4);
    expect(since(0)[0].stoppedAt).not.toBeNull();
    expect(since(2)[1].frequency.value).toBe(38);
    audio.setTool(null);
    expect(audio.voices).toMatchObject({ torch: false, drill: false });
  });

  it('a rocket whistles, dropping in pitch as it falls; a lob only whooshes', () => {
    audio.setFlights([
      { id: 1, kind: 'rocket', vx: 20, vy: 10 },
      { id: 2, kind: 'lob', vx: 20, vy: 10 },
    ]);
    const made = since(0);
    expect(made.map((n) => n.kind)).toEqual(['noise', 'oscillator', 'noise']);
    const climbing = made[1].frequency.value;
    audio.setFlights([
      { id: 1, kind: 'rocket', vx: 20, vy: -10 },
      { id: 2, kind: 'lob', vx: 20, vy: -10 },
    ]);
    expect(made[1].frequency.value).toBeLessThan(climbing);
    expect(since(0)).toHaveLength(3);
    audio.setFlights([{ id: 2, kind: 'lob', vx: 1, vy: 0 }]);
    expect(audio.voices.flights).toBe(1);
    expect(made[1].stoppedAt).not.toBeNull();
  });

  it('gives a voice to at most six things in the air', () => {
    audio.setFlights(Array.from({ length: 14 }, (_, id) => ({ id, kind: 'lob' as const, vx: 1, vy: 1 })));
    expect(audio.voices.flights).toBe(6);
  });

  it('all end together', () => {
    audio.setCharge(1);
    audio.setFire(4);
    audio.setTool('drill');
    audio.setFlights([{ id: 1, kind: 'rocket', vx: 1, vy: 1 }]);
    audio.silence();
    expect(audio.voices).toMatchObject({ charge: false, fire: false, drill: false, flights: 0 });
    expect(since(0).every((n) => n.stoppedAt !== null)).toBe(true);
  });
});
