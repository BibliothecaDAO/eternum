import { sharedWords } from "@bibliothecadao/types";

import { WALLET_PATH } from "@/shell/profile/settings-route";
import { FRAGMENTS_PATH } from "@/shell/shop/fragments-route";
import type { PlaceScreen } from "@/three/launcher/place";
import { button, icon, iconButton, placeTitle, plate, TONE, TYPE } from "@/three/ui/ui-kit";
import { column, row, stack, text, type UiBox, type UiElement, type UiNode } from "@/three/ui/ui-node";
import { iconUrl } from "@/ui/design-system/icon-meaning";
import { words } from "@/ui/design-system/kit/words";

import type { Purse } from "./use-purse";

export const EDGE = { phone: 12, desktop: 16 } as const;
const HEAD_HEIGHT = 44;
const HELD_ICON = 20;
const SIDE_SHARE = 0.36;

interface PlaceFrame {
  title: string;
  purse: Purse | null;
  open: (path: string) => void;
  body: UiNode;
}

export function placeFrame({ title, purse, open, body }: PlaceFrame, screen: PlaceScreen): UiBox {
  const { width, height, phone } = screen;
  const edge = EDGE[phone ? "phone" : "desktop"];
  const inside = width - edge * 2;
  const side = phone ? undefined : inside * SIDE_SHARE;
  const head = row(
    [
      row([button(words.back, () => open("/"), { href: "/" })], { width: side }),
      row([placeTitle(title, width)], {
        grow: 1,
        shrink: true,
        justify: phone ? "start" : "center",
      }),
      row([purse && pursePlate(purse, open, phone)], { width: side, justify: "end" }),
    ],
    { width: inside, height: HEAD_HEIGHT, gap: 10, align: "center" },
  );
  return stack([body, column([head], { pad: [edge, edge, 0, edge] })], { width, height });
}

export const pursePlate = ({ lords, fragments }: Purse, open: (path: string) => void, phone: boolean): UiBox =>
  plate(
    row(
      [
        lords !== null &&
          heldAmount("lords", lords, sharedWords.lords, phone, {
            tag: "a",
            href: WALLET_PATH,
            voice: "click",
            press: () => open(WALLET_PATH),
          }),
        fragments !== null &&
          heldAmount("fragment", fragments, sharedWords.fragments.other, phone, {
            tag: "span",
            attributes: { role: "img" },
          }),
        iconButton(words.app.shop, iconUrl("plus"), () => open(FRAGMENTS_PATH), { size: "small", kind: "primary" }),
      ],
      { height: HEAD_HEIGHT, gap: 10, pad: [0, 6, 0, 10], align: "center" },
    ),
    { face: "button" },
  );

const heldAmount = (
  held: "lords" | "fragment",
  value: string,
  name: string,
  phone: boolean,
  element: UiElement,
): UiBox =>
  row([icon(iconUrl(held), HELD_ICON), text(phone ? value : `${value} ${name}`, TYPE.strong, TONE.ink, { lines: 1 })], {
    key: held,
    height: HEAD_HEIGHT,
    gap: 4,
    align: "center",
    element: { ...element, label: `${value} ${name}` },
  });
