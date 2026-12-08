import { expect, it } from "vitest";
import { evmPaymentRail, solanaPaymentRail } from "@realms-world/chain";

import { handlePaymentMethods } from "./payment-methods";

it("returns only enabled rail capabilities and never leaks secrets or RPC URLs", async () => {
  const disabled = handlePaymentMethods(new Request("https://realms.test/api/shop/payment-methods"), {
    ENVIRONMENT: "production",
    EVM_RPC_URL: undefined,
    SOLANA_RPC_URL: undefined,
    STRIPE_SECRET_KEY: undefined,
    STRIPE_WEBHOOK_SECRET: undefined,
    STRIPE_PUBLISHABLE_KEY: undefined,
    PRIVY_APP_ID: undefined,
    LAYERSWAP_API_KEY: undefined,
    LAYERSWAP_WEBHOOK_SECRET: undefined,
  });
  expect(disabled.status).toBe(200);
  expect(await disabled.json()).toEqual({
    starknet: true,
    evm: null,
    solana: null,
    stripe: null,
    layerswap: null,
  });

  const enabled = handlePaymentMethods(new Request("https://realms.test/api/shop/payment-methods"), {
    ENVIRONMENT: "production",
    EVM_RPC_URL: "https://eth-secret-rpc.example/key",
    SOLANA_RPC_URL: "https://sol-secret-rpc.example/key",
    STRIPE_SECRET_KEY: "sk_live_never_expose",
    STRIPE_WEBHOOK_SECRET: "whsec_never_expose",
    STRIPE_PUBLISHABLE_KEY: "pk_live_public",
    PRIVY_APP_ID: "privy-production-app",
    LAYERSWAP_API_KEY: undefined,
    LAYERSWAP_WEBHOOK_SECRET: undefined,
  });
  const text = await enabled.text();
  expect(text).not.toContain("eth-secret-rpc");
  expect(text).not.toContain("sol-secret-rpc");
  expect(text).not.toContain("sk_live_never_expose");
  expect(text).not.toContain("whsec_never_expose");
  expect(JSON.parse(text)).toEqual({
    starknet: true,
    evm: {
      chainId: evmPaymentRail("production").chainId,
      tokens: [
        { key: "usdc", symbol: "USDC", decimals: 6 },
        { key: "eth", symbol: "ETH", decimals: 18 },
        { key: "lords", symbol: "LORDS", decimals: 18 },
      ],
      privyAppId: "privy-production-app",
    },
    solana: {
      cluster: solanaPaymentRail("production").cluster,
      tokens: [
        { key: "usdc", symbol: "USDC", decimals: 6 },
        { key: "sol", symbol: "SOL", decimals: 9 },
      ],
      privyAppId: "privy-production-app",
    },
    stripe: { publishableKey: "pk_live_public" },
    layerswap: null,
  });

  const staging = handlePaymentMethods(new Request("https://realms.test/api/shop/payment-methods"), {
    ENVIRONMENT: "staging",
    EVM_RPC_URL: "https://sepolia-secret-rpc.example/key",
    SOLANA_RPC_URL: "https://devnet-secret-rpc.example/key",
    STRIPE_SECRET_KEY: undefined,
    STRIPE_WEBHOOK_SECRET: undefined,
    STRIPE_PUBLISHABLE_KEY: undefined,
    PRIVY_APP_ID: "privy-dev-app",
    LAYERSWAP_API_KEY: undefined,
    LAYERSWAP_WEBHOOK_SECRET: undefined,
  });
  expect(staging.status).toBe(200);
  expect(await staging.json()).toEqual({
    starknet: true,
    evm: {
      chainId: evmPaymentRail("staging").chainId,
      tokens: [
        { key: "usdc", symbol: "USDC", decimals: 6 },
        { key: "eth", symbol: "ETH", decimals: 18 },
      ],
      privyAppId: "privy-dev-app",
    },
    solana: {
      cluster: solanaPaymentRail("staging").cluster,
      tokens: [
        { key: "usdc", symbol: "USDC", decimals: 6 },
        { key: "sol", symbol: "SOL", decimals: 9 },
      ],
      privyAppId: "privy-dev-app",
    },
    stripe: null,
    layerswap: null,
  });
});

it("offers no Ethereum or Solana rail without the Privy app that connects their wallets", async () => {
  const response = handlePaymentMethods(new Request("https://realms.test/api/shop/payment-methods"), {
    ENVIRONMENT: "staging",
    EVM_RPC_URL: "https://sepolia-secret-rpc.example/key",
    SOLANA_RPC_URL: "https://devnet-secret-rpc.example/key",
    STRIPE_SECRET_KEY: undefined,
    STRIPE_WEBHOOK_SECRET: undefined,
    STRIPE_PUBLISHABLE_KEY: undefined,
    PRIVY_APP_ID: undefined,
    LAYERSWAP_API_KEY: undefined,
    LAYERSWAP_WEBHOOK_SECRET: undefined,
  });
  expect(await response.json()).toEqual({ starknet: true, evm: null, solana: null, stripe: null, layerswap: null });
});

it("keeps the Layerswap rail off while the address book names no shop receiving account, whatever keys are set", async () => {
  const methods = handlePaymentMethods(new Request("https://realms.test/api/shop/payment-methods"), {
    ENVIRONMENT: "production",
    EVM_RPC_URL: undefined,
    SOLANA_RPC_URL: undefined,
    STRIPE_SECRET_KEY: undefined,
    STRIPE_WEBHOOK_SECRET: undefined,
    STRIPE_PUBLISHABLE_KEY: undefined,
    PRIVY_APP_ID: "privy-production-app",
    LAYERSWAP_API_KEY: "ls-live-never-expose",
    LAYERSWAP_WEBHOOK_SECRET: "whsec_never_expose",
  });
  const text = await methods.text();
  expect(text).not.toContain("ls-live-never-expose");
  expect(JSON.parse(text)).toMatchObject({ layerswap: null });
});
