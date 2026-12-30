import { createStore } from "zustand/vanilla";

import {
  readGraphicsPreferences,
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
  interfaceMoves: boolean;
  lightModels: boolean;
  paintedNoise: boolean;
  masonryRelief: boolean;
  cloudsDrift: boolean;
  softShadows: boolean;
  shine: boolean;
  keepsLandShadow: boolean;
  shadesAtCorners: boolean;
  visuals: RenderVisualProfile;
}

type QualityProfile = Omit<RenderProfile, "visuals"> & { visuals: Omit<RenderVisualProfile, "shadows"> };

const ANIMATION = { animationCullDistance: 120 };

const QUALITY_PROFILES: Readonly<Record<GraphicsQuality, QualityProfile>> = {
  low: {
    interfaceMoves: false,
    lightModels: true,
    paintedNoise: true,
    masonryRelief: false,
    cloudsDrift: false,
    softShadows: false,
    shine: false,
    keepsLandShadow: true,
    shadesAtCorners: true,
    visuals: { ...ANIMATION, pixelRatio: 1, shadowMapSize: 512, landShadowMapSize: 512 },
  },
  balanced: {
    interfaceMoves: true,
    lightModels: false,
    paintedNoise: false,
    masonryRelief: true,
    cloudsDrift: true,
    softShadows: true,
    shine: true,
    keepsLandShadow: false,
    shadesAtCorners: false,
    visuals: { ...ANIMATION, pixelRatio: 1, shadowMapSize: 512, landShadowMapSize: 2048 },
  },
  high: {
    interfaceMoves: true,
    lightModels: false,
    paintedNoise: false,
    masonryRelief: true,
    cloudsDrift: true,
    softShadows: true,
    shine: true,
    keepsLandShadow: false,
    shadesAtCorners: false,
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

const graphics = createStore<SettledGraphics | null>(() => null);
export const settledGraphics = graphics.getState;
export const subscribeGraphics = graphics.subscribe;

export function settleGraphics(device: GraphicsDevice): SettledGraphics {
  const preferences = readGraphicsPreferences(browserStorage, device);
  const settled = { device, preferences, profile: createRenderProfile(preferences.quality, preferences.shadows) };
  graphics.setState(settled, true);
  return settled;
}

const PLACES_HELD = { phone: 3, computer: 7 } as const;

export function placesHeld(): number {
  return drawsOnAPhone() ? PLACES_HELD.phone : PLACES_HELD.computer;
}

export function drawsOnAPhone(): boolean {
  const settled = settledGraphics();
  if (!settled) throw new Error("The device is asked what it holds before the renderer chose its backend");
  return settled.device.isPhone;
}

export function settledRenderProfile(): RenderProfile {
  const settled = settledGraphics();
  if (!settled) throw new Error("The render profile is read before the renderer chose its backend");
  return settled.profile;
}
