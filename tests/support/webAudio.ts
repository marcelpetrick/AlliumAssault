// SPDX-FileCopyrightText: 2026 Marcel Petrick <mail@marcelpetrick.it>
// SPDX-License-Identifier: GPL-3.0-or-later

/**
 * A Web Audio graph that is built but not rendered. It keeps the rules of the real one that a
 * synthesizer can break: exponential ramps must not reach zero, times must not be negative, a
 * source starts once and only stops after it started. Tests read the graph back.
 */

const finite = (...values: number[]) => {
  for (const v of values) if (!Number.isFinite(v)) throw new TypeError(`non-finite audio value ${String(v)}`);
};

export class FakeParam {
  value = 0;
  /** Every scheduled target value, in call order. */
  readonly targets: number[] = [];
  /** Every call as [method, value, time, time constant], in call order. */
  readonly events: [method: string, value: number, time: number, constant?: number][] = [];
  private schedule(method: string, value: number, time: number, constant?: number): this {
    finite(value, time);
    if (time < 0) throw new RangeError('negative time');
    this.events.push(constant === undefined ? [method, value, time] : [method, value, time, constant]);
    this.targets.push(value);
    this.value = value;
    return this;
  }
  setValueAtTime(value: number, time: number): this {
    return this.schedule('set', value, time);
  }
  linearRampToValueAtTime(value: number, time: number): this {
    return this.schedule('lin', value, time);
  }
  exponentialRampToValueAtTime(value: number, time: number): this {
    if (value <= 0) throw new RangeError('exponential ramp to zero');
    return this.schedule('exp', value, time);
  }
  setTargetAtTime(value: number, time: number, constant: number): this {
    finite(constant);
    return this.schedule('target', value, time, constant);
  }
  cancelScheduledValues(time: number): this {
    finite(time);
    this.events.push(['cancel', 0, time]);
    return this;
  }
}

export class FakeNode {
  readonly outputs: unknown[] = [];
  readonly gain = new FakeParam();
  readonly frequency = new FakeParam();
  readonly detune = new FakeParam();
  readonly Q = new FakeParam();
  readonly threshold = new FakeParam();
  readonly knee = new FakeParam();
  readonly ratio = new FakeParam();
  readonly attack = new FakeParam();
  readonly release = new FakeParam();
  type = '';
  loop = false;
  buffer: unknown = null;
  disconnected = false;
  startedAt: number | null = null;
  stoppedAt: number | null = null;
  /** Where in its buffer a player began, in seconds. */
  offset: number | null = null;

  constructor(readonly kind: string) {}

  connect(to: unknown): void {
    this.outputs.push(to);
  }
  disconnect(): void {
    this.disconnected = true;
  }
  start(time = 0, offset?: number): void {
    if (this.startedAt !== null) throw new Error('source started twice');
    finite(time);
    this.startedAt = time;
    this.offset = offset ?? null;
  }
  stop(time = 0): void {
    if (this.startedAt === null) throw new Error('source stopped before it started');
    finite(time);
    this.stoppedAt = time;
  }
}

export class FakeAudioContext {
  /** Every context made since the last reset; the game should only ever need one. */
  static made: FakeAudioContext[] = [];
  static initialState: 'running' | 'suspended' = 'running';

  readonly nodes: FakeNode[] = [];
  readonly destination = new FakeNode('destination');
  readonly sampleRate = 100;
  currentTime = 1;
  state = FakeAudioContext.initialState;

  constructor() {
    FakeAudioContext.made.push(this);
  }

  private add(kind: string): FakeNode {
    const node = new FakeNode(kind);
    this.nodes.push(node);
    return node;
  }
  createGain(): FakeNode {
    return this.add('gain');
  }
  createOscillator(): FakeNode {
    return this.add('oscillator');
  }
  createBiquadFilter(): FakeNode {
    return this.add('filter');
  }
  createBufferSource(): FakeNode {
    return this.add('noise');
  }
  createDynamicsCompressor(): FakeNode {
    return this.add('compressor');
  }
  createBuffer(_channels: number, length: number): { getChannelData(): Float32Array } {
    const data = new Float32Array(length);
    return { getChannelData: () => data };
  }
  resume(): Promise<void> {
    this.state = 'running';
    return Promise.resolve();
  }

  /** Oscillators and noise players: the things that actually make a sound. */
  get sources(): FakeNode[] {
    return this.nodes.filter((n) => n.kind === 'oscillator' || n.kind === 'noise');
  }

  static reset(): void {
    FakeAudioContext.made = [];
    FakeAudioContext.initialState = 'running';
  }
}
