import { textWidth } from "../ui-type";
import type { UiLook } from "../ui-look";
import { image, stack, row, text, type UiBox, type UiElement, type UiNode } from "../ui-node";
import { cornerBadgeOf } from "./badge";
import type { PlaceDoor } from "./place-bar";
import { outlinedIn } from "./outlined";

export const PHONE_CORNER = { width: 54, height: 58, icon: 23, iconTop: 4, letters: 12, wordFoot: 6 } as const;
export const COMPUTER_CORNER = { ...PHONE_CORNER, width: 74, height: 60, icon: 28, letters: 15 } as const;

export interface PlaceCornerOptions {
  corner: Pick<PlaceDoor, "word" | "iconUrl" | "href" | "count" | "isOpen"> & { press: () => void };
}

export const placeCornerOf =
  (look: UiLook) =>
  (
    { corner: { word, iconUrl, href, press, count = 0, isOpen = false } }: PlaceCornerOptions,
    phone: boolean,
  ): UiBox => {
    const { type, tone } = look;

    const cornerBadge = cornerBadgeOf(look);
    const element: UiElement = {
      tag: "a",
      href,
      voice: "click",
      press,
      label: [word, count || undefined].filter(Boolean).join(", "),
      attributes: isOpen ? { "aria-expanded": "true" } : undefined,
    };
    const piece = (inside: readonly UiNode[], width: number, height: number): UiBox =>
      stack(
        [
          stack(inside, { width, height, element, hover: look.bare.hover }),
          count > 0 && cornerBadge({ word: String(count) }, { right: width }),
        ],
        { key: word, width, height },
      );
    const { width: minimum, height, icon, iconTop, letters, wordFoot } = phone ? PHONE_CORNER : COMPUTER_CORNER;
    const style = { ...type.labelStrong, size: letters, line: letters + 3 };
    const width = phone ? Math.max(minimum, Math.ceil(textWidth(word, style)) + 4) : minimum;
    const written = text(word, outlinedIn(look)(style), isOpen ? tone.gold : tone.ink, { lines: 1 });
    const centred = (node: UiNode, top: number) => row([node], { width, justify: "center", offset: [0, top] });
    const inside = [centred(image(iconUrl, icon), iconTop), centred(written, height - wordFoot - written.style.line)];
    return piece(inside, width, height);
  };
