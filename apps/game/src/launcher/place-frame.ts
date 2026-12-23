import { sharedWords } from "@bibliothecadao/types";

import { WALLET_PATH } from "@/shell/profile/settings-route";
import { FRAGMENTS_PATH } from "@/shell/shop/fragments-route";
import type { PlaceScreen } from "@/three/launcher/place";
import { button, iconButton, bigTitle, panel, price, shade } from "@/three/ui/ui-kit";
import { column, row, stack, type UiBox, type UiNode } from "@/three/ui/ui-node";
import { iconUrl } from "@/ui/design-system/icon-meaning";
import { words } from "@/ui/design-system/kit/words";

import type { Purse } from "./use-purse";

export const EDGE = { phone: 12, desktop: 16 } as const;
export const HEAD_HEIGHT = 44;
const SIDE_SHARE = 0.36;

interface PlaceFrame {
  title: string;
  purse: Purse | null;
  buysHere?: boolean;
  open: (path: string) => void;
  body: UiNode;
}

export function placeFrame({ title, purse, buysHere = false, open, body }: PlaceFrame, screen: PlaceScreen): UiBox {
  const { width, height, phone } = screen;
  const edge = EDGE[phone ? "phone" : "desktop"];
  const inside = width - edge * 2;
  const side = phone ? undefined : inside * SIDE_SHARE;
  const isPurseShown = !phone || buysHere;
  const head = row(
    [
      row([button(words.back, () => open("/"), { href: "/" })], { width: side }),
      row([bigTitle(title, { barWidth: width })], {
        grow: 1,
        shrink: true,
        justify: phone ? "start" : "center",
      }),
      row([isPurseShown && purse && pursePlate(purse, open)], { width: side, justify: "end" }),
    ],
    { width: inside, height: HEAD_HEIGHT, gap: 10, align: "center" },
  );
  return stack([shade(width, 120, "top", 0.45), body, column([head], { pad: [edge, edge, 0, edge] })], {
    width,
    height,
  });
}

export const pursePlate = ({ lords, fragments }: Purse, open: (path: string) => void): UiBox =>
  panel({
    face: "button",
    height: HEAD_HEIGHT,
    pad: [0, 6, 0, 10],
    justify: "center",
    body: [
      row(
        [
          lords !== null &&
            panel({
              face: "bare",
              height: HEAD_HEIGHT,
              justify: "center",
              label: `${lords} ${sharedWords.lords}`,
              href: WALLET_PATH,
              press: () => open(WALLET_PATH),
              voice: "click",
              body: [price({ amounts: [{ iconUrl: iconUrl("lords"), value: lords, label: sharedWords.lords }] })],
            }),
          fragments !== null &&
            price({
              amounts: [{ iconUrl: iconUrl("fragment"), value: fragments, label: sharedWords.fragments.other }],
            }),
          iconButton(words.app.shop, iconUrl("plus"), () => open(FRAGMENTS_PATH), { size: "small", kind: "primary" }),
        ],
        { gap: 10, align: "center" },
      ),
    ],
  });
