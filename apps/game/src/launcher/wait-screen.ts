import type { PlaceScreen } from "@/three/launcher/place";
import { button, TONE, TYPE } from "@/three/ui/ui-kit";
import { column, text, type UiBox, type UiChildren } from "@/three/ui/ui-node";
import { words } from "@/ui/design-system/kit/words";

interface Recovery {
  retry: () => void;
  home: (() => void) | null;
}

const failedLoad = ({ retry, home }: Recovery): UiChildren => [
  text(words.doorway.placeNotDrawn, TYPE.strong, TONE.ink, { align: "center" }),
  column([button(words.tryAgain, retry, { kind: "primary" }), home && button(words.launcherVictory.home, home)], {
    gap: 14,
    align: "stretch",
  }),
];

export const waitScreen = (failed: Recovery | null, { width, height }: PlaceScreen): UiBox =>
  column(failed ? failedLoad(failed) : [], {
    width,
    height,
    gap: 14,
    align: "center",
    justify: "center",
    element: failed ? { tag: "div", attributes: { role: "alert" } } : undefined,
  });
