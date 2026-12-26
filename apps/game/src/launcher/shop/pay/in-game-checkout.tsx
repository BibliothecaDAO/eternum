import { useEffect } from "react";

import { useHallVisitor } from "@/launcher/hall/use-hall-visitor";
import { allowsWebCheckout } from "@/runtime/distribution-channel";
import { type InGameShopCheckoutRequest, useInGameShopCheckoutStore } from "@/shell/shop/in-game-checkout-store";
import { useShopCheckout } from "@/shell/shop/use-shop-checkout";
import { usePayer } from "@/shell/value/use-payer";

import { StrangerWindow } from "../stranger-window";
import { wantedOrder } from "../wanted-purchase";
import { PayWindow } from "./pay-window";

export const InGameShopCheckoutHost = () => {
  const request = useInGameShopCheckoutStore((state) => state.request);
  const close = useInGameShopCheckoutStore((state) => state.close);
  useEffect(() => {
    return () => useInGameShopCheckoutStore.getState().close();
  }, []);
  if (!allowsWebCheckout() || !request) return null;
  return <VisitorCheckout key={request.nonce} request={request} onClose={close} />;
};

interface CheckoutProps {
  request: InGameShopCheckoutRequest;
  onClose: () => void;
}

const VisitorCheckout = ({ request, onClose }: CheckoutProps) => {
  const visitor = useHallVisitor();
  const { selection } = request;
  if (visitor.state !== "player")
    return (
      <StrangerWindow
        visitor={visitor}
        wanted={selection === null ? null : wantedOrder(selection)}
        questBonusPercent={request.questBonusPercent}
        onClose={onClose}
      />
    );
  return <PlayerCheckout account={visitor.account} request={request} onClose={onClose} />;
};

const PlayerCheckout = ({ account, request, onClose }: CheckoutProps & { account: string }) => {
  const checkout = useShopCheckout({
    account,
    game: request.game,
    webCheckout: true,
    initialSelection: request.selection,
    onDismiss: onClose,
  });
  return (
    <PayWindow
      checkout={checkout}
      game={request.game}
      questBonusPercent={request.questBonusPercent}
      payer={usePayer()}
    />
  );
};
