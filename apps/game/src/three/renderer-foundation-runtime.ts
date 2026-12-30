import { createRendererInteractionRuntime, type RendererInteractionRuntime } from "./renderer-interaction-runtime";

export interface RendererFoundationRuntime {
  camera: RendererInteractionRuntime["camera"];
  interactionRuntime: RendererInteractionRuntime;
  pointer: RendererInteractionRuntime["pointer"];
  raycaster: RendererInteractionRuntime["raycaster"];
}

export function createRendererFoundationRuntime(): RendererFoundationRuntime {
  const interactionRuntime = createRendererInteractionRuntime();

  return {
    camera: interactionRuntime.camera,
    interactionRuntime,
    pointer: interactionRuntime.pointer,
    raycaster: interactionRuntime.raycaster,
  };
}
