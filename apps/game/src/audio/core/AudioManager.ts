import { VERBOSE_LOGS_ENABLED } from "@/utils/dev-mode";
import {
  AudioAsset,
  AudioCategory,
  AudioMetrics,
  AudioPlayOptions,
  AudioState,
  MusicStream,
  MusicStreamOptions,
} from "../types";
import { AudioPlaybackPolicy, PlaybackRejectionReason } from "./AudioPlaybackPolicy";
import { AudioPoolManager } from "./AudioPoolManager";
import { loudnessOf } from "./loudness";
import { whenPageActsAgain } from "./page-activity";
import { getAllAssets, type SoundId } from "../config/registry";
import { DEFAULT_VOLUMES, gainOf, volumesOfGains } from "../config/volumes";

const STINGER_DUCK_GAIN = 0.5;
const STINGER_DUCK_DOWN_SECONDS = 0.15;
const STINGER_DUCK_UP_SECONDS = 1;

const isAutoplayRefusal = (error: unknown) => error instanceof DOMException && error.name === "NotAllowedError";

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
  private sourceMetadata: Map<AudioBufferSourceNode, { assetId: string; category: AudioCategory }> = new Map();
  private poolManager: AudioPoolManager | null = null;
  private playbackPolicy = new AudioPlaybackPolicy();
  private state: AudioState;
  private static readonly STORAGE_KEY = "REALMS_SOUND";
  private static readonly GAINS_STORAGE_KEY = "ETERNUM_AUDIO_SETTINGS";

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
      categoryVolumes: { ...DEFAULT_VOLUMES },
      muted: false,
      spatialEnabled: true,
      qualityTier: "high",
    };
  }

  private loadPersistedState(): AudioState {
    try {
      const stored = localStorage.getItem(AudioManager.STORAGE_KEY);
      if (stored) return { ...this.getDefaultState(), ...JSON.parse(stored) };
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

  private saveState(): void {
    try {
      localStorage.setItem(AudioManager.STORAGE_KEY, JSON.stringify(this.state));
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
      getAllAssets().forEach((asset) => this.registerAsset(asset));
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

  private gainOf(category: AudioCategory): number {
    return gainOf(category, this.state.categoryVolumes[category]);
  }

  private isQuiet(): boolean {
    return this.state.muted || document.hidden;
  }

  private readonly applyQuiet = (): void => {
    if (!this.audioContext) return;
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
        this.poolManager.registerAsset(asset, buffer);
      } catch (error) {
        console.warn(`Failed to pre-load asset ${asset.id}:`, error);
      }
    }
  }

  async loadAsset(assetId: string): Promise<AudioBuffer> {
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
      const response = await fetch(asset.url);
      const arrayBuffer = await response.arrayBuffer();
      const audioBuffer = await this.audioContext.decodeAudioData(arrayBuffer);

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
  private async loadAudioByUrl(url: string): Promise<AudioBuffer> {
    const cached = this.loadedAudio.get(url);
    if (cached) {
      return cached;
    }

    if (!this.audioContext) {
      throw new Error("AudioContext not initialized");
    }

    try {
      const response = await fetch(url);
      const arrayBuffer = await response.arrayBuffer();
      const audioBuffer = await this.audioContext.decodeAudioData(arrayBuffer);
      this.loadedAudio.set(url, audioBuffer);
      return audioBuffer;
    } catch (error) {
      throw new Error(`Failed to load audio from ${url}`, { cause: error });
    }
  }

  /**
   * Select a variation URL for an asset, avoiding immediate repeats
   * Returns the main asset URL if no variations exist
   */
  private selectVariationUrl(asset: AudioAsset): string {
    const variations = asset.variations;

    // No variations - use main URL
    if (!variations || variations.length === 0) {
      return asset.url;
    }

    // Single variation - always use it
    if (variations.length === 1) {
      return variations[0];
    }

    // Multiple variations - pick randomly but avoid immediate repeat
    const lastIndex = this.lastPlayedVariation.get(asset.id);
    let selectedIndex: number;

    if (lastIndex === undefined) {
      // First play - pick any
      selectedIndex = Math.floor(Math.random() * variations.length);
    } else {
      // Avoid the last played index
      const availableIndices = variations.map((_, i) => i).filter((i) => i !== lastIndex);
      selectedIndex = availableIndices[Math.floor(Math.random() * availableIndices.length)];
    }

    this.lastPlayedVariation.set(asset.id, selectedIndex);
    return variations[selectedIndex];
  }

  private async volumeAsLoudAs(assetId: SoundId, buffer: AudioBuffer): Promise<number> {
    const reference = await this.loadAsset(assetId);
    return (this.audioAssets.get(assetId)!.volume * loudnessOf(reference)) / loudnessOf(buffer);
  }

  async play(assetId: string, options: AudioPlayOptions = {}): Promise<AudioBufferSourceNode | null> {
    // Silent no-op when muted or uninitialized - don't throw, just return null
    // This allows fire-and-forget calls without try/catch everywhere
    if (!this.audioContext || this.state.muted) {
      return null;
    }

    await this.resumeContext();

    const asset = this.audioAssets.get(assetId);
    if (!asset) {
      console.warn(`Audio asset ${assetId} not found`);
      return null;
    }
    if (asset.category === AudioCategory.MUSIC) {
      throw new Error(`${assetId} is music: stream it with streamMusic`);
    }

    const playbackDecision = this.playbackPolicy.registerStart({
      assetId,
      category: asset.category,
      priority: options.priority ?? asset.priority,
      nowMs: performance.now(),
    });
    if (!playbackDecision.allowed) {
      this.handlePlaybackRejection(assetId, playbackDecision.reason);
      return null;
    }

    // Select variation URL (or main URL if no variations)
    const selectedUrl = this.selectVariationUrl(asset);
    const hasVariations = asset.variations && asset.variations.length > 0;

    // Load the audio buffer
    const buffer = hasVariations ? await this.loadAudioByUrl(selectedUrl) : await this.loadAsset(assetId);
    const finalVolume = options.asLoudAs
      ? await this.volumeAsLoudAs(options.asLoudAs, buffer)
      : (options.volume ?? asset.volume);

    // Try to get a pooled node first, fallback to creating new one
    // Note: Pooling is only used for assets without variations (pooled by assetId)
    let source: AudioBufferSourceNode;
    if (this.poolManager && !hasVariations) {
      const pooledNode = this.poolManager.getNode(assetId);
      if (pooledNode) {
        // Using pooled node - buffer already set
        source = pooledNode;
        source.loop = options.loop ?? asset.loop;
      } else {
        // Pool miss or no pool - create new node
        source = this.audioContext.createBufferSource();
        source.buffer = buffer;
        source.loop = options.loop ?? asset.loop;
      }
    } else {
      // No pool manager or has variations - create directly
      source = this.audioContext.createBufferSource();
      source.buffer = buffer;
      source.loop = options.loop ?? asset.loop;
    }

    // Set on every play: a pooled node keeps whatever pitch its last play had.
    source.detune.value = options.detuneCents ?? 0;

    const categoryGain = this.categoryGainNodes.get(asset.category);
    if (!categoryGain) {
      throw new Error(`Missing gain node for category ${asset.category}`);
    }

    const gainNode = this.audioContext.createGain();
    const now = this.audioContext.currentTime;

    if (options.fadeInMs && options.fadeInMs > 0) {
      const rampDuration = options.fadeInMs / 1000;
      gainNode.gain.setValueAtTime(0, now);
      gainNode.gain.linearRampToValueAtTime(finalVolume, now + rampDuration);
    } else {
      gainNode.gain.setValueAtTime(finalVolume, now);
    }

    source.connect(gainNode);
    gainNode.connect(categoryGain);

    // Track gain node for cleanup (prevents WebAudio graph bloat)
    this.sourceGainNodes.set(source, gainNode);
    this.sourceMetadata.set(source, { assetId, category: asset.category });

    source.onended = () => {
      this.activeSources.delete(source);

      // Disconnect and cleanup the per-play gain node to prevent graph bloat
      const perPlayGain = this.sourceGainNodes.get(source);
      if (perPlayGain) {
        try {
          perPlayGain.disconnect();
        } catch {
          // Already disconnected, ignore
        }
        this.sourceGainNodes.delete(source);
      }

      this.releasePlayback(source);
      options.onComplete?.();
    };

    this.activeSources.add(source);

    source.start();

    return source;
  }

  stop(source: AudioBufferSourceNode): void {
    if (this.activeSources.has(source)) {
      try {
        source.stop();
      } catch (error) {
        console.warn("Failed to stop audio source", error);
      }
      this.activeSources.delete(source);

      // Disconnect the per-play gain node (all sounds, not just music)
      const perPlayGain = this.sourceGainNodes.get(source);
      if (perPlayGain) {
        try {
          perPlayGain.disconnect();
        } catch {
          // Already disconnected, ignore
        }
        this.sourceGainNodes.delete(source);
      }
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
    const volume = this.gainOf(AudioCategory.MUSIC);
    const ducked = volume * STINGER_DUCK_GAIN;
    musicGain.gain.cancelScheduledValues(now);
    musicGain.gain.setValueAtTime(musicGain.gain.value, now);
    musicGain.gain.linearRampToValueAtTime(ducked, now + STINGER_DUCK_DOWN_SECONDS);
    musicGain.gain.setValueAtTime(ducked, now + source.buffer.duration);
    musicGain.gain.linearRampToValueAtTime(volume, now + source.buffer.duration + STINGER_DUCK_UP_SECONDS);
  }

  streamMusic(assetId: string, { fadeInMs, endingMs, onEnded, onFailed }: MusicStreamOptions): MusicStream | null {
    const asset = this.audioAssets.get(assetId);
    const musicGain = this.categoryGainNodes.get(AudioCategory.MUSIC);
    if (!this.audioContext || !musicGain) return null;
    if (asset?.category !== AudioCategory.MUSIC) {
      throw new Error(`${assetId} is not a registered music track`);
    }

    const context = this.audioContext;
    const element = new Audio(asset.url);
    const source = context.createMediaElementSource(element);
    const gain = context.createGain();
    gain.gain.setValueAtTime(0, context.currentTime);
    gain.gain.linearRampToValueAtTime(asset.volume, context.currentTime + fadeInMs / 1000);
    source.connect(gain);
    gain.connect(musicGain);

    let released = false;
    const release = () => {
      if (released) return;
      released = true;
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
      if (released) return;
      release();
      console.error(`Music ${assetId} could not play`, error);
      onFailed();
    };
    element.addEventListener("error", () => fail(element.error), { once: true });
    const start = () => {
      element.play().catch((error: unknown) => {
        if (isAutoplayRefusal(error)) {
          whenPageActsAgain(start);
          return;
        }
        fail(error);
      });
    };
    start();

    return {
      fadeOut: async (durationMs) => {
        const now = context.currentTime;
        gain.gain.cancelScheduledValues(now);
        gain.gain.setValueAtTime(gain.gain.value, now);
        gain.gain.linearRampToValueAtTime(0, now + durationMs / 1000);
        await new Promise((resolve) => setTimeout(resolve, durationMs));
        release();
      },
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
  }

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

    this.playbackPolicy.registerEnd(metadata);
    this.sourceMetadata.delete(source);
  }

  private handlePlaybackRejection(assetId: string, reason?: PlaybackRejectionReason): void {
    if (!reason) return;

    if (import.meta.env.DEV && VERBOSE_LOGS_ENABLED) {
      console.debug(`Skipped audio playback for ${assetId} due to ${reason}`);
    }
  }
}
