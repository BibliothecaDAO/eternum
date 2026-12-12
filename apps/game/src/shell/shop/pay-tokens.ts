import type { FragmentPrice } from "@realms-world/identity";
import { ekuboLordsPurchase, isMainnetLords, lordsSplitCalls, type MainnetToken } from "@realms-world/chain";
import type { Call } from "starknet";

import type { IconMeaning } from "@/ui/design-system/icon-meaning";
import { defaultWalletFeeOf } from "@/ui/modules/identity/wallet-send";

import { WALLET_TOKENS, type WalletToken } from "../value/token-balance";

export const PAY_TOKEN_ICONS = {
  lords: "lords",
  eth: "brand-eth",
  strk: "strk",
  survivor: "brand-survivor",
  usdc: "brand-usdc",
} as const satisfies Record<MainnetToken, IconMeaning>;

export const SLIPPAGE_BPS = 50n;
const FEE_ROOM_PER_FEE_PRICED = 2n;

export type FragmentQuote = NonNullable<FragmentPrice["quote"]>;

interface QuoteSplit {
  readonly treasuryWei: bigint;
  readonly veLords: string;
  readonly veLordsWei: bigint;
}

interface TokenPayment {
  token: WalletToken;
  cost: bigint;
  most: bigint;
  calls: Call[];
  lordsBought: bigint;
}

export const payTokensFor = (quote: FragmentQuote): readonly WalletToken[] =>
  WALLET_TOKENS.filter(({ key }) => key === "lords" || isMainnetLords(quote.token)).map((token) =>
    token.key === "lords" ? { ...token, address: quote.token } : token,
  );

export const quoteSplitOf = (quote: FragmentQuote): QuoteSplit => {
  const totalWei = BigInt(quote.lordsWei);
  const treasuryWei = BigInt(quote.treasuryWei);
  const veLordsWei = BigInt(quote.veLordsWei);
  if (treasuryWei < 0n || veLordsWei < 0n || treasuryWei + veLordsWei !== totalWei) {
    throw new Error(`Invalid quote split: treasury=${treasuryWei} + veLords=${veLordsWei} !== total=${totalWei}`);
  }
  return { treasuryWei, veLords: quote.veLords, veLordsWei };
};

const transferCallsFor = (quote: FragmentQuote): Call[] =>
  lordsSplitCalls({ token: quote.token, treasury: quote.treasury, ...quoteSplitOf(quote) });

type LordsPurchase = Awaited<ReturnType<typeof ekuboLordsPurchase>>;

const purchaseOf = (token: WalletToken, lordsWei: bigint) =>
  ekuboLordsPurchase({ sellToken: token.address, lordsWei, slippageBps: SLIPPAGE_BPS });

export const readQuotePurchase = (token: WalletToken, quote: FragmentQuote) =>
  purchaseOf(token, BigInt(quote.lordsWei));

export const lordsPaymentOf = (token: WalletToken, quote: FragmentQuote): TokenPayment => {
  const lordsWei = BigInt(quote.lordsWei);
  return { token, cost: lordsWei, most: lordsWei, calls: transferCallsFor(quote), lordsBought: 0n };
};

const swapPaymentOf = (
  token: WalletToken,
  quote: FragmentQuote,
  bought: LordsPurchase,
  lordsBought: bigint,
): TokenPayment => ({
  token,
  cost: bought.sellAmount,
  most: bought.maxSellAmount,
  calls: [...bought.calls, ...transferCallsFor(quote)],
  lordsBought,
});

export const swapPayment = async (
  token: WalletToken,
  quote: FragmentQuote,
  exact: LordsPurchase,
  passkey: boolean,
): Promise<TokenPayment> => {
  const lordsWei = BigInt(quote.lordsWei);
  const payment = swapPaymentOf(token, quote, exact, lordsWei);
  const fee = passkey ? ((await defaultWalletFeeOf(payment.calls))?.max ?? 0n) * FEE_ROOM_PER_FEE_PRICED : 0n;
  return fee === 0n ? payment : swapPaymentOf(token, quote, await purchaseOf(token, lordsWei + fee), lordsWei + fee);
};
