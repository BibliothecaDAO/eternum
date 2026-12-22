export interface Vector3 {
  x: number;
  y: number;
  z: number;
}

export interface AudioAsset {
  id: string;
  url: string;
  category: AudioCategory;
  priority: number;
  poolSize: number;
  spatial: boolean;
  loop: boolean;
  volume: number;
  variations?: string[];
}

export enum AudioCategory {
  MUSIC = "music",
  UI = "ui",
  RESOURCE = "resource",
  BUILDING = "building",
  COMBAT = "combat",
  AMBIENT = "ambient",
  ENVIRONMENT = "environment",
}

export interface AudioPlayOptions {
  volume?: number;
  position?: Vector3;
  fadeInMs?: number;
  fadeOutMs?: number;
  /** Pitch shift in cents: 100 is a semitone. */
  detuneCents?: number;
  loop?: boolean;
  priority?: number;
  onComplete?: () => void;
  onError?: (error: Error) => void;
}

export interface MusicStreamOptions {
  fadeInMs: number;
  /** The second of the track it starts from. */
  startSeconds: number;
  endingMs: number;
  onEnded: () => void;
  onFailed: () => void;
  /** The browser would not start it until the page is used: it is let go, unstarted, and not tried again. */
  onRefused: () => void;
}

export interface MusicStream {
  fadeOut: (durationMs: number) => Promise<void>;
  /** The second of the track it has played to. */
  playedSeconds: () => number;
}

/** A bed looping on a source of its own. */
export interface BedPlayback {
  /** Its level, a share of its asset's volume: 1 plays it as registered, 0 silences it. */
  setLevel: (share: number) => void;
  /**
   * Lets it go: a bed heard (given a level above silence) ramps out over 40 ms while the audio runs; a bed never heard,
   * or any bed while the audio is quiet, stops at once. Stopping a bed already ramping out stops it at once if the audio
   * has gone quiet meanwhile, and leaves the ramp as it is otherwise.
   */
  stop: (immediate?: boolean) => void;
  /** Settles once its source has ended, its ramp out over. */
  ended: Promise<void>;
}

export interface AudioState {
  masterVolume: number;
  categoryVolumes: Record<AudioCategory, number>;
  muted: boolean;
  spatialEnabled: boolean;
  qualityTier: "low" | "medium" | "high";
}

export interface AudioMetrics {
  memoryUsageMB: number;
  activeInstances: number;
  pooledInstances: number;
  cacheHitRatio: number;
  averageLatencyMs: number;
}

export type FrontierSoundPhase = "day" | "closing" | "dayEnd" | "dark" | "seasonOver";
