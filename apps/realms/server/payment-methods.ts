import {
  directRailTokensOf,
  evmPaymentRail,
  LAYERSWAP_WALLET_FAMILIES,
  solanaPaymentRail,
  type EvmPaymentRail,
  type ExternalPayToken,
  type SolanaPaymentRail,
} from "@realms-world/chain";

import { evmRpcUrlOf, solanaRpcUrlOf, stripeCredentialsOf, type IdentityEnv } from "./env";
import { json } from "./http";
import { routeCheckAnswerOf, type RouteCheckWorld } from "./layerswap-routes";

type PaymentMethodsEnv = Pick<
  IdentityEnv,
  | "ENVIRONMENT"
  | "EVM_RPC_URL"
  | "SOLANA_RPC_URL"
  | "STRIPE_SECRET_KEY"
  | "STRIPE_WEBHOOK_SECRET"
  | "STRIPE_PUBLISHABLE_KEY"
  | "PRIVY_APP_ID"
>;

async function paymentMethodsOf(env: PaymentMethodsEnv, routeCheck: RouteCheckWorld) {
  const stripe = stripeCredentialsOf(env);
  const privyAppId = env.PRIVY_APP_ID;
  const layerswapRoutes = Boolean(privyAppId && routeCheck.rail) && (await routeCheckAnswerOf(routeCheck)).success;
  return {
    starknet: true,
    evm:
      privyAppId && evmRpcUrlOf(env) ? evmMethodOf(evmPaymentRail(env.ENVIRONMENT), privyAppId, layerswapRoutes) : null,
    solana:
      privyAppId && solanaRpcUrlOf(env)
        ? solanaMethodOf(solanaPaymentRail(env.ENVIRONMENT), privyAppId, layerswapRoutes)
        : null,
    stripe: stripe ? { publishableKey: stripe.publishableKey } : null,
    layerswap: privyAppId && layerswapRoutes ? { families: LAYERSWAP_WALLET_FAMILIES, privyAppId } : null,
  };
}

const offeredTokens = (tokens: readonly ExternalPayToken[]) =>
  tokens.map(({ key, symbol, decimals }) => ({ key, symbol, decimals }));

const evmMethodOf = (rail: EvmPaymentRail, privyAppId: string, layerswapRoutes: boolean) => {
  const tokens = directRailTokensOf("evm", rail.tokens, layerswapRoutes);
  return tokens.length > 0 ? { chainId: rail.chainId, tokens: offeredTokens(tokens), privyAppId } : null;
};

const solanaMethodOf = (rail: SolanaPaymentRail, privyAppId: string, layerswapRoutes: boolean) => {
  const tokens = directRailTokensOf("solana", rail.tokens, layerswapRoutes);
  return tokens.length > 0 ? { cluster: rail.cluster, tokens: offeredTokens(tokens), privyAppId } : null;
};

export async function handlePaymentMethods(
  request: Request,
  env: PaymentMethodsEnv,
  routeCheck: RouteCheckWorld,
): Promise<Response> {
  if (request.method !== "GET") return json({ error: "method_not_allowed" }, 405);
  return json(await paymentMethodsOf(env, routeCheck));
}
