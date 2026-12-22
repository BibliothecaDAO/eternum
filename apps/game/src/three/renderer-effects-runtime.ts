import type { RendererBackend } from "./renderer-backend";
import type { RenderVisualProfile } from "./render-profile";
import { resolveRendererTargetPixelRatio } from "./renderer-display-runtime";

interface RendererEffectsScenes {
  hexceptionScene: { applyRenderVisualProfile(features: RenderVisualProfile): void };
  worldmapScene: { applyRenderVisualProfile(features: RenderVisualProfile): void };
}
interface CreateRendererEffectsRuntimeInput {
  display: Pick<RendererBackend, "applyRenderVisuals">;
  scenes: RendererEffectsScenes;
}
export interface RendererEffectsRuntime {
  applyRenderVisualProfile(features: RenderVisualProfile): void;
}
export function createRendererEffectsRuntime(input: CreateRendererEffectsRuntimeInput): RendererEffectsRuntime {
  return {
    applyRenderVisualProfile(features) {
      const pixelRatio = resolveRendererTargetPixelRatio({
        devicePixelRatio: window.devicePixelRatio,
        cap: features.pixelRatio,
      });
      input.display.applyRenderVisuals({
        height: window.innerHeight,
        pixelRatio,
        shadows: features.shadows,
        width: window.innerWidth,
      });
      input.scenes.worldmapScene.applyRenderVisualProfile(features);
      input.scenes.hexceptionScene.applyRenderVisualProfile(features);
    },
  };
}
