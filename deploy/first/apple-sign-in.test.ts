import { afterEach, expect, test } from "bun:test";
import { generateKeyPairSync, verify } from "node:crypto";
import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { appleSecretFor, appleSignInKeyOf, needsNewAppleSecret, signAppleSecret } from "./apple-sign-in";
import { PrivateStore } from "./private-store";
import { currentSecrets, workerSecrets, workers, type Secrets } from "./platform";
import type { Inputs } from "./settings";
import type { Keys } from "./chain";

const DAY = 24 * 60 * 60;
const NOW = 1_800_000_000;
const { privateKey, publicKey } = generateKeyPairSync("ec", { namedCurve: "P-256" });
const apple = {
  appleClientId: "party.realms.dev.signin",
  appleTeamId: "TEAM123456",
  appleKeyId: "KEY1234567",
  applePrivateKey: privateKey.export({ type: "pkcs8", format: "pem" }).toString(),
};
const key = appleSignInKeyOf(apple)!;
const input = {
  cloudflareToken: "fake-cloudflare",
  rpc: "https://starknet-mainnet.g.alchemy.com/v2/throwaway",
  evmRpcUrl: "https://eth-mainnet.g.alchemy.com/v2/evm-throwaway",
  resend: "fake-resend",
  discordClientId: "fake-discord-id",
  discordClientSecret: "fake-discord-secret",
  cosignerPublicKey: "0x123",
  cosignerUrl: "https://cosigner.test",
  cosignerToken: "test-cosigner-token",
  frontierStart: "2026-12-01T12:00:00Z",
  frontierEnd: "2027-01-20T12:00:00Z",
} as Inputs;
const secrets: Secrets = {
  auth: "fake-auth",
  operator: "fake-operator",
  vapidPublic: "fake-public",
  vapidPrivate: "fake-private",
};
const keys: Keys = { deployer: "0x123", relay: "0x124", monitor: "0x125", launcher: "0x126", shardRelay: "0x127" };
const identity = workers.find((worker) => worker.id === "identity")!;
const temporary: string[] = [];
afterEach(() => {
  for (const path of temporary.splice(0)) rmSync(path, { recursive: true, force: true });
});

const writableStore = () => {
  const base = mkdtempSync(join(tmpdir(), "apple-sign-in-test-"));
  temporary.push(base);
  mkdirSync(join(base, "repo"));
  const store = new PrivateStore(join(base, "private"), join(base, "repo"), true);
  store.write("secrets.json", secrets);
  return store;
};

test("signs Apple's client secret with the Sign in with Apple key, for less than six months", () => {
  const { secret, expiresAt } = signAppleSecret(key, NOW);
  const [header, claims, signature] = secret.split(".") as [string, string, string];
  const decode = (part: string) => JSON.parse(Buffer.from(part, "base64url").toString());
  expect(decode(header)).toEqual({ alg: "ES256", kid: "KEY1234567" });
  expect(decode(claims)).toEqual({
    iss: "TEAM123456",
    iat: NOW,
    exp: expiresAt,
    aud: "https://appleid.apple.com",
    sub: "party.realms.dev.signin",
  });
  expect(expiresAt - NOW).toBe(179 * DAY);
  const proof = { key: publicKey, dsaEncoding: "ieee-p1363" as const };
  expect(verify("sha256", Buffer.from(`${header}.${claims}`), proof, Buffer.from(signature, "base64url"))).toBe(true);
});

test("keeps a signed secret while more than 90 days remain, and signs the next one after", () => {
  const signed = signAppleSecret(key, NOW);
  expect(needsNewAppleSecret(key, signed, NOW + 88 * DAY)).toBe(false);
  expect(needsNewAppleSecret(key, signed, NOW + 90 * DAY)).toBe(true);
  expect(appleSecretFor(key, signed, NOW + 178 * DAY)).toBe(signed);
  expect(appleSecretFor(key, signed, NOW + 179 * DAY)).toBeNull();
});

test("never reuses a secret signed for another Services ID or key", () => {
  const signed = signAppleSecret(key, NOW);
  const production = appleSignInKeyOf({ ...apple, appleClientId: "party.realms.signin" })!;
  expect(appleSecretFor(production, signed, NOW)).toBeNull();
  expect(needsNewAppleSecret(production, signed, NOW)).toBe(true);
});

test("refuses a partial Apple key, a key that is not a .p8, and a hand-made appleClientSecret", () => {
  expect(appleSignInKeyOf({})).toBeNull();
  expect(() => appleSignInKeyOf({ appleClientId: "party.realms.signin" })).toThrow("or none of them");
  expect(() => appleSignInKeyOf({ ...apple, applePrivateKey: "not a key" })).toThrow(".p8");
  expect(() => appleSignInKeyOf({ ...apple, appleClientSecret: "eyJ" } as typeof apple)).toThrow(
    "replace appleClientSecret",
  );
});

test("setup signs the token once, saves it, and installs it as the identity Worker's Apple pair", () => {
  const store = writableStore();
  const withApple = { ...input, ...apple };
  const first = currentSecrets(store, withApple)!;
  const again = currentSecrets(store, withApple)!;

  expect(first.apple?.secret).toBeString();
  expect(again.apple).toEqual(first.apple);
  expect(store.read<Secrets>("secrets.json")?.apple).toEqual(first.apple);
  expect(workerSecrets(identity, withApple, again, keys, undefined)).toMatchObject({
    APPLE_CLIENT_ID: "party.realms.dev.signin",
    APPLE_CLIENT_SECRET: first.apple!.secret,
  });
});

test("refuses to install Apple sign-in before its token is signed for these inputs", () => {
  expect(() => workerSecrets(identity, { ...input, ...apple }, secrets, keys, undefined)).toThrow(
    "run setup with --apply",
  );
});
