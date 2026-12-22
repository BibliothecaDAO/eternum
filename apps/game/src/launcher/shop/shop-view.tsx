import type { ShopItemKind } from "@bibliothecadao/eternum/game-client";
import { useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";

import { prefilledCode } from "@/shell/play/seal-code-card";
import { SEASON_SPENDS_FRAGMENTS } from "@/shell/season";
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
import { closedShop, shopPanel, shopScreen, strangerShop } from "./shop-screen";
import { useShopView } from "./use-shop-view";

export const ShopView = () => {
  const visitor = useHallVisitor();
  const [askingCode, askCode] = useState(prefilledCode(useLocation().search) !== "");
  if (visitor.state !== "player") return <WaitingShop visitor={visitor} />;
  const Shelf = SEASON_SPENDS_FRAGMENTS ? OpenShop : ClosedShop;
  return (
    <>
      <Shelf account={visitor.account} owner={visitor.owner} askCode={() => askCode(true)} />
      {askingCode && <CodeWindow owner={visitor.owner} onClose={() => askCode(false)} />}
    </>
  );
};

const WaitingShop = ({ visitor }: { visitor: Exclude<ReturnType<typeof useHallVisitor>, { state: "player" }> }) => {
  useShopFrame((size) =>
    visitor.state === "loading"
      ? shopPanel([loadingRows(words.homeStep.loading)], size)
      : strangerShop(visitor.line, visitor.verb, visitor.signIn, size),
  );
  return null;
};

interface ShelfProps {
  account: string;
  owner: string;
  askCode: () => void;
}

const ClosedShop = ({ askCode }: ShelfProps) => {
  useShopFrame((size) => closedShop(askCode, size));
  return null;
};

const OpenShop = ({ account, owner, askCode }: ShelfProps) => {
  const { view, payment } = useShopView(account, owner);
  const [item, askItem] = useState<ShopItemKind | null>(null);
  const [sealFor, setSealFor] = useState<SealFor | null>(null);
  useReportedFailure("season", view.unread?.error);
  useShopFrame((size) =>
    shopScreen(view, { askSeal: () => setSealFor(firstSealFor(view.sales)), askItem, askCode }, size),
  );
  return (
    <>
      {sealFor && <SealWindow view={view} sealFor={sealFor} choose={setSealFor} onClose={() => setSealFor(null)} />}
      {item && <ItemWindow kind={item} view={view} onClose={() => askItem(null)} />}
      <PayWindow {...payment} />
    </>
  );
};

const useShopFrame = (body: (screen: PlaceScreen) => UiNode): void => {
  const navigate = useNavigate();
  const purse = usePurse();
  usePlaceView((screen) =>
    placeFrame({ title: words.app.shop, purse, open: (path) => navigate(path), body: body(screen) }, screen),
  );
};
