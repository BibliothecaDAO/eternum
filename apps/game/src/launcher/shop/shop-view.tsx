import { useState } from "react";
import { useLocation } from "react-router-dom";

import { prefilledCode } from "@/shell/play/seal-code";
import type { PlaceScreen } from "@/three/launcher/place";
import type { UiNode } from "@/three/ui/ui-node";

import { CodeWindow } from "../codes/code-window";
import { useHallVisitor } from "../hall/use-hall-visitor";
import { usePlaceDoors } from "../use-place-doors";
import { usePlaceView } from "../use-place-view";
import { usePurse } from "../use-purse";
import { useReportedFailure } from "../windows/service-failure";
import { PayWindow } from "./pay/pay-window";
import { loadingShop, type ShopFrame, shopScreen, strangerShop } from "./shop-screen";
import { useLauncherShop } from "./use-launcher-shop";
import { useShopOpening } from "./use-shop-opening";
import { useShopWindows } from "./use-shop-windows";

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
  useShopFrame((facts, screen) =>
    visitor.state === "loading"
      ? loadingShop(facts, screen)
      : strangerShop({ line: closedLine ?? visitor.line, verb: visitor.verb, signIn: visitor.signIn }, facts, screen),
  );
  return null;
};

interface PlayerShopProps {
  account: string;
  owner: string;
  askCode: () => void;
}

const PlayerShop = ({ account, owner, askCode }: PlayerShopProps) => {
  const { view, payment, unreadMoments } = useLauncherShop(account, owner);
  const { askSeal, askItem, windows } = useShopWindows(view);
  useReportedFailure("season", view.unread?.error ?? unreadMoments);
  useShopFrame((facts, screen) => shopScreen(view, { askSeal, askItem, askCode }, facts, screen));
  return (
    <>
      {windows}
      <PayWindow {...payment} />
    </>
  );
};

const useShopFrame = (draw: (facts: ShopFrame, screen: PlaceScreen) => UiNode): void => {
  const facts = { purse: usePurse(), ways: usePlaceDoors() };
  usePlaceView((screen) => draw(facts, screen));
};
