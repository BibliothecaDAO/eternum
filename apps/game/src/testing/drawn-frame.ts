import { gameLayers } from "@/three/game-ui/game-layers";
import type { UiPainter } from "@/three/ui/ui-view";

const PAINTER: UiPainter = {
  holds: () => true,
  moved: (_by, draw) => draw(),
  plate: () => {},
  mist: () => {},
  ring: () => {},
  line: () => {},
  image: () => {},
};

export const drawInterfaceFrame = (): void => {
  for (const shown of gameLayers.shown) shown.draw(PAINTER);
};
