import { afterEach, expect, mock, spyOn, test } from "bun:test";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { validateInputs } from "./dates";
import { paymentRailSecrets, verifyAdvertisedPaymentMethods } from "./evm-rpcs";
import { Platform, workerSecrets, workers, type Secrets } from "./platform";
import { PrivateStore } from "./private-store";
import * as processTools from "./process";
import { deployWorkers, publishCloudflare } from "./publish";
import { addressBook, environments, type Inputs } from "./settings";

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
  const base = mkdtempSync(join(tmpdir(), "evm-rpcs-test-"));
  temporary.push(base);
  mkdirSync(join(base, "repository"));
  const store = new PrivateStore(join(base, "private"), join(base, "repository"), true);
  store.write("secrets.json", secrets);
  const value = new Platform(environments[environment], inputs, store, true);
  value.accountId = async () => "test-account";
  return value;
}

test("production sends its Ethereum RPC only to identity, and dev, naming no direct rail, sends none", () => {
  expect(addressBook(environments.dev)).not.toHaveProperty("evm");
  expect(paymentRailSecrets(environments.dev, baseInputs)).toEqual({});

  const mainnetInputs: Inputs = { ...baseInputs, evmRpcUrl: "https://eth-mainnet.example/private-key" };
  const resolved = paymentRailSecrets(environments.production, mainnetInputs);
  expect(resolved).toEqual({ EVM_RPC_URL: mainnetInputs.evmRpcUrl });

  const identitySecrets = workerSecrets(
    identityWorker,
    mainnetInputs,
    secrets,
    keys,
    undefined,
    environments.production,
  );
  expect(identitySecrets).toMatchObject(resolved);
  for (const worker of workers.filter((entry) => entry.id !== "identity" && entry.id !== "admin")) {
    const otherSecrets = workerSecrets(worker, mainnetInputs, secrets, keys, undefined, environments.production);
    expect(Object.keys(otherSecrets)).not.toContain("EVM_RPC_URL");
  }
});

test("deploy:cloudflare on dev uploads no payment RPC and verifies /api/shop/payment-methods", async () => {
  const value = makePlatform("dev");
  const uploaded: Record<string, string>[] = [];
  const uploadedNames = new Set<string>();
  const deployed = new Set<string>();
  value.secretNames = async () => [...uploadedNames];
  value.deployedVersion = async (worker) => (deployed.has(worker.id) ? { id: worker.id, revision } : undefined);
  value.wrangler = async (worker, args, body) => {
    if (args[0] === "secret" && args[1] === "bulk") {
      const parsed = JSON.parse(body!) as Record<string, string>;
      uploaded.push(parsed);
      for (const key of Object.keys(parsed)) uploadedNames.add(key);
    }
    if (args[0] === "deploy") deployed.add(worker.id);
    return "";
  };
  const asked: string[] = [];
  globalThis.fetch = mock(async (url: string | URL) => {
    asked.push(String(url));
    return String(url).endsWith("/api/shop/payment-methods")
      ? Response.json({ starknet: true, evm: null, stripe: null, layerswap: null })
      : Response.json({ environment: "staging", version: "identity" });
  }) as unknown as typeof fetch;

  await deployWorkers(value, revision, [identityWorker]);
  expect(uploaded).toEqual([
    { DISCORD_CLIENT_ID: baseInputs.discordClientId, DISCORD_CLIENT_SECRET: baseInputs.discordClientSecret },
  ]);
  expect(asked.some((url) => url.endsWith("/api/shop/payment-methods"))).toBe(true);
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
    baseRpcUrl: "https://base-mainnet.example/private-key",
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
      ? Response.json({ starknet: true, evm: null, stripe: null, layerswap: { families: ["evm", "solana"] } })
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
    BASE_RPC_URL: "https://base-mainnet.example/private-key",
    LAYERSWAP_API_KEY: "fake-layerswap-key",
    LAYERSWAP_WEBHOOK_SECRET: "fake-layerswap-hook",
  });
  expect(value.store.read<Secrets>("secrets.json")).toEqual(secrets);
});

test("an evmRpcUrl or baseRpcUrl that is not HTTPS is refused without leaking it", () => {
  const secretToken = "super-secret-api-key-123";
  for (const input of ["evmRpcUrl", "baseRpcUrl"] as const)
    for (const bad of ["", "  ", `http://rpc.example/${secretToken}`, `not-a-url-${secretToken}`]) {
      let caught: unknown;
      try {
        validateInputs({ ...baseInputs, [input]: bad }, environments.dev);
      } catch (error) {
        caught = error;
      }
      expect(caught).toBeInstanceOf(Error);
      expect(String(caught)).toContain(input);
      expect(String(caught)).not.toContain(secretToken);
    }
});

test("production refuses to deploy before its Ethereum RPC is set", async () => {
  expect(() => paymentRailSecrets(environments.production, baseInputs)).toThrow(
    "contracts/common/addresses/production.json configures the Ethereum LORDS rail, but EVM_RPC_URL is missing; set evmRpcUrl in inputs.json",
  );
  const calls: processTools.Command[] = [];
  spyOn(processTools, "command").mockImplementation(async (spec) => {
    calls.push(spec);
    return "";
  });
  await expect(publishCloudflare(makePlatform("production", baseInputs), revision)).rejects.toThrow(
    "EVM_RPC_URL is missing",
  );
  expect(calls).toEqual([]);
  expect(paymentRailSecrets(environments.dev, {}, { l2Chain: "SN_MAIN" })).toEqual({});
});

test("the post-deploy check needs production's Ethereum LORDS rail advertised on chain 1, and Starknet everywhere", () => {
  const advertising = (evm: unknown) => ({
    starknet: true,
    evm,
    stripe: null,
    layerswap: { families: ["evm", "solana"], privyAppId: "privy-app" },
  });
  expect(() => verifyAdvertisedPaymentMethods(environments.production, advertising({ chainId: 1 }))).not.toThrow();
  expect(() => verifyAdvertisedPaymentMethods(environments.production, advertising(null))).toThrow("EVM_RPC_URL");
  expect(() => verifyAdvertisedPaymentMethods(environments.production, advertising({ chainId: 11155111 }))).toThrow(
    "chainId 1",
  );
  expect(() => verifyAdvertisedPaymentMethods(environments.dev, advertising(null))).not.toThrow();
  expect(() => verifyAdvertisedPaymentMethods(environments.dev, { ...advertising(null), starknet: false })).toThrow(
    "starknet rail is not enabled",
  );
});
