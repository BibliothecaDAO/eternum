export interface HighlightViewTuning {
  routeOpacity: number;
  endpointOpacity: number;
  routeScale: number;
  endpointScale: number;
}

export function resolveHighlightViewTuning(cameraView: number): HighlightViewTuning {
  switch (cameraView) {
    case 1:
      return {
        routeOpacity: 0.18,
        endpointOpacity: 0.21,
        routeScale: 0.88,
        endpointScale: 0.52,
      };
    case 3:
      return {
        routeOpacity: 0.26,
        endpointOpacity: 0.3,
        routeScale: 0.98,
        endpointScale: 0.62,
      };
    case 2:
    default:
      return {
        routeOpacity: 0.2,
        endpointOpacity: 0.24,
        routeScale: 0.92,
        endpointScale: 0.56,
      };
  }
}
