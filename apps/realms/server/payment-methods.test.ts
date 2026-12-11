import { expect, it } from "vitest";

import type { IdentityEnv } from "./env";
import { handlePaymentMethods } from "./payment-methods";

const NO_RAILS = {
  STRIPE_SECRET_KEY: undefined,
  STRIPE_WEBHOOK_SECRET: undefined,
  STRIPE_PUBLISHABLE_KEY: undefined,
  PRIVY_APP_ID: undefined,
  LAYERSWAP_API_KEY: undefined,
  LAYERSWAP_WEBHOOK_SECRET: undefined,
};

type MethodsEnv = Pick<IdentityEnv, "ENVIRONMENT" | "L2_RPC_URL"> & {
  [Key in keyof typeof NO_RAILS]: string | undefined;
};

const PRODUCTION_RAILS: MethodsEnv = {
  ENVIRONMENT: "production",
  L2_RPC_URL: "https://starknet-mainnet.g.alchemy.com/v2/rpc-never-expose",
  STRIPE_SECRET_KEY: "sk_live_never_expose",
  STRIPE_WEBHOOK_SECRET: "whsec_never_expose",
  STRIPE_PUBLISHABLE_KEY: "pk_live_public",
  PRIVY_APP_ID: "privy-production-app",
  LAYERSWAP_API_KEY: "ls-live-never-expose",
  LAYERSWAP_WEBHOOK_SECRET: "whsec_never_expose",
};

const methodsOf = async (env: MethodsEnv) => {
  const response = await handlePaymentMethods(new Request("https://realms.test/api/shop/payment-methods"), env);
  return { status: response.status, text: await response.text() };
};

it("offers production LORDS on Ethereum directly and every other wallet coin through Layerswap, never showing a secret", async () => {
  const methods = await methodsOf(PRODUCTION_RAILS);
  expect(methods.status).toBe(200);
  for (const secret of ["rpc-never-expose", "sk_live_never_expose", "whsec_never_expose", "ls-live-never-expose"])
    expect(methods.text).not.toContain(secret);
  expect(JSON.parse(methods.text)).toEqual({
    starknet: true,
    evm: { chainId: 1, tokens: [{ key: "lords", symbol: "LORDS", decimals: 18 }], privyAppId: "privy-production-app" },
    stripe: { publishableKey: "pk_live_public" },
    layerswap: { families: ["evm", "solana"], privyAppId: "privy-production-app" },
  });
});

it("offers only Starknet when no rail is configured", async () => {
  const methods = await methodsOf({ ...PRODUCTION_RAILS, ENVIRONMENT: "staging", ...NO_RAILS });
  expect(JSON.parse(methods.text)).toEqual({ starknet: true, evm: null, stripe: null, layerswap: null });
});

it("offers no wallet rail without the Privy app that connects the wallets", async () => {
  const methods = await methodsOf({ ...PRODUCTION_RAILS, PRIVY_APP_ID: undefined });
  expect(JSON.parse(methods.text)).toMatchObject({ evm: null, layerswap: null });
});

it("offers dev wallets Layerswap alone, dev naming no direct Ethereum rail", async () => {
  const methods = await methodsOf({
    ...PRODUCTION_RAILS,
    ENVIRONMENT: "staging",
    STRIPE_SECRET_KEY: undefined,
    STRIPE_WEBHOOK_SECRET: undefined,
    STRIPE_PUBLISHABLE_KEY: undefined,
  });
  expect(JSON.parse(methods.text)).toMatchObject({
    evm: null,
    layerswap: { families: ["evm", "solana"], privyAppId: "privy-production-app" },
  });
});

it("refuses anything but a read", async () => {
  const response = await handlePaymentMethods(
    new Request("https://realms.test/api/shop/payment-methods", { method: "POST" }),
    PRODUCTION_RAILS,
  );
  expect(response.status).toBe(405);
});
