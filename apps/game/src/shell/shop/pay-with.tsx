import { Suspense, useState } from "react";
import { lazyComponent } from "@/utils/lazy-component";
import { useQueries, useQuery } from "@tanstack/react-query";

import { AppNotice } from "@/ui/design-system/kit/app-elements";
import { ServiceFailure } from "@/ui/design-system/kit/service-failure";
import { shortAddress } from "@/ui/design-system/kit/address";
import { words } from "@/ui/design-system/kit/words";

import { Loading } from "../loading";
import { PayTokenPicker } from "./external-pay-tokens";
import { lordsCentsTextOf } from "../value/ledger";
import { tokenBalanceQuery } from "../value/token-balance";
import {
  PAY_TOKEN_ICONS,
  payTokensFor,
  paymentIn,
  readPayTokenCost,
  type FragmentQuote,
  type PayToken,
} from "./pay-tokens";

const WalletSign = lazyComponent(() => import("@/shell/value/wallet-actions"), "WalletSign");

type Quote = FragmentQuote;

export const PayWith = ({
  payer,
  passkey,
  quote,
  cents,
  onAsking,
  onSent,
}: {
  payer: string;
  passkey: boolean;
  quote: Quote;
  cents: number;
  onAsking: (nonce: string) => (() => void) | void;
  onSent: (hash: string) => void;
}) => {
  const tokens = payTokensFor(quote);
  const [chosen, setChosen] = useState<PayToken["key"] | null>(null);
  const reading = useTokenPayments(tokens, quote, payer, passkey, chosen);
  if (reading.pending) return <AppNotice line={words.fragmentsPage.pricingTokens} />;
  const paying = reading.paying;
  const options = reading.options.map((option) => ({
    ...option,
    key: option.token.key,
    symbol: option.token.symbol,
  }));
  return (
    <div className="flex flex-col gap-3">
      <span className="text-app-label text-app-muted">{words.fragmentsPage.payFrom(shortAddress(payer))}</span>
      <PayTokenPicker
        tokens={options}
        chosenKey={paying?.key ?? ""}
        isOut={(option) => !isAffordable(option)}
        iconOf={({ key }) => PAY_TOKEN_ICONS[key]}
        priceOf={({ token, estimate }) =>
          estimate === null
            ? undefined
            : costOf(token, token.key === paying?.key && reading.payment ? reading.payment.cost : estimate)
        }
        detailOf={({ token, held }) =>
          held === undefined ? undefined : words.fragmentsPage.holds(unitsOf(held, token))
        }
        onChoose={({ key }) => setChosen(key)}
      />
      {reading.failure && (
        <ServiceFailure service={reading.failure.service} error={reading.failure.error} retry={reading.retry} />
      )}
      {!paying && !reading.failure && (
        <AppNotice
          tone="warn"
          line={words.fragmentsPage.tooLittle(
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
          onAsking={onAsking}
          onSent={onSent}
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
  onAsking,
  onSent,
}: {
  reading: ReturnType<typeof useTokenPayments>;
  token: PayToken;
  cents: number;
  payer: string;
  onAsking: (nonce: string) => (() => void) | void;
  onSent: (hash: string) => void;
}) => {
  if (reading.paymentError)
    return <ServiceFailure service="market" error={reading.paymentError} retry={reading.retry} />;
  if (!reading.payment) return <AppNotice line={words.fragmentsPage.pricingTokens} />;
  if (reading.payingHeld < reading.payment.most)
    return <AppNotice tone="warn" line={words.fragmentsPage.tooLittle(cents, [token.symbol])} />;
  return (
    <Suspense fallback={<Loading />}>
      <WalletSign
        key={token.key}
        owner={payer}
        calls={reading.payment.calls}
        action={words.fragmentsPage.payIn(cents, token.symbol)}
        lordsBought={reading.payment.lordsBought}
        onAsking={onAsking}
        onSent={onSent}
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
    queries: tokens.map((token) => tokenBalanceQuery(token.address, payer)),
  });
  const costs = useQueries({
    queries: tokens.map((token, index) => ({
      queryKey: ["payTokenCost", token.address, quote.id],
      queryFn: () => readPayTokenCost(token, quote),
      enabled: token.key !== "lords" && (balances[index]?.data ?? 0n) > 0n,
      retry: false,
    })),
  });
  const options = tokens.map((token, index) => ({
    token,
    held: balances[index]?.data,
    estimate: token.key === "lords" ? BigInt(quote.lordsWei) : (costs[index]?.data ?? null),
  }));
  const affordable = options.filter(isAffordable);
  const choice = affordable.find(({ token }) => token.key === chosen) ?? affordable[0];
  const payment = useQuery({
    queryKey: ["payTokenPayment", choice?.token.address, quote.id, payer, passkey],
    queryFn: () => paymentIn(choice!.token, quote, passkey),
    enabled: choice !== undefined,
    retry: false,
  });
  const pending = balances.some(({ isPending }) => isPending) || costs.some(({ isLoading }) => isLoading);
  const unread = balances.find(({ error }) => error);
  const unpriced = costs.find(({ error }) => error);
  const failure = unread
    ? { service: "ledger" as const, error: unread.error }
    : unpriced
      ? { service: "market" as const, error: unpriced.error }
      : null;
  const retry = () => {
    for (const query of [...balances, ...costs, payment]) if (query.error) void query.refetch();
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

const isAffordable = (option: TokenOption): option is TokenOption & { held: bigint; estimate: bigint } =>
  option.held !== undefined && option.estimate !== null && option.held >= option.estimate;

const costOf = (token: PayToken, cost: bigint) =>
  token.key === "lords"
    ? words.fragmentsPage.lordsCost(lordsCentsTextOf(cost, "up"))
    : words.fragmentsPage.tokenCost(unitsOf(cost, token), token.symbol);

const unitsOf = (amount: bigint, token: PayToken) => Number(amount) / 10 ** token.decimals;
