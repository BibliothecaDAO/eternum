import { useQueries, useQuery } from "@tanstack/react-query";

import { words } from "@/ui/design-system/kit/words";

import { lordsCentsTextOf } from "../value/ledger";
import { useTokenBalances, type WalletToken } from "../value/token-balance";
import { type FragmentQuote, lordsPaymentOf, readQuotePurchase, swapPayment } from "./pay-tokens";

export const useTokenPayments = (
  tokens: readonly WalletToken[],
  quote: FragmentQuote | null,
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

export interface TokenOption {
  token: WalletToken;
  held: bigint | undefined;
  estimate: bigint | null;
  isReading: boolean;
}

export const isAffordable = (option: TokenOption): option is TokenOption & { held: bigint; estimate: bigint } =>
  option.held !== undefined && option.estimate !== null && option.held >= option.estimate;

export const costOf = (token: WalletToken, cost: bigint) =>
  token.key === "lords"
    ? words.fragmentsPage.lordsCost(lordsCentsTextOf(cost, "up"))
    : words.fragmentsPage.tokenCost(unitsOf(cost, token), token.symbol);

export const unitsOf = (amount: bigint, token: WalletToken) => Number(amount) / 10 ** token.decimals;
