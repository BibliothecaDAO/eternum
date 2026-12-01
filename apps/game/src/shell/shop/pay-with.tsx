import { lazy, Suspense, useState } from "react";
import { useQueries, useQuery } from "@tanstack/react-query";

import { l2Provider } from "@/runtime/l2-rpc";
import { AppButton, AppNotice } from "@/ui/design-system/kit/app-elements";
import { ServiceFailure } from "@/ui/design-system/kit/service-failure";
import { shortAddress } from "@/ui/design-system/kit/address";
import { FRAGMENTS_PAGE_WORDS } from "@/ui/design-system/kit/words";
import { tokenBalanceOf } from "@/ui/modules/identity/wallet-send";

import { Loading } from "../loading";
import { PayTokenPicker } from "./external-pay-tokens";
import { lordsOf } from "../value/ledger";
import {
  PAY_TOKEN_ICONS,
  payTokensFor,
  paymentIn,
  readPayTokenCosts,
  type FragmentQuote,
  type PayToken,
} from "./pay-tokens";

const WalletSign = lazy(() =>
  import("@/shell/value/wallet-actions").then((module) => ({ default: module.WalletSign })),
);

type Quote = FragmentQuote;

export const PayWith = ({
  payer,
  passkey,
  quote,
  cents,
  onSent,
  onSendingChange,
}: {
  payer: string;
  passkey: boolean;
  quote: Quote;
  cents: number;
  onSent: (hash: string) => void;
  onSendingChange?: (sending: boolean) => void;
}) => {
  const tokens = payTokensFor(quote);
  const [chosen, setChosen] = useState<PayToken["key"] | null>(null);
  const [pressed, setPressed] = useState(false);
  const reading = useTokenPayments(tokens, quote, payer, passkey, chosen);
  if (reading.pending) return <AppNotice line={FRAGMENTS_PAGE_WORDS.pricingTokens} />;
  if (reading.affordable.length === 0 && reading.failure)
    return <ServiceFailure service={reading.failure.service} error={reading.failure.error} retry={reading.retry} />;
  if (reading.affordable.length === 0 || !reading.paying)
    return (
      <AppNotice
        tone="warn"
        line={FRAGMENTS_PAGE_WORDS.tooLittle(
          cents,
          tokens.map(({ symbol }) => symbol),
        )}
      />
    );
  const paying = reading.paying;
  const options = reading.affordable.map((option) => ({ ...option, key: option.token.key, symbol: option.token.symbol }));
  return (
    <div className="flex flex-col gap-3">
      <span className="text-app-label text-app-muted">{FRAGMENTS_PAGE_WORDS.payFrom(shortAddress(payer))}</span>
      <PayTokenPicker
        tokens={options}
        chosenKey={paying.key}
        disabled={pressed}
        iconOf={({ key }) => PAY_TOKEN_ICONS[key]}
        priceOf={({ token, estimate }) =>
          costOf(token, token.key === paying.key && reading.payment ? reading.payment.cost : estimate)
        }
        detailOf={({ token, held }) => FRAGMENTS_PAGE_WORDS.holds(unitsOf(held, token))}
        onChoose={({ key }) => {
          setChosen(key);
          setPressed(false);
        }}
      />
      <ChosenPayment
        pressed={pressed}
        onPress={() => setPressed(true)}
        reading={reading}
        token={paying}
        cents={cents}
        payer={payer}
        onSent={onSent}
        onSendingChange={onSendingChange}
      />
    </div>
  );
};

const ChosenPayment = ({
  pressed,
  onPress,
  reading,
  token,
  cents,
  payer,
  onSent,
  onSendingChange,
}: {
  pressed: boolean;
  onPress: () => void;
  reading: ReturnType<typeof useTokenPayments>;
  token: PayToken;
  cents: number;
  payer: string;
  onSent: (hash: string) => void;
  onSendingChange?: (sending: boolean) => void;
}) => {
  if (reading.paymentError)
    return <ServiceFailure service="market" error={reading.paymentError} retry={reading.retry} />;
  if (!reading.payment) return <AppNotice line={FRAGMENTS_PAGE_WORDS.pricingTokens} />;
  if (reading.payingHeld < reading.payment.most)
    return <AppNotice tone="warn" line={FRAGMENTS_PAGE_WORDS.tooLittle(cents, [token.symbol])} />;
  if (!pressed)
    return (
      <AppButton kind="primary" size="lg" icon={PAY_TOKEN_ICONS[token.key]} data-starknet-pay={token.key} onClick={onPress}>
        {FRAGMENTS_PAGE_WORDS.payIn(cents, token.symbol)}
      </AppButton>
    );
  return (
    <Suspense fallback={<Loading />}>
      <WalletSign
        key={token.key}
        owner={payer}
        calls={reading.payment.calls}
        lordsBought={reading.payment.lordsBought}
        onSent={onSent}
        onSendingChange={onSendingChange}
        onLanded={() => undefined}
      />
    </Suspense>
  );
};

const useTokenPayments = (
  tokens: PayToken[],
  quote: Quote,
  payer: string,
  passkey: boolean,
  chosen: PayToken["key"] | null,
) => {
  const balances = useQueries({
    queries: tokens.map((token) => ({
      queryKey: ["payTokenBalance", token.address, payer],
      queryFn: () => tokenBalanceOf(l2Provider(), token.address, payer),
    })),
  });
  const holdsSwappable = tokens.some((token, index) => token.key !== "lords" && (balances[index]?.data ?? 0n) > 0n);
  const costs = useQuery({
    queryKey: ["payTokenCosts", quote.id],
    queryFn: () => readPayTokenCosts(tokens, quote),
    enabled: holdsSwappable,
    retry: false,
  });
  const affordable = tokens.flatMap((token, index) => {
    const held = balances[index]?.data;
    const estimate = estimateOf(token, quote, costs.data);
    return held !== undefined && estimate !== null && held >= estimate ? [{ token, estimate, held }] : [];
  });
  const choice = affordable.find(({ token }) => token.key === chosen) ?? affordable[0];
  const payment = useQuery({
    queryKey: ["payTokenPayment", choice?.token.address, quote.id, payer, passkey],
    queryFn: () => paymentIn(choice!.token, quote, passkey),
    enabled: choice !== undefined,
    retry: false,
  });
  const pending = balances.some(({ isPending }) => isPending) || costs.isLoading;
  const unread = balances.find(({ error }) => error);
  const failure = unread
    ? { service: "ledger" as const, error: unread.error }
    : costs.error
      ? { service: "market" as const, error: costs.error }
      : null;
  const retry = () => {
    for (const query of [...balances, costs, payment]) if (query.error) void query.refetch();
  };
  return {
    pending,
    affordable,
    paying: choice?.token ?? null,
    payingHeld: choice?.held ?? 0n,
    payment: payment.data ?? null,
    paymentError: payment.error,
    failure,
    retry,
  };
};

const estimateOf = (token: PayToken, quote: Quote, costs: Record<string, bigint> | undefined): bigint | null =>
  token.key === "lords" ? BigInt(quote.lordsWei) : (costs?.[token.address] ?? null);

const costOf = (token: PayToken, cost: bigint) =>
  token.key === "lords"
    ? FRAGMENTS_PAGE_WORDS.lordsCost(lordsOf(cost))
    : FRAGMENTS_PAGE_WORDS.tokenCost(unitsOf(cost, token), token.symbol);

const unitsOf = (amount: bigint, token: PayToken) => Number(amount) / 10 ** token.decimals;
