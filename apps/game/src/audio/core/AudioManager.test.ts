// @vitest-environment node

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { SoundId } from "../config/registry";
import { AudioCategory, type AudioAsset } from "../types";
import { AudioManager } from "./AudioManager";
import { createStorage, FakeAudio, FakeAudioContext } from "./media-doubles.test-fixture";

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

  const BED_ASSET: AudioAsset = {
    ...TEST_ASSET,
    id: "ambient.test_bed",
    url: "/sound/test-bed.mp3",
    category: AudioCategory.AMBIENT,
    loop: true,
    volume: 0.5,
  };
  const bedIds = Array.from({ length: 5 }, (_, i) => `ambient.test_bed_${i}` as SoundId);
  /** The manager's own record of what plays, read to see each bed's source and gain as the graph holds them. */
  const playingIn = (manager: AudioManager) =>
    manager as unknown as {
      activeSources: Set<AudioBufferSourceNode>;
      sourceGainNodes: Map<AudioBufferSourceNode, GainNode>;
    };

  it("loops beds outside the effects' policy, each silent until its level is set as a share of its volume", async () => {
    const manager = AudioManager.getInstance();
    await manager.initialize();
    bedIds.forEach((id) => manager.registerAsset({ ...BED_ASSET, id }));
    manager.registerAsset({ ...BED_ASSET, id: "ambient.test_effect", loop: false });

    const beds = await Promise.all(bedIds.map((id) => manager.loopBed(id)));
    const sources = [...playingIn(manager).activeSources];
    const gains = sources.map((source) => playingIn(manager).sourceGainNodes.get(source)!.gain);

    expect(sources.map((source) => source.loop)).toEqual([true, true, true, true, true]);
    expect(gains.map((gain) => gain.value)).toEqual([0, 0, 0, 0, 0]);
    beds[0]!.setLevel(0.5);
    expect(gains[0].value).toBe(0.25);
    expect(await manager.play("ambient.test_effect")).not.toBeNull();

    const stopAt = vi.spyOn(sources[0], "stop");
    beds[0]!.stop();
    expect((gains[0] as unknown as { schedule: unknown[] }).schedule.at(-1)).toEqual(["ramp", 0, 0.04]);
    expect(stopAt).toHaveBeenCalledWith(0.04);
    expect(playingIn(manager).activeSources.has(sources[0])).toBe(true);
    (manager as any).audioContext.advance(0.04);
    expect(playingIn(manager).activeSources.has(sources[0])).toBe(false);
  });

  it("cancels a bed or a sound whose file arrives after the audio was closed, without an error", async () => {
    const manager = AudioManager.getInstance();
    await manager.initialize();
    manager.registerAsset({ ...BED_ASSET, id: bedIds[0] });
    manager.registerAsset(TEST_ASSET);
    const arrivals: Array<() => void> = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(
        () => new Promise((arrive) => arrivals.push(() => arrive({ arrayBuffer: async () => new ArrayBuffer(8) }))),
      ),
    );

    const bed = manager.loopBed(bedIds[0]);
    const sound = manager.play(TEST_ASSET.id);
    await vi.waitFor(() => expect(arrivals).toHaveLength(2));
    manager.dispose();
    arrivals.forEach((arrive) => arrive());

    expect(await bed).toBeNull();
    expect(await sound).toBeNull();
  });

  it("stops a bed never given a level at once, with no ramp from a gain it never had, and settles its end", async () => {
    const manager = AudioManager.getInstance();
    await manager.initialize();
    manager.registerAsset({ ...BED_ASSET, id: bedIds[0] });
    const bed = (await manager.loopBed(bedIds[0]))!;
    const [source] = [...playingIn(manager).activeSources];
    const gain = playingIn(manager).sourceGainNodes.get(source)!.gain as unknown as { schedule: unknown[] };
    const stopAt = vi.spyOn(source, "stop");

    bed.stop();
    expect(stopAt).toHaveBeenCalledWith();
    expect(gain.schedule).toEqual([["set", 0, 0]]);
    expect(playingIn(manager).activeSources.size).toBe(0);
    await expect(bed.ended).resolves.toBeUndefined();
  });

  it("starts no bed while muted, and refuses a sound that is not a bed", async () => {
    const manager = AudioManager.getInstance();
    await manager.initialize();
    manager.registerAsset({ ...BED_ASSET, id: bedIds[0] });
    manager.registerAsset(TEST_ASSET);
    manager.registerAsset({ ...TEST_ASSET, id: "music.test_bed_theme", category: AudioCategory.MUSIC, loop: true });

    await expect(manager.loopBed(TEST_ASSET.id as SoundId)).rejects.toThrow("not a registered bed");
    await expect(manager.loopBed("music.test_bed_theme" as SoundId)).rejects.toThrow("not a registered bed");
    manager.setMuted(true);
    expect(await manager.loopBed(bedIds[0])).toBeNull();
  });
});

describe("the Ambient slider, met once", () => {
  const SETTINGS = "ETERNUM_AUDIO_SETTINGS";
  /** A returning player's saved levels from before the Ambient slider: Effects at 60 set the ambience and weather too. */
  const savedBeforeAmbient = {
    masterVolume: 0.9,
    categoryVolumes: {
      [AudioCategory.MUSIC]: 0.3,
      [AudioCategory.UI]: 0.6,
      [AudioCategory.RESOURCE]: 0.6,
      [AudioCategory.BUILDING]: 0.6,
      [AudioCategory.COMBAT]: 0.6,
      [AudioCategory.AMBIENT]: 0.6,
      [AudioCategory.ENVIRONMENT]: 0.6,
    },
    muted: false,
    spatialEnabled: true,
    qualityTier: "high",
  };
  let storage: ReturnType<typeof createStorage>;
  const reload = () => {
    AudioManager.getInstance().dispose();
    return AudioManager.getInstance().getState();
  };

  beforeEach(() => {
    vi.stubGlobal("AudioContext", FakeAudioContext);
    vi.stubGlobal("document", Object.assign(new EventTarget(), { hidden: false }));
    storage = createStorage();
    vi.stubGlobal("localStorage", storage);
  });

  afterEach(() => {
    AudioManager.getInstance().dispose();
    vi.unstubAllGlobals();
  });

  it("sets a returning player's ambience and weather to their defaults once, keeps every other level, and keeps their own Ambient after", () => {
    storage.setItem(SETTINGS, JSON.stringify(savedBeforeAmbient));
    const met = reload();

    expect(met.categoryVolumes).toEqual({
      ...savedBeforeAmbient.categoryVolumes,
      [AudioCategory.AMBIENT]: 0.15,
      [AudioCategory.ENVIRONMENT]: 0.2,
    });
    expect(met.masterVolume).toBe(0.9);
    expect(JSON.parse(storage.getItem(SETTINGS)!).categoryVolumes[AudioCategory.AMBIENT]).toBe(0.15);

    AudioManager.getInstance().setCategoryVolume(AudioCategory.AMBIENT, 0.4);
    AudioManager.getInstance().setCategoryVolume(AudioCategory.ENVIRONMENT, 0.4);
    expect(reload().categoryVolumes).toMatchObject({
      [AudioCategory.AMBIENT]: 0.4,
      [AudioCategory.ENVIRONMENT]: 0.4,
    });
  });

  it("keeps a level saved after the reset itself could not be saved: the next save marks the record with it", () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    storage.setItem(SETTINGS, JSON.stringify(savedBeforeAmbient));
    const write = storage.setItem.getMockImplementation()!;
    storage.setItem.mockImplementation(() => {
      throw new DOMException("The quota has been exceeded.", "QuotaExceededError");
    });
    expect(reload().categoryVolumes[AudioCategory.AMBIENT]).toBe(0.15);
    storage.setItem.mockImplementation(write);

    AudioManager.getInstance().setCategoryVolume(AudioCategory.AMBIENT, 0.4);
    AudioManager.getInstance().setCategoryVolume(AudioCategory.ENVIRONMENT, 0.4);
    expect(reload().categoryVolumes).toMatchObject({
      [AudioCategory.AMBIENT]: 0.4,
      [AudioCategory.ENVIRONMENT]: 0.4,
    });
  });

  it("never sets a new player's own Ambient level back", () => {
    expect(reload().categoryVolumes[AudioCategory.AMBIENT]).toBe(0.15);
    AudioManager.getInstance().setCategoryVolume(AudioCategory.AMBIENT, 0.5);
    expect(reload().categoryVolumes[AudioCategory.AMBIENT]).toBe(0.5);
    expect(reload().categoryVolumes[AudioCategory.AMBIENT]).toBe(0.5);
  });
});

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
    FakeAudio.reset();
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
      endingMs: 3_000,
      onEnded: () => {},
      onFailed,
      onRefused: () => {},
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
      endingMs: 3_000,
      onEnded: () => {},
      onFailed,
      onRefused: () => {},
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
      endingMs: 3_000,
      onEnded,
      onFailed: () => {},
      onRefused: () => {},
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

  it("starts a track resumed part way at its second once its length is known, and counts that second as played until then", async () => {
    const stream = AudioManager.getInstance().streamMusic(MUSIC_ASSET.id, {
      fadeInMs: 0,
      startSeconds: 42.5,
      endingMs: 3_000,
      onEnded: () => {},
      onFailed: () => {},
      onRefused: () => {},
    });
    await playsAnswered();
    const audio = FakeAudio.last!;
    expect([audio.currentTime, stream?.playedSeconds()]).toEqual([0, 42.5]);
    audio.loadMetadata();
    expect(audio.currentTime).toBe(42.5);
    audio.playTo(61);
    expect(stream?.playedSeconds()).toBe(61);
  });

  it("keeps the last played second when a release interrupts a fade and never resumes the old element", async () => {
    const manager = AudioManager.getInstance();
    const stream = manager.streamMusic(MUSIC_ASSET.id, {
      fadeInMs: 0,
      startSeconds: 7,
      endingMs: 3_000,
      onEnded: vi.fn(),
      onFailed: vi.fn(),
      onRefused: vi.fn(),
    })!;
    const audio = FakeAudio.last!;
    audio.playTo(12);
    const fade = stream.fadeOut(0);
    manager.stopAll();
    expect(audio.paused).toBe(true);
    expect(audio.currentTime).toBe(0);
    expect(stream.playedSeconds()).toBe(12);
    await fade;
    manager.setMuted(true);
    manager.setMuted(false);
    expect(FakeAudio.plays).toHaveLength(1);
    expect(stream.playedSeconds()).toBe(12);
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
      startSeconds: 0,
      endingMs: 3_000,
      onEnded: () => {},
      onFailed: () => {},
      onRefused: () => {},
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
