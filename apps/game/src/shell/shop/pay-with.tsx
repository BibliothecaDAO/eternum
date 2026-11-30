import { lazy, Suspense, useState } from "react";
import { useQueries, useQuery } from "@tanstack/react-query";

import { l2Provider } from "@/runtime/l2-rpc";
import { AppChoice, AppNotice } from "@/ui/design-system/kit/app-elements";
import { ServiceFailure } from "@/ui/design-system/kit/service-failure";
import { shortAddress } from "@/ui/design-system/kit/address";
import { FRAGMENTS_PAGE_WORDS } from "@/ui/design-system/kit/words";
import { tokenBalanceOf } from "@/ui/modules/identity/wallet-send";

import { Loading } from "../loading";
import { lordsOf } from "../value/ledger";
import {
  estimatedCostIn,
  PAY_TOKEN_ICONS,
  payTokensFor,
  paymentIn,
  readPayTokenPrices,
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
  return (
    <div className="flex flex-col gap-3">
      <span className="text-app-label text-app-muted">{FRAGMENTS_PAGE_WORDS.payFrom(shortAddress(payer))}</span>
      <div className="grid grid-cols-2 gap-2" data-pay-tokens>
        {reading.affordable.map(({ token, estimate, held }) => (
          <AppChoice
            key={token.key}
            icon={PAY_TOKEN_ICONS[token.key]}
            title={token.symbol}
            price={costOf(token, token.key === paying.key && reading.payment ? reading.payment.cost : estimate)}
            detail={FRAGMENTS_PAGE_WORDS.holds(unitsOf(held, token))}
            selected={token.key === paying.key}
            onClick={() => setChosen(token.key)}
          />
        ))}
      </div>
      <ChosenPayment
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
  const prices = useQuery({
    queryKey: ["payTokenPrices", quote.id],
    queryFn: () => readPayTokenPrices(tokens),
    enabled: holdsSwappable,
    retry: false,
  });
  const affordable = tokens.flatMap((token, index) => {
    const held = balances[index]?.data;
    const estimate = estimateOf(token, quote, prices.data);
    return held !== undefined && estimate !== null && held >= estimate ? [{ token, estimate, held }] : [];
  });
  const choice = affordable.find(({ token }) => token.key === chosen) ?? affordable[0];
  const payment = useQuery({
    queryKey: ["payTokenPayment", choice?.token.address, quote.id, payer, passkey],
    queryFn: () => paymentIn(choice!.token, quote, payer, passkey),
    enabled: choice !== undefined,
    retry: false,
  });
  const pending = balances.some(({ isPending }) => isPending) || prices.isLoading;
  const unread = balances.find(({ error }) => error);
  const failure = unread
    ? { service: "ledger" as const, error: unread.error }
    : prices.error
      ? { service: "market" as const, error: prices.error }
      : null;
  const retry = () => {
    for (const query of [...balances, prices, payment]) if (query.error) void query.refetch();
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

const estimateOf = (token: PayToken, quote: Quote, usd: Record<string, number> | undefined): bigint | null => {
  if (token.key === "lords") return BigInt(quote.lordsWei);
  return usd ? estimatedCostIn(token, quote, usd) : null;
};

const costOf = (token: PayToken, cost: bigint) =>
  token.key === "lords"
    ? FRAGMENTS_PAGE_WORDS.lordsCost(lordsOf(cost))
    : FRAGMENTS_PAGE_WORDS.tokenCost(unitsOf(cost, token), token.symbol);

const unitsOf = (amount: bigint, token: PayToken) => Number(amount) / 10 ** token.decimals;
