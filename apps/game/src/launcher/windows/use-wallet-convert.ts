import { formatTypedNumber } from "@bibliothecadao/types";
import {
  CONVERT_MAX_SELLS,
  CONVERT_TARGETS,
  convertCalls,
  convertRoutesFit,
  type EkuboCall,
  ekuboExactIn,
  MAINNET_TOKENS,
  withSlippageDown,
} from "@realms-world/chain";
import { useQueries } from "@tanstack/react-query";
import { useState } from "react";

import type { Holding } from "@/shell/profile/wallet-holdings";
import { SLIPPAGE_BPS } from "@/shell/shop/pay-tokens";
import { tokenTextOf } from "@/shell/value/ledger";
import { words } from "@/ui/design-system/kit/words";

type ConvertTarget = (typeof CONVERT_TARGETS)[number];

export interface ConvertReview {
  calls: EkuboCall[];
  line: string;
}

export interface ConvertSell {
  holding: Holding;
  worth: string;
}

export const isConvertible = ({ key, address, balance }: Holding) =>
  balance > 0n && BigInt(address) === BigInt(MAINNET_TOKENS[key].address);

const amountIn = (target: ConvertTarget, amount: bigint) =>
  formatTypedNumber(Number(tokenTextOf(amount, MAINNET_TOKENS[target].decimals)));

export const useWalletConvert = (holdings: readonly Holding[]) => {
  const [target, setTarget] = useState<ConvertTarget>(CONVERT_TARGETS[0]);
  const { address: output, symbol } = MAINNET_TOKENS[target];
  const sells = holdings
    .filter((holding) => isConvertible(holding) && holding.key !== target)
    .slice(0, CONVERT_MAX_SELLS);
  const quotes = useQueries({
    queries: sells.map((sell) => ({
      queryKey: ["walletConvertQuote", sell.address, String(sell.balance), output],
      queryFn: () => ekuboExactIn({ input: sell.address, amountIn: sell.balance, output }),
      retry: false,
      staleTime: 30_000,
    })),
  });
  const routed = sells.flatMap((sell, index) => {
    const quote = quotes[index]?.data;
    return quote && convertRoutesFit(quote.routes) ? [{ sell, quote }] : [];
  });
  const worthOf = (sell: Holding, index: number): string => {
    if (quotes[index]?.isPending) return "…";
    const route = routed.find((each) => each.sell === sell);
    return route
      ? words.wallet.convertAbout(amountIn(target, route.quote.amountOut), symbol)
      : words.wallet.convertNoRoute;
  };
  const review = (): ConvertReview => ({
    line: words.wallet.convertLine(
      amountIn(
        target,
        routed.reduce((sum, { quote }) => sum + quote.amountOut, 0n),
      ),
      symbol,
    ),
    calls: convertCalls(
      routed.map(({ sell, quote }) => ({
        token: sell.address,
        amount: sell.balance,
        routes: quote.routes,
        minimum: withSlippageDown(quote.amountOut, SLIPPAGE_BPS),
      })),
      output,
    ),
  });
  return {
    target,
    symbol,
    choose: setTarget,
    sells: sells.map((holding, index): ConvertSell => ({ holding, worth: worthOf(holding, index) })),
    ready: routed.length > 0 && !quotes.some(({ isPending }) => isPending),
    review,
  };
};
