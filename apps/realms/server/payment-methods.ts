import { evmPaymentRail, LAYERSWAP_WALLET_FAMILIES, type ExternalPayToken } from "@realms-world/chain";

import { evmRpcUrlOf, layerswapRailOf, stripeCredentialsOf, type IdentityEnv } from "./env";
import { json } from "./http";

type PaymentMethodsEnv = Pick<
  IdentityEnv,
  | "ENVIRONMENT"
  | "EVM_RPC_URL"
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
    evm: privyAppId ? directEvmMethodOf(env, privyAppId) : null,
    stripe: stripe ? { publishableKey: stripe.publishableKey } : null,
    layerswap: privyAppId && layerswapRailOf(env) ? { families: LAYERSWAP_WALLET_FAMILIES, privyAppId } : null,
  };
}

const offeredTokens = (tokens: readonly ExternalPayToken[]) =>
  tokens.map(({ key, symbol, decimals }) => ({ key, symbol, decimals }));

const directEvmMethodOf = (env: PaymentMethodsEnv, privyAppId: string) => {
  const rail = evmPaymentRail(env.ENVIRONMENT);
  return rail && evmRpcUrlOf(env) ? { chainId: rail.chainId, tokens: offeredTokens(rail.tokens), privyAppId } : null;
};

export async function handlePaymentMethods(request: Request, env: PaymentMethodsEnv): Promise<Response> {
  if (request.method !== "GET") return json({ error: "method_not_allowed" }, 405);
  return json(paymentMethodsOf(env));
}
