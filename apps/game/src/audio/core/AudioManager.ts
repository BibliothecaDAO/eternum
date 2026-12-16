import { publishAudioStart } from "@/observability/audio-starts";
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
import type { SoundId } from "../config/registry";
import { categoriesOf } from "../config/sliders";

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
/** A sound leaving at once ramps to silence over this: longer than a 25 Hz cycle, so a sub-bass bed does not thump. */
const SOURCE_RELEASE_SECONDS = 0.04;

/**
 * The settings record: the levels, and whether they have met the Ambient slider, written together. Before the Ambient
 * slider, Effects set the ambience and the weather too, so a record without the mark holds an Effects level there that
 * would play Frontier's beds louder than they were made for.
 */
type SavedAudio = AudioState & { metAmbientSlider?: true };

const isAutoplayRefusal = (error: unknown) => error instanceof DOMException && error.name === "NotAllowedError";

/**
 * A track resumed part way starts at that second, set once its length is known and before any of it plays. Until then
 * the element stands at 0, so the second it has played to is the one it will start from.
 */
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
  private sourceGainNodes: Map<AudioBufferSourceNode, GainNode> = new Map(); // Track ALL per-play gain nodes for cleanup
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
  private static readonly STORAGE_KEY = "ETERNUM_AUDIO_SETTINGS";

  // Variation tracking to avoid immediate repeats
  private lastPlayedVariation: Map<string, number> = new Map();

  // Ramp duration for volume changes to prevent clicks/pops (in seconds)
  private static readonly VOLUME_RAMP_DURATION = 0.015; // 15ms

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
      categoryVolumes: {
        [AudioCategory.MUSIC]: 0.08,
        [AudioCategory.UI]: 0.2,
        [AudioCategory.RESOURCE]: 0.25,
        [AudioCategory.BUILDING]: 0.2,
        [AudioCategory.COMBAT]: 0.1,
        [AudioCategory.AMBIENT]: 0.15,
        [AudioCategory.ENVIRONMENT]: 0.2,
      },
      muted: false,
      spatialEnabled: true,
      qualityTier: "high",
    };
  }

  private loadPersistedState(): AudioState {
    const defaults = this.getDefaultState();
    try {
      const stored = localStorage.getItem(AudioManager.STORAGE_KEY);
      if (!stored) return defaults;
      const { metAmbientSlider, ...saved }: SavedAudio = { ...defaults, ...JSON.parse(stored) };
      return metAmbientSlider ? saved : this.meetAmbientSlider(saved, defaults);
    } catch (error) {
      console.warn("Failed to load persisted audio settings:", error);
    }
    return defaults;
  }

  /**
   * A record from before the Ambient slider has the levels it governs set to their defaults, once: every save marks the
   * record, so from the first save on, the player's own Ambient level is kept.
   */
  private meetAmbientSlider(saved: AudioState, defaults: AudioState): AudioState {
    const categoryVolumes = { ...saved.categoryVolumes };
    categoriesOf("ambient").forEach((category) => {
      categoryVolumes[category] = defaults.categoryVolumes[category];
    });
    const state = { ...saved, categoryVolumes };
    this.saveState(state);
    return state;
  }

  private saveState(state: AudioState = this.state): void {
    const record: SavedAudio = { ...state, metAmbientSlider: true };
    try {
      localStorage.setItem(AudioManager.STORAGE_KEY, JSON.stringify(record));
    } catch (error) {
      console.warn("Failed to save audio settings:", error);
    }
  }

  async initialize(): Promise<void> {
    if (this.audioContext) return;

    try {
      this.audioContext = new AudioContext();
      this.poolManager = new AudioPoolManager(this.audioContext);
      this.setupAudioGraph();
      this.audioContext.onstatechange = this.clockChanged;
      this.clockChanged();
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
      gainNode.gain.value = this.liveVolume(category);
      this.categoryGainNodes.set(category, gainNode);
    });
  }

  private isQuiet(): boolean {
    return this.state.muted || document.hidden;
  }

  private readonly applyQuiet = (): void => {
    if (!this.audioContext) return;
    this.clockChanged();
    if (this.isQuiet()) {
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

  /**
   * Smoothly ramp a gain node to a target value to prevent clicks/pops
   */
  private rampGain(gainNode: GainNode, targetValue: number): void {
    if (!this.audioContext) return;

    const now = this.audioContext.currentTime;
    // Cancel any pending ramps and set current value as starting point
    gainNode.gain.cancelScheduledValues(now);
    gainNode.gain.setValueAtTime(gainNode.gain.value, now);
    gainNode.gain.linearRampToValueAtTime(targetValue, now + AudioManager.VOLUME_RAMP_DURATION);
  }

  registerAsset(asset: AudioAsset): void {
    this.audioAssets.set(asset.id, asset);
  }

  /**
   * Register asset and pre-load its audio buffer into the pool
   */
  async registerAssetWithPreload(asset: AudioAsset): Promise<void> {
    this.audioAssets.set(asset.id, asset);

    // Pre-load high-priority assets (UI sounds, etc.)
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
      // Ensure cached asset is registered with pool manager
      if (this.poolManager) {
        this.poolManager.registerAsset(asset, cached);
      }
      return cached;
    }

    try {
      const audioBuffer = await this.decode(asset.url);
      if (!audioBuffer) return null;

      this.loadedAudio.set(assetId, audioBuffer);

      // Register with pool manager if available
      if (this.poolManager) {
        this.poolManager.registerAsset(asset, audioBuffer);
      }

      return audioBuffer;
    } catch (error) {
      throw new Error(`Failed to load audio asset ${assetId}`, { cause: error });
    }
  }

  /**
   * Load audio buffer by URL (used for variations)
   * Caches by URL to avoid re-fetching
   */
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

  /** A file's samples, decoded on this manager's context; null when that context was closed while the file loaded. */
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
    this.refreshEffects();
  }

  private resetEffects(stop: "all" | "weather"): void {
    // Invalidate pending loads and completion callbacks before a stopped strike can ask for its roll.
    this.playbackPolicy = new AudioPlaybackPolicy();
    this.sourceMetadata.forEach(({ category }, source) => {
      if (stop === "all" || category === "weather") this.stop(source);
    });
  }

  private liveVolume(category: AudioCategory): number {
    const levels = this.state.categoryVolumes;
    if (!this.frontier || !categoriesOf("effects").includes(category)) return levels[category];
    const defaults = this.getDefaultState().categoryVolumes;
    return levels.ui * (defaults[category] / defaults.ui);
  }

  private applyVolume(category: AudioCategory): void {
    const node = this.categoryGainNodes.get(category);
    if (node) this.rampGain(node, this.liveVolume(category));
  }

  private refreshEffects(): void {
    categoriesOf("effects").forEach((category) => this.applyVolume(category));
  }

  /** Pick among every take except the last one, keeping each take with its own gain. */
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
    if (!this.audioContext || this.state.muted || this.silent) return null;
    const policy = this.playbackPolicy;
    await this.resumeContext();
    if (policy !== this.playbackPolicy || this.state.muted || !this.audioContext) return null;

    const asset = this.audioAssets.get(assetId);
    const replacement = frontierSounds.get(assetId);
    const sound = this.frontier ? replacement : undefined;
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
      const volume = take?.volume ?? options.volume ?? asset!.volume;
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

  /** A later request wins before it waits for its files, including over a cry due during that wait. */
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

  stopCue(slot: CueSlot): void {
    const cue = this.cues.get(slot);
    this.cues.delete(slot);
    cue?.sources.forEach((_, source) => this.stop(source));
    cue?.releasing.forEach((source) => this.stop(source));
  }

  /**
   * Starts a bed: a registered loop on a source of its own, silent until its player sets its level. A bed is not an
   * event, so the effects' playback policy does not count it, and its decoded samples are held only while it plays.
   */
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
      // A ramp from a gain the bed never had, or one that plays only once quiet audio is heard again, would be heard.
      stop: (immediate) => {
        if (immediate || !heard || context.state !== "running") this.stop(source);
        else if (!leaving) this.rampSourceOut(source);
        leaving = true;
      },
      ended,
    };
  }

  /** A heard source leaves with a ramp to silence short enough to sound at once, then its source stops and lets go of its gain. */
  private rampSourceOut(source: AudioBufferSourceNode): void {
    const gainNode = this.sourceGainNodes.get(source);
    if (!this.audioContext || !gainNode) return;
    const now = this.audioContext.currentTime;
    gainNode.gain.cancelScheduledValues(now);
    gainNode.gain.setValueAtTime(gainNode.gain.value, now);
    gainNode.gain.linearRampToValueAtTime(0, now + SOURCE_RELEASE_SECONDS);
    source.stop(now + SOURCE_RELEASE_SECONDS);
  }

  /** A source plays through a gain of its own into its category's; both are let go when it ends. */
  private routeSource(source: AudioBufferSourceNode, category: PlaybackCategory, onEnded: () => void): GainNode {
    const categoryGain = this.categoryGainNodes.get(category === "weather" ? AudioCategory.UI : category);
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

  /** Disconnects a source's own gain, so ended sounds do not pile up in the audio graph. */
  private releaseSourceGain(source: AudioBufferSourceNode): void {
    const perPlayGain = this.sourceGainNodes.get(source);
    if (!perPlayGain) return;
    try {
      perPlayGain.disconnect();
    } catch {
      // Already disconnected, ignore
    }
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

  /**
   * Update volume on an active audio source (for dynamic volume control like fades)
   * Uses ramping to prevent clicks/pops
   */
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
      } catch {
        // Ignore if already stopped
      }
    });
    this.activeSources.clear();
    this.musicStreams.forEach((release) => release());

    // Disconnect ALL per-play gain nodes (not just music)
    this.sourceGainNodes.forEach((gainNode) => {
      try {
        gainNode.disconnect();
      } catch {
        // Already disconnected, ignore
      }
    });
    this.sourceGainNodes.clear();
  }

  async playStinger(assetId: SoundId): Promise<void> {
    const source = await this.play(assetId);
    const musicGain = this.categoryGainNodes.get(AudioCategory.MUSIC);
    if (!source?.buffer || !musicGain || !this.audioContext) return;
    const now = this.audioContext.currentTime;
    const volume = this.state.categoryVolumes[AudioCategory.MUSIC];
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
    if (this.frontier && category === AudioCategory.UI) this.refreshEffects();
    else this.applyVolume(category);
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
    const memoryUsageMB = this.loadedAudio.size * 0.1; // Rough estimate
    const poolStats = this.poolManager?.getAggregatedStats();

    return {
      memoryUsageMB,
      activeInstances: this.activeSources.size,
      pooledInstances: poolStats?.totalAvailableNodes || 0,
      cacheHitRatio: this.loadedAudio.size > 0 ? 1 : 0, // All loaded assets are "cached"
      averageLatencyMs: 0, // Will be measured with performance tracking
    };
  }

  /**
   * Get detailed pool statistics for debugging
   */
  getPoolStats() {
    return this.poolManager?.getAllStats() || {};
  }

  /**
   * Optimize audio pools based on usage patterns
   */
  optimizePools(): void {
    this.poolManager?.optimizePools();
  }

  dispose(): void {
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
