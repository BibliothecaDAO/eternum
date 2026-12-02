import { readGraphicsPreferences, type GraphicsDevice, type GraphicsQuality } from "./graphics-preferences";

export interface RenderVisualProfile {
  animationCullDistance: number;
  animationFps: number;
  pixelRatio: number;
  postProcessing: boolean;
  shadowMapSize: number;
  shadows: boolean;
}

interface RenderProfile {
  maxFps: number | null;
  visuals: RenderVisualProfile;
}

type QualityProfile = { maxFps: number | null; visuals: Omit<RenderVisualProfile, "shadows"> };

const ANIMATION = { animationCullDistance: 120, animationFps: 24 };

const QUALITY_PROFILES: Readonly<Record<GraphicsQuality, QualityProfile>> = {
  low: { maxFps: 30, visuals: { ...ANIMATION, pixelRatio: 1, postProcessing: false, shadowMapSize: 512 } },
  balanced: { maxFps: null, visuals: { ...ANIMATION, pixelRatio: 1, postProcessing: true, shadowMapSize: 512 } },
  high: { maxFps: null, visuals: { ...ANIMATION, pixelRatio: 1.25, postProcessing: true, shadowMapSize: 1024 } },
};

export function createRenderProfile(quality: GraphicsQuality, shadows: boolean): RenderProfile {
  const { maxFps, visuals } = QUALITY_PROFILES[quality];
  return { maxFps, visuals: { ...visuals, shadows } };
}

const browserStorage = typeof globalThis.localStorage === "undefined" ? null : globalThis.localStorage;

export function compilesShadersSynchronously(createCanvas: () => HTMLCanvasElement): boolean {
  if (typeof WebGL2RenderingContext === "undefined") return false;
  const gl = createCanvas().getContext("webgl2");
  if (!gl) return false;
  const synchronous = gl.getExtension("KHR_parallel_shader_compile") === null;
  gl.getExtension("WEBGL_lose_context")?.loseContext();
  return synchronous;
}

export const graphicsDevice: GraphicsDevice = {
  compilesShadersSynchronously: compilesShadersSynchronously(() => document.createElement("canvas")),
};

export const loadedGraphicsPreferences = readGraphicsPreferences(browserStorage, graphicsDevice);

export const renderProfile = createRenderProfile(loadedGraphicsPreferences.quality, loadedGraphicsPreferences.shadows);
