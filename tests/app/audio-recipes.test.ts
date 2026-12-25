// @vitest-environment happy-dom
// SPDX-FileCopyrightText: 2026 Marcel Petrick <mail@marcelpetrick.it>
// SPDX-License-Identifier: GPL-3.0-or-later

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Audio, type Sfx } from '../../src/audio';
import { graph } from '../support/audioGraph';
import { FakeAudioContext } from '../support/webAudio';

let audio: Audio;
const context = () => FakeAudioContext.made[0];

beforeEach(() => {
  localStorage.clear();
  vi.useFakeTimers();
  FakeAudioContext.reset();
  vi.stubGlobal('AudioContext', FakeAudioContext);
  // Three quarters everywhere: a pitch of 1.05, buffer offsets of 0.375 s, noise samples of one half.
  vi.spyOn(Math, 'random').mockReturnValue(0.75);
  audio = new Audio();
  audio.unlock();
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

/**
 * Every sound but the choir, as played with an impact of 1.2 at time 1: each source with its pitch,
 * the span it plays, and everything it runs through on the way to the master gain.
 */
const RECIPES: Record<Exclude<Sfx, 'hallelujah'>, string[]> = {
  alarm: [
    'oscillator square frequency set 735@1, exp 1470@1.08 1..1.13 -> env 0.1 1..1.08 -> master',
    'oscillator square frequency set 735@1.09, exp 1470@1.17 1.09..1.22 -> env 0.1 1.09..1.17 -> master',
    'oscillator square frequency set 735@1.18, exp 1470@1.26 1.18..1.31 -> env 0.1 1.18..1.26 -> master',
    'oscillator sawtooth frequency set 90@1, exp 40@1.9 1..1.95 -> env 0.25 1..1.9 -> master',
  ],
  armed: [
    'oscillator square frequency set 1400@1, exp 1400@1.04 1..1.09 -> env 0.07 1..1.04 -> master',
    'oscillator square frequency set 2100@1.09, exp 2100@1.13 1.09..1.18 -> env 0.07 1.09..1.13 -> master',
  ],
  baa: [
    'oscillator sawtooth frequency set 441@1, exp 346.5@1.6 1..1.7 -> filter bandpass frequency =1100 Q =2.5 -> env 0.3 1..1.65 -> master',
    'oscillator frequency =26 1..1.7 -> gain gain =18 -> frequency of oscillator sawtooth',
  ],
  bat: [
    'noise 1..1.11 from 0.375 -> filter highpass frequency set 4000@1, exp 1800@1.06 -> env 0.5 1..1.06 -> master',
    'oscillator triangle frequency set 546@1, exp 300@1.1 1..1.15 -> env 0.35 1..1.1 -> master',
    'oscillator sine frequency set 1312.5@1, exp 900@1.05 1..1.1 -> env 0.12 1..1.05 -> master',
    'noise 1..1.3 from 0.375 -> filter bandpass frequency set 2400@1, exp 600@1.25 -> env 0.12 1..1.25 -> master',
  ],
  beep: ['oscillator square frequency set 2600@1, exp 2600@1.06 1..1.11 -> env 0.09 1..1.06 -> master'],
  bounce: [
    'noise 1..1.14 from 0.375 -> filter lowpass frequency set 1800@1, exp 250@1.09 -> env 0.54 1..1.09 -> master',
    'oscillator triangle frequency set 346.5@1, exp 140@1.12 1..1.17 -> env 0.36 1..1.12 -> master',
    'oscillator square frequency set 1312.5@1, exp 900@1.04 1..1.09 -> env 0.06 1..1.04 -> master',
  ],
  bray: [
    'oscillator sawtooth frequency set 588@1, exp 504@1.3 1..1.35 -> env 0.1 1..1.3 -> master',
    'oscillator square frequency set 294@1, exp 252@1.3 1..1.35 -> env 0.04 1..1.3 -> master',
    'oscillator sawtooth frequency set 273@1.34, exp 231@1.64 1.34..1.69 -> env 0.1 1.34..1.64 -> master',
    'oscillator square frequency set 136.5@1.34, exp 115.5@1.64 1.34..1.69 -> env 0.04 1.34..1.64 -> master',
    'oscillator sawtooth frequency set 588@1.68, exp 504@1.98 1.68..2.03 -> env 0.1 1.68..1.98 -> master',
    'oscillator square frequency set 294@1.68, exp 252@1.98 1.68..2.03 -> env 0.04 1.68..1.98 -> master',
  ],
  build: [
    'oscillator triangle frequency set 252@1, exp 150@1.12 1..1.17 -> env 0.28 1..1.12 -> master',
    'noise 1..1.13 from 0.375 -> filter bandpass frequency set 1200@1, exp 500@1.08 -> env 0.25 1..1.08 -> master',
    'oscillator triangle frequency set 315@1.11, exp 190@1.21 1.11..1.26 -> env 0.22 1.11..1.21 -> master',
    'oscillator sine frequency set 945@1.12, exp 640@1.26 1.12..1.31 -> env 0.07 1.12..1.26 -> master',
  ],
  bullet: [
    'noise 1..1.12 from 0.375 -> filter highpass frequency set 3200@1, exp 900@1.07 -> env 0.38 1..1.07 -> master',
    'oscillator square frequency set 157.5@1, exp 60@1.05 1..1.1 -> env 0.1 1..1.05 -> master',
  ],
  click: ['oscillator triangle frequency set 900@1, exp 1150@1.05 1..1.1 -> env 0.08 1..1.05 -> master'],
  clunk: [
    'oscillator sine frequency set 150@1, exp 70@1.14 1..1.19 -> env 0.2 1..1.14 -> master',
    'noise 1..1.15 from 0.375 -> filter lowpass frequency set 900@1, exp 300@1.1 -> env 0.12 1..1.1 -> master',
  ],
  death: ['oscillator sawtooth frequency set 420@1, exp 90@1.55 1..1.6 -> env 0.12 1..1.55 -> master'],
  explosion: [
    'noise 1..2.33 from 0.375 -> filter lowpass frequency set 1400@1, exp 70@2.28 -> env 1.08 1..2.28 -> master',
    'oscillator sine frequency set 99.75@1, exp 30@1.6 1..1.65 -> env 0.84 1..1.6 -> master',
  ],
  fire: [
    'noise 1..1.4 from 0.375 -> filter bandpass frequency set 700@1, exp 2600@1.35 -> env 0.35 1..1.35 -> master',
    'oscillator sawtooth frequency set 199.5@1, exp 80@1.25 1..1.3 -> env 0.08 1..1.25 -> master',
  ],
  flap: [
    'noise 1..1.21 from 0.375 -> filter bandpass frequency set 900@1, exp 1500@1.16 -> env 0.22 1..1.16 -> master',
    'noise 1.18..1.37 from 0.375 -> filter bandpass frequency set 700@1.18, exp 1200@1.32 -> env 0.18 1.18..1.32 -> master',
    'oscillator sine frequency set 189@1.05, exp 157.5@1.17 1.05..1.22 -> env 0.05 1.05..1.17 -> master',
  ],
  heal: [
    'oscillator triangle frequency set 392@1, exp 399.84@1.3 1..1.35 -> env 0.12 1..1.3 -> master',
    'oscillator triangle frequency set 523@1.08, exp 533.46@1.38 1.08..1.43 -> env 0.12 1.08..1.38 -> master',
    'oscillator triangle frequency set 659@1.16, exp 672.18@1.46 1.16..1.51 -> env 0.12 1.16..1.46 -> master',
    'oscillator triangle frequency set 784@1.24, exp 799.68@1.54 1.24..1.59 -> env 0.12 1.24..1.54 -> master',
  ],
  homerun: [
    'noise 1.35..3.3 from 0.375 -> filter bandpass frequency set 900@1.35, exp 1500@3.25 -> env 0.3 1.35..3.25 -> master',
    'noise 1.5..3.15 from 0.375 -> filter highpass frequency set 2200@1.5, exp 3000@3.1 -> env 0.12 1.5..3.1 -> master',
    'oscillator sine frequency set 2205@1.35, exp 2730@1.53 1.35..1.58 -> env 0.05 1.35..1.53 -> master',
    'oscillator sine frequency set 2205@1.62, exp 2730@1.8 1.62..1.85 -> env 0.05 1.62..1.8 -> master',
    'oscillator sine frequency set 2205@1.95, exp 2730@2.13 1.95..2.18 -> env 0.05 1.95..2.13 -> master',
    'oscillator triangle frequency set 180@1.2, exp 120@1.9 1.2..1.95 -> env 0.07 1.2..1.9 -> master',
  ],
  hookBite: [
    'oscillator square frequency set 900@1, exp 260@1.08 1..1.13 -> env 0.09 1..1.08 -> master',
    'noise 1..1.17 from 0.375 -> filter bandpass frequency set 1400@1, exp 500@1.12 -> env 0.1 1..1.12 -> master',
  ],
  hookShot: [
    'noise 1..1.23 from 0.375 -> filter highpass frequency set 1800@1, exp 700@1.18 -> env 0.1 1..1.18 -> master',
    'oscillator sawtooth frequency set 320@1, exp 120@1.16 1..1.21 -> env 0.05 1..1.16 -> master',
  ],
  hop: ['oscillator sine frequency set 273@1, exp 546@1.07 1..1.12 -> env 0.1 1..1.07 -> master'],
  hurt: ['oscillator square frequency set 798@1, exp 357@1.22 1..1.27 -> env 0.09 1..1.22 -> master'],
  ignite: [
    'noise 1..1.65 from 0.375 -> filter lowpass frequency set 2400@1, exp 300@1.6 -> env 0.7 1..1.6 -> master',
    'oscillator sine frequency set 126@1, exp 50@1.4 1..1.45 -> env 0.4 1..1.4 -> master',
  ],
  jump: [
    'oscillator triangle frequency set 315@1, exp 651@1.13 1..1.18 -> env 0.2 1..1.13 -> master',
    'oscillator sine frequency set 651@1.05, exp 945@1.15 1.05..1.2 -> env 0.1 1.05..1.15 -> master',
    'noise 1..1.23 from 0.375 -> filter bandpass frequency set 900@1, exp 2600@1.18 -> env 0.12 1..1.18 -> master',
  ],
  land: [
    'noise 1..1.17 from 0.375 -> filter lowpass frequency set 700@1, exp 120@1.12 -> env 0.42 1..1.12 -> master',
    'oscillator sine frequency set 157.5@1, exp 55@1.14 1..1.19 -> env 0.336 1..1.14 -> master',
  ],
  pickup: [
    'oscillator square frequency set 523@1, exp 523@1.09 1..1.14 -> env 0.06 1..1.09 -> master',
    'oscillator square frequency set 784@1.07, exp 784@1.16 1.07..1.21 -> env 0.06 1.07..1.16 -> master',
    'oscillator square frequency set 1047@1.14, exp 1047@1.23 1.14..1.28 -> env 0.06 1.14..1.23 -> master',
  ],
  plane: [
    'oscillator sawtooth frequency set 118@1, set 118@2.7, exp 84@3.6 1..5.3 -> gain gain =0.6 -> filter lowpass frequency set 500@1, lin 1400@2.8, lin 400@5.2 -> gain gain set 0.0001@1, exp 0.35@2.8, exp 0.0001@5.2 -> master',
    'oscillator frequency =23 1..5.3 -> gain gain =0.4 -> gain of gain',
    'noise loop 1..5.3 -> gain gain =0.35 -> filter lowpass frequency set 500@1, lin 1400@2.8, lin 400@5.2 -> gain gain set 0.0001@1, exp 0.35@2.8, exp 0.0001@5.2 -> master',
  ],
  pop: [
    'noise 1..1.486 from 0.375 -> filter lowpass frequency set 1800@1, exp 240@1.436 -> env 0.6 1..1.436 -> master',
    'oscillator sine frequency set 199.5@1, exp 70@1.18 1..1.23 -> env 0.42 1..1.18 -> master',
  ],
  punch: [
    'noise 1..1.19 from 0.375 -> filter lowpass frequency set 900@1, exp 150@1.14 -> env 0.7 1..1.14 -> master',
    'oscillator sine frequency set 231@1, exp 70@1.18 1..1.23 -> env 0.45 1..1.18 -> master',
  ],
  reel: ['oscillator square frequency set 640@1, exp 720@1.04 1..1.09 -> env 0.04 1..1.04 -> master'],
  select: [
    'oscillator square frequency set 440@1, exp 440@1.04 1..1.09 -> env 0.05 1..1.04 -> master',
    'oscillator triangle frequency set 880@1.04, exp 1320@1.12 1.04..1.17 -> env 0.1 1.04..1.12 -> master',
  ],
  shot: [
    'noise 1..1.25 from 0.375 -> filter highpass frequency set 2500@1, exp 500@1.2 -> env 0.55 1..1.2 -> master',
    'oscillator square frequency set 130@1, exp 45@1.12 1..1.17 -> env 0.15 1..1.12 -> master',
  ],
  siren: [
    'oscillator sawtooth frequency set 320@1, exp 460@1.28 1..1.33 -> env 0.16 1..1.28 -> master',
    'oscillator sawtooth frequency set 460@1.27, exp 320@1.53 1.27..1.58 -> env 0.14 1.27..1.53 -> master',
    'oscillator sawtooth frequency set 320@1.55, exp 460@1.83 1.55..1.88 -> env 0.16 1.55..1.83 -> master',
    'oscillator sawtooth frequency set 460@1.82, exp 320@2.08 1.82..2.13 -> env 0.14 1.82..2.08 -> master',
    'oscillator sawtooth frequency set 320@2.1, exp 460@2.38 2.1..2.43 -> env 0.16 2.1..2.38 -> master',
    'oscillator sawtooth frequency set 460@2.37, exp 320@2.63 2.37..2.68 -> env 0.14 2.37..2.63 -> master',
  ],
  spinup: ['oscillator sawtooth frequency set 80@1, exp 420@1.3 1..1.35 -> env 0.06 1..1.3 -> master'],
  splash: ['noise 1..1.75 from 0.375 -> filter bandpass frequency set 1600@1, exp 350@1.7 -> env 0.45 1..1.7 -> master'],
  step: [
    'noise 1..1.1 from 0.375 -> filter bandpass frequency set 1575@1, exp 700@1.05 -> env 0.22 1..1.05 -> master',
    'oscillator sine frequency set 220.5@1, exp 150@1.05 1..1.1 -> env 0.09 1..1.05 -> master',
  ],
  teleport: [
    'oscillator sine frequency set 880@1, exp 1320@1.16 1..1.21 -> env 0.16 1..1.16 -> master',
    'oscillator sine frequency set 1320@1.05, exp 1980@1.21 1.05..1.26 -> env 0.16 1.05..1.21 -> master',
    'oscillator sine frequency set 1760@1.1, exp 2640@1.26 1.1..1.31 -> env 0.16 1.1..1.26 -> master',
    'oscillator sine frequency set 2640@1.15, exp 3960@1.31 1.15..1.36 -> env 0.16 1.15..1.31 -> master',
    'oscillator sine frequency set 3520@1.2, exp 5280@1.36 1.2..1.41 -> env 0.16 1.2..1.36 -> master',
    'oscillator triangle frequency set 220@1, exp 880@1.35 1..1.4 -> env 0.18 1..1.35 -> master',
    'noise 1..1.5 from 0.375 -> filter highpass frequency set 2500@1, exp 7000@1.45 -> env 0.14 1..1.45 -> master',
  ],
  throw: [
    'noise 1..1.27 from 0.375 -> filter bandpass frequency set 500@1, exp 1700@1.22 -> env 0.3 1..1.22 -> master',
    'oscillator sine frequency set 273@1, exp 157.5@1.16 1..1.21 -> env 0.14 1..1.16 -> master',
    'oscillator triangle frequency set 546@1.04, exp 399@1.14 1.04..1.19 -> env 0.05 1.04..1.14 -> master',
  ],
  thud: [
    'noise 1..1.17 from 0.375 -> filter lowpass frequency set 600@1, exp 120@1.12 -> env 0.4 1..1.12 -> master',
    'oscillator sine frequency set 110@1, exp 60@1.2 1..1.25 -> env 0.35 1..1.2 -> master',
    'oscillator sawtooth frequency set 311@1.25, exp 294@1.51 1.25..1.56 -> env 0.05 1.25..1.51 -> master',
    'oscillator sawtooth frequency set 293@1.53, exp 276@1.79 1.53..1.84 -> env 0.05 1.53..1.79 -> master',
    'oscillator sawtooth frequency set 275@1.81, exp 258@2.07 1.81..2.12 -> env 0.05 1.81..2.07 -> master',
  ],
  tick: ['oscillator square frequency set 1500@1, exp 1500@1.035 1..1.085 -> env 0.12 1..1.035 -> master'],
  torchLight: [
    'oscillator square frequency set 1400@1, exp 900@1.03 1..1.08 -> env 0.1 1..1.03 -> master',
    'noise 1.03..1.36 from 0.375 -> filter bandpass frequency set 700@1.03, exp 2200@1.31 -> env 0.22 1.03..1.31 -> master',
  ],
  turn: [
    'oscillator sine frequency set 660@1, exp 660@1.12 1..1.17 -> env 0.18 1..1.12 -> master',
    'oscillator sine frequency set 990@1.11, exp 990@1.31 1.11..1.36 -> env 0.16 1.11..1.31 -> master',
  ],
  victory: [
    'oscillator triangle frequency set 523@1, exp 523@1.22 1..1.27 -> env 0.2 1..1.22 -> master',
    'oscillator triangle frequency set 659@1.14, exp 659@1.36 1.14..1.41 -> env 0.2 1.14..1.36 -> master',
    'oscillator triangle frequency set 784@1.28, exp 784@1.5 1.28..1.55 -> env 0.2 1.28..1.5 -> master',
    'oscillator triangle frequency set 1047@1.42, exp 1047@1.64 1.42..1.69 -> env 0.2 1.42..1.64 -> master',
  ],
  warp: [
    'oscillator sine frequency set 1260@1, exp 180@1.22 1..1.27 -> env 0.16 1..1.22 -> master',
    'oscillator sine frequency set 220@1.2, exp 1575@1.46 1.2..1.51 -> env 0.16 1.2..1.46 -> master',
    'oscillator square frequency set 60@1.18, exp 40@1.28 1.18..1.33 -> env 0.06 1.18..1.28 -> master',
    'noise 1.16..1.56 from 0.375 -> filter bandpass frequency set 2200@1.16, exp 5200@1.51 -> env 0.12 1.16..1.51 -> master',
  ],
  yelp: [
    'oscillator square frequency set 630@1, exp 1365@1.12 1..1.17 -> env 0.12 1..1.12 -> master',
    'oscillator triangle frequency set 945@1.09, exp 1680@1.19 1.09..1.24 -> env 0.1 1.09..1.19 -> master',
  ],
};

describe('the recipe of every sound', () => {
  it.each(Object.entries(RECIPES) as [Sfx, string[]][])('%s', (sfx, expected) => {
    audio.play(sfx, 1.2);
    expect(graph(context())).toEqual(expected);
  });

  it('hallelujah: four syllables, the last one held, each chord note sung by two detuned voices', () => {
    audio.play('hallelujah');
    // [start, length, vowel, chord]; the second syllable opens to a brighter vowel.
    const syllables: [number, number, number, number[]][] = [
      [1, 0.26, 900, [440, 554, 659]],
      [1.3, 0.26, 1300, [440, 554, 659]],
      [1.55, 0.26, 900, [494, 587, 740]],
      [1.8, 0.9, 900, [554, 659, 880]],
    ];
    const at = (t: number) => String(Math.round(t * 10000) / 10000);
    const expected = syllables.flatMap(([start, length, vowel, chord]) => {
      const span = `${at(start)}..${at(start + length + 0.05)}`;
      return chord.flatMap((f) =>
        [-6, 6].flatMap((detune) => [
          `oscillator sawtooth frequency =${f} detune =${detune} ${span} -> filter bandpass frequency =${vowel} Q =3 -> env 0.05 ${at(start)}..${at(start + length)} -> master`,
          `oscillator frequency =5.5 ${span} -> gain gain =5 -> frequency of oscillator sawtooth`,
        ]),
      );
    });
    expect(graph(context())).toEqual(expected);
  });
});

describe('the continuous voices', () => {
  const voiceGain = 'gain gain';

  it('the charge is a sawtooth and noise through a bandpass that opens with the square of the level', () => {
    audio.setCharge(0.5);
    const out = `${voiceGain} target 0.21@1~0.03 -> master`;
    expect(graph(context())).toEqual([
      `noise loop 1..- from 0.375 -> filter bandpass frequency target 1000@1~0.03 Q target 2.7@1~0.05 -> ${out}`,
      `oscillator sawtooth frequency target 155@1~0.03 0..- -> gain gain =0.12 -> ${out}`,
    ]);
  });

  it('the fire is noise alone, fluttering around a level set by the number of flames', () => {
    audio.setFire(4);
    // 700 + 0.75 × 1600, and (0.12 + 4 × 0.025) × (0.7 + 0.75 × 0.3).
    expect(graph(context())).toEqual([
      'noise loop 1..- from 0.375 -> filter bandpass frequency target 1900@1~0.02 -> gain gain target 0.2035@1~0.03 -> master',
    ]);
  });

  it.each([
    ['torch', 'bandpass', 'sawtooth', 1600, 0.6, 55, 0.3],
    ['drill', 'lowpass', 'square', 900, 4, 38, 0.35],
  ] as const)('the %s has its own filter, motor pitch and loudness', (tool, filter, wave, cutoff, q, pitch, level) => {
    audio.setTool(tool);
    const out = `${voiceGain} target ${level}@1~0.08 -> master`;
    expect(graph(context())).toEqual([
      `noise loop 1..- from 0.375 -> filter ${filter} frequency set ${cutoff}@1 Q set ${q}@1 -> ${out}`,
      `oscillator ${wave} frequency set ${pitch}@1 0..- -> gain gain =0.12 -> ${out}`,
    ]);
  });

  it.each([
    // [vx, vy, whistle, cutoff, loudness]: below the speed cap, above it, and at the pitch floor.
    [12, 5, 1210, 1485, 0.158],
    [30, 40, 1980, 3150, 0.32],
    [0, -50, 380, 3150, 0.32],
  ])('a rocket flying (%d, %d) whistles by height change and roars by speed', (vx, vy, whistle, cutoff, level) => {
    audio.setFlights([{ id: 1, kind: 'rocket', vx, vy }]);
    const out = `${voiceGain} target ${level}@1~0.05 -> master`;
    expect(graph(context())).toEqual([
      `noise loop 1..- from 0.375 -> filter bandpass frequency target ${cutoff}@1~0.05 -> ${out}`,
      `oscillator sine frequency target ${whistle}@1~0.05 0..- -> gain gain =0.5 -> ${out}`,
    ]);
  });

  it.each([
    [12, 5, 770, 0.117],
    [30, 40, 2250, 0.27],
  ])('a lob flying (%d, %d) is a plain whoosh', (vx, vy, cutoff, level) => {
    audio.setFlights([{ id: 1, kind: 'lob', vx, vy }]);
    expect(graph(context())).toEqual([
      `noise loop 1..- from 0.375 -> filter bandpass frequency target ${cutoff}@1~0.05 -> gain gain target ${level}@1~0.05 -> master`,
    ]);
  });

  it('keeps the voice of a number that comes back as another kind of projectile', () => {
    audio.setFlights([{ id: 1, kind: 'lob', vx: 1, vy: 0 }]);
    expect(() => {
      audio.setFlights([{ id: 1, kind: 'rocket', vx: 1, vy: 0 }]);
    }).not.toThrow();
    expect(context().sources).toHaveLength(1);
  });

  it('fades a stopped voice from where it is and ends its sources shortly after', () => {
    audio.setFire(4);
    context().currentTime = 2;
    audio.setFire(0);
    const gain = context().nodes.filter((n) => n.kind === 'gain')[1];
    expect(gain.gain.events.slice(1)).toEqual([
      ['cancel', 0, 2],
      ['target', 0.0001, 2, 0.04],
    ]);
    expect(context().sources[0].stoppedAt).toBeCloseTo(2.3, 6);
  });
});

describe('the output chain', () => {
  it('runs the master gain into a limiter on the speakers', () => {
    const [master, limiter] = context().nodes;
    expect(master.outputs).toEqual([limiter]);
    expect(limiter.outputs).toEqual([context().destination]);
    const { threshold, knee, ratio, attack, release } = limiter;
    expect([threshold.value, knee.value, ratio.value, attack.value, release.value]).toEqual([-10, 6, 8, 0.003, 0.2]);
  });

  it('fills one second of noise from the random source, spread over -1 to 1', () => {
    audio.play('splash');
    const buffer = context().sources[0].buffer as { getChannelData(channel: number): Float32Array };
    expect([...buffer.getChannelData(0)]).toEqual(Array.from({ length: context().sampleRate }, () => 0.5));
  });

  it('does not resume a context that is already running', () => {
    const resume = vi.spyOn(context(), 'resume');
    audio.unlock();
    expect(resume).not.toHaveBeenCalled();
  });

  it('stores the mute switch as 1 or 0 under its own key', () => {
    audio.toggleMute();
    expect(localStorage.getItem('allium.muted')).toBe('1');
    audio.toggleMute();
    expect(localStorage.getItem('allium.muted')).toBe('0');
  });
});
