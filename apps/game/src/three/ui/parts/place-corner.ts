import type { UiLook } from "../ui-look";
import { image, row, stack, text, type UiBox, type UiElement, type UiNode } from "../ui-node";
import type { PlaceDoor } from "./place-bar";
import { plateOf } from "./plate";

const PHONE = { width: 72, height: 58, icon: 31, iconTop: 4, letters: 12, wordFoot: 7 } as const;
const DESKTOP = { width: 140, height: 52, icon: 33, gap: 7, letters: 16 } as const;

export interface PlaceCornerOptions {
  corner: Pick<PlaceDoor, "word" | "iconUrl" | "href"> & { press: () => void };
}

export const placeCornerOf =
  (look: UiLook) =>
  ({ corner: { word, iconUrl, href, press } }: PlaceCornerOptions, phone: boolean): UiBox => {
    const { type, tone } = look;
    const plate = plateOf(look);
    const element: UiElement = { tag: "a", href, voice: "click", press };
    const said = (size: number) => text(word, { ...type.labelStrong, size, line: size + 3 }, tone.ink, { lines: 1 });
    if (!phone) {
      const { width, height, icon, gap, letters } = DESKTOP;
      const inside = [row([image(iconUrl, icon)], { lifts: true }), said(letters)];
      return plate(row(inside, { width, height, gap, align: "center", justify: "center", element }), {
        face: "button",
      });
    }
    const { width, height, icon, iconTop, letters, wordFoot } = PHONE;
    const written = said(letters);
    const centred = (node: UiNode, top: number) => row([node], { width, justify: "center", offset: [0, top] });
    const inside = [centred(image(iconUrl, icon), iconTop), centred(written, height - wordFoot - written.style.line)];
    return plate(stack(inside, { width, height, element }), { face: "button" });
  };
