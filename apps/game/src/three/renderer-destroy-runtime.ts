import type { RendererInteractionRuntime } from "./renderer-interaction-runtime";
import type { RendererMonitoringRuntime } from "./renderer-monitoring-runtime";
import type { RendererEffectsBridgeRuntime } from "./renderer-effects-bridge-runtime";
import type { RendererRouteRuntime } from "./renderer-route-runtime";
import { disposeContactShadowResources } from "./utils/contact-shadow";
import { clearCosmeticAssetCache } from "./cosmetics/asset-cache";
import { destroyTrackedGuiFolders, type TrackableGuiFolder } from "./utils/gui-folder-lifecycle";

type Destroyable = {
  destroy?(): void;
};

interface DestroyRendererRuntimeInput {
  controls?: { dispose(): void };
  effectsBridgeRuntime?: Pick<RendererEffectsBridgeRuntime, "dispose">;
  guiFolders: TrackableGuiFolder[];
  handleWindowResize: EventListenerOrEventListenerObject;
  interactionRuntime?: RendererInteractionRuntime;
  monitoringRuntime?: RendererMonitoringRuntime;
  removeWindowListener: (type: string, listener: EventListenerOrEventListenerObject) => void;
  routeRuntime?: RendererRouteRuntime;
  scenes: {
    hexceptionScene?: Destroyable;
    hudScene?: Destroyable;
    worldmapScene?: Destroyable;
  };
  transitionManager?: Destroyable;
}

export function destroyRendererRuntime(input: DestroyRendererRuntimeInput): void {
  destroyRendererScenes(input.scenes);
  clearCosmeticAssetCache();
  disposeRendererInteraction(input.interactionRuntime, input.controls);
  destroyRendererTransitionManager(input.transitionManager);
  destroyTrackedGuiFolders(input.guiFolders);
  input.removeWindowListener("resize", input.handleWindowResize);
  disposeSupportRuntimes(input.effectsBridgeRuntime, input.monitoringRuntime, input.routeRuntime);
  disposeContactShadowResources();
}

function destroyRendererScenes(scenes: DestroyRendererRuntimeInput["scenes"]): void {
  scenes.worldmapScene?.destroy?.();
  scenes.hexceptionScene?.destroy?.();
  scenes.hudScene?.destroy?.();
}

function disposeRendererInteraction(
  interactionRuntime?: RendererInteractionRuntime,
  controls?: { dispose(): void },
): void {
  if (interactionRuntime) {
    interactionRuntime.dispose();
    return;
  }

  controls?.dispose();
}

function destroyRendererTransitionManager(transitionManager?: Destroyable): void {
  transitionManager?.destroy?.();
}

function disposeSupportRuntimes(
  effectsBridgeRuntime?: Pick<RendererEffectsBridgeRuntime, "dispose">,
  monitoringRuntime?: RendererMonitoringRuntime,
  routeRuntime?: RendererRouteRuntime,
): void {
  effectsBridgeRuntime?.dispose();
  monitoringRuntime?.dispose();
  routeRuntime?.dispose();
}
