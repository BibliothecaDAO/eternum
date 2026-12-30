import type { Scene } from "three";

import type { AppScreen } from "@/three/app-screen";
import { Travel } from "@/three/launcher/travel";

export const appScreen = (drawn: Scene[]) =>
  ({
    compiler: {},
    renderer: { info: { memory: { total: 0 } } },
    travel: new Travel(() => false),
    isLost: false,
    standPlace: () => {},
    pictureMatch: () => {},
    setLens: () => {},
    interface: {
      advance: () => {},
      prepareFrame: () => {},
      readyTravel: async () => {},
      drawnWhole: async () => {},
      nextPaint: async () => {},
      showTravel: () => {},
      keepPicture: () => {},
      renderCovered: () => {},
      renderFrame: ({ mainScene }: { mainScene: Scene }) => drawn.push(mainScene),
    },
  }) as unknown as AppScreen;
