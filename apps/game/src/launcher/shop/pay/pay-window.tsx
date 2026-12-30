import { Suspense } from "react";

import { useControllerWallet } from "@/hooks/context/controller-wallet";
import { words } from "@/ui/design-system/kit/words";
import { CardLayer } from "@/shell/shop/card-layer";
import type { ShopGameRef } from "@/shell/shop/fragment-payment";
import { purchaseSummary } from "@/shell/shop/fragment-payment";
import { orderOfPaid, type ShopOrder } from "@/shell/shop/fragments-route";
import type { Paying, ShopCheckout } from "@/shell/shop/use-shop-checkout";
import type { usePayer } from "@/shell/value/use-payer";
import { lazyComponent } from "@/utils/lazy-component";

import { PaySeat } from "../pay-seat";
import { DeliveryWindow } from "./delivery-window";
import { PackWindow } from "./pack-window";
import { firstStepOf } from "./first-step";
import { RefusedWindow } from "./refused-window";
import { WaitingWindow } from "./waiting-window";

const WalletsWindow = lazyComponent(() => import("./wallets-window"), "WalletsWindow");
const TokensWindow = lazyComponent(() => import("./tokens-window"), "TokensWindow");
const OtherWalletWindow = lazyComponent(() => import("./other-wallet-window"), "OtherWalletWindow");
const StripeCheckout = lazyComponent(() => import("@/shell/shop/stripe-checkout"), "default");

interface PayWindowProps {
  checkout: ShopCheckout;
  game: ShopGameRef | null;
  questBonusPercent: number | null;
  payer: ReturnType<typeof usePayer>;
  onDone?: () => void;
}

export const PayWindow = (props: PayWindowProps) => {
  const { inFlight, selection } = props.checkout;
  return (
    <PaySeat order={inFlight ? orderOfPaid(inFlight) : selection} questBonusPercent={props.questBonusPercent}>
      <PaySteps {...props} />
    </PaySeat>
  );
};

const PaySteps = ({ checkout, game, questBonusPercent, payer, onDone }: PayWindowProps) => {
  const { inFlight, selection, isOpen } = checkout;
  if (!isOpen) return null;
  if (inFlight)
    return (
      <DeliveryWindow
        key={inFlight.quoteId}
        inFlight={inFlight}
        questBonusPercent={questBonusPercent}
        onSettled={checkout.settlePayment}
        onAgain={checkout.resetAfterDelivery}
        onClose={checkout.close}
        onDone={onDone}
      />
    );
  if (selection === null || game === null) return null;
  if (checkout.isDeclined)
    return (
      <RefusedWindow
        title={purchaseSummary(selection).label}
        line={words.fragmentsPage.walletPay.declined}
        again={checkout.askAgain}
        onClose={checkout.close}
      />
    );
  return (
    <PayStep checkout={checkout} order={selection} game={game} questBonusPercent={questBonusPercent} payer={payer} />
  );
};

interface PayStepProps extends Omit<PayWindowProps, "game" | "onDone"> {
  order: ShopOrder;
  game: ShopGameRef;
}

const PayStep = ({ checkout, order, game, questBonusPercent, payer: account }: PayStepProps) => {
  const linked = account.sources.find(({ key }) => key === "payout");
  const controller = useControllerWallet(linked?.address ?? null);
  const payer =
    controller === false
      ? account
      : {
          ...account,
          sources: account.sources.filter(({ key }) => key !== "payout"),
          payer: account.payer === linked?.address ? (controller ? null : undefined) : account.payer,
        };
  const { methods, paying, startPaying, askingPayment, recordPayment, close } = checkout;
  const isPack = typeof order !== "number" && order.kind === "pack";
  if (!paying && isPack)
    return (
      <PackWindow
        order={order}
        questBonusPercent={questBonusPercent}
        pay={() => startPaying({ rail: "first" })}
        onClose={close}
      />
    );
  const step = firstStepOf(checkout, payer);
  const choose = () => startPaying({ rail: "choose" });
  const waiting = (
    <WaitingWindow title={purchaseSummary(order).label} line={words.fragmentsPage.walletPending} onClose={close} />
  );
  return <Suspense fallback={waiting}>{windowOf(step)}</Suspense>;

  function windowOf(shown: Paying) {
    switch (shown.rail) {
      case "first":
        return waiting;
      case "choose":
        return (
          <WalletsWindow controller={controller} methods={methods} payer={payer} pick={startPaying} onClose={close} />
        );
      case "stripe":
        return (
          methods?.stripe && (
            <CardLayer onClose={close}>
              <StripeCheckout
                game={game}
                order={order}
                publishableKey={methods.stripe.publishableKey}
                onPaid={recordPayment}
                onClose={close}
                onCancel={choose}
              />
            </CardLayer>
          )
        );
      case "starknet":
        return (
          <TokensWindow
            key={shown.from.address}
            from={shown.from}
            order={order}
            game={game}
            onAsking={askingPayment}
            onPaid={recordPayment}
            onSwitch={choose}
            onClose={close}
          />
        );
      case "ethereum":
      case "solana":
        return (
          methods?.layerswap && (
            <OtherWalletWindow
              chain={shown.rail}
              game={game}
              methods={methods}
              order={order}
              onPaid={recordPayment}
              onSwitch={choose}
              onClose={close}
            />
          )
        );
    }
  }
};
