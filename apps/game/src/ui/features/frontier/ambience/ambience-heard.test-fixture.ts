import { vi } from "vitest";
import { getAllAssets, type SoundId } from "@/audio/config/registry";
import { AudioManager } from "@/audio/core/AudioManager";
import { FakeAudioContext } from "@/audio/core/media-doubles.test-fixture";

/** A change a parameter is scheduled to make: set at a time, or ramped linearly to a value by a time. */
interface Scheduled {
  kind: "set" | "ramp";
  value: number;
  time: number;
}

/** A gain's parameter as Web Audio runs it: its value at any moment follows what was scheduled up to then. */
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

/** A source as Web Audio runs it: one stopped at a time to come ends when audio time reaches it. */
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

/**
 * The Web Audio double with audio time: the test moves it on as frames pass, and it stands still while the context is
 * suspended. Its decode names the file it came from, so each source playing names its bed.
 */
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

  /** Audio time passes, unless the audio is suspended; each source whose stop time it reaches ends. */
  advance(seconds: number) {
    if (this.state !== "running") return;
    this.currentTime += seconds;
    this.made.forEach((source) => source.endIfDue());
  }
}

/** A source the manager plays, by its bed, at its gain's share of the bed's registered volume. */
export interface HeardSource {
  bed: SoundId;
  share: number;
}

const ASSETS = getAllAssets();
const BED_OF_URL = new Map(ASSETS.map((asset) => [asset.url, asset.id as SoundId]));
const VOLUME_OF = new Map(ASSETS.map((asset) => [asset.id, asset.volume]));
const URL_OF = new Map(ASSETS.map((asset) => [asset.id, asset.url]));

/** The manager's own record of what plays: its context, each source, and the gain of its own it plays through. */
const playingIn = (manager: AudioManager) =>
  manager as unknown as {
    audioContext: TimedAudioContext;
    activeSources: Set<AudioBufferSourceNode>;
    sourceGainNodes: Map<AudioBufferSourceNode, GainNode>;
  };

const fileOf = (url: string) => ({ arrayBuffer: async () => new TextEncoder().encode(url).buffer });

/**
 * Frontier's beds as the real AudioManager plays them on the Web Audio double, every registered sound known to it and
 * each file served at once, refused while it is made to fail, or held back until the test lets it arrive. The page's
 * own globals (document, storage) are the test environment's.
 */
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
    /** Every source playing, silent or not. */
    sources,
    /** The sources sounding now: those whose gain is above silence. */
    sounding: () => sources().filter(({ share }) => share > 0),
    /** Every bed asked for and not held back has loaded, or failed to, and the player has taken its answer. */
    loaded: () =>
      Promise.allSettled(
        loads.mock.results
          .filter((_, call) => !held.has(URL_OF.get(loads.mock.calls[call][0])!))
          .map(({ value }) => value),
      ),
    /** Audio time passes, unless the audio is suspended. */
    advance: (seconds: number) => playingIn(manager).audioContext.advance(seconds),
    /** How many times a bed was asked to load. */
    loadsOf: (bed: SoundId) => loads.mock.calls.filter(([id]) => id === bed).length,
    fail: (bed: SoundId) => failing.add(URL_OF.get(bed)!),
    heal: () => failing.clear(),
    /** The bed's file is held back from now until `arrive`. */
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
