import { useQuery } from "@tanstack/react-query";
import { IdentityRequestError } from "@realms-world/identity";
import { useRef, useState } from "react";
import type { Call } from "starknet";

import { StarknetProvider } from "@/hooks/context/starknet-provider";
import { identityClient } from "@/hooks/context/identity-session";
import { L2_LORDS } from "@/runtime/l2-rpc";
import { purchaseSummary, type ShopGameRef, shopRefusalOf } from "@/shell/shop/fragment-payment";
import { paidOrderOf, type ShopOrder } from "@/shell/shop/fragments-route";
import { type FragmentQuote, PAY_TOKEN_ICONS, payTokensFor } from "@/shell/shop/pay-tokens";
import type { PaymentInFlight } from "@/shell/shop/payment-in-flight";
import { useDollarsHold } from "@/shell/shop/payments-waiting";
import type { StarknetPayer } from "@/shell/shop/use-shop-checkout";
import { costOf, isAffordable, unitsOf, useTokenPayments } from "@/shell/shop/use-token-payments";
import type { WalletToken } from "@/shell/value/token-balance";
import { button, loadingRows, notice } from "@/three/ui/ui-kit";
import type { UiChildren, UiNode } from "@/three/ui/ui-node";
import { words } from "@/ui/design-system/kit/words";

import { failureText } from "../../windows/failure-text";
import { PasskeyWindow } from "../../windows/passkey-window";
import { serviceFailure, useReportedFailure } from "../../windows/service-failure";
import { smallWindow } from "../../windows/small-window";
import { useSmallWindow } from "../../windows/window-slot";
import { shopBanner } from "../shop-banner";
import { OwnerWindow } from "./owner-window";
import { payingFrom, tokenRow } from "./token-row";

interface TokensWindowProps {
  from: StarknetPayer;
  order: ShopOrder;
  game: ShopGameRef;
  onAsking: (payment: PaymentInFlight) => () => void;
  onPaid: (payment: PaymentInFlight) => void;
  onSwitch: () => void;
  onClose: () => void;
}

export const TokensWindow = ({ from, order, game, onAsking, onPaid, onSwitch, onClose }: TokensWindowProps) => {
  const asked = useRef<string | null>(null);
  const isSent = useRef(false);
  const hold = useDollarsHold(order);
  const [chosen, choose] = useState<WalletToken["key"] | null>(null);
  const price = useQuery({
    queryKey: ["fragmentPrice", game.chainId, game.gameId, order],
    queryFn: () => identityClient.priceFragments(game, order),
    staleTime: Infinity,
    gcTime: 0,
    retry: false,
  });
  const quote = price.data?.quote ?? null;
  const tokens = payTokensFor(quote?.token ?? L2_LORDS);
  const reading = useTokenPayments(tokens, quote, from.address, from.passkey, chosen);
  if (chosen === null && reading.paying) choose(reading.paying.key);
  const { cents, label } = purchaseSummary(order);
  const refusal = priceRefusal(price.error, price.data !== undefined && quote === null);
  useReportedFailure("market", refusal === null ? price.error : null);
  useReportedFailure(reading.failure?.service ?? "market", reading.failure?.error ?? reading.paymentError);

  const paymentOf = (quoted: FragmentQuote, hash: string | null): PaymentInFlight => ({
    quoteId: quoted.id,
    rail: "starknet",
    ...paidOrderOf(order),
    owner: from.address,
    nonce: asked.current,
    hash,
    expiresAt: quoted.expiresAt,
    at: Date.now(),
  });

  const head = payingFrom(from.name, from.address, hold.isTaken ? null : onSwitch);
  if (refusal !== null || price.isError)
    return (
      <PlainWindow
        title={label}
        onClose={onClose}
        body={[
          head,
          refusal === null
            ? notice({
                tint: "bad",
                line: words.fragmentsPage.checkoutFailed.price,
                action: button(words.tryAgain, () => void price.refetch()),
                urgent: true,
              })
            : notice({ tint: "warn", line: refusal, urgent: true }),
        ]}
      />
    );

  const { paying, payment } = reading;
  const body: UiChildren = [
    head,
    ...tokenRows(reading, hold.isTaken, choose),
    reading.failure && serviceFailure(reading.failure.service, reading.retry),
  ];
  const isShort = payment !== null && reading.payingHeld < payment.most;
  if (!quote || !paying || !payment || isShort)
    return (
      <PlainWindow title={words.fragmentsPage.walletPay.pick} onClose={onClose} body={[...body, ...standingNodes()]} />
    );

  const send = {
    title: words.fragmentsPage.walletPay.pick,
    body,
    calls: payment.calls satisfies Call[],
    verb: words.fragmentsPage.payIn(cents, paying.symbol),
    onSent: (hash: string) => {
      isSent.current = true;
      onPaid(paymentOf(quote, hash));
    },
    onLanded: () => undefined,
    onClose,
    hold,
  };
  if (from.passkey)
    return (
      <PasskeyWindow
        key={paying.key}
        {...send}
        onLost={() => {
          if (!isSent.current) onPaid(paymentOf(quote, null));
        }}
        lordsBought={payment.lordsBought}
      />
    );
  return (
    <StarknetProvider>
      <OwnerWindow
        key={paying.key}
        {...send}
        product={label}
        owner={from.address}
        onAsking={(nonce) => {
          asked.current = nonce;
          return onAsking(paymentOf(quote, null));
        }}
      />
    </StarknetProvider>
  );

  function standingNodes(): UiChildren {
    if (reading.failure) return [];
    if (reading.paymentError) return [serviceFailure("market", reading.retry)];
    if (reading.pending || (paying && !payment))
      return [loadingRows(quote ? words.fragmentsPage.pricingTokens : words.fragmentsPage.pricing, 1)];
    return [
      failureText(
        words.fragmentsPage.tooLittle(
          cents,
          (paying ? [paying] : tokens).map(({ symbol }) => symbol),
        ),
      ),
      button(words.fragmentsPage.walletPay.switchWallet, onSwitch, { kind: "send", size: "large" }),
    ];
  }
};

const PlainWindow = ({ title, body, onClose }: { title: string; body: UiChildren; onClose: () => void }) => {
  useSmallWindow(smallWindow({ banner: shopBanner(), title, close: onClose, body: () => body }));
  return null;
};

const tokenRows = (
  { options, paying, payment }: ReturnType<typeof useTokenPayments>,
  isHeld: boolean,
  choose: (key: WalletToken["key"]) => void,
): UiNode[] =>
  options.map((option) => {
    const { token, held, estimate } = option;
    const isChosen = token.key === paying?.key;
    return tokenRow({
      key: token.key,
      icon: PAY_TOKEN_ICONS[token.key],
      title: token.symbol,
      detail: held === undefined ? undefined : words.fragmentsPage.holds(unitsOf(held, token)),
      price: estimate === null ? undefined : costOf(token, isChosen && payment ? payment.cost : estimate),
      chosen: isChosen,
      disabled: isHeld || !isAffordable(option),
      choose: () => choose(token.key),
    });
  });

const priceRefusal = (error: unknown, isUnpriced: boolean): string | null => {
  if (isUnpriced) return words.fragmentsPage.noPrice;
  const refusal = shopRefusalOf(error);
  if (refusal) return words.fragmentsPage.refused[refusal];
  return error instanceof IdentityRequestError && error.code === "daily_cap" ? words.fragmentsPage.dailyCap : null;
};
