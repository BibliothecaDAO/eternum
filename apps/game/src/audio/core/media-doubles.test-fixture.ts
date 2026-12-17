import { vi } from "vitest";

/** Doubles for the browser's audio: the Web Audio graph, and the media element a music track streams through. */

class FakeAudioParam {
  value = 1;
  schedule: Array<[string, number, number]> = [];

  cancelScheduledValues() {
    this.schedule = [];
  }

  setValueAtTime(value: number, time: number) {
    this.value = value;
    this.schedule.push(["set", value, time]);
  }

  linearRampToValueAtTime(value: number, time: number) {
    this.value = value;
    this.schedule.push(["ramp", value, time]);
  }
}

class FakeGainNode {
  gain = new FakeAudioParam();

  connect() {}

  disconnect() {}
}

class FakeAudioBufferSourceNode {
  constructor(private readonly clock: FakeAudioContext) {}
  startTime = Infinity;
  offset = 0;
  stopTime = Infinity;
  ended = false;
  gain?: GainNode;

  buffer: AudioBuffer | null = null;
  loop = false;
  detune = { value: 0 };
  onended: (() => void) | null = null;
  private listeners = new Map<string, Set<() => void>>();

  connect(node: GainNode) {
    this.gain = node;
  }

  disconnect() {}

  start(when = 0, offset = 0) {
    this.startTime = Math.max(this.clock.currentTime, when);
    this.offset = offset;
  }

  stop(when = 0) {
    this.stopTime = Math.max(this.clock.currentTime, when);
    this.endIfDue();
  }

  endIfDue() {
    const end = this.loop ? Infinity : this.startTime + (this.buffer?.duration ?? 0) - this.offset;
    if (this.ended || this.clock.currentTime < Math.min(this.stopTime, end)) return;
    this.ended = true;
    this.onended?.();
    this.listeners.get("ended")?.forEach((listener) => listener());
  }

  addEventListener(event: string, listener: () => void) {
    const listeners = this.listeners.get(event) ?? new Set<() => void>();
    listeners.add(listener);
    this.listeners.set(event, listeners);
  }
}

export class FakeAudioContext {
  state: AudioContextState = "running";
  onstatechange?: () => void;
  suspended = 0;
  resumed = 0;

  async suspend() {
    this.suspended += 1;
    this.state = "suspended";
    this.onstatechange?.();
  }

  currentTime = 0;
  destination = {};

  createGain() {
    return new FakeGainNode() as unknown as GainNode;
  }

  readonly sources: FakeAudioBufferSourceNode[] = [];
  advance(seconds: number) {
    if (this.state !== "running") return;
    this.currentTime += seconds;
    this.sources.forEach((source) => source.endIfDue());
  }
  createBufferSource() {
    const source = new FakeAudioBufferSourceNode(this);
    this.sources.push(source);
    return source as unknown as AudioBufferSourceNode;
  }

  createMediaElementSource() {
    return new FakeGainNode() as unknown as MediaElementAudioSourceNode;
  }

  async resume() {
    this.resumed += 1;
    this.state = "running";
    this.onstatechange?.();
  }

  async close() {}

  async decodeAudioData() {
    return { duration: 2 } as AudioBuffer;
  }
}

/** A media element: it plays only what the test says, as a browser would report it. */
export class FakeAudio {
  static starts: Array<() => Promise<void>> = [];
  static plays: Promise<void>[] = [];
  static created: FakeAudio[] = [];
  static last: FakeAudio | null = null;
  error = null;
  duration = 120;
  currentTime = 0;
  paused = false;
  listeners = new Map<string, () => void>();
  /** The second it stood at once its file's header arrived: where it started playing. */
  startedAt: number | undefined;

  constructor(readonly src: string) {
    FakeAudio.last = this;
    FakeAudio.created.push(this);
  }

  static reset() {
    FakeAudio.starts = [];
    FakeAudio.plays = [];
    FakeAudio.created = [];
    FakeAudio.last = null;
  }

  play() {
    const play = (FakeAudio.starts.shift() ?? (async () => {}))();
    FakeAudio.plays.push(play);
    return play;
  }

  pause() {
    this.paused = true;
  }

  load() {
    this.currentTime = 0;
  }

  removeAttribute() {}

  addEventListener(event: string, listener: () => void) {
    this.listeners.set(event, listener);
  }

  /** The file's header has arrived: its length is known, and a seek asked for before then lands. */
  loadMetadata() {
    if (this.startedAt !== undefined) return;
    this.listeners.get("loadedmetadata")?.();
    this.startedAt = this.currentTime;
  }

  /** It has played to this second. */
  playTo(seconds: number) {
    this.loadMetadata();
    this.currentTime = seconds;
    this.listeners.get("timeupdate")?.();
  }

  /** It has played into its last second. */
  playToEnd() {
    this.playTo(this.duration - 1);
  }
}

export const createStorage = () => {
  const storage = new Map<string, string>();
  return {
    getItem: vi.fn((key: string) => storage.get(key) ?? null),
    setItem: vi.fn((key: string, value: string) => {
      storage.set(key, value);
    }),
    removeItem: vi.fn((key: string) => {
      storage.delete(key);
    }),
    clear: vi.fn(() => {
      storage.clear();
    }),
  };
};
