// @vitest-environment node

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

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

  async decodeAudioData() {
    return { duration: 2 } as AudioBuffer;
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

  it("uses the per-play gain for the source volume and the category node for category scaling", async () => {
    const manager = AudioManager.getInstance();
    await manager.initialize();
    manager.registerAsset(TEST_ASSET);

    const source = await manager.play(TEST_ASSET.id);

    expect(source).not.toBeNull();

    const sourceGainNode = (manager as any).sourceGainNodes.get(source);
    const categoryGainNode = (manager as any).categoryGainNodes.get(AudioCategory.UI);

    expect(sourceGainNode.gain.value).toBe(TEST_ASSET.volume);
    expect(categoryGainNode.gain.value).toBe(manager.getState().categoryVolumes[AudioCategory.UI]);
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

  it("starts from the rebalanced category defaults", () => {
    const manager = AudioManager.getInstance();

    expect(manager.getState()).toMatchObject({
      masterVolume: 1,
      muted: false,
      categoryVolumes: {
        [AudioCategory.MUSIC]: 0.08,
        [AudioCategory.UI]: 0.2,
        [AudioCategory.RESOURCE]: 0.25,
        [AudioCategory.BUILDING]: 0.2,
        [AudioCategory.COMBAT]: 0.1,
        [AudioCategory.AMBIENT]: 0.15,
        [AudioCategory.ENVIRONMENT]: 0.2,
      },
    });
  });

  it("keeps the source gain at the asset volume when the category slider changes", async () => {
    const manager = AudioManager.getInstance();
    await manager.initialize();
    manager.registerAsset(TEST_ASSET);

    const source = await manager.play(TEST_ASSET.id);

    expect(source).not.toBeNull();

    manager.setCategoryVolume(AudioCategory.UI, 0.25);

    const sourceGainNode = (manager as any).sourceGainNodes.get(source);
    const categoryGainNode = (manager as any).categoryGainNodes.get(AudioCategory.UI);

    expect(sourceGainNode.gain.value).toBe(TEST_ASSET.volume);
    expect(categoryGainNode.gain.value).toBe(0.25);
  });
});

class FakeAudio {
  static starts: Array<() => Promise<void>> = [];
  static played = 0;
  static last: FakeAudio | null = null;
  error = null;
  duration = 120;
  currentTime = 0;
  listeners = new Map<string, () => void>();

  constructor(readonly src: string) {
    FakeAudio.last = this;
  }

  play() {
    FakeAudio.played += 1;
    return (FakeAudio.starts.shift() ?? (async () => {}))();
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

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

describe("AudioManager music streams", () => {
  beforeEach(async () => {
    vi.stubGlobal("AudioContext", FakeAudioContext);
    vi.stubGlobal("document", Object.assign(new EventTarget(), { hidden: false }));
    vi.stubGlobal("Audio", FakeAudio);
    vi.stubGlobal("window", new EventTarget());
    vi.stubGlobal("localStorage", createStorage());
    FakeAudio.starts = [];
    FakeAudio.played = 0;
    await AudioManager.getInstance().initialize();
    AudioManager.getInstance().registerAsset(MUSIC_ASSET);
  });

  afterEach(() => {
    AudioManager.getInstance().dispose();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("starts a track the browser refused on the page's next tap", async () => {
    FakeAudio.starts = [refuseAutoplay];
    const onFailed = vi.fn();
    AudioManager.getInstance().streamMusic(MUSIC_ASSET.id, {
      fadeInMs: 0,
      endingMs: 3_000,
      onEnded: () => {},
      onFailed,
    });
    await settle();
    expect(FakeAudio.played).toBe(1);

    window.dispatchEvent(new Event("pointerdown"));
    await settle();
    expect(FakeAudio.played).toBe(2);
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
      endingMs: 3_000,
      onEnded: () => {},
      onFailed,
    });
    await settle();
    expect(onFailed).toHaveBeenCalledTimes(1);
  });

  it("reports a track that fails partway, once", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const onFailed = vi.fn();
    AudioManager.getInstance().streamMusic(MUSIC_ASSET.id, {
      fadeInMs: 0,
      endingMs: 3_000,
      onEnded: () => {},
      onFailed,
    });
    await settle();
    FakeAudio.last?.listeners.get("error")?.();
    FakeAudio.last?.listeners.get("error")?.();
    expect(onFailed).toHaveBeenCalledTimes(1);
  });

  it("tells the router a track is ending once, a crossfade before its end", async () => {
    const onEnded = vi.fn();
    AudioManager.getInstance().streamMusic(MUSIC_ASSET.id, {
      fadeInMs: 0,
      endingMs: 3_000,
      onEnded,
      onFailed: () => {},
    });
    await settle();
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

  it("dips the music by half for a stinger's length, then brings it back", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({ arrayBuffer: async () => new ArrayBuffer(8) })),
    );
    const manager = AudioManager.getInstance();
    manager.registerAsset({ ...TEST_ASSET, id: "ui.levelup" });
    await manager.playStinger("ui.levelup");
    const music = manager.getState().categoryVolumes[AudioCategory.MUSIC];
    const musicGain = (manager as any).categoryGainNodes.get(AudioCategory.MUSIC);
    expect(musicGain.gain.schedule.slice(1)).toEqual([
      ["ramp", music / 2, 0.15],
      ["set", music / 2, 2],
      ["ramp", music, 3],
    ]);
  });

  it("quiets the audio while the page is hidden, and brings the music back when it shows again", async () => {
    AudioManager.getInstance().streamMusic(MUSIC_ASSET.id, {
      fadeInMs: 0,
      endingMs: 3_000,
      onEnded: () => {},
      onFailed: () => {},
    });
    await settle();
    const context = (AudioManager.getInstance() as any).audioContext as FakeAudioContext;
    const audio = FakeAudio.last!;
    const played = FakeAudio.played;

    Object.assign(document, { hidden: true });
    document.dispatchEvent(new Event("visibilitychange"));
    expect(context.suspended).toBe(1);
    expect(audio.paused).toBe(true);

    Object.assign(document, { hidden: false });
    document.dispatchEvent(new Event("visibilitychange"));
    expect(context.state).toBe("running");
    expect(FakeAudio.played).toBe(played + 1);
  });

  it("refuses to play a music track as a sound effect", async () => {
    await expect(AudioManager.getInstance().play(MUSIC_ASSET.id)).rejects.toThrow("stream it with streamMusic");
  });
});
