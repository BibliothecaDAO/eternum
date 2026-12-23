import { sharedWords } from "@bibliothecadao/types";

import { WALLET_PATH } from "@/shell/profile/settings-route";
import { FRAGMENTS_PATH } from "@/shell/shop/fragments-route";
import type { PlaceScreen } from "@/three/launcher/place";
import { bigTitle, button, price, shade } from "@/three/ui/ui-kit";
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
      row([isPurseShown && purse && purseLine(purse, open, phone)], { width: side, justify: "end" }),
    ],
    { width: inside, height: HEAD_HEIGHT, gap: 10, align: "center" },
  );
  return stack([shade(width, 120, "top", 0.45), body, column([head], { pad: [edge, edge, 0, edge] })], {
    width,
    height,
  });
}

type Open = (path: string) => void;

export const heldFragments = ({ fragments }: Purse, open: Open, phone: boolean): UiBox | null =>
  fragments === null
    ? null
    : price({
        iconUrl: iconUrl("fragment"),
        value: fragments,
        label: sharedWords.fragments.other,
        overScene: { phone },
        opens: { word: words.app.shop, href: FRAGMENTS_PATH, press: () => open(FRAGMENTS_PATH) },
        addIconUrl: iconUrl("plus"),
      });

export const purseLine = (purse: Purse, open: Open, phone: boolean): UiBox =>
  row(
    [
      purse.lords !== null &&
        price({
          iconUrl: iconUrl("lords"),
          value: purse.lords,
          label: sharedWords.lords,
          overScene: { phone },
          opens: { href: WALLET_PATH, press: () => open(WALLET_PATH) },
        }),
      heldFragments(purse, open, phone),
    ],
    { gap: phone ? 10 : 16, align: "center" },
  );
