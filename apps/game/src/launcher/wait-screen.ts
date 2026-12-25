import type { PlaceScreen } from "@/three/launcher/place";
import { bigTitle, button, TONE, TYPE } from "@/three/ui/ui-kit";
import { column, row, stack, text, type UiBox, type UiChildren } from "@/three/ui/ui-node";
import { words } from "@/ui/design-system/kit/words";

import { EDGE } from "./place-frame";
import { PLACE_TITLES } from "./place-titles";
import { FIRST_SCREEN_BAR, shareBar } from "./share-bar";
import type { PlaceName } from "./standing";

interface WaitView {
  name: PlaceName;
  isLong: boolean;
  percent: number;
  underWindow: boolean;
  back: (() => void) | null;
  failed: { retry: () => void; home: (() => void) | null } | null;
}

const failedLoad = ({ retry, home }: NonNullable<WaitView["failed"]>): UiChildren => [
  text(words.doorway.placeNotDrawn, TYPE.strong, TONE.ink, { align: "center" }),
  button(words.tryAgain, retry, { kind: "primary" }),
  home && button(words.launcherVictory.home, home),
];

export const waitScreen = (
  { name, isLong, percent, underWindow, back, failed }: WaitView,
  { width, height, phone }: PlaceScreen,
): UiBox => {
  const edge = EDGE[phone ? "phone" : "desktop"];
  return stack(
    [
      stack(
        [
          column(
            [
              !underWindow &&
                bigTitle(PLACE_TITLES[name], {
                  phone,
                  tint: "lilac",
                }),
              !underWindow && !failed && column([isLong && shareBar(PLACE_TITLES[name], percent)], FIRST_SCREEN_BAR),
              ...(failed ? failedLoad(failed) : []),
            ],
            {
              gap: 16,
              align: "center",
              element: { tag: "div", attributes: { role: failed ? "alert" : "status" } },
            },
          ),
        ],
        { width, height, align: "center", justify: "center" },
      ),
      !failed && back && row([button(words.back, back)], { pad: [edge, edge, edge, edge] }),
    ],
    { width, height },
  );
};
