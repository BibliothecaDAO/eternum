import { Suspense, useState } from "react";
import { lazyComponent } from "@/utils/lazy-component";
import { L2_LORDS } from "@/runtime/l2-rpc";
import { useQueries, useQuery } from "@tanstack/react-query";

import { AppNotice } from "@/ui/design-system/kit/app-elements";
import { ServiceFailure } from "@/ui/design-system/kit/service-failure";
import { shortAddress } from "@/ui/design-system/kit/address";
import { words } from "@/ui/design-system/kit/words";

import { Loading } from "../loading";
import { PayTokenPicker } from "./external-pay-tokens";
import { lordsCentsTextOf } from "../value/ledger";
import { useTokenBalances, type WalletToken } from "../value/token-balance";
import {
  lordsPaymentOf,
  PAY_TOKEN_ICONS,
  payTokensFor,
  readQuotePurchase,
  swapPayment,
  type FragmentQuote,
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
  quote: Quote | null;
  cents: number;
  onAsking: (quote: Quote, nonce: string) => (() => void) | void;
  onSent: (quote: Quote, hash: string) => void;
}) => {
  const tokens = payTokensFor(quote?.token ?? L2_LORDS);
  const [chosen, setChosen] = useState<WalletToken["key"] | null>(null);
  const reading = useTokenPayments(tokens, quote, payer, passkey, chosen);
  const paying = reading.paying;
  const options = reading.options.map((option) => ({
    ...option,
    key: option.token.key,
    symbol: option.token.symbol,
  }));
  const standing = reading.pending ? "reading" : paying ? "payable" : reading.failure ? "unread" : "short";
  return (
    <div className="flex flex-col gap-3" data-pay-with={standing}>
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
      {standing === "reading" && (
        <AppNotice line={quote ? words.fragmentsPage.pricingTokens : words.fragmentsPage.pricing} />
      )}
      {standing === "short" && (
        <AppNotice
          tone="warn"
          line={words.fragmentsPage.tooLittle(
            cents,
            tokens.map(({ symbol }) => symbol),
          )}
        />
      )}
      {quote && paying && (
        <ChosenPayment
          reading={reading}
          token={paying}
          cents={cents}
          payer={payer}
          onAsking={(nonce) => onAsking(quote, nonce)}
          onSent={(hash) => onSent(quote, hash)}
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
  token: WalletToken;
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
  tokens: readonly WalletToken[],
  quote: Quote | null,
  payer: string,
  passkey: boolean,
  chosen: WalletToken["key"] | null,
) => {
  const balances = useTokenBalances(tokens, payer);
  const purchases = useQueries({
    queries: tokens.map((token, index) => ({
      queryKey: ["payTokenPurchase", token.address, quote?.id],
      queryFn: () => readQuotePurchase(token, quote!),
      enabled: quote !== null && token.key !== "lords" && (balances[index]?.data ?? 0n) > 0n,
      retry: false,
    })),
  });
  const options = tokens.map((token, index) => ({
    token,
    held: balances[index]?.data,
    estimate: quote && token.key === "lords" ? BigInt(quote.lordsWei) : (purchases[index]?.data?.maxSellAmount ?? null),
    isReading: Boolean(quote === null || balances[index]?.isPending || purchases[index]?.isLoading),
  }));
  const choice = optionPaidWith(options, chosen);
  const purchase = purchases[options.findIndex(({ token }) => token.key === choice?.token.key)]?.data;
  const payment = useQuery({
    queryKey: ["payTokenPayment", choice?.token.address, quote?.id, payer, passkey],
    queryFn: () =>
      purchase ? swapPayment(choice!.token, quote!, purchase, passkey) : lordsPaymentOf(choice!.token, quote!),
    enabled: choice !== null,
    retry: false,
  });
  const unread = balances.find(({ error }) => error);
  const unpriced = purchases.find(({ error }) => error);
  const failure = unread
    ? { service: "ledger" as const, error: unread.error }
    : unpriced
      ? { service: "market" as const, error: unpriced.error }
      : null;
  const retry = () => {
    for (const query of [...balances, ...purchases, payment]) if (query.error) void query.refetch();
  };
  return {
    pending: choice === null && options.some(({ isReading }) => isReading),
    options,
    paying: choice?.token ?? null,
    payingHeld: choice?.held ?? 0n,
    payment: payment.data ?? null,
    paymentError: payment.error,
    failure,
    retry,
  };
};

const optionPaidWith = (options: readonly TokenOption[], chosen: WalletToken["key"] | null) => {
  const picked = options.find(({ token }) => token.key === chosen);
  if (picked && isAffordable(picked)) return picked;
  const first = options.find((option) => option.isReading || isAffordable(option));
  return first && isAffordable(first) ? first : null;
};

interface TokenOption {
  token: WalletToken;
  held: bigint | undefined;
  estimate: bigint | null;
  isReading: boolean;
}

const isAffordable = (option: TokenOption): option is TokenOption & { held: bigint; estimate: bigint } =>
  option.held !== undefined && option.estimate !== null && option.held >= option.estimate;

const costOf = (token: WalletToken, cost: bigint) =>
  token.key === "lords"
    ? words.fragmentsPage.lordsCost(lordsCentsTextOf(cost, "up"))
    : words.fragmentsPage.tokenCost(unitsOf(cost, token), token.symbol);

const unitsOf = (amount: bigint, token: WalletToken) => Number(amount) / 10 ** token.decimals;
