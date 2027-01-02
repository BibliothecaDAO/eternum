/** How wide a letter is for its size: a test sets it to what another face gives. */
export const testLetters = { share: 0.5 };
const USUAL_SIZE = 16;

const penOfTheTestPage = () => ({
  font: "",
  letterSpacing: "",
  measureText(line: string) {
    const size = Number(/([\d.]+)px/.exec(this.font)?.[1] ?? USUAL_SIZE);
    const width = line.length * size * testLetters.share;
    return { width, actualBoundingBoxLeft: 0, actualBoundingBoxRight: width };
  },
});

export const giveTestPageAnInterfaceSurface = (): void => {
  HTMLCanvasElement.prototype.getContext = ((kind: string) =>
    kind === "2d" ? penOfTheTestPage() : null) as unknown as typeof HTMLCanvasElement.prototype.getContext;
  Object.assign(URL, { createObjectURL: () => "blob:test-page/image", revokeObjectURL: () => {} });
  Object.defineProperty(document, "fonts", { configurable: true, value: { load: async () => [] } });
  Object.defineProperty(HTMLElement.prototype, "clientWidth", { configurable: true, get: () => window.innerWidth });
  Object.defineProperty(HTMLElement.prototype, "clientHeight", { configurable: true, get: () => window.innerHeight });
};

export const drawLayersAtTheirSize = (host: HTMLElement): void => {
  for (const [measure, side] of [
    ["clientWidth", "width"],
    ["clientHeight", "height"],
  ] as const) {
    const ofThePage = Object.getOwnPropertyDescriptor(HTMLElement.prototype, measure)!.get!;
    Object.defineProperty(HTMLElement.prototype, measure, {
      configurable: true,
      get(this: HTMLElement) {
        const isLayer = this.dataset.gameLayer !== undefined && host.contains(this);
        return isLayer ? parseFloat(this.style[side]) : ofThePage.call(this);
      },
    });
  }
};
