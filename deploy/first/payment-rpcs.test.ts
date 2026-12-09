import { afterEach, expect, mock, spyOn, test } from "bun:test";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { validateInputs } from "./dates";
import { paymentRailSecrets, verifyAdvertisedPaymentMethods } from "./payment-rpcs";
import { Platform, workerSecrets, workers, type Secrets } from "./platform";
import { PrivateStore } from "./private-store";
import * as processTools from "./process";
import { deployWorkers, publishCloudflare } from "./publish";
import { addressBook, environments, type Inputs, type Target } from "./settings";

const revision = "a".repeat(40);
const baseInputs: Inputs = {
  cloudflareToken: "test-cloudflare",
  rpc: "https://starknet-mainnet.g.alchemy.com/v2/throwaway",
  resend: "test-resend",
  cosignerPublicKey: "0x123",
  cosignerUrl: "https://cosigner.test",
  cosignerToken: "test-cosigner-token",
  discordClientId: "test-discord-id",
  discordClientSecret: "test-discord-secret",
  frontierStart: "2027-01-01T00:00:00Z",
  frontierEnd: "2027-01-21T00:00:00Z",
};
const secrets: Secrets = {
  operator: "test-operator",
  auth: "test-auth",
  vapidPublic: "test-public",
  vapidPrivate: "test-private",
  guardian: "0x128",
};
const keys = { deployer: "0x123", relay: "0x124", monitor: "0x125", launcher: "0x126", shardRelay: "0x127" };
const identityWorker = workers.find((worker) => worker.id === "identity")!;
const temporary: string[] = [];
const originalFetch = globalThis.fetch;

afterEach(() => {
  mock.restore();
  globalThis.fetch = originalFetch;
  for (const dir of temporary.splice(0)) rmSync(dir, { recursive: true, force: true });
});

function makePlatform(environment: keyof typeof environments, inputs: Inputs = baseInputs) {
  const base = mkdtempSync(join(tmpdir(), "payment-rpcs-test-"));
  temporary.push(base);
  mkdirSync(join(base, "repository"));
  const store = new PrivateStore(join(base, "private"), join(base, "repository"), true);
  store.write("secrets.json", secrets);
  const value = new Platform(environments[environment], inputs, store, true);
  value.accountId = async () => "test-account";
  return value;
}

test("dev resolves Sepolia and Solana devnet RPCs from the single source beside dev.json and sends them only to identity", () => {
  const devBook = addressBook(environments.dev) as Record<string, unknown>;
  expect(devBook.evm).toMatchObject({ chainId: 11155111 });
  expect(devBook.solana).toMatchObject({ cluster: "devnet" });

  const resolved = paymentRailSecrets(environments.dev, baseInputs);
  expect(resolved).toEqual({
    EVM_RPC_URL: environments.dev.paymentRpcs.evm,
    SOLANA_RPC_URL: environments.dev.paymentRpcs.solana,
  });
  expect(resolved.EVM_RPC_URL).toMatch(/^https:\/\//);
  expect(resolved.SOLANA_RPC_URL).toMatch(/^https:\/\//);

  const identitySecrets = workerSecrets(identityWorker, baseInputs, secrets, keys, undefined, environments.dev);
  expect(identitySecrets).toMatchObject(resolved);

  for (const worker of workers.filter((entry) => entry.id !== "identity" && entry.id !== "admin")) {
    const otherSecrets = workerSecrets(worker, baseInputs, secrets, keys, undefined, environments.dev);
    for (const secretName of Object.keys(resolved)) {
      expect(Object.keys(otherSecrets)).not.toContain(secretName);
    }
  }
});

test("deploy:cloudflare syncs EVM_RPC_URL and SOLANA_RPC_URL to identity via stdin secret bulk and verifies /api/shop/payment-methods", async () => {
  const value = makePlatform("dev");
  const uploaded: Record<string, string>[] = [];
  const uploadedNames = new Set<string>();
  const deployed = new Set<string>();
  const actions: string[] = [];

  value.secretNames = async () => [...uploadedNames];
  value.deployedVersion = async (worker) => (deployed.has(worker.id) ? { id: worker.id, revision } : undefined);
  value.wrangler = async (worker, args, body) => {
    actions.push(`${worker.id}:${args.join(" ")}`);
    if (args[0] === "secret" && args[1] === "bulk") {
      const parsed = JSON.parse(body!) as Record<string, string>;
      uploaded.push(parsed);
      for (const key of Object.keys(parsed)) uploadedNames.add(key);
    }
    if (args[0] === "deploy") deployed.add(worker.id);
    return "";
  };
  globalThis.fetch = mock(async (url: string | URL) => {
    const path = String(url);
    if (path.endsWith("/api/shop/payment-methods")) {
      return Response.json({ starknet: true, evm: { chainId: 11155111 }, solana: { cluster: "devnet" }, stripe: null });
    }
    return Response.json({ environment: "staging", version: "identity" });
  }) as unknown as typeof fetch;

  await deployWorkers(value, revision, [identityWorker]);
  expect(uploaded).toEqual([
    {
      DISCORD_CLIENT_ID: baseInputs.discordClientId,
      DISCORD_CLIENT_SECRET: baseInputs.discordClientSecret,
      EVM_RPC_URL: environments.dev.paymentRpcs.evm,
      SOLANA_RPC_URL: environments.dev.paymentRpcs.solana,
    },
  ]);
  expect(actions).toEqual([
    "identity:secret bulk",
    "identity:d1 migrations apply DB --remote",
    `identity:deploy --tag ${revision}`,
  ]);

  await deployWorkers(value, revision, [identityWorker]);
  expect(uploaded).toHaveLength(1);
});

test("deploy:cloudflare installs a sign-in pair, the APNs key, the paymaster key and the Layerswap key and webhook secret the owner added, without setup", async () => {
  const added = {
    ...baseInputs,
    googleClientId: "fake-google-id",
    googleClientSecret: "fake-google-secret",
    apnsTeamId: "TEAM123456",
    apnsKeyId: "KEY1234567",
    apnsPrivateKey: "fake-apns-key",
    avnuPaymasterApiKey: "fake-avnu-key",
  };
  const value = makePlatform("dev", added);
  writeFileSync(join(value.store.directory, "layerswap-api-key"), "fake-layerswap-key\n", { mode: 0o600 });
  writeFileSync(join(value.store.directory, "layerswap-webhook-secret"), "fake-layerswap-hook\n", { mode: 0o600 });
  const uploaded: Record<string, string> = {};
  value.secretNames = async () => Object.keys(uploaded);
  value.deployedVersion = async (worker) => ({ id: worker.id, revision });
  value.wrangler = async (_worker, args, body) => {
    if (args[0] === "secret" && args[1] === "bulk") Object.assign(uploaded, JSON.parse(body!));
    return "";
  };
  globalThis.fetch = mock(async (url: string | URL) =>
    String(url).endsWith("/api/shop/payment-methods")
      ? Response.json({ starknet: true, evm: { chainId: 11155111 }, solana: { cluster: "devnet" }, stripe: null })
      : Response.json({ environment: "staging", version: "identity" }),
  ) as unknown as typeof fetch;

  await deployWorkers(value, revision, [identityWorker]);

  expect(uploaded).toMatchObject({
    GOOGLE_CLIENT_ID: "fake-google-id",
    GOOGLE_CLIENT_SECRET: "fake-google-secret",
    APNS_TEAM_ID: "TEAM123456",
    APNS_KEY_ID: "KEY1234567",
    APNS_PRIVATE_KEY: "fake-apns-key",
    AVNU_PAYMASTER_API_KEY: "fake-avnu-key",
    LAYERSWAP_API_KEY: "fake-layerswap-key",
    LAYERSWAP_WEBHOOK_SECRET: "fake-layerswap-hook",
  });
  expect(value.store.read<Secrets>("secrets.json")).toEqual(secrets);
});

test("inputs.json overrides take precedence over environment defaults and non-HTTPS or empty values are refused without leaking them", () => {
  const overridden = paymentRailSecrets(environments.dev, {
    evmRpcUrl: "https://eth-sepolia.g.alchemy.com/v2/private-evm-key",
    solanaRpcUrl: "https://devnet.helius-rpc.com/?api-key=private-sol-key",
  });
  expect(overridden).toEqual({
    EVM_RPC_URL: "https://eth-sepolia.g.alchemy.com/v2/private-evm-key",
    SOLANA_RPC_URL: "https://devnet.helius-rpc.com/?api-key=private-sol-key",
  });

  const secretToken = "super-secret-api-key-123";
  for (const bad of ["", "  ", `http://rpc.example/${secretToken}`, `not-a-url-${secretToken}`]) {
    let caught: unknown;
    try {
      validateInputs({ ...baseInputs, evmRpcUrl: bad }, environments.dev);
    } catch (error) {
      caught = error;
    }
    expect(caught).toBeInstanceOf(Error);
    expect(String(caught)).toContain("evmRpcUrl");
    expect(String(caught)).not.toContain(secretToken);

    expect(() => validateInputs({ ...baseInputs, solanaRpcUrl: bad }, environments.dev)).toThrow("solanaRpcUrl");
  }
});

test("deploy check fails loudly when an address book configures evm or solana without its RPC URL", async () => {
  expect(environments.production.paymentRpcs).toEqual({});

  expect(() => paymentRailSecrets(environments.production, baseInputs)).toThrow(
    'contracts/common/addresses/production.json configures payment rail "evm", but EVM_RPC_URL is missing; set evmRpcUrl in inputs.json',
  );
  expect(() =>
    paymentRailSecrets(environments.production, {
      ...baseInputs,
      evmRpcUrl: "https://eth-mainnet.example/key",
    }),
  ).toThrow(
    'contracts/common/addresses/production.json configures payment rail "solana", but SOLANA_RPC_URL is missing; set solanaRpcUrl in inputs.json',
  );

  const calls: processTools.Command[] = [];
  spyOn(processTools, "command").mockImplementation(async (spec) => {
    calls.push(spec);
    return "";
  });
  const prod = makePlatform("production", baseInputs);
  await expect(publishCloudflare(prod, revision)).rejects.toThrow("EVM_RPC_URL is missing");
  expect(calls).toEqual([]);

  const customTarget = { ...environments.dev, paymentRpcs: {} } as unknown as Target;
  expect(() => paymentRailSecrets(customTarget, {}, { evm: { chainId: 11155111 } })).toThrow("EVM_RPC_URL is missing");
  expect(() => paymentRailSecrets(customTarget, {}, { solana: { cluster: "devnet" } })).toThrow(
    "SOLANA_RPC_URL is missing",
  );
  expect(paymentRailSecrets(customTarget, {}, { l2Chain: "SN_MAIN" })).toEqual({});
});

test("production resolves mainnet payment RPC secrets once supplied in inputs.json", () => {
  const mainnetInputs: Inputs = {
    ...baseInputs,
    alertEmail: "oncall@example.test",
    treasury: "0xa",
    evmRpcUrl: "https://eth-mainnet.example/private-key",
    solanaRpcUrl: "https://sol-mainnet.example/private-key",
  };
  expect(() => validateInputs(mainnetInputs, environments.production)).not.toThrow();
  expect(paymentRailSecrets(environments.production, mainnetInputs)).toEqual({
    EVM_RPC_URL: mainnetInputs.evmRpcUrl,
    SOLANA_RPC_URL: mainnetInputs.solanaRpcUrl,
  });
});

test("post-deploy payment methods verification accepts a rail served through Layerswap, and fails loudly when a configured rail is neither advertised nor served, or mismatched", async () => {
  expect(() =>
    verifyAdvertisedPaymentMethods(environments.dev, {
      starknet: true,
      evm: { chainId: 11155111 },
      solana: { cluster: "devnet" },
      stripe: null,
    }),
  ).not.toThrow();

  expect(() =>
    verifyAdvertisedPaymentMethods(environments.dev, {
      starknet: true,
      evm: null,
      solana: { cluster: "devnet" },
      stripe: null,
    }),
  ).toThrow("EVM_RPC_URL");

  expect(() =>
    verifyAdvertisedPaymentMethods(environments.dev, {
      starknet: true,
      evm: { chainId: 11155111 },
      solana: null,
      stripe: null,
    }),
  ).toThrow("SOLANA_RPC_URL");

  expect(() =>
    verifyAdvertisedPaymentMethods(environments.production, {
      starknet: true,
      evm: { chainId: 11155111 },
      solana: { cluster: "mainnet-beta" },
      stripe: null,
    }),
  ).toThrow("chainId 1");

  const throughLayerswap = (families: readonly string[]) => ({
    starknet: true,
    evm: null,
    solana: null,
    stripe: null,
    layerswap: { families, privyAppId: "privy-dev-app" },
  });
  expect(() => verifyAdvertisedPaymentMethods(environments.dev, throughLayerswap(["evm", "solana"]))).not.toThrow();
  expect(() => verifyAdvertisedPaymentMethods(environments.dev, throughLayerswap(["evm"]))).toThrow("SOLANA_RPC_URL");
  expect(() => verifyAdvertisedPaymentMethods(environments.dev, throughLayerswap(["solana"]))).toThrow("EVM_RPC_URL");
  expect(() =>
    verifyAdvertisedPaymentMethods(environments.production, {
      ...throughLayerswap(["evm", "solana"]),
      evm: { chainId: 11155111 },
    }),
  ).toThrow("chainId 1");

  const value = makePlatform("dev");
  const uploadedNames = new Set<string>();
  const deployed = new Set<string>();
  value.secretNames = async () => [...uploadedNames];
  value.deployedVersion = async (worker) => (deployed.has(worker.id) ? { id: worker.id, revision } : undefined);
  value.wrangler = async (worker, args, body) => {
    if (args[0] === "secret" && args[1] === "bulk" && body) {
      for (const key of Object.keys(JSON.parse(body))) uploadedNames.add(key);
    }
    if (args[0] === "deploy") deployed.add(worker.id);
    return "";
  };
  globalThis.fetch = mock(async (url: string | URL) => {
    const path = String(url);
    if (path.endsWith("/api/shop/payment-methods")) {
      return Response.json({ starknet: true, evm: null, solana: null, stripe: null });
    }
    return Response.json({ environment: "staging", version: "identity" });
  }) as unknown as typeof fetch;

  await expect(deployWorkers(value, revision, [identityWorker])).rejects.toThrow("EVM_RPC_URL");
});
