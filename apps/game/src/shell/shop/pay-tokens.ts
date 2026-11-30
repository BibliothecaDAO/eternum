import type { FragmentPrice } from "@realms-world/identity";
import {
  ekuboLordsCost,
  ekuboLordsPurchase,
  MAINNET_TOKENS,
  withSlippage,
  type MainnetToken,
} from "@realms-world/chain";
import type { Call } from "starknet";

import type { IconMeaning } from "@/ui/design-system/icon-meaning";
import { defaultWalletFeeOf } from "@/ui/modules/identity/wallet-send";

import { transferLordsCall } from "../value/ledger";

export const PAY_TOKEN_ICONS = {
  lords: "lords",
  eth: "brand-eth",
  strk: "strk",
  survivor: "brand-survivor",
  usdc: "brand-usdc",
} as const satisfies Record<MainnetToken, IconMeaning>;

const SLIPPAGE_BPS = 50n;
const FEE_ROOM_PER_FEE_PRICED = 2n;

export type FragmentQuote = NonNullable<FragmentPrice["quote"]>;

interface QuoteSplit {
  readonly treasuryWei: bigint;
  readonly veLords: string;
  readonly veLordsWei: bigint;
}

export interface PayToken {
  key: MainnetToken;
  address: string;
  symbol: string;
  decimals: number;
}

interface TokenPayment {
  token: PayToken;
  cost: bigint;
  most: bigint;
  calls: Call[];
  lordsBought: bigint;
}

const MAINNET_PAY_TOKENS: readonly PayToken[] = (Object.keys(MAINNET_TOKENS) as MainnetToken[]).map((key) => ({
  key,
  ...MAINNET_TOKENS[key],
}));

export const payTokensForToken = (token: string): PayToken[] =>
  isMainnetLords(token) ? [...MAINNET_PAY_TOKENS] : [{ key: "lords", ...MAINNET_TOKENS.lords, address: token }];

export const payTokensFor = (quote: FragmentQuote): PayToken[] => payTokensForToken(quote.token);

export const quoteSplitOf = (quote: FragmentQuote): QuoteSplit => {
  const totalWei = BigInt(quote.lordsWei);
  const treasuryWei = BigInt(quote.treasuryWei);
  const veLordsWei = BigInt(quote.veLordsWei);
  if (treasuryWei < 0n || veLordsWei < 0n || treasuryWei + veLordsWei !== totalWei) {
    throw new Error(`Invalid quote split: treasury=${treasuryWei} + veLords=${veLordsWei} !== total=${totalWei}`);
  }
  return { treasuryWei, veLords: quote.veLords, veLordsWei };
};

const transferCallsFor = (quote: FragmentQuote): Call[] => {
  const split = quoteSplitOf(quote);
  return [
    ...(split.treasuryWei > 0n ? [transferLordsCall(quote.token, quote.treasury, split.treasuryWei)] : []),
    ...(split.veLordsWei > 0n ? [transferLordsCall(quote.token, split.veLords, split.veLordsWei)] : []),
  ];
};

export const paymentIn = async (token: PayToken, quote: FragmentQuote, passkey: boolean): Promise<TokenPayment> => {
  const lordsWei = BigInt(quote.lordsWei);
  const transfers = transferCallsFor(quote);
  if (token.key === "lords") return { token, cost: lordsWei, most: lordsWei, calls: transfers, lordsBought: 0n };
  const purchase = (lords: bigint) =>
    ekuboLordsPurchase({ sellToken: token.address, lordsWei: lords, slippageBps: SLIPPAGE_BPS });
  const exact = await purchase(lordsWei);
  const priced = passkey ? ((await defaultWalletFeeOf([...exact.calls, ...transfers]))?.max ?? 0n) : 0n;
  const fee = priced * FEE_ROOM_PER_FEE_PRICED;
  const bought = fee === 0n ? exact : await purchase(lordsWei + fee);
  return {
    token,
    cost: bought.sellAmount,
    most: bought.maxSellAmount,
    calls: [...bought.calls, ...transfers],
    lordsBought: lordsWei + fee,
  };
};

export const readPayTokenCosts = async (tokens: readonly PayToken[], quote: FragmentQuote) => {
  const lordsWei = BigInt(quote.lordsWei);
  const swapped = tokens.filter(({ key }) => key !== "lords");
  const costs = await Promise.allSettled(swapped.map(({ address }) => ekuboLordsCost(address, lordsWei)));
  const known = swapped.flatMap((token, index) => {
    const cost = costs[index]!;
    return cost.status === "fulfilled" ? [[token.address, withSlippage(cost.value, SLIPPAGE_BPS)] as const] : [];
  });
  if (swapped.length > 0 && known.length === 0) throw (costs[0] as PromiseRejectedResult).reason;
  return Object.fromEntries(known) as Record<string, bigint>;
};

const isMainnetLords = (address: string) => BigInt(address) === BigInt(MAINNET_TOKENS.lords.address);
