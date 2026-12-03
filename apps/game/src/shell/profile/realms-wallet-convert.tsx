import { formatTypedNumber } from "@bibliothecadao/types";
import {
  CONVERT_MAX_POOLS,
  CONVERT_MAX_ROUTES,
  CONVERT_MAX_SELLS,
  CONVERT_TARGETS,
  convertCalls,
  ekuboExactIn,
  isConvertPool,
  MAINNET_TOKENS,
  withSlippageDown,
  type ConvertRoute,
  type EkuboCall,
  type MainnetToken,
} from "@realms-world/chain";
import { useQueries } from "@tanstack/react-query";
import { useState } from "react";

import { Icon } from "@/ui/design-system/icon";
import { AppButton, AppNotice, AppRow } from "@/ui/design-system/kit/app-elements";
import { CANCEL, WALLET_WORDS } from "@/ui/design-system/kit/words";

import { PAY_TOKEN_ICONS, SLIPPAGE_BPS } from "../shop/pay-tokens";
import { tokenBalanceTextOf, tokenTextOf } from "../value/ledger";

type ConvertTarget = (typeof CONVERT_TARGETS)[number];

interface ConvertHolding {
  key: MainnetToken;
  address: string;
  balance: bigint;
}

export interface ConvertReview {
  calls: EkuboCall[];
  target: ConvertTarget;
  amountOut: bigint;
}

const WALLET_TOKENS = new Set(Object.values(MAINNET_TOKENS).map(({ address }) => BigInt(address)));

export const isConvertible = ({ key, address, balance }: ConvertHolding) =>
  balance > 0n && BigInt(address) === BigInt(MAINNET_TOKENS[key].address);

export const ConvertForm = ({
  holdings,
  onReview,
  onCancel,
}: {
  holdings: readonly ConvertHolding[];
  onReview: (review: ConvertReview) => void;
  onCancel: () => void;
}) => {
  const [target, setTarget] = useState<ConvertTarget>(CONVERT_TARGETS[0]);
  const targetToken = MAINNET_TOKENS[target];
  const sells = holdings
    .filter((holding) => isConvertible(holding) && holding.key !== target)
    .slice(0, CONVERT_MAX_SELLS);
  const quotes = useQueries({
    queries: sells.map((sell) => ({
      queryKey: ["walletConvertQuote", sell.address, String(sell.balance), targetToken.address],
      queryFn: () => ekuboExactIn({ input: sell.address, amountIn: sell.balance, output: targetToken.address }),
      retry: false,
      staleTime: 30_000,
    })),
  });
  const routed = sells.flatMap((sell, index) => {
    const quote = quotes[index]?.data;
    return quote && routesFit(quote.routes) ? [{ sell, quote }] : [];
  });
  const pending = quotes.some(({ isPending }) => isPending);
  const amountOut = routed.reduce((sum, { quote }) => sum + quote.amountOut, 0n);
  const about = (amount: bigint) =>
    WALLET_WORDS.convertAbout(formatTypedNumber(Number(tokenTextOf(amount, targetToken.decimals))), targetToken.symbol);
  const review = () =>
    onReview({
      target,
      amountOut,
      calls: convertCalls(
        routed.map(({ sell, quote }) => ({
          token: sell.address,
          amount: sell.balance,
          routes: quote.routes,
          minimum: withSlippageDown(quote.amountOut, SLIPPAGE_BPS),
        })),
        targetToken.address,
      ),
    });
  return (
    <div className="flex flex-col gap-3" data-wallet-convert>
      <span className="flex flex-col gap-1.5">
        <span className="text-app-label text-app-muted">{WALLET_WORDS.convertInto}</span>
        <span className="flex flex-wrap gap-2" data-convert-targets>
          {CONVERT_TARGETS.map((key) => (
            <button
              key={key}
              type="button"
              className="app-choice flex items-center gap-2 px-3 py-2"
              aria-pressed={key === target}
              onClick={() => setTarget(key)}
            >
              <Icon name={PAY_TOKEN_ICONS[key]} size={22} />
              <span>{MAINNET_TOKENS[key].symbol}</span>
            </button>
          ))}
        </span>
      </span>
      {sells.length === 0 ? (
        <AppNotice line={WALLET_WORDS.convertNothing(targetToken.symbol)} />
      ) : (
        <section className="flex flex-col gap-1">
          {sells.map((sell, index) => {
            const quote = quotes[index];
            const fits = quote?.data !== undefined && routesFit(quote.data.routes);
            return (
              <div key={sell.key} data-convert-sell={sell.key}>
                <AppRow
                  lead={<Icon name={PAY_TOKEN_ICONS[sell.key]} size={32} />}
                  title={MAINNET_TOKENS[sell.key].symbol}
                  detail={tokenBalanceTextOf(sell.balance, MAINNET_TOKENS[sell.key].decimals)}
                  trail={
                    <span className="text-app-label text-app-muted">
                      {quote?.isPending ? "…" : fits ? about(quote.data!.amountOut) : WALLET_WORDS.convertNoRoute}
                    </span>
                  }
                />
              </div>
            );
          })}
        </section>
      )}
      <div className="grid grid-cols-2 gap-3">
        <AppButton kind="quiet" onClick={onCancel}>
          {CANCEL}
        </AppButton>
        <AppButton kind="primary" icon="swap" disabled={pending || routed.length === 0} onClick={review}>
          {WALLET_WORDS.convertTo(targetToken.symbol)}
        </AppButton>
      </div>
    </div>
  );
};

export const convertLineOf = ({ target, amountOut }: ConvertReview) =>
  WALLET_WORDS.convertLine(
    formatTypedNumber(Number(tokenTextOf(amountOut, MAINNET_TOKENS[target].decimals))),
    MAINNET_TOKENS[target].symbol,
  );

const routesFit = (routes: readonly ConvertRoute[]) =>
  routes.length <= CONVERT_MAX_ROUTES &&
  routes.every(
    ({ pools }) => pools.length <= CONVERT_MAX_POOLS && pools.every((pool) => isConvertPool(pool, WALLET_TOKENS)),
  );
