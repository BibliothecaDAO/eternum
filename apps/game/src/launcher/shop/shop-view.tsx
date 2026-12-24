import { useEffect, useRef, useState } from "react";
import { useLocation } from "react-router-dom";

import { prefilledCode } from "@/shell/play/seal-code";
import type { PlaceScreen } from "@/three/launcher/place";
import type { UiBox } from "@/three/ui/ui-node";

import { CodeWindow } from "../codes/code-window";
import { type HallVisitor, useHallVisitor } from "../hall/use-hall-visitor";
import { usePlaceDoors } from "../use-place-doors";
import { usePlaceView } from "../use-place-view";
import { usePurse } from "../use-purse";
import { useReportedFailure } from "../windows/service-failure";
import { PayWindow } from "./pay/pay-window";
import { loadingShop, type ShopFrame, shopScreen } from "./shop-screen";
import type { ShopLinks } from "./shop-shelf";
import { StrangerWindow } from "./stranger-window";
import { useLauncherShop, useVisitorShop } from "./use-launcher-shop";
import { isSealSold, packOrder, type ShopView as Shelf } from "./use-shop-view";
import { useShopWindows } from "./use-shop-windows";
import { useWantedPurchase, type WantedPurchase } from "./wanted-purchase";

export const ShopView = () => {
  const visitor = useHallVisitor();
  const { wanted, want, forget } = useWantedPurchase();
  switch (visitor.state) {
    case "loading":
      return <LoadingShop />;
    case "stranger":
      return <VisitorShop visitor={visitor} wanted={wanted} want={want} forget={forget} />;
    case "player":
      return <PlayerShop account={visitor.account} owner={visitor.owner} wanted={wanted} forget={forget} />;
  }
};

const LoadingShop = () => {
  useShopFrame(loadingShop);
  return null;
};

interface VisitorShopProps {
  visitor: Extract<HallVisitor, { state: "stranger" }>;
  wanted: WantedPurchase | null;
  want: (wanted: WantedPurchase) => void;
  forget: () => void;
}

const VisitorShop = ({ visitor, wanted, want, forget }: VisitorShopProps) => {
  const view = useVisitorShop(want);
  const [bringsCode, setBringsCode] = useState(prefilledCode(useLocation().search) !== "");
  const links: ShopLinks = {
    askSeal: () => want({ kind: "seal" }),
    askItem: (item) => want({ kind: "item", item }),
    askCode: () => want({ kind: "code" }),
  };
  useReportedFailure("season", view.unread?.error);
  useShopFrame((facts, screen) => shopScreen(view, links, facts, screen));
  const close = () => {
    setBringsCode(false);
    if (wanted) forget();
  };
  return (
    (wanted || bringsCode) && <StrangerWindow visitor={visitor} wanted={wanted ?? { kind: "code" }} onClose={close} />
  );
};

interface PlayerShopProps {
  account: string;
  owner: string;
  wanted: WantedPurchase | null;
  forget: () => void;
}

const PlayerShop = ({ account, owner, wanted, forget }: PlayerShopProps) => {
  const { view, payment, unreadMoments } = useLauncherShop(account, owner);
  const { askSeal, askItem, windows } = useShopWindows(view);
  const [askingCode, askCode] = useState(prefilledCode(useLocation().search) !== "");
  const links: ShopLinks = { askSeal, askItem, askCode: () => askCode(true) };
  useReportedFailure("season", view.unread?.error ?? unreadMoments);
  useShopFrame((facts, screen) => shopScreen(view, links, facts, screen));
  const reopened = useRef<WantedPurchase | null>(null);
  useEffect(() => {
    if (!wanted) reopened.current = null;
    if (!wanted || wanted === reopened.current || view.state !== "ready") return;
    reopened.current = wanted;
    forget();
    openWanted(wanted, view, links);
  });
  return (
    <>
      {windows}
      <PayWindow {...payment} />
      {askingCode && <CodeWindow owner={owner} onClose={() => askCode(false)} />}
    </>
  );
};

const openWanted = (wanted: WantedPurchase, view: Shelf, links: ShopLinks): void => {
  if (view.closedLine !== null && wanted.kind !== "code") return;
  switch (wanted.kind) {
    case "code":
      return links.askCode();
    case "seal":
      return isSealSold(view) ? links.askSeal() : undefined;
    case "item":
      return view.buyItem && view.items.includes(wanted.item) ? links.askItem(wanted.item) : undefined;
    case "fragments":
      return view.canBuyNow ? view.buy(wanted.fragments) : undefined;
    case "pack": {
      const isOffered = wanted.packId === "Welcome" || view.packs.some((packId) => packId === wanted.packId);
      return view.canBuyNow && isOffered ? view.buy(packOrder(view, wanted.packId)) : undefined;
    }
  }
};

const useShopFrame = (draw: (facts: ShopFrame, screen: PlaceScreen) => UiBox): void => {
  const facts = { purse: usePurse(), ways: usePlaceDoors() };
  usePlaceView((screen) => draw(facts, screen));
};
