import { useEffect, useLayoutEffect, useState } from "react";

import type { PlaceScreen } from "@/three/launcher/place";
import type { UiBox } from "@/three/ui/ui-node";

import { CodeWindow } from "../codes/code-window";
import { type HallVisitor, useHallVisitor } from "../hall/use-hall-visitor";
import { useHasLanded } from "../standing";
import { usePlaceDoors } from "../use-place-doors";
import { usePlaceView } from "../use-place-view";
import { usePurse } from "../use-purse";
import { useIsChatOpenBeside } from "../windows/launcher-chat";
import { closeChat } from "../windows/place-dock";
import { useIsSeatTaken, useIsWindowOpen } from "../windows/open-windows";
import { useReportedFailure } from "../windows/service-failure";
import { BesideTheCounter, PaySeat } from "./pay-seat";
import { PayWindow } from "./pay/pay-window";
import { loadingShop, type ShopFrame, shopScreen } from "./shop-screen";
import { itemPress, sealPress, type StallState } from "./stall-shelf";
import { StrangerWindow } from "./stranger-window";
import { useLauncherShop, useVisitorShop } from "./use-launcher-shop";
import { packOrder, type ShopView as Shelf } from "./use-shop-view";
import { useStallState } from "./use-stall-state";
import { useWantedPurchase, type WantedPurchase } from "./wanted-purchase";

export const ShopView = () => (
  <BesideTheCounter>
    <ShopCounter />
  </BesideTheCounter>
);

const ShopCounter = () => {
  const visitor = useHallVisitor();
  const wish = useWantedPurchase();
  const { wanted, want, forget } = wish;
  switch (visitor.state) {
    case "loading":
      return <LoadingShop />;
    case "stranger":
      return <VisitorShop visitor={visitor} wanted={wanted} want={want} forget={forget} />;
    case "player":
      return <PlayerShop account={visitor.account} owner={visitor.owner} {...wish} />;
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
  const askCode = () => want({ kind: "code" });
  const stall = useStallState(view, want);
  useReportedFailure("season", view.unread?.error);
  const stepsAside = useStepsAside(view);
  useShopFrame((facts, screen) => shopScreen(view, { askCode, stall, stepsAside }, facts, screen));
  return (
    wanted &&
    view.state === "ready" &&
    canRequest(view, wanted) && (
      <PaySeat order={null} questBonusPercent={null} stage="asking">
        <StrangerWindow visitor={visitor} wanted={wanted} questBonusPercent={view.questBonusPercent} onClose={forget} />
      </PaySeat>
    )
  );
};

interface PlayerShopProps extends Omit<ReturnType<typeof useWantedPurchase>, "want"> {
  account: string;
  owner: string;
}

const PlayerShop = ({ account, owner, wanted, taken, take, putDown, forget }: PlayerShopProps) => {
  const { view, payment, unreadMoments } = useLauncherShop(account, owner);
  const [askingCode, setAskingCode] = useState(wanted?.kind === "code");
  const askCode = () => setAskingCode(true);
  const closeCode = () => {
    if (wanted?.kind === "code") forget();
    setAskingCode(false);
  };
  useReportedFailure("season", view.unread?.error ?? unreadMoments);
  const stall = useStallState(view);
  const stepsAside = useStepsAside(view);
  const windowOpen = useIsWindowOpen();
  useShopFrame((facts, screen) =>
    shopScreen(
      view,
      { askCode, stall, stepsAside: stepsAside || (!screen.phone && (windowOpen || payment.checkout.isOpen)) },
      facts,
      screen,
    ),
  );
  useEffect(() => {
    if (wanted && view.state === "ready") take();
  }, [wanted, view.state, take]);
  useEffect(() => {
    if (!taken) return;
    putDown();
    openWanted(taken, view, stall, askCode);
  });
  return (
    <>
      <PayWindow {...payment} />
      {askingCode && (
        <PaySeat order={null} questBonusPercent={null} stage="asking">
          <CodeWindow owner={owner} onClose={closeCode} />
        </PaySeat>
      )}
    </>
  );
};

const canRequest = (view: Shelf, wanted: WantedPurchase) => view.closedLine === null || wanted.kind === "code";

const openWanted = (wanted: WantedPurchase, view: Shelf, stall: StallState, askCode: () => void): void => {
  if (!canRequest(view, wanted)) return;
  switch (wanted.kind) {
    case "code":
      return askCode();
    case "seal":
      return sealPress(view, stall)?.();
    case "item":
      return itemPress(view, wanted.item, stall)?.();
    case "fragments":
      return view.inDollars(wanted.fragments)?.();
    case "pack": {
      const isOffered = wanted.packId === "Welcome" || view.packs.some((packId) => packId === wanted.packId);
      return isOffered ? view.inDollars(packOrder(view, wanted.packId))?.() : undefined;
    }
  }
};

const useStepsAside = ({ isSpending }: Shelf): boolean => {
  const isServing = useIsSeatTaken();
  const isChatOpen = useIsChatOpenBeside();
  const isPaying = isServing || isSpending;
  useLayoutEffect(() => {
    if (isPaying && isChatOpen) closeChat();
  }, [isPaying, isChatOpen]);
  return isServing || (isChatOpen && !isPaying);
};

const useShopFrame = (draw: (facts: ShopFrame, screen: PlaceScreen) => UiBox): void => {
  const facts = { purse: usePurse(), ways: usePlaceDoors(), hasLanded: useHasLanded() };
  usePlaceView((screen) => draw(facts, screen));
};
