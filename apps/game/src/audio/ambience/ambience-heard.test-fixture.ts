import { vi } from "vitest";
import { getAllAssets, type SoundId } from "@/audio/config/registry";
import { AudioManager } from "@/audio/core/AudioManager";
import { FakeAudioContext } from "@/audio/core/media-doubles.test-fixture";

interface Scheduled {
  kind: "set" | "ramp";
  value: number;
  time: number;
}

class TimedParam {
  private intrinsic = 1;
  private scheduled: Scheduled[] = [];

  constructor(private readonly clock: { currentTime: number }) {}

  get value(): number {
    return this.valueAt(this.clock.currentTime);
  }

  set value(value: number) {
    this.intrinsic = value;
    this.scheduled = [];
  }

  cancelScheduledValues(time: number) {
    this.scheduled = this.scheduled.filter((change) => change.time < time);
  }

  setValueAtTime(value: number, time: number) {
    this.scheduled.push({ kind: "set", value, time });
  }

  linearRampToValueAtTime(value: number, time: number) {
    this.scheduled.push({ kind: "ramp", value, time });
  }

  private valueAt(now: number): number {
    let value = this.intrinsic;
    let since = 0;
    for (const change of this.scheduled) {
      if (change.time <= now) {
        value = change.value;
        since = change.time;
      } else {
        if (change.kind === "set") return value;
        return value + ((change.value - value) * (now - since)) / (change.time - since);
      }
    }
    return value;
  }
}

class TimedSource {
  buffer: AudioBuffer | null = null;
  loop = false;
  detune = { value: 0 };
  onended: (() => void) | null = null;
  endsAt: number | null = null;
  private ended = false;

  constructor(private readonly clock: { currentTime: number }) {}

  connect() {}

  disconnect() {}

  start() {}

  stop(when = 0) {
    this.endsAt = Math.max(when, this.clock.currentTime);
    this.endIfDue();
  }

  endIfDue() {
    if (this.ended || this.endsAt === null || this.endsAt > this.clock.currentTime) return;
    this.ended = true;
    this.onended?.();
  }
}

class TimedAudioContext extends FakeAudioContext {
  private readonly made: TimedSource[] = [];

  override createGain() {
    return { gain: new TimedParam(this), connect() {}, disconnect() {} } as unknown as GainNode;
  }

  override createBufferSource() {
    const source = new TimedSource(this);
    this.made.push(source);
    return source as unknown as AudioBufferSourceNode;
  }

  override async decodeAudioData(bytes?: ArrayBuffer) {
    return { duration: 30, url: new TextDecoder().decode(bytes) } as unknown as AudioBuffer;
  }

  advance(seconds: number) {
    if (this.state !== "running") return;
    this.currentTime += seconds;
    this.made.forEach((source) => source.endIfDue());
  }
}

export interface HeardSource {
  bed: SoundId;
  share: number;
}

const ASSETS = getAllAssets();
const BED_OF_URL = new Map(ASSETS.map((asset) => [asset.url, asset.id as SoundId]));
const VOLUME_OF = new Map(ASSETS.map((asset) => [asset.id, asset.volume]));
const URL_OF = new Map(ASSETS.map((asset) => [asset.id, asset.url]));

const playingIn = (manager: AudioManager) =>
  manager as unknown as {
    audioContext: TimedAudioContext;
    activeSources: Set<AudioBufferSourceNode>;
    sourceGainNodes: Map<AudioBufferSourceNode, GainNode>;
  };

const fileOf = (url: string) => ({ arrayBuffer: async () => new TextEncoder().encode(url).buffer });

export const hearAmbience = async () => {
  const failing = new Set<string>();
  const held = new Map<string, Array<() => void>>();
  vi.stubGlobal("AudioContext", TimedAudioContext);
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string) => {
      if (failing.has(url)) throw new TypeError("Failed to fetch");
      const waiting = held.get(url);
      if (waiting) return new Promise((arrive) => waiting.push(() => arrive(fileOf(url))));
      return fileOf(url);
    }),
  );
  const manager = AudioManager.getInstance();
  await manager.initialize();
  ASSETS.forEach((asset) => manager.registerAsset(asset));
  const loads = vi.spyOn(manager, "loopBed");
  const sources = (): HeardSource[] =>
    [...playingIn(manager).activeSources].map((source) => {
      const bed = BED_OF_URL.get((source.buffer as unknown as { url: string }).url)!;
      return { bed, share: playingIn(manager).sourceGainNodes.get(source)!.gain.value / VOLUME_OF.get(bed)! };
    });
  return {
    manager,

    sources,

    sounding: () => sources().filter(({ share }) => share > 0),

    loaded: () =>
      Promise.allSettled(
        loads.mock.results
          .filter((_, call) => !held.has(URL_OF.get(loads.mock.calls[call][0])!))
          .map(({ value }) => value),
      ),

    advance: (seconds: number) => playingIn(manager).audioContext.advance(seconds),

    loadsOf: (bed: SoundId) => loads.mock.calls.filter(([id]) => id === bed).length,
    fail: (bed: SoundId) => failing.add(URL_OF.get(bed)!),
    heal: () => failing.clear(),

    hold: (bed: SoundId) => held.set(URL_OF.get(bed)!, []),
    arrive: (bed: SoundId) => {
      const url = URL_OF.get(bed)!;
      const waiting = held.get(url) ?? [];
      held.delete(url);
      waiting.forEach((deliver) => deliver());
    },
  };
};

export type HeardAmbience = Awaited<ReturnType<typeof hearAmbience>>;
