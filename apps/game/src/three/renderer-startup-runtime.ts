import type { SceneName } from "./types";

interface BootstrapRendererStartupRuntimeInput {
  animate: () => void;
  attachInteractionRuntime: () => void;
  initializeHudScene: () => void;
  initialSceneName: SceneName;
  isDestroyed: boolean;
  prepareScenes: (initialSceneName: SceneName) => void;
  syncRouteFromLocation: () => void;
}

export function bootstrapRendererStartupRuntime(input: BootstrapRendererStartupRuntimeInput): void {
  if (input.isDestroyed) {
    return;
  }

  input.attachInteractionRuntime();
  input.initializeHudScene();
  input.prepareScenes(input.initialSceneName);
  input.syncRouteFromLocation();
  input.animate();
}
