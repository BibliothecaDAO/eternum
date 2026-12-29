import { useState } from "react";

import { useHudLayout } from "@/hooks/helpers/use-compact-hud";
import { CodeWindow } from "@/launcher/codes/code-window";
import { useHallVisitor } from "@/launcher/hall/use-hall-visitor";
import { shopSheet } from "@/launcher/shop/shop-screen";
import { useShopWindows } from "@/launcher/shop/use-shop-windows";
import { useIsWindowOpen } from "@/launcher/windows/open-windows";
import { useInGameShopCheckoutStore } from "@/shell/shop/in-game-checkout-store";
import { column } from "@/three/ui/ui-node";
import { words } from "@/ui/design-system/kit/words";

import { useFrameSheet } from "../use-frame-sheet";
import { useMatchShop } from "./use-match-shop";

export const MatchShop = ({ onClose }: { onClose: () => void }) => {
  const view = useMatchShop();
  const visitor = useHallVisitor();
  const isDesktop = useHudLayout() === "desktop";
  const paying = useInGameShopCheckoutStore(({ request }) => request !== null);
  const windowOpen = useIsWindowOpen();
  const stepAside = isDesktop && (paying || windowOpen);
  const { askSeal, askItem, windows } = useShopWindows(view);
  const [isAskingCode, askCode] = useState(false);
  const enterCode = () => (visitor.state === "stranger" ? visitor.signIn() : askCode(true));
  useFrameSheet({
    label: words.shop.title,
    place: isDesktop ? "sheet" : "page",
    size: "tall",
    openSound: "shop.open",
    close: onClose,
    build: ({ width, height }) =>
      stepAside
        ? column([])
        : shopSheet(view, { askSeal, askItem, askCode: enterCode }, onClose, { width, height, phone: !isDesktop }),
  });
  return (
    <>
      {windows}
      {isAskingCode && visitor.state === "player" && (
        <CodeWindow owner={visitor.owner} onClose={() => askCode(false)} />
      )}
    </>
  );
};
