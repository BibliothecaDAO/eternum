const DESIGN = { width: 1_440, height: 900 } as const;
const READING_FLOOR = 0.8;

const SCALE_AT_WIDTH: readonly (readonly [width: number, scale: number])[] = [
  [1_024, 0.71],
  [1_280, 0.93],
  [DESIGN.width, 1],
];

const widthScale = (width: number): number => {
  const [first] = SCALE_AT_WIDTH;
  if (width <= first![0]) return first![1];
  for (let index = 1; index < SCALE_AT_WIDTH.length; index++) {
    const [fromWidth, fromScale] = SCALE_AT_WIDTH[index - 1]!;
    const [toWidth, toScale] = SCALE_AT_WIDTH[index]!;
    if (width <= toWidth) return fromScale + ((width - fromWidth) / (toWidth - fromWidth)) * (toScale - fromScale);
  }
  return width / DESIGN.width;
};

export const hudScaleFor = (width: number, height: number, designHeight: number = DESIGN.height): number =>
  Math.min(widthScale(width), Math.max(READING_FLOOR, height / designHeight));

export const matchScaleFor = (width: number, height: number) =>
  Math.max(hudScaleFor(width, height), Math.min(1, width / 1280, height / 720));
