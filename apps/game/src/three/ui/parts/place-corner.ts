import type { UiLook } from "../ui-look";
import { image, stack, row, text, type UiBox, type UiElement, type UiNode } from "../ui-node";
import { cornerBadgeOf } from "./badge";
import type { PlaceDoor } from "./place-bar";
import { plateOf } from "./plate";

const PHONE = { width: 72, height: 58, icon: 31, iconTop: 4, letters: 12, wordFoot: 7 } as const;
export const COMPUTER_CORNER = { side: 52, icon: 38 } as const;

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
    const plate = plateOf(look);
    const cornerBadge = cornerBadgeOf(look);
    const element: UiElement = {
      tag: "a",
      href,
      voice: "click",
      press,
      label: [word, count || undefined].filter(Boolean).join(", "),
      tip: phone ? undefined : word,
      attributes: isOpen ? { "aria-expanded": "true" } : undefined,
    };
    const piece = (inside: readonly UiNode[], width: number, height: number): UiBox =>
      stack(
        [
          plate(stack(inside, { width, height, element }), { face: "button", chosen: isOpen }),
          count > 0 && cornerBadge({ word: String(count) }, { right: width }),
        ],
        { key: word, width, height },
      );
    if (!phone) {
      const { side, icon } = COMPUTER_CORNER;
      const inset = (side - icon) / 2;
      return piece([row([image(iconUrl, icon)], { offset: [inset, inset], lifts: true })], side, side);
    }
    const { width, height, icon, iconTop, letters, wordFoot } = PHONE;
    const style = { ...type.labelStrong, size: letters, line: letters + 3 };
    const written = text(word, style, isOpen ? tone.gold : tone.ink, { lines: 1 });
    const centred = (node: UiNode, top: number) => row([node], { width, justify: "center", offset: [0, top] });
    const inside = [centred(image(iconUrl, icon), iconTop), centred(written, height - wordFoot - written.style.line)];
    return piece(inside, width, height);
  };
