import { MIST_OPENING } from "@/opening-mist/events";
import { publishAudioStart } from "@/observability/audio-starts";
import { loudnessOf } from "./loudness";
import { FRONTIER_SOUNDS } from "../config/frontier-sounds";
import { VERBOSE_LOGS_ENABLED } from "@/utils/dev-mode";
import {
  AudioAsset,
  AudioCategory,
  AudioMetrics,
  AudioPlayOptions,
  AudioState,
  BedPlayback,
  FrontierSoundPhase,
  MusicStream,
  MusicStreamOptions,
} from "../types";
import { AudioPlaybackPolicy, type PlaybackCategory, PlaybackRejectionReason } from "./AudioPlaybackPolicy";
import { AudioPoolManager } from "./AudioPoolManager";
import { createOpeningSound } from "./opening-sound";
import { getAllAssets, type SoundId } from "../config/registry";
import { AMBIENT_CATEGORIES, DEFAULT_VOLUMES, gainOf, previousVolumes, volumesOfGains } from "../config/volumes";

type FrontierId = keyof typeof FRONTIER_SOUNDS;
type CueSlot = "army" | "boundary";
interface CueLayer {
  id: FrontierId;
  delay?: number;
  gain?: number;
  endsWith?: FrontierId;
}
interface Cue {
  sources: Map<AudioBufferSourceNode, number>;
  releasing: Set<AudioBufferSourceNode>;
}
const frontierSounds = new Map<string, (typeof FRONTIER_SOUNDS)[FrontierId]>(Object.entries(FRONTIER_SOUNDS));

const STINGER_DUCK_GAIN = 0.5;
const STINGER_DUCK_DOWN_SECONDS = 0.15;
const STINGER_DUCK_UP_SECONDS = 1;

const SOURCE_RELEASE_SECONDS = 0.04;

const isAutoplayRefusal = (error: unknown) => error instanceof DOMException && error.name === "NotAllowedError";

const startFrom = (element: HTMLAudioElement, seconds: number): (() => number) => {
  if (seconds <= 0) return () => element.currentTime;
  let seeked = false;
  element.addEventListener(
    "loadedmetadata",
    () => {
      element.currentTime = seconds;
      seeked = true;
    },
    { once: true },
  );
  return () => (seeked ? element.currentTime : seconds);
};

export class AudioManager {
  private static instance: AudioManager;
  private audioContext: AudioContext | null = null;
  private masterGainNode: GainNode | null = null;
  private categoryGainNodes: Map<AudioCategory, GainNode> = new Map();
  private audioAssets: Map<string, AudioAsset> = new Map();
  private loadedAudio: Map<string, AudioBuffer> = new Map();
  private activeSources: Set<AudioBufferSourceNode> = new Set();
  private musicStreams: Set<() => void> = new Set();
  private musicElements: Set<HTMLAudioElement> = new Set();
  private sourceGainNodes: Map<AudioBufferSourceNode, GainNode> = new Map();
  private sourceMetadata: Map<
    AudioBufferSourceNode,
    { assetId: string; category: PlaybackCategory; policy: AudioPlaybackPolicy }
  > = new Map();
  private poolManager: AudioPoolManager | null = null;
  private readonly cues = new Map<CueSlot, Cue>();
  private frontier = false;
  private phase: FrontierSoundPhase = "day";
  private readonly clockListeners = new Set<() => void>();
  readonly subscribeClock = (listener: () => void) => {
    this.clockListeners.add(listener);
    return () => this.clockListeners.delete(listener);
  };
  private readonly clockChanged = () => this.clockListeners.forEach((listener) => listener());

  get audioTime(): number | null {
    return this.audioContext?.state === "running" && !this.isQuiet() ? this.audioContext.currentTime : null;
  }

  private get silent(): boolean {
    return this.phase === "dark" || this.phase === "seasonOver";
  }

  setFrontierPhase(phase: FrontierSoundPhase): void {
    if (!this.frontier || this.phase === phase) return;
    this.phase = phase;
    if (phase === "dayEnd" || phase === "dark") this.musicStreams.forEach((release) => release());
    if (!this.silent && phase !== "dayEnd") return;

    this.resetEffects(this.silent ? "all" : "weather");
    if (this.silent) this.stopCue("army");
    if (phase === "dark") this.stopCue("boundary");
  }
  private playbackPolicy = new AudioPlaybackPolicy();
  private state: AudioState;
  private readonly muteListeners = new Set<() => void>();
  private static readonly STORAGE_KEY = "REALMS_SOUND_V2";
  private static readonly GAINS_STORAGE_KEY = "ETERNUM_AUDIO_SETTINGS";

  private lastPlayedVariation: Map<string, number> = new Map();

  private static readonly VOLUME_RAMP_DURATION = 0.015;

  private constructor() {
    this.state = this.loadPersistedState();
  }

  static getInstance(): AudioManager {
    if (!AudioManager.instance) {
      AudioManager.instance = new AudioManager();
    }
    return AudioManager.instance;
  }

  private getDefaultState(): AudioState {
    return {
      masterVolume: 1.0,
      categoryVolumes: { ...DEFAULT_VOLUMES },
      muted: false,
      spatialEnabled: true,
      qualityTier: "high",
    };
  }

  private loadPersistedState(): AudioState {
    try {
      const stored = localStorage.getItem(AudioManager.STORAGE_KEY);
      if (stored) {
        const { metAmbientSlider, categoryVolumes, ...kept } = JSON.parse(stored);
        const volumes = { ...DEFAULT_VOLUMES, ...categoryVolumes };
        const state = { ...this.getDefaultState(), ...kept, categoryVolumes: volumes };
        if (!metAmbientSlider) {
          for (const category of AMBIENT_CATEGORIES) volumes[category] = DEFAULT_VOLUMES[category];
          this.saveState(state);
        }
        return state;
      }
      const previous = localStorage.getItem("REALMS_SOUND");
      if (previous) {
        const { categoryVolumes = {}, ...kept } = JSON.parse(previous);
        return { ...this.getDefaultState(), ...kept, categoryVolumes: previousVolumes(categoryVolumes) };
      }
      const storedAsGains = localStorage.getItem(AudioManager.GAINS_STORAGE_KEY);
      if (storedAsGains) {
        const { categoryVolumes = {}, ...kept } = JSON.parse(storedAsGains);
        return { ...this.getDefaultState(), ...kept, categoryVolumes: volumesOfGains(categoryVolumes) };
      }
    } catch (error) {
      console.warn("Failed to load persisted audio settings:", error);
    }
    return this.getDefaultState();
  }

  private saveState(state: AudioState = this.state): void {
    try {
      localStorage.setItem(AudioManager.STORAGE_KEY, JSON.stringify({ ...state, metAmbientSlider: true }));
    } catch (error) {
      console.warn("Failed to save audio settings:", error);
    }
  }

  async initialize(): Promise<void> {
    if (this.audioContext) return this.resumeContext();

    try {
      this.audioContext = new AudioContext();
      this.poolManager = new AudioPoolManager(this.audioContext);
      this.setupAudioGraph();
      getAllAssets().forEach((asset) => this.registerAsset(asset));
      this.audioContext.onstatechange = this.clockChanged;
      this.clockChanged();
      document.addEventListener(MIST_OPENING, this.soundOpening);
      document.addEventListener("visibilitychange", this.applyQuiet);
      await this.resumeContext();
    } catch (error) {
      console.error("Failed to initialize AudioManager:", error);
      throw error;
    }
  }

  private setupAudioGraph(): void {
    if (!this.audioContext) return;

    this.masterGainNode = this.audioContext.createGain();
    this.masterGainNode.connect(this.audioContext.destination);
    this.masterGainNode.gain.value = this.state.masterVolume;

    Object.values(AudioCategory).forEach((category) => {
      const gainNode = this.audioContext!.createGain();
      gainNode.connect(this.masterGainNode!);
      gainNode.gain.value = this.gainOf(category);
      this.categoryGainNodes.set(category, gainNode);
    });
  }

  private isQuiet(): boolean {
    return this.state.muted || document.hidden;
  }

  private swell?: ReturnType<typeof createOpeningSound>;

  private openingSound() {
    if (this.isQuiet() || this.audioContext?.state !== "running") return;
    const ui = this.categoryGainNodes.get(AudioCategory.UI);
    if (!ui) return;
    this.swell ??= createOpeningSound(this.audioContext, ui);
    return this.swell;
  }

  setOpeningProgress(share: number | null): void {
    if (share === null) this.stopSwell();
    else this.openingSound()?.rise(share);
  }

  private stopSwell(): void {
    this.swell?.release();
    this.swell = undefined;
  }

  private readonly soundOpening = (): void => {
    const sound = this.openingSound();
    this.stopSwell();
    sound?.chime();
  };

  private readonly applyQuiet = (): void => {
    if (!this.audioContext) return;
    this.clockChanged();
    if (this.isQuiet()) {
      this.stopSwell();
      void this.audioContext.suspend();
      this.musicElements.forEach((element) => element.pause());
      return;
    }
    void this.audioContext.resume();
    this.musicElements.forEach((element) => {
      element.play().catch((error: unknown) => console.warn("Music could not resume", error));
    });
  };

  private async resumeContext(): Promise<void> {
    if (this.isQuiet()) return;
    if (this.audioContext?.state === "suspended") {
      await this.audioContext.resume();
    }
  }

  private rampGain(gainNode: GainNode, targetValue: number): void {
    if (!this.audioContext) return;

    const now = this.audioContext.currentTime;

    gainNode.gain.cancelScheduledValues(now);
    gainNode.gain.setValueAtTime(gainNode.gain.value, now);
    gainNode.gain.linearRampToValueAtTime(targetValue, now + AudioManager.VOLUME_RAMP_DURATION);
  }

  registerAsset(asset: AudioAsset): void {
    this.audioAssets.set(asset.id, asset);
  }

  async registerAssetWithPreload(asset: AudioAsset): Promise<void> {
    this.audioAssets.set(asset.id, asset);

    if (asset.priority >= 8 && this.poolManager) {
      try {
        const buffer = await this.loadAsset(asset.id);
        if (buffer && this.poolManager) this.poolManager.registerAsset(asset, buffer);
      } catch (error) {
        console.warn(`Failed to pre-load asset ${asset.id}:`, error);
      }
    }
  }

  async loadAsset(assetId: string): Promise<AudioBuffer | null> {
    const cached = this.loadedAudio.get(assetId);
    const asset = this.audioAssets.get(assetId);

    if (!asset || !this.audioContext) {
      throw new Error(`Asset ${assetId} not found or AudioContext not initialized`);
    }

    if (cached) {
      if (this.poolManager) {
        this.poolManager.registerAsset(asset, cached);
      }
      return cached;
    }

    try {
      const audioBuffer = await this.decode(asset.url);
      if (!audioBuffer) return null;

      this.loadedAudio.set(assetId, audioBuffer);

      if (this.poolManager) {
        this.poolManager.registerAsset(asset, audioBuffer);
      }

      return audioBuffer;
    } catch (error) {
      throw new Error(`Failed to load audio asset ${assetId}`, { cause: error });
    }
  }

  private async loadAudioByUrl(url: string): Promise<AudioBuffer | null> {
    const cached = this.loadedAudio.get(url);
    if (cached) {
      return cached;
    }

    try {
      const audioBuffer = await this.decode(url);
      if (audioBuffer) this.loadedAudio.set(url, audioBuffer);
      return audioBuffer;
    } catch (error) {
      throw new Error(`Failed to load audio from ${url}`, { cause: error });
    }
  }

  private async decode(url: string): Promise<AudioBuffer | null> {
    const context = this.audioContext;
    if (!context) {
      throw new Error("AudioContext not initialized");
    }
    const bytes = await (await fetch(url)).arrayBuffer();
    if (this.audioContext !== context) return null;
    const buffer = await context.decodeAudioData(bytes);
    return this.audioContext === context ? buffer : null;
  }

  soundFor<T extends string | null>({ frontier, other }: { frontier: FrontierId; other: T }): FrontierId | T {
    return this.frontier ? frontier : other;
  }

  mountFrontier(): () => void {
    this.changeSet(true);
    return () => this.changeSet(false);
  }

  private changeSet(frontier: boolean): void {
    this.cues.forEach((_, slot) => this.stopCue(slot));
    this.frontier = frontier;
    this.phase = "day";
    this.resetEffects("all");
  }

  private resetEffects(stop: "all" | "weather"): void {
    this.playbackPolicy = new AudioPlaybackPolicy();
    this.sourceMetadata.forEach(({ category }, source) => {
      if (stop === "all" || category === "weather") this.stop(source);
    });
  }

  private gainOf(category: AudioCategory): number {
    return gainOf(category, this.state.categoryVolumes[category]);
  }

  private async volumeAsLoudAs(assetId: SoundId, buffer: AudioBuffer): Promise<number> {
    const reference = await this.loadAsset(assetId);
    if (!reference) return 0;
    return (this.audioAssets.get(assetId)!.volume * loudnessOf(reference)) / loudnessOf(buffer);
  }

  private pick<T>(id: string, takes: readonly T[]): T {
    if (takes.length === 1) return takes[0];
    const key = this.frontier ? "frontier:" + id : id;
    const last = this.lastPlayedVariation.get(key);
    const draw = Math.floor(Math.random() * (takes.length - (last === undefined ? 0 : 1)));
    const index = last !== undefined && draw >= last ? draw + 1 : draw;
    this.lastPlayedVariation.set(key, index);
    return takes[index];
  }

  async play(assetId: string, options: AudioPlayOptions = {}): Promise<AudioBufferSourceNode | null> {
    if (!this.audioContext || this.isQuiet() || this.silent) return null;
    const policy = this.playbackPolicy;
    await this.resumeContext();
    if (policy !== this.playbackPolicy || this.state.muted || !this.audioContext) return null;

    const asset = this.audioAssets.get(assetId);
    const replacement = frontierSounds.get(assetId);
    const sound = this.frontier || options.asLoudAs ? replacement : undefined;
    const category = sound?.category ?? asset?.category;
    if (category === "weather" && this.phase === "dayEnd") return null;
    if (!category) {
      if (!replacement) console.warn(`Audio asset ${assetId} not found`);
      return null;
    }
    if (category === AudioCategory.MUSIC) throw new Error(`${assetId} is music: stream it with streamMusic`);
    const request = { assetId, category, priority: options.priority ?? asset?.priority ?? 5, nowMs: performance.now() };
    const decision = policy.registerStart(request);
    if (!decision.allowed) {
      this.handlePlaybackRejection(assetId, decision.reason);
      return null;
    }

    const take = sound ? this.pick<{ url: string; volume: number }>(assetId, sound.files) : undefined;
    const byUrl = take || asset?.variations?.length;
    const file = take?.url ?? (asset?.variations?.length ? this.pick(assetId, asset.variations) : asset!.url);
    let source: AudioBufferSourceNode | undefined;
    try {
      const buffer = byUrl ? await this.loadAudioByUrl(file) : await this.loadAsset(assetId);
      if (!buffer || !this.audioContext || this.state.muted || policy !== this.playbackPolicy) return null;
      const node = (!byUrl && this.poolManager?.getNode(assetId)) || this.audioContext.createBufferSource();
      if (!node.buffer) node.buffer = buffer;
      node.loop = options.loop ?? asset?.loop ?? false;
      node.detune.value = options.detuneCents ?? 0;
      const gainNode = this.routeSource(node, category, () => {
        this.releasePlayback(node);
        if (policy === this.playbackPolicy) options.onComplete?.();
      });
      const volume = options.asLoudAs
        ? await this.volumeAsLoudAs(options.asLoudAs, buffer)
        : (take?.volume ?? options.volume ?? asset!.volume);
      const now = this.audioContext.currentTime;
      if (options.fadeInMs && options.fadeInMs > 0) {
        gainNode.gain.setValueAtTime(0, now);
        gainNode.gain.linearRampToValueAtTime(volume, now + options.fadeInMs / 1000);
      } else gainNode.gain.setValueAtTime(volume, now);
      node.start();
      source = node;
      this.sourceMetadata.set(node, { assetId, category, policy });

      publishAudioStart(assetId, file, now);
      return node;
    } finally {
      if (!source) policy.registerEnd(request);
    }
  }

  async playCue(slot: CueSlot, layers: readonly CueLayer[], at?: number): Promise<void> {
    const context = this.audioContext;
    if (!this.frontier || !context || this.isQuiet() || this.silent) return;
    const prior = this.cues.get(slot);
    const cue: Cue = { sources: new Map(), releasing: new Set() };
    this.cues.set(slot, cue);
    prior?.releasing.forEach((source) => this.stop(source));
    prior?.sources.forEach((when, source) => {
      if (when > context.currentTime) this.stop(source);
      else if (this.activeSources.has(source)) {
        cue.releasing.add(source);
        this.rampSourceOut(source);
      }
    });
    const decoded = await Promise.all(
      layers.map(async (layer) => {
        const sound = FRONTIER_SOUNDS[layer.id];
        const take = this.pick<{ url: string; volume: number }>(layer.id, sound.files);
        const buffer = await this.loadAudioByUrl(take.url);
        return { ...layer, ...take, category: sound.category, buffer };
      }),
    );
    if (this.cues.get(slot) !== cue || this.isQuiet() || decoded.some((layer) => !layer.buffer)) return;
    const now = context.currentTime;
    const base = at ?? now;
    for (const layer of decoded) {
      if (!layer.buffer) continue;
      const intended = layer.id === "day.ending" ? base - layer.buffer.duration : base + (layer.delay ?? 0);
      const when = Math.max(intended, now);
      const offset = when - intended;
      if (offset >= layer.buffer.duration) continue;
      const source = context.createBufferSource();
      source.buffer = layer.buffer;
      const { gain } = this.routeSource(source, layer.category, () => cue.sources.delete(source));
      const level = layer.volume * (layer.gain ?? 1);
      gain.setValueAtTime(level, when);
      const movement = layer.endsWith && decoded.find((other) => other.id === layer.endsWith)?.buffer;
      const end =
        movement && movement.duration < layer.buffer.duration + (layer.delay ?? 0)
          ? base + movement.duration
          : undefined;
      if (end !== undefined) {
        gain.setValueAtTime(level, end - 0.17);
        gain.linearRampToValueAtTime(0, end);
      }
      source.start(when, offset);
      if (end !== undefined) source.stop(end);
      cue.sources.set(source, when);
      publishAudioStart(layer.id, layer.url, when);
    }
  }

  cueStarted(slot: CueSlot): boolean {
    const cue = this.cues.get(slot);
    const now = this.audioTime;
    return !!cue && now !== null && [...cue.sources.values()].some((when) => when <= now);
  }

  stopCue(slot: CueSlot): void {
    const cue = this.cues.get(slot);
    this.cues.delete(slot);
    cue?.sources.forEach((_, source) => this.stop(source));
    cue?.releasing.forEach((source) => this.stop(source));
  }

  async loopBed(assetId: SoundId): Promise<BedPlayback | null> {
    if (!this.audioContext || this.state.muted) return null;
    const asset = this.audioAssets.get(assetId);
    if (!asset?.loop || asset.category === AudioCategory.MUSIC) {
      throw new Error(`${assetId} is not a registered bed`);
    }
    const policy = this.playbackPolicy;
    if (this.silent) return null;
    const buffer = await this.decode(asset.url);
    if (policy !== this.playbackPolicy || this.silent) return null;
    const context = this.audioContext;
    if (!buffer || !context) return null;

    const source = context.createBufferSource();
    source.buffer = buffer;
    source.loop = true;
    let markEnded = () => {};
    const ended = new Promise<void>((resolve) => (markEnded = resolve));
    this.routeSource(source, asset.category, () => markEnded()).gain.setValueAtTime(0, context.currentTime);
    source.start();
    let heard = false;
    let leaving = false;
    return {
      setLevel: (share) => {
        heard ||= share > 0;
        this.setSourceVolume(source, asset.volume * share);
      },

      stop: (immediate) => {
        if (immediate || !heard || context.state !== "running") this.stop(source);
        else if (!leaving) this.rampSourceOut(source);
        leaving = true;
      },
      ended,
    };
  }

  private rampSourceOut(source: AudioBufferSourceNode): void {
    const gainNode = this.sourceGainNodes.get(source);
    if (!this.audioContext || !gainNode) return;
    const now = this.audioContext.currentTime;
    gainNode.gain.cancelScheduledValues(now);
    gainNode.gain.setValueAtTime(gainNode.gain.value, now);
    gainNode.gain.linearRampToValueAtTime(0, now + SOURCE_RELEASE_SECONDS);
    source.stop(now + SOURCE_RELEASE_SECONDS);
  }

  private routeSource(source: AudioBufferSourceNode, category: PlaybackCategory, onEnded: () => void): GainNode {
    const categoryGain = this.categoryGainNodes.get(category === "weather" ? AudioCategory.ENVIRONMENT : category);
    if (!this.audioContext || !categoryGain) {
      throw new Error(`Missing gain node for category ${category}`);
    }
    const gainNode = this.audioContext.createGain();
    source.connect(gainNode);
    gainNode.connect(categoryGain);
    this.sourceGainNodes.set(source, gainNode);
    this.activeSources.add(source);
    source.onended = () => {
      this.activeSources.delete(source);
      this.releaseSourceGain(source);
      onEnded();
    };
    return gainNode;
  }

  private releaseSourceGain(source: AudioBufferSourceNode): void {
    const perPlayGain = this.sourceGainNodes.get(source);
    if (!perPlayGain) return;
    try {
      perPlayGain.disconnect();
    } catch {}
    this.sourceGainNodes.delete(source);
  }

  stop(source: AudioBufferSourceNode): void {
    if (this.activeSources.has(source)) {
      try {
        source.stop();
      } catch (error) {
        console.warn("Failed to stop audio source", error);
      }
      this.activeSources.delete(source);
      this.releaseSourceGain(source);
      this.releasePlayback(source);
    }
  }

  setSourceVolume(source: AudioBufferSourceNode, volume: number): void {
    const gainNode = this.sourceGainNodes.get(source);
    if (gainNode && this.audioContext) {
      this.rampGain(gainNode, Math.max(0, Math.min(1, volume)));
    }
  }

  stopAll(): void {
    this.activeSources.forEach((source) => {
      try {
        source.stop();
      } catch {}
    });
    this.activeSources.clear();
    this.musicStreams.forEach((release) => release());

    this.sourceGainNodes.forEach((gainNode) => {
      try {
        gainNode.disconnect();
      } catch {}
    });
    this.sourceGainNodes.clear();
  }

  async playStinger(assetId: SoundId): Promise<void> {
    const source = await this.play(assetId);
    const musicGain = this.categoryGainNodes.get(AudioCategory.MUSIC);
    if (!source?.buffer || !musicGain || !this.audioContext) return;
    const now = this.audioContext.currentTime;
    const volume = this.gainOf(AudioCategory.MUSIC);
    const ducked = volume * STINGER_DUCK_GAIN;
    musicGain.gain.cancelScheduledValues(now);
    musicGain.gain.setValueAtTime(musicGain.gain.value, now);
    musicGain.gain.linearRampToValueAtTime(ducked, now + STINGER_DUCK_DOWN_SECONDS);
    musicGain.gain.setValueAtTime(ducked, now + source.buffer.duration);
    musicGain.gain.linearRampToValueAtTime(volume, now + source.buffer.duration + STINGER_DUCK_UP_SECONDS);
  }

  streamMusic(
    assetId: string,
    { fadeInMs, startSeconds, endingMs, onEnded, onFailed, onRefused }: MusicStreamOptions,
  ): MusicStream | null {
    const asset = this.audioAssets.get(assetId);
    const musicGain = this.categoryGainNodes.get(AudioCategory.MUSIC);
    if (!this.audioContext || !musicGain || this.phase !== "day") return null;
    if (asset?.category !== AudioCategory.MUSIC) {
      throw new Error(`${assetId} is not a registered music track`);
    }

    const context = this.audioContext;
    const element = new Audio(asset.url);
    const playedSeconds = startFrom(element, startSeconds);
    const source = context.createMediaElementSource(element);
    const gain = context.createGain();
    gain.gain.setValueAtTime(0, context.currentTime);
    gain.gain.linearRampToValueAtTime(asset.volume, context.currentTime + fadeInMs / 1000);
    source.connect(gain);
    gain.connect(musicGain);

    let releasedSeconds: number | undefined;
    const release = () => {
      if (releasedSeconds !== undefined) return;
      releasedSeconds = playedSeconds();
      this.musicStreams.delete(release);
      this.musicElements.delete(element);
      element.pause();
      element.removeAttribute("src");
      element.load();
      source.disconnect();
      gain.disconnect();
    };
    this.musicStreams.add(release);
    this.musicElements.add(element);
    let ending = false;
    const signalEnding = () => {
      if (ending) return;
      ending = true;
      onEnded();
    };
    element.addEventListener("timeupdate", () => {
      if (element.duration - element.currentTime <= endingMs / 1000) signalEnding();
    });
    element.addEventListener(
      "ended",
      () => {
        release();
        signalEnding();
      },
      { once: true },
    );
    const fail = (error: unknown) => {
      if (releasedSeconds !== undefined) return;
      release();
      console.error(`Music ${assetId} could not play`, error);
      onFailed();
    };
    element.addEventListener("error", () => fail(element.error), { once: true });
    const refuse = () => {
      if (releasedSeconds !== undefined) return;
      release();
      onRefused();
    };
    element.play().catch((error: unknown) => (isAutoplayRefusal(error) ? refuse() : fail(error)));

    return {
      fadeOut: async (durationMs) => {
        if (releasedSeconds !== undefined) return;
        const now = context.currentTime;
        gain.gain.cancelScheduledValues(now);
        gain.gain.setValueAtTime(gain.gain.value, now);
        gain.gain.linearRampToValueAtTime(0, now + durationMs / 1000);
        await new Promise((resolve) => setTimeout(resolve, durationMs));
        release();
      },
      playedSeconds: () => releasedSeconds ?? playedSeconds(),
    };
  }

  setMasterVolume(volume: number): void {
    this.state.masterVolume = Math.max(0, Math.min(1, volume));
    if (this.masterGainNode) {
      this.rampGain(this.masterGainNode, this.state.muted ? 0 : this.state.masterVolume);
    }
    this.saveState();
  }

  setCategoryVolume(category: AudioCategory, volume: number): void {
    this.state.categoryVolumes[category] = Math.max(0, Math.min(1, volume));
    const gainNode = this.categoryGainNodes.get(category);
    if (gainNode) {
      this.rampGain(gainNode, this.gainOf(category));
    }
    this.saveState();
  }

  setMuted(muted: boolean): void {
    this.state.muted = muted;
    if (this.masterGainNode) {
      this.rampGain(this.masterGainNode, muted ? 0 : this.state.masterVolume);
    }
    this.saveState();
    this.applyQuiet();
    this.muteListeners.forEach((listener) => listener());
  }

  readonly isMuted = (): boolean => this.state.muted;

  readonly subscribeMute = (listener: () => void): (() => void) => {
    this.muteListeners.add(listener);
    return () => this.muteListeners.delete(listener);
  };

  getState(): Readonly<AudioState> {
    return { ...this.state };
  }

  isInitialized(): boolean {
    return this.audioContext !== null && this.audioContext.state !== "suspended";
  }

  getMetrics(): AudioMetrics {
    const memoryUsageMB = this.loadedAudio.size * 0.1;
    const poolStats = this.poolManager?.getAggregatedStats();

    return {
      memoryUsageMB,
      activeInstances: this.activeSources.size,
      pooledInstances: poolStats?.totalAvailableNodes || 0,
      cacheHitRatio: this.loadedAudio.size > 0 ? 1 : 0,
      averageLatencyMs: 0,
    };
  }

  getPoolStats() {
    return this.poolManager?.getAllStats() || {};
  }

  optimizePools(): void {
    this.poolManager?.optimizePools();
  }

  dispose(): void {
    this.stopSwell();
    document.removeEventListener(MIST_OPENING, this.soundOpening);
    document.removeEventListener("visibilitychange", this.applyQuiet);
    this.cues.clear();
    this.stopAll();
    this.poolManager?.dispose();
    this.audioContext?.close();
    this.audioContext = null;
    this.poolManager = null;
    this.loadedAudio.clear();
    this.audioAssets.clear();
    this.sourceGainNodes.clear();
    this.sourceMetadata.clear();
    AudioManager.instance = null as unknown as AudioManager;
  }

  private releasePlayback(source: AudioBufferSourceNode): void {
    const metadata = this.sourceMetadata.get(source);
    if (!metadata) {
      return;
    }

    metadata.policy.registerEnd(metadata);
    this.sourceMetadata.delete(source);
  }

  private handlePlaybackRejection(assetId: string, reason?: PlaybackRejectionReason): void {
    if (!reason) return;

    if (import.meta.env.DEV && VERBOSE_LOGS_ENABLED) {
      console.debug(`Skipped audio playback for ${assetId} due to ${reason}`);
    }
  }
}
