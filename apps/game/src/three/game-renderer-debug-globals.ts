export interface RendererDebugWindow {
  __gameRenderer?: unknown;
}

export function registerGameRendererDebugGlobals<T extends object>(
  debugWindow: T & RendererDebugWindow,
  gameRenderer: unknown,
): void {
  debugWindow.__gameRenderer = gameRenderer;
}

export function clearGameRendererDebugGlobals<T extends object>(debugWindow: T & RendererDebugWindow): void {
  delete debugWindow.__gameRenderer;
}
