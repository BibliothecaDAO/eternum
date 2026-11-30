import {
  evmPaymentRail,
  solanaPaymentRail,
  type EvmPaymentRail,
  type ExternalPayToken,
  type SolanaPaymentRail,
} from "@realms-world/chain";

import { evmRpcUrlOf, solanaRpcUrlOf, stripeCredentialsOf, type IdentityEnv } from "./env";
import { json } from "./http";

type PaymentMethodsEnv = Pick<
  IdentityEnv,
  | "ENVIRONMENT"
  | "EVM_RPC_URL"
  | "SOLANA_RPC_URL"
  | "STRIPE_SECRET_KEY"
  | "STRIPE_WEBHOOK_SECRET"
  | "STRIPE_PUBLISHABLE_KEY"
>;

function paymentMethodsOf(env: PaymentMethodsEnv) {
  const stripe = stripeCredentialsOf(env);
  return {
    starknet: true,
    evm: evmRpcUrlOf(env) ? evmMethodOf(evmPaymentRail(env.ENVIRONMENT)) : null,
    solana: solanaRpcUrlOf(env) ? solanaMethodOf(solanaPaymentRail(env.ENVIRONMENT)) : null,
    stripe: stripe ? { publishableKey: stripe.publishableKey } : null,
  };
}

const offeredTokens = (tokens: readonly ExternalPayToken[]) =>
  tokens.map(({ key, symbol, decimals }) => ({ key, symbol, decimals }));

const evmMethodOf = (rail: EvmPaymentRail) => ({
  chainId: rail.chainId,
  tokens: offeredTokens(rail.tokens),
});

const solanaMethodOf = (rail: SolanaPaymentRail) => ({
  cluster: rail.cluster,
  tokens: offeredTokens(rail.tokens),
});

export function handlePaymentMethods(request: Request, env: PaymentMethodsEnv): Response {
  if (request.method !== "GET") return json({ error: "method_not_allowed" }, 405);
  return json(paymentMethodsOf(env));
}
