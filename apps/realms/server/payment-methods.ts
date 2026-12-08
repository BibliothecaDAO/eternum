import {
  evmPaymentRail,
  LAYERSWAP_WALLET_FAMILIES,
  solanaPaymentRail,
  type EvmPaymentRail,
  type ExternalPayToken,
  type SolanaPaymentRail,
} from "@realms-world/chain";

import { evmRpcUrlOf, layerswapRailOf, solanaRpcUrlOf, stripeCredentialsOf, type IdentityEnv } from "./env";
import { json } from "./http";

type PaymentMethodsEnv = Pick<
  IdentityEnv,
  | "ENVIRONMENT"
  | "EVM_RPC_URL"
  | "SOLANA_RPC_URL"
  | "STRIPE_SECRET_KEY"
  | "STRIPE_WEBHOOK_SECRET"
  | "STRIPE_PUBLISHABLE_KEY"
  | "PRIVY_APP_ID"
  | "LAYERSWAP_API_KEY"
  | "LAYERSWAP_WEBHOOK_SECRET"
>;

function paymentMethodsOf(env: PaymentMethodsEnv) {
  const stripe = stripeCredentialsOf(env);
  const privyAppId = env.PRIVY_APP_ID;
  return {
    starknet: true,
    evm: privyAppId && evmRpcUrlOf(env) ? evmMethodOf(evmPaymentRail(env.ENVIRONMENT), privyAppId) : null,
    solana: privyAppId && solanaRpcUrlOf(env) ? solanaMethodOf(solanaPaymentRail(env.ENVIRONMENT), privyAppId) : null,
    stripe: stripe ? { publishableKey: stripe.publishableKey } : null,
    layerswap: privyAppId && layerswapRailOf(env) ? { families: LAYERSWAP_WALLET_FAMILIES, privyAppId } : null,
  };
}

const offeredTokens = (tokens: readonly ExternalPayToken[]) =>
  tokens.map(({ key, symbol, decimals }) => ({ key, symbol, decimals }));

const evmMethodOf = (rail: EvmPaymentRail, privyAppId: string) => ({
  chainId: rail.chainId,
  tokens: offeredTokens(rail.tokens),
  privyAppId,
});

const solanaMethodOf = (rail: SolanaPaymentRail, privyAppId: string) => ({
  cluster: rail.cluster,
  tokens: offeredTokens(rail.tokens),
  privyAppId,
});

export function handlePaymentMethods(request: Request, env: PaymentMethodsEnv): Response {
  if (request.method !== "GET") return json({ error: "method_not_allowed" }, 405);
  return json(paymentMethodsOf(env));
}
