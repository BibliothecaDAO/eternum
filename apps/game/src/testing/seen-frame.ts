import { gameLayers } from "@/three/game-ui/game-layers";
import type { UiColor, UiMove } from "@/three/ui/ui-node";

import { NOTHING_DRAWN } from "./nothing-drawn";

interface SeenPicture {
  url: string;
  x: number;
  y: number;
  size: number;
  strength: number;
}

interface SeenPlate {
  fill: UiColor | undefined;
  width: number;
  height: number;
  strength: number;
}

export const seeInterfaceFrame = () => {
  const pictures: SeenPicture[] = [];
  const plates: SeenPlate[] = [];
  let by: Required<UiMove> = { x: 0, y: 0, scale: 1, strength: 1 };
  const painter: typeof NOTHING_DRAWN = {
    ...NOTHING_DRAWN,
    moved: ({ x, y, scale, strength = 1 }, draw) => {
      const before = by;
      by = {
        x: before.x + x * before.scale,
        y: before.y + y * before.scale,
        scale: before.scale * scale,
        strength: before.strength * strength,
      };
      draw();
      by = before;
    },
    image: (x, y, { url, width }) =>
      void pictures.push({
        url,
        x: by.x + (x + width / 2) * by.scale,
        y: by.y + (y + width / 2) * by.scale,
        size: width * by.scale,
        strength: by.strength,
      }),
    plate: (_x, _y, width, height, { fill }) => void plates.push({ fill, width, height, strength: by.strength }),
  };
  for (const shown of gameLayers.shown) shown.draw(painter);
  return { pictures, plates };
};
