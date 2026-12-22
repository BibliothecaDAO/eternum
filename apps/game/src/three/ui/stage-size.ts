import { resolveRendererTargetPixelRatio } from "@/three/renderer-display-runtime";
import type { UiStageSize } from "@/three/ui/ui-canvas";

const SHARPEST_INTERFACE_RATIO = 3;

export const sizeOfHost = (host: HTMLElement): [width: number, height: number] => [
  Math.max(1, host.clientWidth),
  Math.max(1, host.clientHeight),
];

export function stageSizeOf(host: HTMLElement, surface: HTMLElement, sceneRatio: number): UiStageSize {
  const [width, height] = sizeOfHost(host);
  const outer = host.getBoundingClientRect();
  const inner = surface.getBoundingClientRect();
  return {
    width,
    height,
    ratio: resolveRendererTargetPixelRatio({
      devicePixelRatio: window.devicePixelRatio,
      cap: SHARPEST_INTERFACE_RATIO,
    }),
    sceneRatio,
    origin: [inner.left - outer.left, inner.top - outer.top],
  };
}
