export const giveTestPageAnInterfaceSurface = (): void => {
  HTMLCanvasElement.prototype.getContext = ((kind: string) =>
    kind === "2d"
      ? { font: "", letterSpacing: "", measureText: (line: string) => ({ width: line.length * 8 }) }
      : null) as unknown as typeof HTMLCanvasElement.prototype.getContext;
  Object.assign(URL, { createObjectURL: () => "blob:test-page/image", revokeObjectURL: () => {} });
  Object.defineProperty(document, "fonts", { configurable: true, value: { load: async () => [] } });
  Object.defineProperty(HTMLElement.prototype, "clientWidth", { configurable: true, get: () => window.innerWidth });
  Object.defineProperty(HTMLElement.prototype, "clientHeight", { configurable: true, get: () => window.innerHeight });
};
