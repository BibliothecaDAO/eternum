import { useState } from "react";
import { useNavigate } from "react-router-dom";

import { useCopy } from "@/hooks/use-copy";
import { useLayout } from "@/shell/frame/layout";
import { SEASON_SPENDS_FRAGMENTS } from "@/shell/season";
import { ShopCheckoutDrawer } from "@/shell/shop/shop-checkout-drawer";
import type { PlaceScreen } from "@/three/launcher/place";
import { loadingRows } from "@/three/ui/ui-kit";
import type { UiNode } from "@/three/ui/ui-node";
import { words } from "@/ui/design-system/kit/words";
import { firstSealFor, type SealFor } from "@/ui/features/frontier/shop/shop-confirm";

import { useCodeEntry } from "../codes/use-code-entry";
import { useHallVisitor } from "../hall/use-hall-visitor";
import { placeFrame } from "../place-frame";
import { PlaceWindows } from "../place-windows";
import { usePlaceView } from "../use-place-view";
import { usePurse } from "../use-purse";
import { useReportedFailure } from "../windows/service-failure";
import { SealWindow } from "./seal-window";
import { closedShop, shopPanel, shopScreen, strangerShop } from "./shop-screen";
import { useShopView } from "./use-shop-view";

export const ShopView = () => {
  const visitor = useHallVisitor();
  if (visitor.state === "player" && SEASON_SPENDS_FRAGMENTS)
    return (
      <PlaceWindows>
        <OpenShop account={visitor.account} owner={visitor.owner} />
      </PlaceWindows>
    );
  if (visitor.state === "player") return <ClosedShop owner={visitor.owner} />;
  return <WaitingShop visitor={visitor} />;
};

const WaitingShop = ({ visitor }: { visitor: Exclude<ReturnType<typeof useHallVisitor>, { state: "player" }> }) => {
  useShopFrame((size) =>
    visitor.state === "loading"
      ? shopPanel([loadingRows(words.homeStep.loading)], size)
      : strangerShop(visitor.line, visitor.verb, visitor.signIn, size),
  );
  return null;
};

const ClosedShop = ({ owner }: { owner: string }) => {
  const code = useCodeEntry(owner);
  useShopFrame((size) => closedShop(code, size));
  return null;
};

const OpenShop = ({ account, owner }: { account: string; owner: string }) => {
  const { view, payment } = useShopView(account, owner);
  const code = useCodeEntry(owner);
  const copying = useCopy<string>();
  const phone = useLayout() === "phone";
  const [sealFor, setSealFor] = useState<SealFor | null>(null);
  useReportedFailure("season", view.unread?.error);
  useShopFrame((size) =>
    shopScreen(view, { askSeal: () => setSealFor(firstSealFor(view.sales)), code, copying }, size),
  );
  return (
    <>
      {sealFor && <SealWindow view={view} sealFor={sealFor} choose={setSealFor} onClose={() => setSealFor(null)} />}
      <ShopCheckoutDrawer {...payment} phone={phone} />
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
