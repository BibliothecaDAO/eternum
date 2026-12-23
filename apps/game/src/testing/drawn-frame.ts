import { gameLayers } from "@/three/game-ui/game-layers";

import { NOTHING_DRAWN } from "./nothing-drawn";

export const drawInterfaceFrame = (): void => {
  for (const shown of gameLayers.shown) shown.draw(NOTHING_DRAWN);
};
