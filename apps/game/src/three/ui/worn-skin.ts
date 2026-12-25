import type { SkinName } from "./ui-skin";

let standsIn: SkinName = "launcher";
let drawsIn: SkinName | null = null;

export const wornSkin = {
  now: (): SkinName => drawsIn ?? standsIn,
  standIn: (skin: SkinName): void => {
    standsIn = skin;
  },
  drawIn: <Drawn>(skin: SkinName, draw: () => Drawn): Drawn => {
    const before = drawsIn;
    drawsIn = skin;
    try {
      return draw();
    } finally {
      drawsIn = before;
    }
  },
};
