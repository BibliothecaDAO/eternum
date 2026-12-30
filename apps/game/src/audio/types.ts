import type { SoundId } from "./config/registry";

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
  asLoudAs?: SoundId;
  position?: Vector3;
  fadeInMs?: number;
  fadeOutMs?: number;

  detuneCents?: number;
  loop?: boolean;
  priority?: number;
  onComplete?: () => void;
  onError?: (error: Error) => void;
}

export interface MusicStreamOptions {
  fadeInMs: number;

  startSeconds: number;
  endingMs: number;
  onEnded: () => void;
  onFailed: () => void;

  onRefused: () => void;
}

export interface MusicStream {
  fadeOut: (durationMs: number) => Promise<void>;

  playedSeconds: () => number;
}

export interface BedPlayback {
  setLevel: (share: number) => void;

  stop: (immediate?: boolean) => void;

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
