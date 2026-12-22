import { sharedWords } from "@bibliothecadao/types";

import { WALLET_PATH } from "@/shell/profile/settings-route";
import { FRAGMENTS_PATH } from "@/shell/shop/fragments-route";
import type { PlaceScreen } from "@/three/launcher/place";
import { button, iconButton, plate, price, TONE, TYPE } from "@/three/ui/ui-kit";
import { column, row, stack, text, type UiBox, type UiNode } from "@/three/ui/ui-node";
import { iconUrl } from "@/ui/design-system/icon-meaning";
import { words } from "@/ui/design-system/kit/words";

import { outlined } from "./place-dressing";
import type { Purse } from "./use-purse";

export const EDGE = { phone: 12, desktop: 16 } as const;
const HEAD_HEIGHT = 44;
const SIDE_SHARE = 0.36;

interface PlaceFrame {
  title: string;
  purse: Purse | null;
  open: (path: string) => void;
  body: UiNode;
}

const NARROW = 380;

const titleIn = ({ width }: PlaceScreen) =>
  width < NARROW ? { ...TYPE.title, size: TYPE.title.size - 4 } : TYPE.title;

export function placeFrame({ title, purse, open, body }: PlaceFrame, screen: PlaceScreen): UiBox {
  const { width, height, phone } = screen;
  const edge = EDGE[phone ? "phone" : "desktop"];
  const inside = width - edge * 2;
  const side = phone ? undefined : inside * SIDE_SHARE;
  const head = row(
    [
      row([button(words.back, () => open("/"), { href: "/" })], { width: side }),
      row([text(title, outlined(titleIn(screen)), TONE.gold, { lines: 1, shrink: true, element: { tag: "h1" } })], {
        grow: 1,
        shrink: true,
        justify: phone ? "start" : "center",
      }),
      row([purse && pursePlate(purse, open)], { width: side, justify: "end" }),
    ],
    { width: inside, height: HEAD_HEIGHT, gap: 10, align: "center" },
  );
  return stack([body, column([head], { pad: [edge, edge, 0, edge] })], { width, height });
}

export const pursePlate = ({ lords, fragments }: Purse, open: (path: string) => void): UiBox =>
  plate(
    row(
      [
        lords !== null && {
          ...price({ amounts: [{ iconUrl: iconUrl("lords"), value: lords, label: sharedWords.lords }] }),
          height: HEAD_HEIGHT,
          element: {
            tag: "a" as const,
            href: WALLET_PATH,
            label: `${lords} ${sharedWords.lords}`,
            voice: "click" as const,
            press: () => open(WALLET_PATH),
          },
        },
        fragments !== null &&
          price({
            amounts: [{ iconUrl: iconUrl("fragment"), value: fragments, label: sharedWords.fragments.other }],
          }),
        iconButton(words.app.shop, iconUrl("plus"), () => open(FRAGMENTS_PATH), { size: "small" }),
      ],
      { height: HEAD_HEIGHT, gap: 10, pad: [0, 6, 0, 10], align: "center" },
    ),
    { face: "button" },
  );
