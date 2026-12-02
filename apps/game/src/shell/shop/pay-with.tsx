import { lazy, Suspense, useCallback, useState } from "react";
import { useQueries, useQuery } from "@tanstack/react-query";

import { l2Provider } from "@/runtime/l2-rpc";
import { AppNotice } from "@/ui/design-system/kit/app-elements";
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
  const [sending, setSending] = useState(false);
  const reportSending = useCallback(
    (now: boolean) => {
      setSending(now);
      onSendingChange?.(now);
    },
    [onSendingChange],
  );
  const reading = useTokenPayments(tokens, quote, payer, passkey, chosen);
  if (reading.pending) return <AppNotice line={FRAGMENTS_PAGE_WORDS.pricingTokens} />;
  const paying = reading.paying;
  const options = reading.options.map((option) => ({
    ...option,
    key: option.token.key,
    symbol: option.token.symbol,
  }));
  return (
    <div className="flex flex-col gap-3">
      <span className="text-app-label text-app-muted">{FRAGMENTS_PAGE_WORDS.payFrom(shortAddress(payer))}</span>
      <PayTokenPicker
        tokens={options}
        chosenKey={paying?.key ?? ""}
        disabled={sending}
        isOut={(option) => !isAffordable(option)}
        iconOf={({ key }) => PAY_TOKEN_ICONS[key]}
        priceOf={({ token, estimate }) =>
          estimate === null
            ? undefined
            : costOf(token, token.key === paying?.key && reading.payment ? reading.payment.cost : estimate)
        }
        detailOf={({ token, held }) =>
          held === undefined ? undefined : FRAGMENTS_PAGE_WORDS.holds(unitsOf(held, token))
        }
        onChoose={({ key }) => setChosen(key)}
      />
      {reading.failure && (
        <ServiceFailure service={reading.failure.service} error={reading.failure.error} retry={reading.retry} />
      )}
      {!paying && !reading.failure && (
        <AppNotice
          tone="warn"
          line={FRAGMENTS_PAGE_WORDS.tooLittle(
            cents,
            tokens.map(({ symbol }) => symbol),
          )}
        />
      )}
      {paying && (
        <ChosenPayment
          reading={reading}
          token={paying}
          cents={cents}
          payer={payer}
          onSent={onSent}
          onSendingChange={reportSending}
        />
      )}
    </div>
  );
};

const ChosenPayment = ({
  reading,
  token,
  cents,
  payer,
  onSent,
  onSendingChange,
}: {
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
  return (
    <Suspense fallback={<Loading />}>
      <WalletSign
        key={token.key}
        owner={payer}
        calls={reading.payment.calls}
        action={FRAGMENTS_PAGE_WORDS.payIn(cents, token.symbol)}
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
  const options = tokens.map((token, index) => ({
    token,
    held: balances[index]?.data,
    estimate: estimateOf(token, quote, costs.data),
  }));
  const affordable = options.filter(isAffordable);
  const choice = affordable.find(({ token }) => token.key === chosen) ?? affordable[0];
  const payment = useQuery({
    queryKey: ["payTokenPayment", choice?.token.address, quote.id, payer, passkey],
    queryFn: () => paymentIn(choice!.token, quote, passkey),
    enabled: choice !== undefined,
    retry: false,
  });
  const pending = balances.some(({ isPending }) => isPending) || costs.isLoading;
  const unread = balances.find(({ error }) => error);
  const unpriced = costs.data !== undefined && options.some(isHeldButUnpriced);
  const failure = unread
    ? { service: "ledger" as const, error: unread.error }
    : costs.error || unpriced
      ? { service: "market" as const, error: costs.error ?? new Error("pay_token_unpriced") }
      : null;
  const retry = () => {
    for (const query of [...balances, costs, payment]) if (query.error) void query.refetch();
    if (unpriced) void costs.refetch();
  };
  return {
    pending,
    options,
    paying: choice?.token ?? null,
    payingHeld: choice?.held ?? 0n,
    payment: payment.data ?? null,
    paymentError: payment.error,
    failure,
    retry,
  };
};

interface TokenOption {
  token: PayToken;
  held: bigint | undefined;
  estimate: bigint | null;
}

const isHeldButUnpriced = (option: TokenOption) =>
  option.token.key !== "lords" && (option.held ?? 0n) > 0n && option.estimate === null;

const isAffordable = (option: TokenOption): option is TokenOption & { held: bigint; estimate: bigint } =>
  option.held !== undefined && option.estimate !== null && option.held >= option.estimate;

const estimateOf = (token: PayToken, quote: Quote, costs: Record<string, bigint> | undefined): bigint | null =>
  token.key === "lords" ? BigInt(quote.lordsWei) : (costs?.[token.address] ?? null);

const costOf = (token: PayToken, cost: bigint) =>
  token.key === "lords"
    ? FRAGMENTS_PAGE_WORDS.lordsCost(lordsOf(cost))
    : FRAGMENTS_PAGE_WORDS.tokenCost(unitsOf(cost, token), token.symbol);

const unitsOf = (amount: bigint, token: PayToken) => Number(amount) / 10 ** token.decimals;
