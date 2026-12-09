import { expect, it } from "vitest";
import { evmPaymentRail, solanaPaymentRail } from "@realms-world/chain";

import type { IdentityEnv } from "./env";
import { routeCheckWorldOf, type RouteCheckWorld } from "./layerswap-routes";
import { handlePaymentMethods } from "./payment-methods";
import { createTestD1 } from "./test-d1";
import { migrationStatements } from "./workerd-harness";

const NO_RAILS = {
  EVM_RPC_URL: undefined,
  SOLANA_RPC_URL: undefined,
  STRIPE_SECRET_KEY: undefined,
  STRIPE_WEBHOOK_SECRET: undefined,
  STRIPE_PUBLISHABLE_KEY: undefined,
  PRIVY_APP_ID: undefined,
  LAYERSWAP_API_KEY: undefined,
  LAYERSWAP_WEBHOOK_SECRET: undefined,
};

type MethodsEnv = Pick<IdentityEnv, "ENVIRONMENT"> & { [Key in keyof typeof NO_RAILS]: string | undefined };

const PRODUCTION_RAILS: MethodsEnv = {
  ENVIRONMENT: "production",
  EVM_RPC_URL: "https://eth-secret-rpc.example/key",
  SOLANA_RPC_URL: "https://sol-secret-rpc.example/key",
  STRIPE_SECRET_KEY: "sk_live_never_expose",
  STRIPE_WEBHOOK_SECRET: "whsec_never_expose",
  STRIPE_PUBLISHABLE_KEY: "pk_live_public",
  PRIVY_APP_ID: "privy-production-app",
  LAYERSWAP_API_KEY: undefined,
  LAYERSWAP_WEBHOOK_SECRET: undefined,
};

const EVM_TOKENS = [
  { key: "usdc", symbol: "USDC", decimals: 6 },
  { key: "eth", symbol: "ETH", decimals: 18 },
  { key: "lords", symbol: "LORDS", decimals: 18 },
];
const SOLANA_TOKENS = [
  { key: "usdc", symbol: "USDC", decimals: 6 },
  { key: "sol", symbol: "SOL", decimals: 9 },
];

const methodsOf = async (
  env: MethodsEnv,
  storedCheck?: { routed: boolean; secondsAgo: number },
  layerswap: Partial<Pick<RouteCheckWorld, "rail">> = {},
) => {
  const db = createTestD1();
  await db.batch(migrationStatements().map((sql) => db.prepare(sql)));
  if (storedCheck) await storeRouteCheck(db, storedCheck);
  const response = await handlePaymentMethods(new Request("https://realms.test/api/shop/payment-methods"), env, {
    ...routeCheckWorldOf({ ...env, DB: db }),
    ...layerswap,
  });
  return { status: response.status, text: await response.text() };
};

const storeRouteCheck = (db: D1Database, { routed, secondsAgo }: { routed: boolean; secondsAgo: number }) =>
  db
    .prepare(`INSERT INTO "layerswap_route_check" ("id", "checked_at", "routes", "failure") VALUES (1, ?1, ?2, NULL)`)
    .bind(
      Math.floor(Date.now() / 1000) - secondsAgo,
      JSON.stringify([{ network: "BASE_MAINNET", token: "USDC", refusal: routed ? null : "ROUTE_NOT_FOUND_ERROR" }]),
    )
    .run();

const withLayerswap = (env: MethodsEnv): MethodsEnv => ({
  ...env,
  LAYERSWAP_API_KEY: "ls-live-never-expose",
  LAYERSWAP_WEBHOOK_SECRET: "whsec_never_expose",
});

it("returns only enabled rail capabilities and never leaks secrets or RPC URLs", async () => {
  const disabled = await methodsOf({ ENVIRONMENT: "production", ...NO_RAILS });
  expect(disabled.status).toBe(200);
  expect(JSON.parse(disabled.text)).toEqual({ starknet: true, evm: null, solana: null, stripe: null, layerswap: null });

  const enabled = await methodsOf(PRODUCTION_RAILS);
  for (const secret of ["eth-secret-rpc", "sol-secret-rpc", "sk_live_never_expose", "whsec_never_expose"])
    expect(enabled.text).not.toContain(secret);
  expect(JSON.parse(enabled.text)).toEqual({
    starknet: true,
    evm: { chainId: evmPaymentRail("production").chainId, tokens: EVM_TOKENS, privyAppId: "privy-production-app" },
    solana: {
      cluster: solanaPaymentRail("production").cluster,
      tokens: SOLANA_TOKENS,
      privyAppId: "privy-production-app",
    },
    stripe: { publishableKey: "pk_live_public" },
    layerswap: null,
  });

  const staging = await methodsOf({
    ...NO_RAILS,
    ENVIRONMENT: "staging",
    EVM_RPC_URL: "https://sepolia-secret-rpc.example/key",
    SOLANA_RPC_URL: "https://devnet-secret-rpc.example/key",
    PRIVY_APP_ID: "privy-dev-app",
  });
  expect(JSON.parse(staging.text)).toEqual({
    starknet: true,
    evm: { chainId: evmPaymentRail("staging").chainId, tokens: EVM_TOKENS.slice(0, 2), privyAppId: "privy-dev-app" },
    solana: { cluster: solanaPaymentRail("staging").cluster, tokens: SOLANA_TOKENS, privyAppId: "privy-dev-app" },
    stripe: null,
    layerswap: null,
  });
});

it("offers no Ethereum or Solana rail without the Privy app that connects their wallets", async () => {
  const methods = await methodsOf({
    ...NO_RAILS,
    ENVIRONMENT: "staging",
    EVM_RPC_URL: "https://sepolia-secret-rpc.example/key",
    SOLANA_RPC_URL: "https://devnet-secret-rpc.example/key",
  });
  expect(JSON.parse(methods.text)).toEqual({ starknet: true, evm: null, solana: null, stripe: null, layerswap: null });
});

it("pays through Layerswap on production once its key is set, the address book naming its shop receiving account, and never shows the key", async () => {
  const keyless = await methodsOf(PRODUCTION_RAILS, { routed: true, secondsAgo: 0 });
  expect(JSON.parse(keyless.text)).toMatchObject({ layerswap: null, evm: { tokens: EVM_TOKENS } });

  const methods = await methodsOf(withLayerswap(PRODUCTION_RAILS), { routed: true, secondsAgo: 0 });
  expect(methods.text).not.toContain("ls-live-never-expose");
  expect(JSON.parse(methods.text)).toMatchObject({
    layerswap: { families: ["evm", "solana"], privyAppId: "privy-production-app" },
    evm: { tokens: EVM_TOKENS.filter((token) => token.key === "lords") },
  });
});

it("pays through Layerswap while the last route check passes, the direct rail keeping only the tokens Layerswap does not route, and through the direct rail alone otherwise", async () => {
  const layerswap = { families: ["evm", "solana"], privyAppId: "privy-production-app" };
  const withRail = { rail: { apiKey: "ls-live-never-expose" } };

  const routed = JSON.parse((await methodsOf(PRODUCTION_RAILS, { routed: true, secondsAgo: 60 }, withRail)).text);
  expect(routed.layerswap).toEqual(layerswap);
  expect(routed.evm).toEqual({
    chainId: evmPaymentRail("production").chainId,
    tokens: EVM_TOKENS.filter((token) => token.key === "lords"),
    privyAppId: "privy-production-app",
  });
  expect(routed.solana).toBeNull();

  for (const check of [undefined, { routed: false, secondsAgo: 60 }, { routed: true, secondsAgo: 1_801 }]) {
    const fallback = JSON.parse((await methodsOf(PRODUCTION_RAILS, check, withRail)).text);
    expect(fallback).toMatchObject({ layerswap: null, evm: { tokens: EVM_TOKENS }, solana: { tokens: SOLANA_TOKENS } });
  }
});
