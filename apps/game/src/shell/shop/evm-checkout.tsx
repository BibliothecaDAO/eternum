import type { BaseConnectedEthereumWallet } from "@privy-io/react-auth";
import type { ExternalPaymentQuote } from "@realms-world/identity";
import type { AllowedEvmPaymentChainId, ExternalPayTokenKey } from "@realms-world/chain";

import { identityClient } from "@/hooks/context/identity-session";

import { sendEvmPayment } from "./evm-wallet";
import type { ShopGameRef } from "./fragment-payment";
import type { PaymentInFlight } from "./payment-in-flight";
import type { DirectPurchaseTarget } from "./fragments-route";

export interface DirectEvmRail {
  readonly chainId: AllowedEvmPaymentChainId;
}

interface DirectEvmOrder {
  readonly game: ShopGameRef;
  readonly chainId: AllowedEvmPaymentChainId;
  readonly token: ExternalPayTokenKey;
  readonly fragments: number;
  readonly target?: DirectPurchaseTarget | undefined;
}

export const quoteDirectEvm = ({ game, chainId, token, fragments, target }: DirectEvmOrder) =>
  identityClient.quoteExternalPayment(
    target
      ? { chainId: game.chainId, gameId: game.gameId, target, rail: "evm", token, networkChainId: chainId }
      : { chainId: game.chainId, gameId: game.gameId, fragments, rail: "evm", token, networkChainId: chainId },
  );

export const sendDirectEvmPayment = async (
  payer: BaseConnectedEthereumWallet,
  { quote }: ExternalPaymentQuote,
  { chainId, fragments, target }: DirectEvmOrder,
): Promise<PaymentInFlight> => {
  if (quote.chainId !== chainId) {
    throw new Error(`EVM payment quote chainId ${quote.chainId} does not match configured chain ${chainId}`);
  }
  const hash = await sendEvmPayment(await payer.getEthereumProvider(), {
    chainId,
    token: quote.token,
    symbol: quote.symbol,
    decimals: quote.decimals,
    treasury: quote.treasury,
    units: quote.units,
    memo: quote.memo,
  });
  return {
    quoteId: quote.id,
    rail: "evm",
    fragments: target ? 0 : fragments,
    ...(target ? { target } : {}),
    owner: null,
    nonce: null,
    hash,
    expiresAt: quote.expiresAt,
    at: Date.now(),
  };
};
