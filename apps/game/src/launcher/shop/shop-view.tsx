import type { ShopItemKind } from "@bibliothecadao/eternum/game-client";
import { useCallback, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";

import { prefilledCode } from "@/shell/play/seal-code";
import type { PlaceScreen } from "@/three/launcher/place";
import { loadingRows } from "@/three/ui/ui-kit";
import type { UiNode } from "@/three/ui/ui-node";
import { words } from "@/ui/design-system/kit/words";
import { firstSealFor, type SealFor } from "@/ui/features/frontier/shop/shop-confirm";

import { CodeWindow } from "../codes/code-window";
import { useHallVisitor } from "../hall/use-hall-visitor";
import { placeFrame } from "../place-frame";
import { usePlaceView } from "../use-place-view";
import { usePurse } from "../use-purse";
import { useReportedFailure } from "../windows/service-failure";
import { ItemWindow } from "./item-window";
import { PayWindow } from "./pay/pay-window";
import { SealWindow } from "./seal-window";
import { shopPanel, shopScreen, strangerShop } from "./shop-screen";
import { useShopOpening } from "./use-shop-opening";
import { useShopView } from "./use-shop-view";

export const ShopView = () => {
  const visitor = useHallVisitor();
  const [askingCode, askCode] = useState(prefilledCode(useLocation().search) !== "");
  if (visitor.state !== "player") return <WaitingShop visitor={visitor} />;
  return (
    <>
      <PlayerShop account={visitor.account} owner={visitor.owner} askCode={() => askCode(true)} />
      {askingCode && <CodeWindow owner={visitor.owner} onClose={() => askCode(false)} />}
    </>
  );
};

const WaitingShop = ({ visitor }: { visitor: Exclude<ReturnType<typeof useHallVisitor>, { state: "player" }> }) => {
  const { closedLine } = useShopOpening();
  useShopFrame((size) =>
    visitor.state === "loading"
      ? shopPanel(() => [loadingRows(words.homeStep.loading)], size)
      : strangerShop(closedLine ?? visitor.line, visitor.verb, visitor.signIn, size),
  );
  return null;
};

interface PlayerShopProps {
  account: string;
  owner: string;
  askCode: () => void;
}

const PlayerShop = ({ account, owner, askCode }: PlayerShopProps) => {
  const { view, payment } = useShopView(account, owner);
  const [item, askItem] = useState<ShopItemKind | null>(null);
  const [sealFor, setSealFor] = useState<SealFor | null>(null);
  const closeSeal = useCallback(() => setSealFor(null), []);
  useReportedFailure("season", view.unread?.error ?? view.momentsUnread);
  useShopFrame((size) =>
    shopScreen(view, { askSeal: () => setSealFor(firstSealFor(view.sales)), askItem, askCode }, size),
  );
  return (
    <>
      {sealFor && <SealWindow view={view} sealFor={sealFor} choose={setSealFor} onClose={closeSeal} />}
      {item && <ItemWindow kind={item} view={view} onClose={() => askItem(null)} />}
      <PayWindow {...payment} />
    </>
  );
};

const useShopFrame = (body: (screen: PlaceScreen) => UiNode): void => {
  const navigate = useNavigate();
  const purse = usePurse();
  usePlaceView((screen) =>
    placeFrame(
      { title: words.app.shop, purse, buysHere: true, open: (path) => navigate(path), body: body(screen) },
      screen,
    ),
  );
};
