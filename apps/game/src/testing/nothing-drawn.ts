import type { UiPainter } from "@/three/ui/ui-view";

export const NOTHING_DRAWN: UiPainter = {
  hasAllOf: () => true,
  moved: (_by, draw) => draw(),
  plate: () => {},
  burst: () => {},
  ring: () => {},
  line: () => {},
  image: () => {},
};
