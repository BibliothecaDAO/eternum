import { useEffect } from "react";

import { useHallVisitor } from "@/launcher/hall/use-hall-visitor";
import { allowsWebCheckout } from "@/runtime/distribution-channel";
import { type InGameShopCheckoutRequest, useInGameShopCheckoutStore } from "@/shell/shop/in-game-checkout-store";
import { useShopCheckout } from "@/shell/shop/use-shop-checkout";
import { usePayer } from "@/shell/value/use-payer";
import { button, loadingRows, read } from "@/three/ui/ui-kit";
import { iconUrl } from "@/ui/design-system/icon-meaning";
import { words } from "@/ui/design-system/kit/words";

import { smallWindow } from "../../windows/small-window";
import { useSmallWindow } from "../../windows/window-slot";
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
  if (visitor.state !== "player") return <StrangerWindow visitor={visitor} onClose={onClose} />;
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

const StrangerWindow = ({
  visitor,
  onClose,
}: {
  visitor: Exclude<ReturnType<typeof useHallVisitor>, { state: "player" }>;
  onClose: () => void;
}) => {
  useSmallWindow(
    smallWindow({
      title: words.app.shop,
      close: onClose,
      body: () =>
        visitor.state === "loading"
          ? [loadingRows(words.homeStep.loading, 1)]
          : [
              visitor.line !== null && read(visitor.line),
              button(visitor.verb, visitor.signIn, { kind: "primary", size: "large", iconUrl: iconUrl("person") }),
            ],
    }),
  );
  return null;
};
