import {
  hasGraphicsQuality,
  readGraphicsPreferences,
  writeGraphicsPreferences,
  type GraphicsDevice,
  type GraphicsPreferences,
  type GraphicsQuality,
} from "./graphics-preferences";

export interface RenderVisualProfile {
  animationCullDistance: number;
  pixelRatio: number;
  shadowMapSize: number;
  landShadowMapSize: number;
  shadows: boolean;
}

interface RenderProfile {
  maxFps: number;
  standingPlaces: number;
  visuals: RenderVisualProfile;
}

type QualityProfile = Omit<RenderProfile, "visuals"> & { visuals: Omit<RenderVisualProfile, "shadows"> };

const ANIMATION = { animationCullDistance: 120 };

const QUALITY_PROFILES: Readonly<Record<GraphicsQuality, QualityProfile>> = {
  low: {
    maxFps: 30,
    standingPlaces: 2,
    visuals: { ...ANIMATION, pixelRatio: 1, shadowMapSize: 512, landShadowMapSize: 512 },
  },
  balanced: {
    maxFps: 60,
    standingPlaces: 6,
    visuals: { ...ANIMATION, pixelRatio: 1, shadowMapSize: 512, landShadowMapSize: 2048 },
  },
  high: {
    maxFps: 60,
    standingPlaces: 6,
    visuals: { ...ANIMATION, pixelRatio: 1.25, shadowMapSize: 1024, landShadowMapSize: 2048 },
  },
};

export function createRenderProfile(quality: GraphicsQuality, shadows: boolean): RenderProfile {
  const { visuals, ...rest } = QUALITY_PROFILES[quality];
  return { ...rest, visuals: { ...visuals, shadows } };
}

const browserStorage = typeof globalThis.localStorage === "undefined" ? null : globalThis.localStorage;

interface SettledGraphics {
  device: GraphicsDevice;
  preferences: GraphicsPreferences;
  profile: RenderProfile;
}

let settled: SettledGraphics | null = null;

export function settleGraphics(device: GraphicsDevice): SettledGraphics {
  const preferences = readGraphicsPreferences(browserStorage, device);
  settled = { device, preferences, profile: createRenderProfile(preferences.quality, preferences.shadows) };
  return settled;
}

export const isQualityOpen = (): boolean => browserStorage !== null && !hasGraphicsQuality(browserStorage);

export function drawAtQuality(quality: GraphicsQuality): RenderProfile {
  if (!settled) throw new Error("The quality is set before the renderer chose its backend");
  const preferences = { ...settled.preferences, quality };
  settled = { ...settled, preferences, profile: createRenderProfile(quality, preferences.shadows) };
  return settled.profile;
}

export function keepQuality(): void {
  if (settled && browserStorage) writeGraphicsPreferences(browserStorage, settled.preferences);
}

export const settledGraphics = (): SettledGraphics | null => settled;

export function settledRenderProfile(): RenderProfile {
  if (!settled) throw new Error("The render profile is read before the renderer chose its backend");
  return settled.profile;
}
