import type { PlaceScreen } from "@/three/launcher/place";
import { bar, button, TONE, TYPE } from "@/three/ui/ui-kit";
import { LOADING_SCREEN } from "@/three/ui/ui-loading-bar";
import { column, image, stack, text, type UiBox, type UiChildren } from "@/three/ui/ui-node";
import { REALMS_MARK } from "@/ui/design-system/icon-meaning";
import { words } from "@/ui/design-system/kit/words";

import { PLACE_TITLES } from "./place-titles";
import type { PlaceName } from "./standing";

interface WaitView {
  name: PlaceName;
  isLong: boolean;
  percent: number;
  underWindow: boolean;
  failed: { retry: () => void; home: (() => void) | null } | null;
}

const MARK_WIDER_THAN_TALL = 1.1;

const failedLoad = ({ retry, home }: NonNullable<WaitView["failed"]>): UiChildren => [
  text(words.doorway.placeNotDrawn, TYPE.strong, TONE.ink, { align: "center" }),
  column([button(words.tryAgain, retry, { kind: "primary" }), home && button(words.launcherVictory.home, home)], {
    gap: 14,
    align: "stretch",
  }),
];

const markOver = ({ width, height, phone }: PlaceScreen): UiBox => {
  const { clearOfMark, leastSide } = LOADING_SCREEN;
  const { mark } = LOADING_SCREEN[phone ? "phone" : "computer"];
  const tall = Math.min(mark, height - clearOfMark - leastSide);
  const clear = Math.max(0, mark + 2 * clearOfMark - height);
  return column([image(REALMS_MARK.lettered, tall * MARK_WIDER_THAN_TALL, { height: tall })], {
    width,
    height: height - clear,
    align: "center",
    justify: "center",
  });
};

export const waitScreen = ({ name, isLong, percent, underWindow, failed }: WaitView, screen: PlaceScreen): UiBox => {
  const { width, height, phone } = screen;
  const { bar: longest, foot } = LOADING_SCREEN[phone ? "phone" : "computer"];
  const isShown = !underWindow && (isLong || failed !== null);
  const framed = { width: Math.min(longest, width - 2 * LOADING_SCREEN.leastSide) };
  const reached = bar({ label: PLACE_TITLES[name], value: percent, max: 100, framed });
  return stack(
    [
      isShown && markOver(screen),
      column(
        [
          column(isShown ? (failed ? failedLoad(failed) : [reached]) : [], {
            gap: 14,
            align: "center",
            element: { tag: "div", attributes: { role: failed ? "alert" : "status" } },
          }),
        ],
        { width, height, align: "center", justify: "end", pad: [0, 0, foot, 0] },
      ),
    ],
    { width, height },
  );
};
