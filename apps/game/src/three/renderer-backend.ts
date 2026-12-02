import type { Camera, Object3D, RenderTarget, Scene, Texture } from "three";

import type { RendererBuildMode } from "./renderer-build-mode";
import type { Lens } from "./map-finish";

export type RendererActiveMode = "webgpu" | "webgl2-fallback";
export type RendererFallbackReason =
  | "webgpu-compatibility-only"
  | "webgpu-device-lost"
  | `webgpu-init-error:${string}`
  | "webgpu-init-timeout"
  | "webgpu-silent-fallback"
  | null;

export interface RendererAdapterInfo {
  architecture: string;
  description: string;
  isFallbackAdapter?: boolean;
  vendor: string;
}

export interface RendererBackendCapabilities {
  supportsEnvironmentIbl: boolean;
  supportsToneMappingControl: boolean;
  supportsColorGrade: boolean;
  supportsBloom: boolean;
  supportsVignette: boolean;
  supportsChromaticAberration: boolean;
  supportsWideLines: boolean;
}

export type RendererCapabilityFeature =
  | "environmentIbl"
  | "toneMappingControl"
  | "colorGrade"
  | "bloom"
  | "vignette"
  | "chromaticAberration"
  | "wideLines";

export interface RendererFeatureDegradation {
  detail?: string;
  feature: RendererCapabilityFeature;
  reason: "disabled-by-profile" | "disabled-by-user" | "fallback-active" | "unsupported-backend";
}

export interface RendererInitDiagnostics {
  activeMode: RendererActiveMode;
  adapterInfo?: RendererAdapterInfo;
  buildMode: RendererBuildMode;
  deviceStatus?: "ready";
  fallbackReason: RendererFallbackReason;
  initTimeMs: number;
  requestedMode: RendererBuildMode;
}

export interface RendererDeviceLostEvent {
  activeMode: RendererActiveMode;
  message?: string;
}

export interface RendererBackend {
  readonly capabilities: RendererBackendCapabilities;
  readonly renderer?: RendererSurfaceLike;
  applyRenderVisuals(input: { pixelRatio: number; shadows: boolean; width: number; height: number }): void;
  compileObjectAsync?(object: Object3D, camera: Camera, targetScene: Scene): Promise<void>;
  dispose(): void;
  initialize(): Promise<RendererInitDiagnostics>;
  renderFrame(pipeline: RendererFramePipeline): void;
  resize(width: number, height: number): void;
  setLens?(lens: Lens | null): void;
}

export interface RendererOverlayPass {
  camera: Camera;
  name?: string;
  scene: Scene;
}

export interface RendererFramePipeline {
  mainCamera: Camera;
  mainScene: Scene;
  overlayPasses?: RendererOverlayPass[];
  sceneName?: string;
}

export type RendererBackendFactory = (options: { isMobileDevice: boolean; pixelRatio: number }) => RendererBackend;

export function createRendererBackendCapabilities(
  input: Partial<RendererBackendCapabilities> = {},
): RendererBackendCapabilities {
  return {
    supportsBloom: input.supportsBloom ?? false,
    supportsChromaticAberration: input.supportsChromaticAberration ?? false,
    supportsColorGrade: input.supportsColorGrade ?? false,
    supportsEnvironmentIbl: input.supportsEnvironmentIbl ?? false,
    supportsToneMappingControl: input.supportsToneMappingControl ?? false,
    supportsVignette: input.supportsVignette ?? false,
    supportsWideLines: input.supportsWideLines ?? false,
  };
}

export class GraphicsBlockedError extends Error {
  constructor(cause: unknown) {
    super("The browser gives no WebGPU or WebGL2 context", { cause });
    this.name = "GraphicsBlockedError";
  }
}

export function canDraw3d(): boolean {
  try {
    const context = document.createElement("canvas").getContext("webgl2");
    if (!context) return false;
    context.getExtension("WEBGL_lose_context")?.loseContext();
    return true;
  } catch {
    return false;
  }
}

export class RendererInitTimeoutError extends Error {
  /** Mode of the renderer that was created but never finished initializing; null when creation itself stalled. */
  readonly timedOutMode: RendererActiveMode | null;

  constructor(message: string, timedOutMode: RendererActiveMode | null = null) {
    super(message);
    this.name = "RendererInitTimeoutError";
    this.timedOutMode = timedOutMode;
  }
}

export function createRendererInitDiagnostics(
  input: Pick<RendererInitDiagnostics, "activeMode" | "buildMode" | "requestedMode"> &
    Partial<Pick<RendererInitDiagnostics, "adapterInfo" | "deviceStatus" | "fallbackReason" | "initTimeMs">>,
): RendererInitDiagnostics {
  return {
    activeMode: input.activeMode,
    ...(input.adapterInfo ? { adapterInfo: { ...input.adapterInfo } } : {}),
    buildMode: input.buildMode,
    ...(input.deviceStatus ? { deviceStatus: input.deviceStatus } : {}),
    fallbackReason: input.fallbackReason ?? null,
    initTimeMs: input.initTimeMs ?? 0,
    requestedMode: input.requestedMode,
  };
}

export interface RendererInfoLike {
  autoReset?: boolean;
  reset(): void;
  render: {
    calls: number;
    drawCalls?: number;
    triangles: number;
  };
  memory: {
    geometries: number;
    textures: number;
  };
  programs?: unknown[] | null;
}

export interface RendererSurfaceLike {
  autoClear: boolean;
  clear(): void;
  clearDepth(): void;
  domElement: HTMLCanvasElement;
  dispose(): void;
  getMRT?(): unknown;
  getRenderTarget?(): RenderTarget | null;
  info: RendererInfoLike;
  initTexture?(texture: Texture): void;
  outputColorSpace?: string;
  render(scene: Object3D, camera: Camera): void;
  compileAsync?(object: Object3D, camera: Camera, targetScene?: Scene | null): Promise<unknown>;
  setMRT?(mrtNode: unknown): void;
  setPixelRatio(pixelRatio: number): void;
  setRenderTarget?(target: RenderTarget | null): void;
  setSize(width: number, height: number): void;
  shadowMap: {
    enabled: boolean;
    type: number;
  };
  toneMapping: number;
  toneMappingExposure: number;
}
