import { afterEach, expect, it, vi } from "vitest";
import { RpcProvider } from "starknet";
import {
  identityL2Configuration,
  identityProvider,
  isPaymentPendingOnL2,
  verifyIdentityChain,
  fetchIdentityRpc,
  readPaymentReceipt,
} from "./l2";
import {
  apnsCredentialsOf,
  decodeIdentityEnv,
  evmRpcUrlOf,
  socialProvidersOf,
  solanaRpcUrlOf,
  stripeCredentialsOf,
  vapidKeysOf,
} from "./env";
import { verifyWalletOnL2 } from "./wallet-signature";

const env = {
  ENVIRONMENT: "staging" as const,
  L2_RPC_URL: "https://starknet-mainnet.g.alchemy.com/v2/test",
  MARKETPLACE_API_URL: "https://market.test/api/marketplace",
};
afterEach(() => vi.restoreAllMocks());
it("requires a known environment and only its HTTPS Alchemy endpoint without exposing credentials", () => {
  expect(() => identityL2Configuration({ ...env, ENVIRONMENT: undefined } as never)).toThrow("ENVIRONMENT");
  for (const url of [
    "https://other.test/v2/private",
    "http://starknet-mainnet.g.alchemy.com/v2/private",
    "https://starknet-sepolia.g.alchemy.com/v2/private",
  ])
    expect(() => identityL2Configuration({ ...env, L2_RPC_URL: url })).toThrow("L2_RPC_URL");
  expect(identityL2Configuration(env).chainId).toBe("SN_MAIN");
  expect(
    identityL2Configuration({
      ...env,
      L2_RPC_URL: "https://starknet-mainnet.g.alchemy.com/starknet/version/rpc/v0_9/test",
    }).chainId,
  ).toBe("SN_MAIN");
});
it("refuses a provider on another chain before any Realm or wallet read", async () => {
  vi.spyOn(RpcProvider.prototype, "getChainId").mockResolvedValue("0x534e5f5345504f4c4941");
  const calls = vi.spyOn(RpcProvider.prototype, "callContract");
  const deployments = vi.spyOn(RpcProvider.prototype, "getClassHashAt");
  const { buildSiwsMessage } = await import("@realms-world/identity");
  const message = buildSiwsMessage({
    address: "0x123",
    chainId: "SN_MAIN",
    domain: "play.test",
    uri: "https://play.test",
    nonce: "nonce",
  });
  await expect(verifyWalletOnL2(env)(message, ["0x1", "0x2"], "0x123")).rejects.toThrow("identity_l2_chain_mismatch");
  expect(deployments).not.toHaveBeenCalled();
  await expect(verifyIdentityChain(identityProvider(env), env)).rejects.toThrow("identity_l2_chain_mismatch");
  expect(calls).not.toHaveBeenCalled();
});
it("accepts mainnet SIWS and refuses another proof chain without a signature or deployment read", async () => {
  vi.spyOn(RpcProvider.prototype, "getChainId").mockResolvedValue("0x534e5f4d41494e");
  const calls = vi.spyOn(RpcProvider.prototype, "callContract").mockResolvedValue(["0x1"]);
  const { buildSiwsMessage } = await import("@realms-world/identity");
  const message = buildSiwsMessage({
    address: "0x123",
    chainId: "SN_MAIN",
    domain: "play.test",
    uri: "https://play.test",
    nonce: "nonce",
  });
  const verify = verifyWalletOnL2(env);
  expect(await verify(message, ["0x1", "0x2"], "0x123")).toBe(true);
  calls.mockClear();
  await expect(
    verify({ ...message, domain: { ...message.domain, chainId: "SN_SEPOLIA" } }, ["0x1", "0x2"], "0x123"),
  ).rejects.toThrow("identity_proof_chain_mismatch");
  expect(calls).not.toHaveBeenCalled();
});

it("fails Worker environment decoding before serving any route when its environment is absent", () => {
  expect(() => decodeIdentityEnv({ L2_RPC_URL: env.L2_RPC_URL })).toThrow("ENVIRONMENT");
  try {
    decodeIdentityEnv({ ...env, L2_RPC_URL: "https://other.test/v2/private" });
    throw new Error("configuration was accepted");
  } catch (error) {
    expect(String(error)).toContain("L2_RPC_URL");
    expect(String(error)).not.toContain("private");
  }
});

it("reads through the marketplace relay, and through our own RPC only when the relay cannot answer for the chain", async () => {
  const relay = `${env.MARKETPLACE_API_URL}/rpc`;
  let relayAnswer: () => Response | Promise<Response>;
  const transport = vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
    const { id } = JSON.parse(String(init?.body)) as { id: number };
    if (String(input) === relay) return relayAnswer();
    return Response.json({ jsonrpc: "2.0", id, result: ["0x5"] });
  });
  const ownerOf = () =>
    identityProvider(env).callContract({ contractAddress: "0x1", entrypoint: "owner_of", calldata: [] }, "latest");
  const asked = () => transport.mock.calls.map(([input]) => String(input));

  relayAnswer = () => Response.json({ jsonrpc: "2.0", id: 1, result: ["0x7"] });
  expect(await ownerOf()).toEqual(["0x7"]);
  expect(asked()).toEqual([relay]);

  for (const failing of [
    () => Response.json({ jsonrpc: "2.0", id: 1, error: { code: -32601, message: "Unsupported wallet RPC method." } }),
    () => Response.json({ error: { code: "RATE_LIMITED" } }, { status: 429 }),
    () => Promise.reject(new TypeError("fetch failed")),
  ]) {
    transport.mockClear();
    relayAnswer = failing;
    expect(await ownerOf()).toEqual(["0x5"]);
    expect(asked()).toEqual([relay, env.L2_RPC_URL]);
  }

  transport.mockClear();
  relayAnswer = () => Response.json({ jsonrpc: "2.0", id: 1, error: { code: 40, message: "Contract error" } });
  await expect(ownerOf()).rejects.toThrow("Contract error");
  expect(asked()).toEqual([relay]);
});

it("refuses RPC redirects using the real Worker-compatible manual mode", async () => {
  const transport = vi
    .spyOn(globalThis, "fetch")
    .mockResolvedValue(new Response(null, { status: 302, headers: { location: "https://other.test" } }));
  await expect(fetchIdentityRpc(env.L2_RPC_URL, { method: "POST", body: "{}" })).rejects.toThrow(
    "identity_l2_redirect_refused",
  );
  expect(transport).toHaveBeenCalledOnce();
  expect(transport).toHaveBeenCalledWith(env.L2_RPC_URL, expect.objectContaining({ redirect: "manual" }));
});

it("never includes private environment values in decode failures", () => {
  const raw = {
    ...env,
    BETTER_AUTH_SECRET: "private-marker",
  };
  try {
    decodeIdentityEnv(raw);
    throw new Error("configuration was accepted");
  } catch (error) {
    expect(String(error)).toContain("identity_environment_invalid");
    expect(String(error)).not.toContain("private-marker");
    expect(String(error)).not.toContain("/v2/test");
  }
});

it("offers each provider whose OAuth client is configured, in the sheet's order, and no other", () => {
  expect(socialProvidersOf({})).toEqual({});
  const offered = socialProvidersOf({
    TWITTER_CLIENT_ID: "x-id",
    TWITTER_CLIENT_SECRET: "x-secret",
    GOOGLE_CLIENT_ID: "google-id",
    GOOGLE_CLIENT_SECRET: "google-secret",
  });
  expect(offered).toEqual({
    google: { clientId: "google-id", clientSecret: "google-secret" },
    twitter: { clientId: "x-id", clientSecret: "x-secret" },
  });
  expect(Object.keys(offered)).toEqual(["google", "twitter"]);
});
it.each([
  { APPLE_CLIENT_ID: "party.realms.signin" },
  { DISCORD_CLIENT_SECRET: "secret" },
  { GOOGLE_CLIENT_ID: "", GOOGLE_CLIENT_SECRET: "secret" },
])("refuses a provider with only one of its two credentials, naming it without its value: %j", (credentials) => {
  expect(() => socialProvidersOf(credentials)).toThrow(/identity_environment_invalid: [A-Z]+_CLIENT_ID and/);
  expect(() => socialProvidersOf(credentials)).not.toThrow(/party\.realms|secret$/);
});
it("requires the generated push pair but no sign-in provider or duplicated constants", () => {
  const settings = {
    ...env,
    BASE_URL: "https://play.test",
    BETTER_AUTH_SECRET: "test-secret",
    OPERATOR_TOKEN: "test-token",
    RESEND_API_KEY: "test-email",
    WEB_PUSH_VAPID_PUBLIC_KEY: "public-test-key",
    WEB_PUSH_VAPID_PRIVATE_KEY: "private-test-key",
    MARKETPLACE_API_URL: "https://market.test/api/marketplace",
  };
  const decoded = decodeIdentityEnv(settings);
  expect(socialProvidersOf(decoded)).toEqual({});
  expect(vapidKeysOf(decoded)).toEqual({
    publicKey: "public-test-key",
    privateKey: "private-test-key",
    subject: "mailto:ops@realms.party",
  });
  for (const name of ["WEB_PUSH_VAPID_PUBLIC_KEY", "WEB_PUSH_VAPID_PRIVATE_KEY", "MARKETPLACE_API_URL"])
    expect(() => decodeIdentityEnv({ ...settings, [name]: undefined })).toThrow("identity_environment_invalid");
  expect(() => decodeIdentityEnv({ ...settings, APPLE_CLIENT_SECRET: "jwt" })).toThrow("APPLE_CLIENT_ID and");
  expect(apnsCredentialsOf(decoded)).toBeNull();
  const apns = { APNS_TEAM_ID: "team", APNS_KEY_ID: "key", APNS_PRIVATE_KEY: "pem" };
  expect(apnsCredentialsOf(decodeIdentityEnv({ ...settings, ...apns }))).toEqual({
    teamId: "team",
    keyId: "key",
    privateKey: "pem",
  });
  for (const name of Object.keys(apns))
    expect(() => decodeIdentityEnv({ ...settings, ...apns, [name]: undefined })).toThrow("APNS_TEAM_ID, APNS_KEY_ID");
  expect(stripeCredentialsOf(decoded)).toBeNull();
  const stripe = {
    STRIPE_SECRET_KEY: "sk_test_123",
    STRIPE_WEBHOOK_SECRET: "whsec_123",
    STRIPE_PUBLISHABLE_KEY: "pk_test_123",
  };
  expect(stripeCredentialsOf(decodeIdentityEnv({ ...settings, ...stripe }))).toEqual({
    secretKey: "sk_test_123",
    webhookSecret: "whsec_123",
    publishableKey: "pk_test_123",
  });
  for (const name of Object.keys(stripe)) {
    expect(() => decodeIdentityEnv({ ...settings, ...stripe, [name]: undefined })).toThrow(
      "STRIPE_SECRET_KEY, STRIPE_WEBHOOK_SECRET and STRIPE_PUBLISHABLE_KEY",
    );
  }
  const liveStripe = {
    STRIPE_SECRET_KEY: "sk_live_123",
    STRIPE_WEBHOOK_SECRET: "whsec_live_123",
    STRIPE_PUBLISHABLE_KEY: "pk_live_123",
  };
  expect(() => decodeIdentityEnv({ ...settings, ...liveStripe })).toThrow("non-production refuses live Stripe keys");
  expect(() => decodeIdentityEnv({ ...settings, ...stripe, STRIPE_PUBLISHABLE_KEY: "pk_live_123" })).toThrow(
    "non-production refuses live Stripe keys",
  );
  expect(stripeCredentialsOf(decodeIdentityEnv({ ...settings, ENVIRONMENT: "production", ...liveStripe }))).toEqual({
    secretKey: "sk_live_123",
    webhookSecret: "whsec_live_123",
    publishableKey: "pk_live_123",
  });
  expect(() => decodeIdentityEnv({ ...settings, ENVIRONMENT: "production", ...stripe })).toThrow(
    "production requires live Stripe keys",
  );
  expect(() =>
    decodeIdentityEnv({ ...settings, ENVIRONMENT: "production", ...liveStripe, STRIPE_PUBLISHABLE_KEY: "pk_test_123" }),
  ).toThrow("production requires live Stripe keys");
  expect(evmRpcUrlOf(decoded)).toBeNull();
  expect(solanaRpcUrlOf(decoded)).toBeNull();
  expect(evmRpcUrlOf(decodeIdentityEnv({ ...settings, EVM_RPC_URL: "https://eth.example" }))).toBe(
    "https://eth.example",
  );
  expect(solanaRpcUrlOf(decodeIdentityEnv({ ...settings, SOLANA_RPC_URL: "https://sol.example" }))).toBe(
    "https://sol.example",
  );
  expect(() => decodeIdentityEnv({ ...settings, EVM_RPC_URL: "http://eth.example" })).toThrow("EVM_RPC_URL");
  expect(() => decodeIdentityEnv({ ...settings, SOLANA_RPC_URL: "http://sol.example" })).toThrow("SOLANA_RPC_URL");
});

it("reads a payment once its block is closed, with the block's time, and an unknown or unclosed one as not yet there", async () => {
  const receipt = { execution_status: "SUCCEEDED", finality_status: "ACCEPTED_ON_L2", events: [] };
  const answers: Record<string, unknown> = {
    "0x1": { result: { ...receipt, block_number: 7 } },
    "0x2": { result: receipt },
    "0x3": { error: { code: 29, message: "Transaction hash not found" } },
  };
  vi.spyOn(globalThis, "fetch").mockImplementation(async (_url, init) => {
    const { method, params } = JSON.parse(String(init?.body)) as { method: string; params: Record<string, unknown> };
    if (method === "starknet_getBlockWithTxHashes") return Response.json({ result: { timestamp: 1_234 } });
    return Response.json(answers[params.transaction_hash as string]);
  });
  expect(await readPaymentReceipt(env, "0x1")).toEqual({ receipt: { ...receipt, block_number: 7 }, timestamp: 1_234 });
  expect(await readPaymentReceipt(env, "0x2")).toBeNull();
  expect(await readPaymentReceipt(env, "0x3")).toBeNull();
});

it("detects received and pre-confirmed L2 transactions via starknet_getTransactionStatus while rejecting unseen or rejected ones", async () => {
  const answers: Record<string, unknown> = {
    "0x1": { result: { finality_status: "RECEIVED" } },
    "0x2": { result: { finality_status: "PRE_CONFIRMED", execution_status: "SUCCEEDED" } },
    "0x3": { result: { finality_status: "REJECTED" } },
    "0x4": { error: { code: 29, message: "Transaction hash not found" } },
  };
  vi.spyOn(globalThis, "fetch").mockImplementation(async (_url, init) => {
    const { method, params } = JSON.parse(String(init?.body)) as { method: string; params: Record<string, unknown> };
    expect(method).toBe("starknet_getTransactionStatus");
    return Response.json(answers[params.transaction_hash as string]);
  });
  expect(await isPaymentPendingOnL2(env, "0x1")).toBe(true);
  expect(await isPaymentPendingOnL2(env, "0x2")).toBe(true);
  expect(await isPaymentPendingOnL2(env, "0x3")).toBe(false);
  expect(await isPaymentPendingOnL2(env, "0x4")).toBe(false);
});
