// @vitest-environment node

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { gainOf } from "../config/volumes";
import { AudioCategory, type AudioAsset } from "../types";
import { AudioManager } from "./AudioManager";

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

  exponentialRampToValueAtTime(value: number, time: number) {
    this.schedule.push(["exponential", value, time]);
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
  buffer: AudioBuffer | null = null;
  loop = false;
  detune = { value: 0 };
  onended: (() => void) | null = null;
  private listeners = new Map<string, Set<() => void>>();

  connect() {}

  disconnect() {}

  start() {}

  stop() {
    this.onended?.();
    this.listeners.get("ended")?.forEach((listener) => listener());
  }

  addEventListener(event: string, listener: () => void) {
    const listeners = this.listeners.get(event) ?? new Set<() => void>();
    listeners.add(listener);
    this.listeners.set(event, listeners);
  }
}

class FakeAudioContext {
  state: AudioContextState = "running";
  suspended = 0;
  resumed = 0;

  async suspend() {
    this.suspended += 1;
    this.state = "suspended";
  }

  currentTime = 0;
  destination = {};

  createGain() {
    return new FakeGainNode() as unknown as GainNode;
  }

  sampleRate = 48000;

  createBuffer(numberOfChannels: number, length: number) {
    return { numberOfChannels, getChannelData: () => new Float32Array(length) };
  }

  createBiquadFilter() {
    return { frequency: { value: 0, setTargetAtTime() {} }, Q: { value: 0 }, connect() {} };
  }

  createOscillator() {
    return { frequency: new FakeAudioParam(), connect() {}, start() {}, stop() {} };
  }

  createBufferSource() {
    return new FakeAudioBufferSourceNode() as unknown as AudioBufferSourceNode;
  }

  createMediaElementSource() {
    return new FakeGainNode() as unknown as MediaElementAudioSourceNode;
  }

  async resume() {
    this.resumed += 1;
    this.state = "running";
  }

  async close() {}

  async decodeAudioData(file: ArrayBuffer) {
    const height = new Uint8Array(file)[0] / 100;
    const samples = Float32Array.from({ length: 24_000 }, (_, index) => height * Math.sin(index / 8));
    return {
      duration: 2,
      length: samples.length,
      sampleRate: 48_000,
      numberOfChannels: 1,
      getChannelData: () => samples,
    } as unknown as AudioBuffer;
  }
}

const TEST_ASSET: AudioAsset = {
  id: "ui.test_click",
  url: "/sound/ui/test_click.wav",
  category: AudioCategory.UI,
  priority: 8,
  poolSize: 1,
  spatial: false,
  loop: false,
  volume: 0.7,
};

const createStorage = () => {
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

describe("AudioManager mixing", () => {
  beforeEach(() => {
    vi.stubGlobal("AudioContext", FakeAudioContext);
    vi.stubGlobal("document", Object.assign(new EventTarget(), { hidden: false }));
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({ arrayBuffer: async () => new ArrayBuffer(8) })),
    );
    vi.stubGlobal("localStorage", createStorage());
  });

  afterEach(() => {
    AudioManager.getInstance().dispose();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("raises one wind with progress, fades on stalls and releases it as the chime sounds", async () => {
    const manager = AudioManager.getInstance();
    const voices = vi.spyOn(FakeAudioContext.prototype, "createOscillator");
    const wind = vi.spyOn(FakeAudioBufferSourceNode.prototype, "start");
    const stop = vi.spyOn(FakeAudioBufferSourceNode.prototype, "stop");
    const open = () => document.dispatchEvent(new Event("mist-opening"));
    const load = () => manager.setOpeningProgress(0.25);
    load();
    open();
    await manager.initialize();
    manager.setMuted(true);
    load();
    open();
    manager.setMuted(false);
    Object.assign(document, { hidden: true });
    load();
    open();
    Object.assign(document, { hidden: false });
    expect(wind).not.toHaveBeenCalled();
    expect(voices).not.toHaveBeenCalled();
    const gains = vi.spyOn(FakeAudioContext.prototype, "createGain");
    load();
    const level = gains.mock.results[0].value.gain;
    expect(level.schedule[1]).toEqual(["ramp", 0.309375, 0.45]);
    manager.setOpeningProgress(1);
    expect(level.schedule.slice(1)).toEqual([
      ["ramp", 1.2, 0.45],
      ["set", 1.2, 0.8],
      ["exponential", 0.0001, 3],
    ]);
    expect(wind).toHaveBeenCalledTimes(1);
    expect(voices).not.toHaveBeenCalled();
    open();
    expect(stop).toHaveBeenCalledWith(0.65);
    expect(voices.mock.results.map(({ value }) => value.frequency.schedule[0])).toEqual([
      ["set", 196, 0.08],
      ["set", 392, 0.08],
      ["set", 588, 0.28],
    ]);
    expect(fetch).not.toHaveBeenCalled();
  });

  it("pitches a play by its cents and plays the next one at the asset's own pitch", async () => {
    const manager = AudioManager.getInstance();
    await manager.initialize();
    manager.registerAsset(TEST_ASSET);

    // Each asset has a repeat cooldown, so the second play comes a second later.
    const now = vi.spyOn(performance, "now").mockReturnValue(10_000);
    const pitched = await manager.play(TEST_ASSET.id, { detuneCents: 300 });
    now.mockReturnValue(11_000);
    const plain = await manager.play(TEST_ASSET.id);
    now.mockRestore();

    expect(pitched?.detune.value).toBe(300);
    expect(plain?.detune.value).toBe(0);
  });

  it("keeps a saved music level at its previous gain across a settings change and reload", () => {
    localStorage.setItem(
      "REALMS_SOUND",
      JSON.stringify({ categoryVolumes: { [AudioCategory.MUSIC]: 0.3, [AudioCategory.UI]: 0 } }),
    );
    const manager = AudioManager.getInstance();
    manager.setMasterVolume(0.7);
    manager.dispose();
    const volumes = AudioManager.getInstance().getState().categoryVolumes;
    expect(gainOf(AudioCategory.MUSIC, volumes[AudioCategory.MUSIC])).toBeCloseTo(
      0.3 ** (Math.log(0.08) / Math.log(0.5)),
      9,
    );
    expect(volumes[AudioCategory.UI]).toBe(0);
  });

  it("opens a returning player's sound as loud as they had set it, and keeps it so", () => {
    localStorage.setItem(
      "ETERNUM_AUDIO_SETTINGS",
      JSON.stringify({ masterVolume: 0.8, muted: true, categoryVolumes: { [AudioCategory.UI]: 0.04 } }),
    );
    (AudioManager as any).instance = undefined;
    const { masterVolume, muted, categoryVolumes } = AudioManager.getInstance().getState();
    expect([masterVolume, muted]).toEqual([0.8, true]);
    expect(gainOf(AudioCategory.UI, categoryVolumes[AudioCategory.UI])).toBeCloseTo(0.04, 9);
    expect(categoryVolumes[AudioCategory.MUSIC]).toBeCloseTo(0.5, 9);

    AudioManager.getInstance().setCategoryVolume(AudioCategory.MUSIC, 0.9);
    (AudioManager as any).instance = undefined;
    const again = AudioManager.getInstance().getState().categoryVolumes;
    expect(again[AudioCategory.MUSIC]).toBe(0.9);
    expect(gainOf(AudioCategory.UI, again[AudioCategory.UI])).toBeCloseTo(0.04, 9);
  });

  it("keeps the source gain at the asset volume when the category slider changes", async () => {
    const manager = AudioManager.getInstance();
    await manager.initialize();
    manager.registerAsset(TEST_ASSET);

    const source = await manager.play(TEST_ASSET.id);

    expect(source).not.toBeNull();

    manager.setCategoryVolume(AudioCategory.UI, 0.5);

    const sourceGainNode = (manager as any).sourceGainNodes.get(source);
    const categoryGainNode = (manager as any).categoryGainNodes.get(AudioCategory.UI);

    expect(sourceGainNode.gain.value).toBe(TEST_ASSET.volume);
    expect(categoryGainNode.gain.value).toBeCloseTo(0.6, 9);
  });
});

class FakeAudio {
  static starts: Array<() => Promise<void>> = [];
  static plays: Promise<void>[] = [];
  static last: FakeAudio | null = null;
  error = null;
  duration = 120;
  currentTime = 0;
  listeners = new Map<string, () => void>();

  constructor(readonly src: string) {
    FakeAudio.last = this;
  }

  play() {
    const play = (FakeAudio.starts.shift() ?? (async () => {}))();
    FakeAudio.plays.push(play);
    return play;
  }

  paused = false;

  pause() {
    this.paused = true;
  }

  load() {}

  removeAttribute() {}

  addEventListener(event: string, listener: () => void) {
    this.listeners.set(event, listener);
  }
}

const MUSIC_ASSET: AudioAsset = {
  ...TEST_ASSET,
  id: "music.test_theme",
  url: "/sound/music/test.mp3",
  category: AudioCategory.MUSIC,
};

const refuseAutoplay = async () => {
  throw new DOMException("play() needs a user gesture", "NotAllowedError");
};

const playsAnswered = () => Promise.allSettled(FakeAudio.plays);

describe("AudioManager music streams", () => {
  beforeEach(async () => {
    vi.stubGlobal("AudioContext", FakeAudioContext);
    vi.stubGlobal("document", Object.assign(new EventTarget(), { hidden: false }));
    vi.stubGlobal("Audio", FakeAudio);
    vi.stubGlobal("window", new EventTarget());
    vi.stubGlobal("localStorage", createStorage());
    FakeAudio.starts = [];
    FakeAudio.plays = [];
    await AudioManager.getInstance().initialize();
    AudioManager.getInstance().registerAsset(MUSIC_ASSET);
  });

  afterEach(() => {
    AudioManager.getInstance().dispose();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("reports a track the browser refused as unstarted, lets it go, and leaves the next tap to its caller", async () => {
    FakeAudio.starts = [refuseAutoplay];
    const onFailed = vi.fn();
    const onRefused = vi.fn();
    AudioManager.getInstance().streamMusic(MUSIC_ASSET.id, {
      fadeInMs: 0,
      startSeconds: 0,
      endingMs: 3_000,
      onEnded: () => {},
      onFailed,
      onRefused,
    });
    await playsAnswered();
    expect(onRefused).toHaveBeenCalledTimes(1);
    expect(FakeAudio.last?.paused).toBe(true);

    window.dispatchEvent(new Event("pointerdown"));
    await playsAnswered();
    expect(FakeAudio.plays).toHaveLength(1);
    expect(onFailed).not.toHaveBeenCalled();
  });

  it("reports a track that cannot load", async () => {
    FakeAudio.starts = [
      async () => {
        throw new Error("404");
      },
    ];
    vi.spyOn(console, "error").mockImplementation(() => {});
    const onFailed = vi.fn();
    AudioManager.getInstance().streamMusic(MUSIC_ASSET.id, {
      fadeInMs: 0,
      startSeconds: 0,
      onRefused: vi.fn(),
      endingMs: 3_000,
      onEnded: () => {},
      onFailed,
    });
    await playsAnswered();
    expect(onFailed).toHaveBeenCalledTimes(1);
  });

  it("reports a track that fails partway, once", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const onFailed = vi.fn();
    AudioManager.getInstance().streamMusic(MUSIC_ASSET.id, {
      fadeInMs: 0,
      startSeconds: 0,
      onRefused: vi.fn(),
      endingMs: 3_000,
      onEnded: () => {},
      onFailed,
    });
    await playsAnswered();
    FakeAudio.last?.listeners.get("error")?.();
    FakeAudio.last?.listeners.get("error")?.();
    expect(onFailed).toHaveBeenCalledTimes(1);
  });

  it("tells the router a track is ending once, a crossfade before its end", async () => {
    const onEnded = vi.fn();
    AudioManager.getInstance().streamMusic(MUSIC_ASSET.id, {
      fadeInMs: 0,
      startSeconds: 0,
      onRefused: vi.fn(),
      endingMs: 3_000,
      onEnded,
      onFailed: () => {},
    });
    await playsAnswered();
    const audio = FakeAudio.last!;
    audio.currentTime = 100;
    audio.listeners.get("timeupdate")?.();
    expect(onEnded).not.toHaveBeenCalled();
    audio.currentTime = 117.5;
    audio.listeners.get("timeupdate")?.();
    audio.listeners.get("timeupdate")?.();
    audio.listeners.get("ended")?.();
    expect(onEnded).toHaveBeenCalledTimes(1);
  });

  it("plays every file of a sound as loud as the sound it is matched to", async () => {
    const heights: Record<string, number> = { "/quiet.mp3": 10, "/loud.mp3": 40, "/sound/cb/hex-own.mp3": 20 };
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => ({ arrayBuffer: async () => new Uint8Array([heights[url]]).buffer })),
    );
    const manager = AudioManager.getInstance();
    await manager.initialize();
    manager.registerAsset({ ...TEST_ASSET, variations: ["/quiet.mp3", "/loud.mp3"] });
    const clock = vi.spyOn(performance, "now");
    const heardOf = async (at: number, id: string) => {
      clock.mockReturnValue(at);
      const source = (await manager.play(id, { asLoudAs: "ui.point" }))!;
      const gain = (manager as any).sourceGainNodes.get(source).gain.value as number;
      return gain * Math.max(...source.buffer!.getChannelData(0));
    };

    const pointing = await heardOf(10_000, "ui.point");
    expect(pointing).toBeCloseTo(0.35 * 0.2, 4);
    expect(await heardOf(11_000, TEST_ASSET.id)).toBeCloseTo(pointing, 4);
    expect(await heardOf(12_000, TEST_ASSET.id)).toBeCloseTo(pointing, 4);
  });

  it("dips the music by half for a stinger's length, then brings it back", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({ arrayBuffer: async () => new ArrayBuffer(8) })),
    );
    const manager = AudioManager.getInstance();
    manager.registerAsset({ ...TEST_ASSET, id: "ui.levelup" });
    await manager.playStinger("ui.levelup");
    const music = 0.44;
    const musicGain = (manager as any).categoryGainNodes.get(AudioCategory.MUSIC);
    expect(musicGain.gain.schedule.slice(1)).toEqual([
      ["ramp", expect.closeTo(music / 2, 9), 0.15],
      ["set", expect.closeTo(music / 2, 9), 2],
      ["ramp", expect.closeTo(music, 9), 3],
    ]);
  });

  it("quiets the audio while the page is hidden, and brings the music back when it shows again", async () => {
    AudioManager.getInstance().streamMusic(MUSIC_ASSET.id, {
      fadeInMs: 0,
      startSeconds: 0,
      onRefused: vi.fn(),
      endingMs: 3_000,
      onEnded: () => {},
      onFailed: () => {},
    });
    await playsAnswered();
    const context = (AudioManager.getInstance() as any).audioContext as FakeAudioContext;
    const audio = FakeAudio.last!;
    const played = FakeAudio.plays.length;

    Object.assign(document, { hidden: true });
    document.dispatchEvent(new Event("visibilitychange"));
    expect(context.suspended).toBe(1);
    expect(audio.paused).toBe(true);

    Object.assign(document, { hidden: false });
    document.dispatchEvent(new Event("visibilitychange"));
    expect(context.state).toBe("running");
    expect(FakeAudio.plays).toHaveLength(played + 1);
  });

  it("refuses to play a music track as a sound effect", async () => {
    await expect(AudioManager.getInstance().play(MUSIC_ASSET.id)).rejects.toThrow("stream it with streamMusic");
  });
});
