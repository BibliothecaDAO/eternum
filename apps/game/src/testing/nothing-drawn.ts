import type { UiPainter } from "@/three/ui/ui-view";

export const NOTHING_DRAWN: UiPainter = {
  holds: () => true,
  hasAllOf: () => true,
  moved: (_by, draw) => draw(),
  plate: () => {},
  mist: () => {},
  ring: () => {},
  line: () => {},
  image: () => {},
};
