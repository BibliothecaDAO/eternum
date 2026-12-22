import { convertCalls, encodeChainName, environmentL2, lordsPurchaseCalls, MAINNET_TOKENS } from "@realms-world/chain";
import { readdirSync, readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import {
  buildSiwsMessage,
  GAME_OPENS,
  encodeFirstTouch,
  FIRST_TOUCH_HEADER,
  normalizeStarknetAddress,
  payoutWalletStatement,
  giftLine,
  whatsNewLine,
  type IdentityChainId,
} from "@realms-world/identity";
import {
  botRealmsId,
  deviceChangeHash,
  realmsAccountAddress,
  firstAccountClassOn,
  SEASON_ONE_ACCOUNT_CLASS_HASH,
} from "@realms-world/identity/account";
import { createGuardian } from "@realms-world/guardian";
import {
  byteArray,
  CallData,
  constants,
  ec,
  hash,
  outsideExecution,
  shortString,
  typedData,
  type TypedData,
} from "starknet";
import { afterAll, beforeAll, describe, expect, it, onTestFinished, vi } from "vitest";

import { Effect } from "effect";
import { deliverWalletNotices, type SendWalletNotice } from "./wallet-changes";
import { createIdentityAuth } from "./auth";
import { WalletNotDeployedError, type VerifyWalletSignature } from "./wallet-signature";
import type { IdentityEnv } from "./env";
import { PaymasterRefusedError, type Paymaster, type WalletFee } from "./paymaster";
import { finishRecoveries, readAttemptState } from "./wallet-recovery";
import { RpcError, type ProviderInterface } from "starknet";
import type { WalletEscape } from "@realms-world/identity/wallet";
import {
  coSignerReplacement,
  defaultWalletDeployment,
  passkeyChallenge,
  passkeyOwnerSignature,
  passkeySigner,
  passkeySignerGuid,
} from "@realms-world/identity/wallet";
import { generateKeyPairSync, sign } from "node:crypto";
import { realmsIdOf } from "./realms-id";
import { routeIdentityRequest } from "./routes";
import { sealCodeHashes } from "./public-codes";
import type { ValueOperatorPort } from "./fragment-credit";
import type { User } from "better-auth";
import { recordApprovedAccount } from "./realms-accounts";
import { accountDeletion, DELETED_BY_REALMS_ID } from "./account-deletion";
import { accountKey } from "./player-accounts";
import { settleShareInvites, shareWorldOf } from "./shares";
import { deliverLeaderGifts, settleLeaderFriends } from "./referral-leaders";
import type { NamedGame } from "./shop-game";
import { raceEndedAt } from "./player-accounts";
import { ORIGIN } from "./workerd-harness";
import { createTestD1 } from "../../../packages/value-ledger/test-support/d1";
import {
  FRIEND_FRAGMENTS,
  FRIEND_GLORY,
  LEADER_PAYOUT_CURRENCY,
  LEADER_SEAL_CODES,
  leaderGiftCents,
  orders,
  seasonGameName,
  testnetGameName,
} from "@bibliothecadao/types";

const WALLET_GUARDIAN_KEY = "0x5a11e7";
const GUARDIAN_KEY = "0x2dccce1da22003777062ee0870e9881b460a8b7eca276870f57c601f182136c";
const CHAIN_ID = "0x5245414c4d535f53484152445f41";
const GAMES = "0x6a3e5";

let database: D1Database;
const workAfterResponses: Promise<unknown>[] = [];
const afterResponse = (work: Promise<unknown>) => void workAfterResponses.push(work);
const finishWorkAfterResponses = () => Promise.all(workAfterResponses.splice(0));
/** A cache that keeps nothing, so every directory read in these tests is fresh. */
const noCache = { match: async () => undefined, put: async () => undefined } as unknown as Cache;
const OPERATOR_TOKEN = "operator-test-token";
const SEASON_ONE = `${CHAIN_ID}:1`;
const SEASON_TWO = `${CHAIN_ID}:2`;

/** The Heralds this test's shards answer from, by URL; a missing entry answers 503, and STALLED never answers. */
const heralds = new Map<string, unknown>();
const STALLED = Symbol("stalled");
let launchDirectory: {
  chains: { chainId: string; games: { gameId: number; slotId: number | null }[] }[];
} = { chains: [] };
const seasonFrom = (startsAt: number, season = 1) => [
  {
    phase: "frontier" as const,
    season,
    startsAt: new Date(startsAt).toISOString(),
    endsAt: new Date(startsAt + 86_400_000).toISOString(),
  },
];
const comingSeason = () => seasonFrom(Date.now() + 86_400_000);
let seasonPhases: ReturnType<typeof seasonFrom> | null = comingSeason();
const fetchShard = (async (input: RequestInfo | URL, init?: RequestInit) => {
  const body = heralds.get(new URL(input instanceof Request ? input.url : input).href);
  if (body === STALLED)
    return new Promise<Response>((_, reject) =>
      init?.signal?.addEventListener("abort", () => reject(init.signal!.reason)),
    );
  return body === undefined ? new Response("unavailable", { status: 503 }) : Response.json(body);
}) as typeof fetch;
/**
 * The game's page as its host serves it at a shared link's address: its unfurl's tags as index.html writes them once
 * built. Any other address is the host's 404.
 */
const GAME_PAGE = `<!doctype html><html><head><title>Realms</title>
<meta name="description" content="Fully onchain strategy" />
<meta property="og:title" content="Realms" />
<meta property="og:description" content="Fully onchain strategy" />
<meta property="og:image" content="${ORIGIN}/images/covers/link-preview.png" />
<meta property="og:url" content="${ORIGIN}" />
<meta name="twitter:card" content="summary_large_image" />
<meta name="twitter:image" content="${ORIGIN}/images/covers/link-preview.png" />
</head><body><div id="root"></div></body></html>`;
const fetchPage = async (request: Request) =>
  new URL(request.url).pathname.startsWith("/s/")
    ? new Response(GAME_PAGE, { headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-cache" } })
    : new Response("not found", { status: 404 });
/** R2 as the identity Worker uses it for shared cards, held in memory. */
const memoryBucket = () => {
  const objects = new Map<string, { bytes: Uint8Array; contentType: string | undefined }>();
  return {
    objects,
    put: async (key: string, value: ArrayBuffer, options?: { httpMetadata?: { contentType?: string } }) => {
      objects.set(key, { bytes: new Uint8Array(value), contentType: options?.httpMetadata?.contentType });
      return {};
    },
    get: async (key: string) => {
      const object = objects.get(key);
      return object ? { body: new Blob([object.bytes]).stream() } : null;
    },
    head: async (key: string) => (objects.has(key) ? {} : null),
  };
};
const shareCards = memoryBucket();
const relay = vi.fn(async (_operation: keyof ValueOperatorPort, _input: unknown) => Response.json({}));
const relayAnswer = async (response: Response) => {
  const body = (await response.json()) as { error?: string };
  return response.ok ? { entry: body } : { error: { status: response.status, code: body.error ?? "" } };
};
const valueOperator: ValueOperatorPort = {
  creditFragments: async (credit) => relayAnswer(await relay("creditFragments", credit)),
  creditPack: async (credit) => relayAnswer(await relay("creditPack", credit)),
  grantDirectSeal: async (grant) => relayAnswer(await relay("grantDirectSeal", grant)),
  carryGlory: async (carry) => relayAnswer(await relay("carryGlory", carry)),
  grantSkin: async (grant) => relayAnswer(await relay("grantSkin", grant)),
  grantStarknetWallet: async (grant) => relayAnswer(await relay("grantStarknetWallet", grant)),
  removeDevice: async (removal) => relayAnswer(await relay("removeDevice", removal)),
  joinDevice: async (join) => relayAnswer(await relay("joinDevice", join)),
  takesDevices: async () => true,
};
let env: IdentityEnv;
const notifierCalls: [string, string][] = [];
const notifiers = {
  idFromName: (url: string) => url,
  get: (url: string) => ({
    watch: async () => void notifierCalls.push(["watch", url]),
    stop: async () => void notifierCalls.push(["stop", url]),
  }),
};
const listShard = (url: string, chainId: string) =>
  env.DB.prepare(
    "INSERT INTO shards (slot, url, chainId) VALUES (1, ?, ?) ON CONFLICT (slot) DO UPDATE SET url = excluded.url, chainId = excluded.chainId",
  )
    .bind(url, chainId)
    .run();
let auth: ReturnType<typeof createIdentityAuth>;

/** The default wallets' paymaster, as AVNU answers: it builds what it is asked and submits what it is given; our key lets it sponsor. */
const paymaster = {
  canSponsor: true,
  build: vi.fn<Paymaster["build"]>(),
  execute: vi.fn<Paymaster["execute"]>(),
};
/** What the paymaster's build answers: the execution, and the fee the wallet pays itself (none when sponsored). */
const built = (typedData: unknown, fee: WalletFee | null = null) => ({ typedData, fee }) as never;
/** Whether the chain holds a contract at an address; default wallets start undeployed. */
const isDeployed = vi.fn(async (_address: string) => false);
const isCoSigner = vi.fn(async (_address: string, _publicKey: string) => false);
/** A wallet's owner escape as the chain answers; none unless a test starts one. */
const readEscape = vi.fn(
  async (_address: string): Promise<WalletEscape> => ({ status: "none", readyAt: null, newOwner: null }),
);

/** The email provider's inbox: the last sign-in code sent to each address. */
const sentCodes = new Map<string, string>();
const notices = vi.fn<SendWalletNotice>(async () => {});
/** Sign-in codes requested per address, as the rate limiter counts them. */
const codesRequested = new Map<string, number>();
const countCodeTry = (key: string) => {
  codesRequested.set(key, (codesRequested.get(key) ?? 0) + 1);
  return codesRequested.get(key)!;
};

/** Environment-chain wallets by address: each signs the SIWS message's SNIP-12 hash with its own Stark key. */
const walletKeys = new Map<string, string>();
const createWallet = (): string => {
  const privateKey = `0x${Buffer.from(crypto.getRandomValues(new Uint8Array(31))).toString("hex")}`;
  const address = ec.starkCurve.getStarkKey(privateKey);
  // An address is below 2^251; a key's x-coordinate occasionally is not.
  if (BigInt(address) >= 2n ** 251n) return createWallet();
  walletKeys.set(BigInt(address).toString(16), privateKey);
  return address;
};
// The wallet contract's own check runs on its configured chain; this one checks the same signature over the same message hash.
const verifyAsWallet = vi.fn<VerifyWalletSignature>(async (message, signature, address) => {
  const privateKey = walletKeys.get(BigInt(address).toString(16));
  if (!privateKey || signature.length !== 2) return false;
  const hash = typedData.getMessageHash(message as unknown as TypedData, address);
  return ec.starkCurve.verify(
    new ec.starkCurve.Signature(BigInt(signature[0]!), BigInt(signature[1]!)),
    hash,
    ec.starkCurve.getPublicKey(privateKey),
  );
});

const MIGRATIONS = new URL("../migrations/", import.meta.url);
/** A migration file's statements, as the identity database runs them. */
const migrationStatementsOf = (file: string) =>
  readFileSync(new URL(file, MIGRATIONS), "utf8")
    .replace(/^--.*$/gm, "")
    .split(";")
    .map((statement) => statement.trim())
    .filter(Boolean);
/** The last migration the name-suggestion stories below are about; later ones wait for a later deploy there. */
const THROUGH_0031 = "0031_clear_unnamed_name_suggestions.sql";
const D1_MIGRATIONS_TABLE =
  "CREATE TABLE IF NOT EXISTS d1_migrations (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT UNIQUE, applied_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP)";
/** Records migration files as applied without running them, as a database already past them has them. */
const markMigrationsApplied = async (db: D1Database, applied: (file: string) => boolean) => {
  await db.prepare(D1_MIGRATIONS_TABLE).run();
  const files = readdirSync(MIGRATIONS).filter((file) => file.endsWith(".sql") && applied(file));
  await db.batch(files.map((file) => db.prepare("INSERT OR IGNORE INTO d1_migrations (name) VALUES (?1)").bind(file)));
};
/**
 * What `wrangler d1 migrations apply` does: runs the migration files d1_migrations does not name, in name order, and
 * records each; files after `through` wait for a later deploy. Returns the files it ran.
 */
const applyPendingMigrations = async (db: D1Database, through?: string) => {
  await db.prepare(D1_MIGRATIONS_TABLE).run();
  const { results } = await db.prepare("SELECT name FROM d1_migrations").all<{ name: string }>();
  const applied = new Set(results.map(({ name }) => name));
  const pending = readdirSync(MIGRATIONS)
    .filter((file) => file.endsWith(".sql") && !applied.has(file) && (through === undefined || file <= through))
    .sort();
  for (const file of pending) {
    await db.batch([
      ...migrationStatementsOf(file).map((sql) => db.prepare(sql)),
      db.prepare("INSERT INTO d1_migrations (name) VALUES (?1)").bind(file),
    ]);
  }
  return pending;
};
/** 0030 as staging ran it, before it was corrected in place: it spared every account with a Discord login. */
const ORIGINAL_0030 = `update "user" set "suggestedName" = null where "name" = "id" and "suggestedName" is not null and not exists (select 1 from "account" a where a."userId" = "user"."id" and a."providerId" = 'discord')`;
/** Whether an account is still unnamed (its name is its id), and the name the app would offer it. */
const suggestionOf = async (db: D1Database, email: string) =>
  (await db
    .prepare(`SELECT "name" = "id" AS unnamed, "suggestedName" AS suggested FROM "user" WHERE "email" = ?1`)
    .bind(email)
    .first<{ unnamed: number; suggested: string | null }>())!;

beforeAll(async () => {
  database = createTestD1();
  const statements = readdirSync(MIGRATIONS)
    .filter((file) => file.endsWith(".sql"))
    .sort()
    .flatMap(migrationStatementsOf);
  await database.batch(statements.map((statement) => database.prepare(statement)));
  env = {
    ENVIRONMENT: "staging",
    BASE_URL: ORIGIN,
    BETTER_AUTH_SECRET: "identity-test-secret-identity-test-secret",
    MARKETPLACE_API_URL: "https://market.test/api/marketplace",
    L2_RPC_URL: "https://starknet-mainnet.g.alchemy.com/v2/test",
    EVM_RPC_URL: "https://eth-mainnet.g.alchemy.com/v2/test",
    OPERATOR_TOKEN: OPERATOR_TOKEN,
    GOOGLE_CLIENT_ID: "google-client",
    GOOGLE_CLIENT_SECRET: "google-secret",
    APPLE_CLIENT_ID: "party.realms.signin.test",
    APPLE_CLIENT_SECRET: "apple-jwt",
    DISCORD_CLIENT_ID: "discord-client",
    DISCORD_CLIENT_SECRET: "discord-secret",
    TWITTER_CLIENT_ID: "x-client",
    TWITTER_CLIENT_SECRET: "x-secret",
    RESEND_API_KEY: "unused",
    WEB_PUSH_VAPID_PUBLIC_KEY: "unused",
    WEB_PUSH_VAPID_PRIVATE_KEY: "unused",
    SHARD_NOTIFIER: notifiers as unknown as IdentityEnv["SHARD_NOTIFIER"],
    CHAT_ROOM: {} as IdentityEnv["CHAT_ROOM"],
    CHAT_INBOX: {} as IdentityEnv["CHAT_INBOX"],
    DB: database,
    GUARDIAN: createGuardian({ wallet: WALLET_GUARDIAN_KEY, device: GUARDIAN_KEY }),
    LAUNCH: {
      fetch: vi.fn(async (input: RequestInfo | URL) =>
        new URL(input instanceof Request ? input.url : input).pathname === "/api/factory/calendar"
          ? Response.json({ phases: seasonPhases })
          : Response.json({ chains: [] }),
      ),
    },
    VALUE_RELAY: valueOperator,
    DIRECTORY_RATE_LIMIT: { limit: async () => ({ success: true }) },
    PUBLIC_RATE_LIMIT: { limit: async () => ({ success: true }) },
    CODE_RATE_LIMIT: { limit: async ({ key }) => ({ success: countCodeTry(key) <= 3 }) },
    VERSION: { id: "test", tag: "", timestamp: "" },
    SHARE_CARDS: shareCards as unknown as IdentityEnv["SHARE_CARDS"],
  };
  auth = createIdentityAuth(env, {
    verifyWalletSignature: verifyAsWallet,
    sendWalletNotice: notices,
    sendSignInCode: async (email, code) => void sentCodes.set(email, code),
    paymaster,
    isDeployed: (address) => isDeployed(address),
    readEscape: (address) => readEscape(address),
    isCoSigner: (address, publicKey) => isCoSigner(address, publicKey),
  });
});

/** A shard manifest under our guardian and account class, the only kind our directory lists. */
const shardManifest = (chainId: string) => ({
  chainId,
  accountClassHash: SEASON_ONE_ACCOUNT_CLASS_HASH,
  guardianPublicKey: ec.starkCurve.getStarkKey(GUARDIAN_KEY),
  contracts: { games: GAMES },
});

/**
 * A browser: one cookie jar, first-party requests to the app's /api. `parentDomainCookies` are cookies another
 * realms.party service set for the whole domain; the browser sends them first.
 */
const createBrowser = (parentDomainCookies: string[] = []) => {
  const cookies = new Map<string, string>();
  /** `file`: a body sent as itself, under its own type (an image), in place of JSON. */
  const request = async (
    path: string,
    init: {
      method?: string;
      body?: unknown;
      token?: string;
      file?: { bytes: Uint8Array; type: string };
      headers?: Record<string, string>;
    } = {},
  ) => {
    const response = await routeIdentityRequest(
      new Request(`${ORIGIN}${path}`, {
        method: init.method ?? (init.body === undefined && init.file === undefined ? "GET" : "POST"),
        headers: {
          origin: ORIGIN,
          "content-type": init.file?.type ?? "application/json",
          cookie: [...parentDomainCookies, ...[...cookies].map(([name, value]) => `${name}=${value}`)].join("; "),
          ...(init.token ? { authorization: `Bearer ${init.token}` } : {}),
          ...init.headers,
        },
        ...(init.file ? { body: init.file.bytes } : init.body === undefined ? {} : { body: JSON.stringify(init.body) }),
      }),
      env,
      auth,
      {
        cache: noCache,
        fetchPage,
        fetchShard,
        readLaunchDirectory: async () => launchDirectory,
        afterResponse,
      },
    );
    await finishWorkAfterResponses();
    for (const header of response.headers.getSetCookie()) {
      const [pair = ""] = header.split(";");
      const separator = pair.indexOf("=");
      cookies.set(pair.slice(0, separator), pair.slice(separator + 1));
    }
    return response;
  };
  const session = async () =>
    (await (await request("/api/auth/get-session")).json()) as {
      user: {
        walletLinkedAt: number | null;
        email: string;
        id: string;
        name: string;
        realmsId: string;
        address?: string | null;
        suggestedName?: string | null;
      };
    } | null;
  return { request, session };
};

const readSessionTouched = async (browser: ReturnType<typeof createBrowser>, touch: string) =>
  expect((await browser.request("/api/auth/get-session", { headers: { [FIRST_TOUCH_HEADER]: touch } })).status).toBe(
    200,
  );

const firstTouchRow = (realmsId: string) =>
  env.DB.prepare(`SELECT * FROM "account_first_touch" WHERE "realmsId" = ?`)
    .bind(realmsId)
    .first<Record<string, string | null> & { at: string }>();

/** Proves a wallet to the identity service, to link it or to recover the account it is linked to. */
const proveWallet = async (
  browser: ReturnType<typeof createBrowser>,
  address: string,
  path: "link",
  chainId: IdentityChainId = environmentL2(env.ENVIRONMENT).chain,
) => {
  const { nonce, realmsId } = (await (await browser.request("/api/auth/siws/nonce", { body: { address } })).json()) as {
    nonce: string;
    realmsId: string;
  };
  const message = buildSiwsMessage({
    address,
    chainId,
    domain: new URL(ORIGIN).host,
    nonce,
    uri: ORIGIN,
    statement: payoutWalletStatement(realmsId),
  });
  const { r, s } = ec.starkCurve.sign(
    typedData.getMessageHash(message as unknown as TypedData, address),
    walletKeys.get(BigInt(address).toString(16))!,
  );
  return browser.request(`/api/auth/siws/${path}`, {
    body: {
      message: JSON.stringify(message),
      signature: [`0x${r.toString(16)}`, `0x${s.toString(16)}`],
      address,
      otp: await walletCode(browser),
    },
  });
};

/** A fresh code for a wallet change; each helper models a new code-send window. */
const walletCode = async (browser: ReturnType<typeof createBrowser>) => {
  const email = (await browser.session())!.user.email;
  codesRequested.delete(`sign-in:${email}`);
  expect(
    (
      await browser.request("/api/auth/email-otp/send-verification-otp", {
        body: { email, type: "sign-in" },
      })
    ).status,
  ).toBe(200);
  return sentCodes.get(email)!;
};

/** A signed-in player who linked a wallet from the account page. */
const playerWithWallet = async (email: string) => {
  const browser = createBrowser();
  await signInWithCode(browser, email);
  const wallet = createWallet();
  expect((await proveWallet(browser, wallet, "link")).status).toBe(200);
  const linked = (await browser.session())!.user;
  expect(BigInt(linked.address ?? 0)).toBe(BigInt(wallet));
  return { wallet, userId: linked.id };
};

/** Asks for a sign-in code and signs in with it, as the sign-in screen does. */
const signInWithCode = async (browser: ReturnType<typeof createBrowser>, email: string) => {
  const sent = await browser.request("/api/auth/email-otp/send-verification-otp", { body: { email, type: "sign-in" } });
  expect(sent.status).toBe(200);
  return browser.request("/api/auth/sign-in/email-otp", { body: { email, otp: sentCodes.get(email.toLowerCase()) } });
};

/** Discord's OAuth and user endpoints, answering for the profiles the test registers by authorization code. */
const discordProfiles = new Map<string, { id: string; username: string; email: string; verified: boolean }>();
const fakeDiscord = () => {
  const passThrough = globalThis.fetch;
  return vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
    const request = new Request(input, init);
    const url = new URL(request.url);
    if (url.hostname !== "discord.com") return passThrough(input, init);
    if (url.pathname === "/api/oauth2/token") {
      const code = new URLSearchParams(await request.text()).get("code");
      return Response.json({
        access_token: `token-${code}`,
        token_type: "Bearer",
        expires_in: 604_800,
        scope: "identify email",
      });
    }
    const profile = discordProfiles.get(request.headers.get("authorization")?.replace("Bearer token-", "") ?? "");
    return profile
      ? Response.json({ ...profile, global_name: null, avatar: null, discriminator: "0" })
      : new Response("unauthorized", { status: 401 });
  });
};

/** Starts Discord sign-in and returns from Discord with an authorization code for this profile. */
const signInWithDiscord = async (
  browser: ReturnType<typeof createBrowser>,
  profile: { id: string; username: string; email: string; verified: boolean },
) => {
  const started = (await (
    await browser.request("/api/auth/sign-in/social", { body: { provider: "discord", callbackURL: "/account" } })
  ).json()) as { url: string };
  const code = `code-${profile.id}`;
  discordProfiles.set(code, profile);
  const state = new URL(started.url).searchParams.get("state");
  return browser.request(`/api/auth/callback/discord?code=${code}&state=${state}`);
};

/** Starts Discord sign-in in one browser and returns from Discord in another, as a phone's browser switch does. */
const returnInAnotherBrowser = async (
  starter: ReturnType<typeof createBrowser>,
  finisher: ReturnType<typeof createBrowser>,
  profile: { id: string; username: string; email: string; verified: boolean },
) => {
  const started = (await (
    await starter.request("/api/auth/sign-in/social", { body: { provider: "discord", callbackURL: "/" } })
  ).json()) as { url: string };
  const code = `code-${profile.id}`;
  discordProfiles.set(code, profile);
  const state = new URL(started.url).searchParams.get("state");
  return finisher.request(`/api/auth/callback/discord?code=${code}&state=${state}`);
};

/** A Google, Apple or X account, by the authorization code its provider hands the test's browser. */
type ProviderProfile = {
  provider: "google" | "apple" | "twitter";
  id: string;
  name: string;
  /** X returns an email only when the account has a confirmed one. */
  email?: string;
  verified: boolean;
};
const providerProfiles = new Map<string, ProviderProfile>();
/** An ID token as these providers' user info reads it (decoded, not verified, after the code exchange). */
const idTokenOf = (claims: Record<string, unknown>) =>
  `${[{ alg: "none" }, claims].map((part) => Buffer.from(JSON.stringify(part)).toString("base64url")).join(".")}.sig`;
/**
 * Google's and Apple's token endpoints, answering with the ID token their user info decodes, and X's token and user
 * endpoints: X's second user lookup carries the confirmed email only when the account has one.
 */
const fakeProviders = () => {
  const passThrough = globalThis.fetch;
  return vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
    const request = new Request(input, init);
    const url = new URL(request.url);
    const isTokenExchange = ["oauth2.googleapis.com", "appleid.apple.com", "api.x.com"].includes(url.hostname)
      ? /\/token$/.test(url.pathname)
      : false;
    if (isTokenExchange) {
      const code = new URLSearchParams(await request.text()).get("code") ?? "";
      const profile = providerProfiles.get(code);
      if (!profile) return Response.json({ error: "invalid_grant" }, { status: 400 });
      const idToken = idTokenOf({
        sub: profile.id,
        name: profile.name,
        email: profile.email,
        email_verified: profile.provider === "apple" ? String(profile.verified) : profile.verified,
      });
      return Response.json({
        access_token: `token-${code}`,
        id_token: idToken,
        token_type: "Bearer",
        expires_in: 3600,
      });
    }
    if (url.hostname === "api.x.com" && url.pathname === "/2/users/me") {
      const profile = providerProfiles.get(request.headers.get("authorization")?.replace("Bearer token-", "") ?? "");
      if (!profile) return new Response("unauthorized", { status: 401 });
      if (url.searchParams.get("user.fields") === "confirmed_email")
        return Response.json({ data: profile.verified ? { confirmed_email: profile.email } : {} });
      return Response.json({ data: { id: profile.id, name: profile.name, username: profile.name } });
    }
    return passThrough(input, init);
  });
};

/** Starts a provider's sign-in in one browser and returns from it with this profile's code, in that browser or another. */
const signInWithProvider = async (
  starter: ReturnType<typeof createBrowser>,
  profile: ProviderProfile,
  finisher = starter,
) => {
  const started = (await (
    await starter.request("/api/auth/sign-in/social", { body: { provider: profile.provider, callbackURL: "/account" } })
  ).json()) as { url: string };
  const code = `code-${profile.provider}-${profile.id}`;
  providerProfiles.set(code, profile);
  const state = new URL(started.url).searchParams.get("state");
  return finisher.request(`/api/auth/callback/${profile.provider}?code=${code}&state=${state}`);
};

/** How many accounts of one provider a user holds. */
const providerAccounts = async (userId: string, provider: string) =>
  (
    await database
      .prepare(`SELECT count(*) AS n FROM "account" WHERE "userId" = ? AND "providerId" = ?`)
      .bind(userId, provider)
      .first<{ n: number }>()
  )?.n;

/** The six digits the other browser's page shows. */
const handoffCodeOf = (page: string) => /class="code">(\d{6})</.exec(page)?.[1] ?? "";
const otherCode = (code: string) => String((Number(code) + 1) % 1_000_000).padStart(6, "0");

const userCount = async () => ((await database.prepare('SELECT count(*) AS n FROM "user"').first()) as { n: number }).n;

const FIRST_CLASS = firstAccountClassOn(shortString.encodeShortString("REALMS_DEV"));

const deviceChangeFor = (realmsId: string, overrides: Partial<{ account: string; counter: number }> = {}) => ({
  chainId: CHAIN_ID,
  account: realmsAccountAddress(realmsId, SEASON_ONE_ACCOUNT_CLASS_HASH, ec.starkCurve.getStarkKey(GUARDIAN_KEY)),
  action: "ADD" as const,
  deviceKey: "0x3ab1c9",
  counter: 1,
  ...overrides,
});

describe("identity Worker", () => {
  it("publishes the guardian key, and no account class while no chain is listed", async () => {
    const published = await (await createBrowser().request("/api/guardian")).json();
    expect(published).toEqual({
      publicKey: ec.starkCurve.getStarkKey(GUARDIAN_KEY),
      accountClassHash: null,
      approver: null,
    });
  });

  it("lists a permanent chain only under the origin class and its Games, and places every account from them", async () => {
    const before = await env.DB.prepare('SELECT "url", "chainId" FROM "shards"').first<{
      url: string;
      chainId: string;
    }>();
    onTestFinished(async () => {
      await env.DB.prepare('DELETE FROM "shards"').run();
      if (before) await listShard(before.url, before.chainId);
    });
    const url = "https://permanent.realms.test";
    const chainId = shortString.encodeShortString("REALMS_DEV");
    const manifest = { ...shardManifest(chainId), accountClassHash: FIRST_CLASS };
    const register = async (served: unknown) => {
      heralds.set(`${url}/manifest`, served);
      return (
        await createBrowser().request("/api/directory/shard", { method: "PUT", body: { url }, token: OPERATOR_TOKEN })
      ).status;
    };
    expect(await register(shardManifest(chainId))).toBe(409);
    expect(await register({ ...manifest, contracts: {} })).toBe(409);
    expect(await register(manifest)).toBe(200);
    expect(await register(manifest)).toBe(200);
    expect(await (await createBrowser().request("/api/guardian")).json()).toEqual({
      publicKey: ec.starkCurve.getStarkKey(GUARDIAN_KEY),
      accountClassHash: FIRST_CLASS,
      approver: GAMES,
    });

    const named = async (chain: string) =>
      (await createBrowser().request(`/api/guardian/${chain}`)).json() as Promise<{ accountClassHash: string }>;
    expect((await named(CHAIN_ID)).accountClassHash).toBe(SEASON_ONE_ACCOUNT_CLASS_HASH);
    await listShard("https://devices.realms.test", CHAIN_ID);
    expect((await named(chainId)).accountClassHash).toBe(FIRST_CLASS);
    expect(await register(manifest)).toBe(200);

    const browser = createBrowser();
    await signInWithCode(browser, "permanent@realms.test");
    const { realmsId } = (await browser.session())!.user;
    const account = hash.calculateContractAddressFromHash(realmsId, FIRST_CLASS, [realmsId, GAMES], 0);
    const ask = (change: object) => browser.request("/api/devices", { body: change });
    const change = { ...deviceChangeFor(realmsId, { account }), chainId };
    relay.mockClear();
    expect((await ask({ ...deviceChangeFor(realmsId), chainId })).status).toBe(403);
    expect((await ask({ ...change, chainId: CHAIN_ID })).status).toBe(403);
    expect(relay).not.toHaveBeenCalled();
    const budget = vi.spyOn(env.PUBLIC_RATE_LIMIT, "limit").mockResolvedValueOnce({ success: false });
    onTestFinished(() => budget.mockRestore());
    expect((await ask(change)).status).toBe(429);
    expect(budget).toHaveBeenCalledWith({ key: `devices:${realmsId}` });
    expect(relay).not.toHaveBeenCalled();
    relay.mockResolvedValueOnce(Response.json({ error: "device_counter_moved" }, { status: 409 }));
    const moved = await ask(change);
    expect([moved.status, await moved.json()]).toEqual([409, { error: "device_counter_moved" }]);
    relay.mockRejectedValueOnce(new Error("relay away"));
    const away = await ask(change);
    expect([away.status, await away.json()]).toEqual([503, { error: "device_join_unavailable" }]);
    relay.mockClear();
    const answer = await ask(change);
    expect(answer.status).toBe(200);
    const [r, s] = ((await answer.json()) as { signature: [string, string] }).signature;
    expect(
      ec.starkCurve.verify(
        new ec.starkCurve.Signature(BigInt(r), BigInt(s)),
        deviceChangeHash(change),
        ec.starkCurve.getPublicKey(GUARDIAN_KEY),
      ),
    ).toBe(true);
    expect(relay.mock.calls).toEqual([
      ["joinDevice", { chainId, realmsId, deviceKey: change.deviceKey, signature: [r, s] }],
    ]);
  });

  it("keeps a new session when another realms.party service's session cookie is sent first", async () => {
    const browser = createBrowser(["__Secure-better-auth.session_token=another-service.c2lnbmF0dXJl"]);
    expect((await signInWithCode(browser, "shadowed@realms.test")).status).toBe(200);
    expect((await browser.session())?.user.realmsId).toBeTruthy();
  });

  it("creates an account on an email's first sign-in with a code, and signs the same account in after", async () => {
    const before = await userCount();
    const first = createBrowser();
    expect((await signInWithCode(first, "lord@realms.test")).status).toBe(200);
    expect(sentCodes.get("lord@realms.test")).toMatch(/^\d{6}$/);
    const created = await first.session();
    expect(created?.user.realmsId).toBe(realmsIdOf(created!.user.id));

    const second = createBrowser();
    expect((await signInWithCode(second, "LORD@realms.test")).status).toBe(200);
    expect((await second.session())?.user.id).toBe(created?.user.id);
    expect(await userCount()).toBe(before + 1);
  });

  it("keeps an account's first touch from the first session read that carries one, and never another", async () => {
    const browser = createBrowser();
    expect((await signInWithCode(browser, "touched@realms.test")).status).toBe(200);
    const { realmsId } = (await browser.session())!.user;
    const first = {
      referrerHost: "t.co",
      tags: { utm_source: "x", utm_campaign: "s1" },
      channel: "web",
      at: 1,
    } as const;
    const later = { referrerHost: "discord.com", tags: { via: "system" }, channel: "play", at: 2 } as const;

    await readSessionTouched(browser, encodeFirstTouch(first));
    await readSessionTouched(browser, encodeFirstTouch(later));

    expect(await firstTouchRow(realmsId)).toEqual({
      realmsId,
      referrer_host: "t.co",
      utm_source: "x",
      utm_medium: null,
      utm_campaign: "s1",
      via: null,
      channel: "web",
      at: new Date(1).toISOString(),
    });
  });

  it("refuses a first touch with an oversized, unknown or malformed field, and keeps the next good one", async () => {
    const browser = createBrowser();
    expect((await signInWithCode(browser, "untouched@realms.test")).status).toBe(200);
    const { realmsId } = (await browser.session())!.user;
    const refused = [
      `utm_campaign=${"c".repeat(41)}&channel=web&at=1`,
      `referrer_host=${"h".repeat(254)}&channel=web&at=1`,
      "referrer_host=t.co%2Fstatus%2F1&channel=web&at=1",
      "channel=web&at=1&ip=192.0.2.1",
      "channel=web&at=1&channel=play",
      "utm_source=line%0Abreak&channel=web&at=1",
      "channel=television&at=1",
      "channel=web&at=yesterday",
      "channel=web",
    ];
    for (const touch of refused) await readSessionTouched(browser, touch);
    expect(await firstTouchRow(realmsId)).toBeNull();

    const future = Date.now() + 86_400_000;
    await readSessionTouched(browser, encodeFirstTouch({ referrerHost: null, tags: {}, channel: "web", at: future }));
    const kept = await firstTouchRow(realmsId);
    expect(kept).toMatchObject({ referrer_host: null, utm_source: null, channel: "web" });
    expect(Date.parse(kept!.at)).toBeLessThan(future);
  });

  it("stores a ten-minute code lifetime and returns its authoritative expiry", async () => {
    const browser = createBrowser();
    const requestedAt = Date.now();
    const response = await browser.request("/api/auth/email-otp/send-verification-otp", {
      body: { email: "expiry@realms.test", type: "sign-in" },
    });
    expect(response.status).toBe(200);
    const context = await auth.$context;
    const code = await context.internalAdapter.findVerificationValue("sign-in-otp-expiry@realms.test");
    expect(code).not.toBeNull();
    expect(code!.expiresAt.getTime()).toBeGreaterThanOrEqual(requestedAt + 600_000);
    expect(code!.expiresAt.getTime()).toBeLessThanOrEqual(Date.now() + 600_000);
    expect(await response.json()).toEqual({ success: true, expires_at: code!.expiresAt.getTime() / 1000 });
    const refused = await browser.request("/api/auth/email-otp/send-verification-otp", {
      body: { email: "invalid", type: "sign-in" },
    });
    expect(refused.status).toBe(400);
    expect(await refused.json()).not.toHaveProperty("expires_at");
  });

  it.each([
    [9, 200],
    [11, 400],
  ])("accepts or expires an emailed code aged %i minutes", async (minutes, status) => {
    const browser = createBrowser();
    const email = `aged-${minutes}@realms.test`;
    expect(
      (
        await browser.request("/api/auth/email-otp/send-verification-otp", {
          body: { email, type: "sign-in" },
        })
      ).status,
    ).toBe(200);
    const context = await auth.$context;
    const identifier = `sign-in-otp-${email}`;
    const code = (await context.internalAdapter.findVerificationValue(identifier))!;
    await env.DB.prepare("UPDATE verification SET expiresAt = ? WHERE identifier = ?")
      .bind(new Date(code.expiresAt.getTime() - minutes * 60_000).toISOString(), identifier)
      .run();
    expect(
      (
        await browser.request("/api/auth/sign-in/email-otp", {
          body: { email, otp: sentCodes.get(email) },
        })
      ).status,
    ).toBe(status);
  });

  it("refuses a wrong or expired code", async () => {
    const browser = createBrowser();
    const signIn = (email: string, otp: string | undefined) =>
      browser.request("/api/auth/sign-in/email-otp", { body: { email, otp } });
    const ask = (email: string) =>
      browser.request("/api/auth/email-otp/send-verification-otp", { body: { email, type: "sign-in" } });

    await ask("wrong@realms.test");
    const wrongCode = sentCodes.get("wrong@realms.test") === "000000" ? "111111" : "000000";
    expect((await signIn("wrong@realms.test", wrongCode)).status).toBe(400);

    await ask("late@realms.test");
    await database
      .prepare('UPDATE "verification" SET "expiresAt" = ? WHERE "identifier" LIKE ?')
      .bind(new Date(Date.now() - 1_000).toISOString(), "%late@realms.test")
      .run();
    expect((await signIn("late@realms.test", sentCodes.get("late@realms.test"))).status).toBe(400);

    expect(await browser.session()).toBeNull();
  });

  it("refuses the fourth try after three wrong codes and lets the player request a fresh code", async () => {
    const browser = createBrowser();
    const email = "guess@realms.test";
    const ask = () =>
      browser.request("/api/auth/email-otp/send-verification-otp", { body: { email, type: "sign-in" } });
    const signIn = (otp: string) => browser.request("/api/auth/sign-in/email-otp", { body: { email, otp } });

    expect((await ask()).status).toBe(200);
    const code = sentCodes.get(email)!;
    expect(code).toMatch(/^\d{6}$/);
    const wrong = code === "000000" ? "111111" : "000000";
    for (let attempt = 0; attempt < 3; attempt += 1) expect((await signIn(wrong)).status).toBe(400);
    expect((await signIn(code)).status).toBe(403);
    expect(await browser.session()).toBeNull();

    expect((await ask()).status).toBe(200);
    expect((await signIn(sentCodes.get(email)!)).status).toBe(200);
    expect((await browser.session())?.user.email).toBe(email);
  });

  it("sends an address only a few sign-in codes a minute", async () => {
    const browser = createBrowser();
    const ask = (email: string) =>
      browser.request("/api/auth/email-otp/send-verification-otp", { body: { email, type: "sign-in" } });
    for (let code = 0; code < 3; code += 1) expect((await ask("busy@realms.test")).status).toBe(200);
    const refused = await ask("busy@realms.test");
    expect(refused.status).toBe(429);
    expect(await refused.json()).toEqual({ error: "too_many_codes" });
    expect((await ask("quiet@realms.test")).status).toBe(200);
  });

  it("cannot lock out sign-in or wallet recovery with malformed guesses naming a victim", async () => {
    const stranger = createBrowser();
    const email = "daily-budget@realms.test";
    for (let attempt = 0; attempt < 31; attempt++)
      await stranger.request("/api/auth/sign-in/email-otp", { body: { email, otp: "wrong" } });
    const player = createBrowser();
    expect((await signInWithCode(player, email)).status).toBe(200);
    expect((await player.request("/api/auth/siws/unlink", { body: { otp: await walletCode(player) } })).status).toBe(
      200,
    );
  });
  it("creates an account on a Discord user's first sign-in, and signs the same account in after", async () => {
    const discord = fakeDiscord();
    try {
      const before = await userCount();
      const profile = { id: "80351110224678912", username: "nelly", email: "nelly@discord.test", verified: true };
      const first = createBrowser();
      const returned = await signInWithDiscord(first, profile);
      expect(returned.status).toBe(302);
      expect(returned.headers.get("location")).toContain("/account");
      const created = await first.session();
      expect(created?.user.realmsId).toBe(realmsIdOf(created!.user.id));

      const second = createBrowser();
      await signInWithDiscord(second, profile);
      expect((await second.session())?.user.id).toBe(created?.user.id);
      expect(await userCount()).toBe(before + 1);
    } finally {
      discord.mockRestore();
    }
  });

  it("creates no account from a Discord email Discord has not verified, so that email's owner signs in to their own", async () => {
    const discord = fakeDiscord();
    try {
      const before = await userCount();
      const squatter = { id: "80351110224678999", username: "squat", email: "owner@realms.test", verified: false };
      const refused = await signInWithDiscord(createBrowser(), squatter);
      expect(refused.status).toBe(302);
      expect(refused.headers.get("location")).toContain("error=email_not_verified");
      expect(await userCount()).toBe(before);

      const owner = createBrowser();
      expect((await signInWithCode(owner, "owner@realms.test")).status).toBe(200);
      const account = (await owner.session())!.user;
      const discordRows = await database
        .prepare(`SELECT count(*) AS n FROM "account" WHERE "userId" = ? AND "providerId" = 'discord'`)
        .bind(account.id)
        .first<{ n: number }>();
      expect(discordRows?.n).toBe(0);
    } finally {
      discord.mockRestore();
    }
  });

  it("keeps a Discord sign-in finished in another browser for the browser that started it, behind a one-time code", async () => {
    const discord = fakeDiscord();
    try {
      const profile = { id: "80351110224670001", username: "maelis", email: "maelis@discord.test", verified: true };
      // An iPhone's home-screen app starts; Discord answers in Safari, which keeps its own cookies.
      const app = createBrowser();
      const safari = createBrowser();
      const shown = await returnInAnotherBrowser(app, safari, profile);
      expect(shown.status).toBe(200);
      expect(shown.headers.getSetCookie()).toEqual([]);
      const code = handoffCodeOf(await shown.text());
      expect(await safari.session()).toBeNull();

      const notStarted = await safari.request("/api/auth/social-handoff", { body: { code } });
      expect(await notStarted.json()).toEqual({ code: "HANDOFF_NOT_STARTED" });
      const wrong = await app.request("/api/auth/social-handoff", { body: { code: otherCode(code) } });
      expect(await wrong.json()).toEqual({ code: "INVALID_OTP" });
      expect(await app.session()).toBeNull();

      expect((await app.request("/api/auth/social-handoff", { body: { code } })).status).toBe(200);
      expect((await app.session())?.user.email).toBe(profile.email);
      const spent = await app.request("/api/auth/social-handoff", { body: { code } });
      expect(await spent.json()).toEqual({ code: "HANDOFF_NOT_STARTED" });
    } finally {
      discord.mockRestore();
    }
  });

  it("drops a Discord sign-in held for another browser after three wrong codes", async () => {
    const discord = fakeDiscord();
    try {
      const profile = { id: "80351110224670002", username: "orrin", email: "orrin@discord.test", verified: true };
      const app = createBrowser();
      const code = handoffCodeOf(await (await returnInAnotherBrowser(app, createBrowser(), profile)).text());
      const tries = [];
      for (let attempt = 0; attempt < 3; attempt += 1)
        tries.push(await (await app.request("/api/auth/social-handoff", { body: { code: otherCode(code) } })).json());
      expect(tries).toEqual([{ code: "INVALID_OTP" }, { code: "INVALID_OTP" }, { code: "TOO_MANY_ATTEMPTS" }]);
      const late = await app.request("/api/auth/social-handoff", { body: { code } });
      expect(await late.json()).toEqual({ code: "OTP_EXPIRED" });
      expect(await app.session()).toBeNull();
    } finally {
      discord.mockRestore();
    }
  });

  it("lets only one of several concurrent right codes take a held Discord sign-in", async () => {
    const discord = fakeDiscord();
    try {
      const app = createBrowser();
      const profile = { id: "80351110224670003", username: "race", email: "race@discord.test", verified: true };
      const code = handoffCodeOf(await (await returnInAnotherBrowser(app, createBrowser(), profile)).text());
      const claims = await Promise.all(
        Array.from({ length: 4 }, () => app.request("/api/auth/social-handoff", { body: { code } })),
      );
      const taken = claims.filter((claim) => claim.status === 200);
      expect(taken).toHaveLength(1);
      expect(taken[0]!.headers.getSetCookie().some((cookie) => /session_token=[^;]/.test(cookie))).toBe(true);
      for (const refused of claims.filter((claim) => claim.status !== 200))
        expect(refused.headers.getSetCookie().some((cookie) => /session_token=[^;]/.test(cookie))).toBe(false);
      expect((await app.session())?.user.email).toBe(profile.email);
    } finally {
      discord.mockRestore();
    }
  });

  it("counts every one of three concurrent wrong codes, so the right one after them is refused", async () => {
    const discord = fakeDiscord();
    try {
      const app = createBrowser();
      const profile = { id: "80351110224670004", username: "guess", email: "guess@discord.test", verified: true };
      const code = handoffCodeOf(await (await returnInAnotherBrowser(app, createBrowser(), profile)).text());
      const wrong = await Promise.all(
        Array.from({ length: 3 }, () => app.request("/api/auth/social-handoff", { body: { code: otherCode(code) } })),
      );
      expect(
        (await Promise.all(wrong.map(async (reply) => ((await reply.json()) as { code: string }).code))).sort(),
      ).toEqual(["INVALID_OTP", "INVALID_OTP", "TOO_MANY_ATTEMPTS"]);
      expect((await app.request("/api/auth/social-handoff", { body: { code } })).status).toBe(400);
      expect(await app.session()).toBeNull();
    } finally {
      discord.mockRestore();
    }
  });

  it("takes a held Discord sign-in at most once when right and wrong codes race, and never brings it back", async () => {
    const discord = fakeDiscord();
    try {
      const app = createBrowser();
      const profile = { id: "80351110224670005", username: "mixed", email: "mixed@discord.test", verified: true };
      const code = handoffCodeOf(await (await returnInAnotherBrowser(app, createBrowser(), profile)).text());
      const claims = await Promise.all(
        [code, otherCode(code), code, otherCode(code), otherCode(code), otherCode(code)].map((each) =>
          app.request("/api/auth/social-handoff", { body: { code: each } }),
        ),
      );
      expect(claims.filter((claim) => claim.status === 200).length).toBeLessThanOrEqual(1);
      // Taken, or out of tries: either way no live hold is left to take, and a late try does not make one.
      await app.request("/api/auth/social-handoff", { body: { code: otherCode(code) } });
      const live = await database
        .prepare("SELECT count(*) AS n FROM social_handoffs WHERE code_hash = ?1 AND attempts < 3")
        .bind(createHash("sha256").update(code).digest("hex"))
        .first<{ n: number }>();
      expect(live?.n).toBe(0);
      expect((await app.request("/api/auth/social-handoff", { body: { code } })).status).toBe(400);
    } finally {
      discord.mockRestore();
    }
  });

  it("spends a wrong code's try without moving the hold's expiry", async () => {
    const discord = fakeDiscord();
    try {
      const app = createBrowser();
      const profile = { id: "80351110224670006", username: "clock", email: "clock@discord.test", verified: true };
      const code = handoffCodeOf(await (await returnInAnotherBrowser(app, createBrowser(), profile)).text());
      const hold = () =>
        database
          .prepare("SELECT attempts, expires_at FROM social_handoffs WHERE code_hash = ?1")
          .bind(createHash("sha256").update(code).digest("hex"))
          .first<{ attempts: number; expires_at: number }>();
      const before = await hold();
      await app.request("/api/auth/social-handoff", { body: { code: otherCode(code) } });
      expect(await hold()).toEqual({ attempts: 1, expires_at: before!.expires_at });
    } finally {
      discord.mockRestore();
    }
  });

  it("sends a Discord refusal finished in another browser back to the flow there, holding nothing", async () => {
    const app = createBrowser();
    const started = (await (
      await app.request("/api/auth/sign-in/social", {
        body: { provider: "discord", callbackURL: "/season", errorCallbackURL: "/season" },
      })
    ).json()) as { url: string };
    const state = new URL(started.url).searchParams.get("state");
    const refused = await createBrowser().request(`/api/auth/callback/discord?error=access_denied&state=${state}`);
    expect(refused.status).toBe(302);
    expect(refused.headers.get("location")).toBe("/season?error=access_denied");
    const claim = await app.request("/api/auth/social-handoff", { body: { code: "000000" } });
    expect(await claim.json()).toEqual({ code: "OTP_EXPIRED" });
  });

  it("offers every configured provider, in the sign-in sheet's order", async () => {
    expect(await (await createBrowser().request("/api/auth/providers")).json()).toEqual({
      providers: ["discord", "google", "apple", "twitter"],
    });
  });

  it("links a Google sign-in whose verified email already has an account to that account, never a second one", async () => {
    const google = fakeProviders();
    try {
      const player = createBrowser();
      expect((await signInWithCode(player, "linked@realms.test")).status).toBe(200);
      const account = (await player.session())!.user;
      const before = await userCount();

      const phone = createBrowser();
      const profile: ProviderProfile = {
        provider: "google",
        id: "google-1",
        name: "Linked",
        email: "Linked@Realms.test",
        verified: true,
      };
      const returned = await signInWithProvider(phone, profile);
      expect(returned.headers.get("location")).toBe("/account");
      expect((await phone.session())?.user.id).toBe(account.id);
      expect(await userCount()).toBe(before);
      expect(await providerAccounts(account.id, "google")).toBe(1);
      // The next Google sign-in opens the same account through its now-linked Google login.
      await signInWithProvider(createBrowser(), profile);
      expect(await providerAccounts(account.id, "google")).toBe(1);
    } finally {
      google.mockRestore();
    }
  });

  it("refuses an X account without a confirmed email, and links one with a confirmed email to its account", async () => {
    const x = fakeProviders();
    try {
      const before = await userCount();
      const unconfirmed: ProviderProfile = { provider: "twitter", id: "x-1", name: "nomail", verified: false };
      const refused = await signInWithProvider(createBrowser(), unconfirmed);
      expect(refused.headers.get("location")).toContain("error=email_not_verified");
      expect(await userCount()).toBe(before);

      const player = createBrowser();
      expect((await signInWithCode(player, "xplayer@realms.test")).status).toBe(200);
      const account = (await player.session())!.user;
      const confirmed: ProviderProfile = {
        provider: "twitter",
        id: "x-2",
        name: "xp",
        email: "xplayer@realms.test",
        verified: true,
      };
      const phone = createBrowser();
      await signInWithProvider(phone, confirmed);
      expect((await phone.session())?.user.id).toBe(account.id);
      expect(await providerAccounts(account.id, "twitter")).toBe(1);
    } finally {
      x.mockRestore();
    }
  });

  it("holds a Google sign-in finished in another browser behind the same one-time code as every provider", async () => {
    const google = fakeProviders();
    try {
      const app = createBrowser();
      const safari = createBrowser();
      const profile: ProviderProfile = {
        provider: "google",
        id: "google-2",
        name: "Away",
        email: "away@realms.test",
        verified: true,
      };
      const shown = await signInWithProvider(app, profile, safari);
      expect(shown.status).toBe(200);
      expect(await safari.session()).toBeNull();
      const code = handoffCodeOf(await shown.text());
      expect((await app.request("/api/auth/social-handoff", { body: { code } })).status).toBe(200);
      expect((await app.session())?.user.email).toBe("away@realms.test");
    } finally {
      google.mockRestore();
    }
  });

  it("signs in the browser that started Apple when Apple posts its answer from its own origin", async () => {
    const apple = fakeProviders();
    try {
      const iphone = createBrowser();
      const started = (await (
        await iphone.request("/api/auth/sign-in/social", { body: { provider: "apple", callbackURL: "/account" } })
      ).json()) as { url: string };
      const state = new URL(started.url).searchParams.get("state")!;
      const code = "code-apple-1";
      providerProfiles.set(code, {
        provider: "apple",
        id: "apple-1",
        name: "",
        email: "orchard@realms.test",
        verified: true,
      });
      // A cross-site POST carries none of our SameSite=Lax cookies, only a SameSite=None one such as Cloudflare's.
      const posted = await routeIdentityRequest(
        new Request(`${ORIGIN}/api/auth/callback/apple`, {
          method: "POST",
          headers: {
            origin: "https://appleid.apple.com",
            "content-type": "application/x-www-form-urlencoded",
            cookie: "__cf_bm=cloudflare",
          },
          body: new URLSearchParams({ code, state }).toString(),
        }),
        env,
        auth,
        {
          cache: noCache,
          fetchPage,
          fetchShard,
          readLaunchDirectory: async () => launchDirectory,
          afterResponse,
        },
      );
      expect(posted.status).toBe(302);
      const followed = new URL(posted.headers.get("location")!);
      expect(followed.pathname).toBe("/api/auth/callback/apple");
      // The redirect is a top-level GET in the starting browser: its own cookies, the start cookie among them, go along.
      const returned = await iphone.request(`${followed.pathname}${followed.search}`);
      expect(returned.status).toBe(302);
      expect(returned.headers.get("location")).toBe("/account");
      expect((await iphone.session())?.user.email).toBe("orchard@realms.test");
    } finally {
      apple.mockRestore();
    }
  });

  it("gives Discord's website its usual address: a computer signs in as before, only a phone's app link asks for consent", async () => {
    const started = (await (
      await createBrowser().request("/api/auth/sign-in/social", { body: { provider: "discord", callbackURL: "/" } })
    ).json()) as { url: string };
    const address = new URL(started.url);
    expect(`${address.origin}${address.pathname}`).toBe("https://discord.com/api/oauth2/authorize");
    expect(address.searchParams.get("response_type")).toBe("code");
    expect(address.searchParams.get("prompt")).toBe("none");
  });

  it("refuses a device approval without a session", async () => {
    const response = await createBrowser().request("/api/devices", { body: deviceChangeFor(realmsIdOf("anyone")) });
    expect(response.status).toBe(401);
  });

  it("refuses a device approval to an account without a verified sign-in", async () => {
    const browser = createBrowser();
    await signInWithCode(browser, "unverified@realms.test");
    const user = (await browser.session())!.user;
    // An account from before Discord and email codes were the only ways in.
    await database.prepare('UPDATE "user" SET "emailVerified" = 0 WHERE "id" = ?').bind(user.id).run();
    const refused = await browser.request("/api/devices", { body: deviceChangeFor(user.realmsId) });
    expect(refused.status).toBe(403);
    expect(await refused.json()).toEqual({ error: "account_not_secured" });
  });

  it("signs a player's change only for the listed chain, a bot's first device on any shard chain, and neither on Starknet", async () => {
    const browser = createBrowser();
    await signInWithCode(browser, "chain-allow-list@realms.test");
    const player = deviceChangeFor((await browser.session())!.user.realmsId);
    const bot = {
      ...player,
      label: "0xb07",
      account: realmsAccountAddress(
        botRealmsId("0xb07"),
        SEASON_ONE_ACCOUNT_CLASS_HASH,
        await env.GUARDIAN.devicePublicKey(),
      ),
    };
    const signing = vi.spyOn(env.GUARDIAN, "signDeviceChange");
    const ask = async (path: string, change: object, chainId: string) => {
      signing.mockClear();
      const response = await browser.request(path, { body: { ...change, chainId }, token: OPERATOR_TOKEN });
      return { status: response.status, body: await response.json(), signed: signing.mock.calls.length };
    };
    try {
      await listShard("https://devices.realms.test", CHAIN_ID);
      const listed = `0x0${CHAIN_ID.slice(2)}`;
      expect((await ask("/api/devices", player, listed)).signed).toBe(1);
      expect((await ask("/api/devices/bots", bot, listed)).signed).toBe(1);
      await env.DB.prepare("DELETE FROM shards").run();
      expect(await ask("/api/devices", player, listed)).toEqual({
        status: 403,
        body: { error: "chain_not_approved" },
        signed: 0,
      });
      const unlisted = await ask("/api/devices/bots", bot, "0x123");
      expect([unlisted.status, unlisted.signed]).toEqual([200, 1]);
      for (const chainId of Object.values(constants.StarknetChainId)) {
        await listShard("https://devices.realms.test", chainId);
        for (const [path, change] of [
          ["/api/devices", player],
          ["/api/devices/bots", bot],
        ] as const)
          expect(await ask(path, change, chainId)).toEqual({
            status: 403,
            body: { error: "chain_not_approved" },
            signed: 0,
          });
      }
    } finally {
      signing.mockRestore();
      await listShard("https://devices.realms.test", CHAIN_ID);
    }
  });

  it("registers one shard in place of any other and removes it, each to the same end when run twice", async () => {
    const operator = createBrowser();
    const first = "https://first-shard.test";
    const second = "https://second-shard.test";
    heralds.set(`${first}/manifest`, shardManifest("0x123abc"));
    heralds.set(`${second}/manifest`, shardManifest("0x456def"));
    const register = (url: string, token?: string) =>
      operator.request("/api/directory/shard", { method: "PUT", body: { url }, ...(token ? { token } : {}) });
    const remove = () => operator.request("/api/directory/shard", { method: "DELETE", token: OPERATOR_TOKEN });
    const listed = async () =>
      (await (await operator.request("/api/directory/shard", { token: OPERATOR_TOKEN })).json()) as unknown;
    const rows = async () =>
      (await env.DB.prepare("SELECT url, chainId FROM shards").all<{ url: string; chainId: string }>()).results;
    expect((await register(first)).status).toBe(401);
    expect((await operator.request("/api/directory/shard")).status).toBe(401);
    expect((await operator.request("/api/directory/shard", { method: "DELETE" })).status).toBe(401);
    onTestFinished(() => listShard("https://devices.realms.test", CHAIN_ID).then(() => undefined));
    await env.DB.prepare("DELETE FROM shards").run();
    notifierCalls.length = 0;
    for (const url of [first, second, second]) expect((await register(url, OPERATOR_TOKEN)).status).toBe(200);
    expect(await listed()).toEqual({ shard: { url: second, chainId: "0x456def" } });
    expect(await rows()).toEqual([{ url: second, chainId: "0x456def" }]);
    for (let run = 0; run < 2; run += 1) expect(await (await remove()).json()).toEqual({ shard: null });
    expect(await listed()).toEqual({ shard: null });
    expect(await rows()).toEqual([]);
    expect(notifierCalls).toEqual([
      ["watch", first],
      ["stop", first],
      ["watch", second],
      ["watch", second],
      ["stop", second],
    ]);
  });

  it("names the keys of a permanent chain it never approved, and signs the removal of those alone", async () => {
    const chainId = shortString.encodeShortString("REALMS_DEV");
    const approved = { account: "0x00a1", deviceKey: "0x0d1" };
    const stolen = { account: "0xa1", deviceKey: "0xbad" };
    await env.DB.prepare(
      'INSERT INTO "approved_devices" ("account", "deviceKey", "approvedAt") VALUES (?, ?, 1) ON CONFLICT DO NOTHING',
    )
      .bind(normalizeStarknetAddress(approved.account), normalizeStarknetAddress(approved.deviceKey))
      .run();
    const operator = createBrowser();
    const ask = async (path: string, body: object, token: string | undefined = OPERATOR_TOKEN) => {
      const response = await operator.request(`/api/operator/devices/${path}`, { body, token });
      return [response.status, await response.json()];
    };
    onTestFinished(() => listShard("https://devices.realms.test", CHAIN_ID).then(() => undefined));
    await listShard("https://permanent.realms.test", chainId);
    relay.mockClear();

    expect(await ask("unapproved", { chainId, devices: [approved, stolen] })).toEqual([
      200,
      {
        unapproved: [
          {
            account: normalizeStarknetAddress(stolen.account),
            deviceKey: normalizeStarknetAddress(stolen.deviceKey),
          },
        ],
      },
    ]);
    expect(await ask("remove-unapproved", { chainId, ...approved, counter: 3 })).toEqual([
      409,
      { error: "device_approved" },
    ]);
    expect(await ask("remove-unapproved", { chainId: CHAIN_ID, ...stolen, counter: 3 })).toEqual([
      403,
      { error: "approvals_not_recorded_on_this_chain" },
    ]);
    expect((await ask("unapproved", { chainId, devices: [stolen] }, "wrong"))[0]).toBe(401);
    expect((await ask("remove-unapproved", { chainId, ...stolen, counter: 3 }, "wrong"))[0]).toBe(401);
    expect(relay).not.toHaveBeenCalled();

    expect(await ask("remove-unapproved", { chainId, ...stolen, counter: 3 })).toEqual([200, { removed: "0xbad" }]);
    const { r, s } = await env.GUARDIAN.signDeviceChange({ chainId, ...stolen, action: "REVOKE", counter: 3 });
    expect(relay.mock.calls).toEqual([["removeDevice", { chainId, ...stolen, signature: [r, s] }]]);
  });

  it("approves only a verified account's own exact change, and never re-adds a revoked key", async () => {
    const browser = createBrowser();
    expect((await signInWithCode(browser, "approver@realms.test")).status).toBe(200);
    const after = await browser.session();

    const fieldPrime = `0x${(2n ** 251n + 17n * 2n ** 192n + 1n).toString(16)}`;
    const unreduced = { ...deviceChangeFor(after!.user.realmsId), deviceKey: fieldPrime };
    expect((await browser.request("/api/devices", { body: unreduced })).status).toBe(400);

    const someoneElse = deviceChangeFor(realmsIdOf("someone-else"));
    expect((await browser.request("/api/devices", { body: someoneElse })).status).toBe(403);

    const requested = deviceChangeFor(after!.user.realmsId, { counter: 4 });
    const approval = (await (await browser.request("/api/devices", { body: requested })).json()) as {
      signature: [string, string];
    };
    const [r, s] = approval.signature;
    const guardianKey = ec.starkCurve.getPublicKey(GUARDIAN_KEY);
    expect(
      ec.starkCurve.verify(new ec.starkCurve.Signature(BigInt(r), BigInt(s)), deviceChangeHash(requested), guardianKey),
    ).toBe(true);
    for (const altered of [
      { ...requested, counter: 5 },
      { ...requested, action: "REVOKE" as const },
      { ...requested, deviceKey: "0x3ab1ca" },
      { ...requested, chainId: "0x1" },
    ]) {
      expect(
        ec.starkCurve.verify(new ec.starkCurve.Signature(BigInt(r), BigInt(s)), deviceChangeHash(altered), guardianKey),
      ).toBe(false);
    }

    // A revoked key never comes back, on any shard, even after a fresh sign-in.
    const revoked = { ...requested, action: "REVOKE" as const, counter: 5 };
    expect((await browser.request("/api/devices", { body: revoked })).status).toBe(200);
    const signedInAgain = createBrowser();
    await signInWithCode(signedInAgain, "approver@realms.test");
    onTestFinished(() => listShard("https://devices.realms.test", CHAIN_ID).then(() => undefined));
    await listShard("https://devices.realms.test", "0x1");
    const readd = await signedInAgain.request("/api/devices", { body: { ...requested, chainId: "0x1", counter: 6 } });
    expect(readd.status).toBe(403);
    expect(await readd.json()).toEqual({ error: "device_revoked" });
    await listShard("https://devices.realms.test", CHAIN_ID);
    const newDevice = { ...requested, deviceKey: "0x3ab1ca", counter: 6 };
    expect((await signedInAgain.request("/api/devices", { body: newDevice })).status).toBe(200);
  });

  it("signs a removed browser out, so its next approval request is refused, while the device that removed it stays", async () => {
    const removed = createBrowser();
    await signInWithCode(removed, "removed-device@realms.test");
    const realmsId = (await removed.session())!.user.realmsId;
    const kept = createBrowser();
    await signInWithCode(kept, "removed-device@realms.test");
    const oldKey = deviceChangeFor(realmsId, { counter: 1 });
    expect((await removed.request("/api/devices", { body: oldKey })).status).toBe(200);
    const keptKey = deviceChangeFor(realmsId, { counter: 2 });
    expect((await kept.request("/api/devices", { body: { ...keptKey, deviceKey: "0x4b0b" } })).status).toBe(200);

    const removal = { ...oldKey, action: "REVOKE" as const, counter: 3 };
    expect((await kept.request("/api/devices", { body: removal })).status).toBe(200);

    // The removed browser still holds its cookie; it mints a new key and asks for that key's approval.
    const freshKey = { ...oldKey, deviceKey: "0x5eed1e", counter: 4 };
    expect((await removed.request("/api/devices", { body: freshKey })).status).toBe(401);
    expect(await removed.session()).toBeNull();
    expect((await kept.request("/api/devices", { body: freshKey })).status).toBe(200);
  });

  it("has the relay remove a device under the guardian's signature, and says when the shard did not take it", async () => {
    const browser = createBrowser();
    await signInWithCode(browser, "remover@realms.test");
    const added = deviceChangeFor((await browser.session())!.user.realmsId, { counter: 1 });
    expect((await browser.request("/api/devices", { body: added })).status).toBe(200);

    const removal = { ...added, action: "REVOKE" as const, counter: 2 };
    relay.mockClear();
    relay.mockResolvedValueOnce(Response.json({ error: "value_service_unavailable" }, { status: 503 }));
    const refused = await browser.request("/api/devices", { body: removal });
    expect([refused.status, await refused.json()]).toEqual([503, { error: "value_service_unavailable" }]);

    expect((await browser.request("/api/devices", { body: removal })).status).toBe(200);
    expect(relay).toHaveBeenCalledTimes(2);
    const [operation, sent] = relay.mock.lastCall as [string, { signature: [string, string] }];
    const { signature, ...target } = sent;
    expect([operation, target]).toEqual([
      "removeDevice",
      { chainId: removal.chainId, account: removal.account, deviceKey: removal.deviceKey },
    ]);
    expect(
      ec.starkCurve.verify(
        new ec.starkCurve.Signature(BigInt(signature[0]), BigInt(signature[1])),
        deviceChangeHash(removal),
        ec.starkCurve.getPublicKey(GUARDIAN_KEY),
      ),
    ).toBe(true);
  });

  it("keeps the player signed in when they remove a key this same browser lost", async () => {
    const browser = createBrowser();
    await signInWithCode(browser, "lost-key@realms.test");
    const lost = deviceChangeFor((await browser.session())!.user.realmsId, { counter: 1 });
    expect((await browser.request("/api/devices", { body: lost })).status).toBe(200);
    expect((await browser.request("/api/devices", { body: { ...lost, action: "REVOKE", counter: 2 } })).status).toBe(
      200,
    );
    const fresh = { ...lost, deviceKey: "0xf4e5", counter: 3 };
    expect((await browser.request("/api/devices", { body: fresh })).status).toBe(200);
  });

  it("approves only a bot's first device, only for the operator and only on the account its label places", async () => {
    const guardianPublicKey = ec.starkCurve.getStarkKey(GUARDIAN_KEY);
    const botAccount = realmsAccountAddress(botRealmsId("0xb07"), SEASON_ONE_ACCOUNT_CLASS_HASH, guardianPublicKey);
    const change = {
      chainId: CHAIN_ID,
      account: botAccount,
      action: "ADD" as const,
      deviceKey: "0xb0d1ce",
      counter: 1,
    };
    const request = { label: "0xb07", ...change };
    const operator = createBrowser();
    const ask = (body: unknown, token?: string) =>
      operator.request("/api/devices/bots", token === undefined ? { body } : { body, token });

    expect((await ask(request)).status).toBe(401);
    expect((await ask(request, "not-the-operator-token")).status).toBe(401);

    const approval = (await (await ask(request, OPERATOR_TOKEN)).json()) as { signature: [string, string] };
    const [r, s] = approval.signature;
    expect(
      ec.starkCurve.verify(
        new ec.starkCurve.Signature(BigInt(r), BigInt(s)),
        deviceChangeHash(change),
        ec.starkCurve.getPublicKey(GUARDIAN_KEY),
      ),
    ).toBe(true);

    // A shard's operator is the bot its deployer address labels, and the Games authority. Once it has its first device,
    // the token can add no second device to it and revoke none: a leaked token cannot take the authority over.
    const deployerLabel = "0x2f1a6c0de";
    const operatorAccount = realmsAccountAddress(
      botRealmsId(deployerLabel),
      SEASON_ONE_ACCOUNT_CLASS_HASH,
      guardianPublicKey,
    );
    const operatorChange = { ...request, label: deployerLabel, account: operatorAccount };
    for (const later of [
      { ...operatorChange, deviceKey: "0xa77ac4", counter: 2 },
      { ...operatorChange, action: "REVOKE" as const, counter: 2 },
    ]) {
      const refusedLater = await ask(later, OPERATOR_TOKEN);
      expect(refusedLater.status).toBe(403);
      expect(await refusedLater.json()).toEqual({ error: "bot_first_device_only" });
    }

    // A signed-in player's account, asked for under any label, is not a bot's.
    const player = createBrowser();
    await signInWithCode(player, "not-a-bot@realms.test");
    const playerAccount = deviceChangeFor((await player.session())!.user.realmsId).account;
    const refused = await ask({ ...request, account: playerAccount }, OPERATOR_TOKEN);
    expect(refused.status).toBe(403);
    expect(await refused.json()).toEqual({ error: "not_a_bot_account" });
    expect((await ask({ ...request, action: "REVOKE", account: playerAccount }, OPERATOR_TOKEN)).status).toBe(403);
  });

  it("records an approved key before the guardian signs it, and keeps it when the player signs out", async () => {
    const browser = createBrowser();
    await signInWithCode(browser, "recorded-key@realms.test");
    const change = {
      ...deviceChangeFor((await browser.session())!.user.realmsId, { counter: 1 }),
      deviceKey: "0x4ec0",
    };
    const approvals = async () =>
      (
        await env.DB.prepare('SELECT "deviceKey" FROM "approved_devices" WHERE "account" = ?')
          .bind(normalizeStarknetAddress(change.account))
          .all<{ deviceKey: string }>()
      ).results.map(({ deviceKey }) => BigInt(deviceKey));
    const signing = vi.spyOn(env.GUARDIAN, "signDeviceChange");
    onTestFinished(() => signing.mockRestore());

    await env.DB.prepare('ALTER TABLE "approved_devices" RENAME TO "approved_devices_away"').run();
    const unrecorded = await browser.request("/api/devices", { body: change }).then(
      ({ status }) => status,
      () => 500,
    );
    await env.DB.prepare('ALTER TABLE "approved_devices_away" RENAME TO "approved_devices"').run();
    expect(unrecorded).toBe(500);
    expect(signing).not.toHaveBeenCalled();

    signing.mockRejectedValueOnce(new Error("guardian_unavailable"));
    const unsigned = await browser.request("/api/devices", { body: change }).then(
      ({ status }) => status,
      () => 500,
    );
    expect(unsigned).toBe(500);
    expect(await approvals()).toEqual([0x4ec0n]);

    expect((await browser.request("/api/devices", { body: change })).status).toBe(200);
    expect((await browser.request("/api/auth/sign-out", { body: {} })).status).toBe(200);
    expect(await browser.session()).toBeNull();
    expect(await approvals()).toEqual([0x4ec0n]);
  });

  it("signs a bot's first device on a permanent chain for the address its Games and the origin class place", async () => {
    const gamesAddress = "0x6a3e5";
    const account = hash.calculateContractAddressFromHash(
      botRealmsId("0xb07"),
      FIRST_CLASS,
      [botRealmsId("0xb07"), gamesAddress],
      0,
    );
    const change = {
      chainId: shortString.encodeShortString("REALMS_DEV"),
      account,
      action: "ADD" as const,
      deviceKey: "0xb0d1ce",
      counter: 1,
    };
    const ask = async (body: unknown) => {
      const response = await createBrowser().request("/api/devices/bots", { body, token: OPERATOR_TOKEN });
      return { status: response.status, answer: (await response.json()) as { signature: [string, string] } };
    };
    const request = { label: "0xb07", gamesAddress, ...change };

    const approved = await ask(request);
    const [r, s] = approved.answer.signature;
    expect(
      ec.starkCurve.verify(
        new ec.starkCurve.Signature(BigInt(r), BigInt(s)),
        deviceChangeHash(change),
        ec.starkCurve.getPublicKey(GUARDIAN_KEY),
      ),
    ).toBe(true);
    expect(await ask(request)).toEqual(approved);

    const listed = await env.DB.prepare('SELECT "url", "chainId" FROM "shards"').first<{
      url: string;
      chainId: string;
    }>();
    onTestFinished(async () => {
      await env.DB.prepare('DELETE FROM "shards"').run();
      if (listed) await listShard(listed.url, listed.chainId);
    });
    relay.mockClear();
    expect(await ask(request)).toEqual(approved);
    expect(relay).not.toHaveBeenCalled();
    await listShard("https://permanent.realms.test", change.chainId);
    expect(await ask(request)).toEqual(approved);
    expect(relay.mock.calls).toEqual([
      [
        "joinDevice",
        { chainId: change.chainId, realmsId: botRealmsId("0xb07"), deviceKey: change.deviceKey, signature: [r, s] },
      ],
    ]);

    expect(await ask({ ...request, gamesAddress: undefined })).toEqual({
      status: 400,
      answer: { error: "invalid_device_change" },
    });
    for (const misplaced of [
      { gamesAddress: "0x6a3e6" },
      {
        account: realmsAccountAddress(
          botRealmsId("0xb07"),
          SEASON_ONE_ACCOUNT_CLASS_HASH,
          ec.starkCurve.getStarkKey(GUARDIAN_KEY),
        ),
      },
    ])
      expect(await ask({ ...request, ...misplaced })).toEqual({
        status: 403,
        answer: { error: "not_a_bot_account" },
      });
  });

  it("names an account and gives its Realms id only through our guardian's approval, never through the Realms id it claims", async () => {
    const browser = createBrowser();
    await signInWithCode(browser, "galen@realms.test");
    expect((await browser.request("/api/auth/update-user", { body: { name: "Ser Galen" } })).status).toBe(200);
    const realmsId = (await browser.session())!.user.realmsId;
    const approved = deviceChangeFor(realmsId, { counter: 1 });
    expect((await browser.request("/api/devices", { body: approved })).status).toBe(200);

    // Anyone can deploy an account under their own guardian that claims this Realms id; it gets no name.
    const impostor = realmsAccountAddress(realmsId, SEASON_ONE_ACCOUNT_CLASS_HASH, ec.starkCurve.getStarkKey("0x5eed"));
    const stranger = createBrowser();
    const response = await stranger.request(`/api/profiles?accounts=${approved.account},${impostor}`);
    expect(await response.json()).toEqual({
      profiles: { [approved.account]: { name: "Ser Galen", portrait: null, realmsId } },
    });
    expect(await (await stranger.request(`/api/profiles/${realmsId}`)).json()).toEqual({
      name: "Ser Galen",
      portrait: null,
      realmsId,
    });

    const tooMany = Array.from({ length: 201 }, (_, index) => `0x${(index + 1).toString(16)}`).join(",");
    expect((await stranger.request(`/api/profiles?accounts=${tooMany}`)).status).toBe(400);
  });

  it("counts the accounts that signed in, a number only, cached an hour, and lets the docs site read the public routes", async () => {
    const docs = "https://docs.dev-realms.party";
    const cached = new Map<string, Response>();
    const cache = {
      match: async (key: Request) => cached.get(key.url)?.clone(),
      put: async (key: Request, response: Response) => void cached.set(key.url, response),
    } as unknown as Cache;
    const count = async (shared = noCache) => {
      const response = await routeIdentityRequest(new Request(`${ORIGIN}/api/stats/accounts`), env, auth, {
        cache: shared,
        fetchPage,
        fetchShard,
        readLaunchDirectory: async () => launchDirectory,
        afterResponse,
      });
      expect(response.headers.get("cache-control")).toBe("public, max-age=3600");
      expect(response.headers.get("access-control-allow-origin")).toBe(docs);
      return (await response.json()) as { accounts: number };
    };
    const before = await count(cache);
    expect(Object.keys(before)).toEqual(["accounts"]);
    const browser = createBrowser();
    await signInWithCode(browser, "counted@realms.test");
    const leaving = createBrowser();
    await signInWithCode(leaving, "leaving@realms.test");
    expect(await count()).toEqual({ accounts: before.accounts + 2 });
    await env.DB.prepare("INSERT INTO account_deletions (realms_id, deleted_at) VALUES (?, 1)")
      .bind((await leaving.session())!.user.realmsId)
      .run();
    expect(await count()).toEqual({ accounts: before.accounts + 1 });
    expect(await count(cache)).toEqual(before);

    const stranger = createBrowser();
    const realmsId = (await browser.session())!.user.realmsId;
    for (const path of [`/api/profiles/${realmsId}`, "/api/profiles?accounts=0x1", "/api/directory"])
      expect((await stranger.request(path)).headers.get("access-control-allow-origin")).toBe(docs);
    expect((await stranger.request("/api/shares/friends")).headers.get("access-control-allow-origin")).toBeNull();
  });

  it("keeps an account's opening progress as sets that any device can add to again, and shows it to its owner only", async () => {
    const browser = createBrowser();
    await signInWithCode(browser, "opening@realms.test");
    const add = (body: unknown) => browser.request(`/api/opening?season=${SEASON_ONE}`, { body });

    expect(await (await browser.request(`/api/opening?season=${SEASON_ONE}`)).json()).toEqual({
      reached: [],
      seen: [],
    });
    expect(await (await add({ reached: ["launch", "barracks"], seen: ["launch"] })).json()).toEqual({
      reached: ["barracks", "launch"],
      seen: ["launch"],
    });
    expect(await (await add({ reached: ["barracks", "fight"] })).json()).toEqual({
      reached: ["barracks", "fight", "launch"],
      seen: ["launch"],
    });
    expect((await add({ reached: ["Not A Name"] })).status).toBe(400);
    expect((await add({ seen: ["tutorial:skipped"] })).status).toBe(400);
    expect((await add({ seen: "launch" })).status).toBe(400);
    const hyphenatedKeys = ["tutorial-skipped", "day-end", "season0-welcome", "daily-quest", "site-alert"];
    const saved = await add({ reached: hyphenatedKeys, seen: hyphenatedKeys });
    expect(saved.status).toBe(200);
    const body = (await saved.json()) as { reached: string[]; seen: string[] };
    expect(body.seen).toEqual(expect.arrayContaining(hyphenatedKeys));
    expect((await createBrowser().request("/api/opening")).status).toBe(401);
  });

  it("starts each season's lessons unseen, keeps the account's own prompts across seasons, and never reads older rows", async () => {
    const browser = createBrowser();
    await signInWithCode(browser, "opening-seasons@realms.test");
    const owner = (await browser.session())!.user.realmsId;
    await env.DB.prepare(
      `INSERT INTO "opening_progress" ("owner", "season", "moment", "kind") VALUES (?, '', 'barracks', 'seen')`,
    )
      .bind(owner)
      .run();
    const inSeason = (season: string, body?: unknown) => browser.request(`/api/opening?season=${season}`, { body });

    expect(
      await (
        await inSeason(SEASON_ONE, { reached: ["barracks"], seen: ["barracks", "tutorial-skipped", "alerts-popup"] })
      ).json(),
    ).toEqual({
      reached: ["barracks"],
      seen: ["alerts-popup", "barracks", "tutorial-skipped"],
    });
    expect(await (await inSeason(SEASON_TWO)).json()).toEqual({ reached: [], seen: ["alerts-popup"] });
    expect(await (await browser.request("/api/opening")).json()).toEqual({ reached: [], seen: ["alerts-popup"] });

    const [firstOpen, secondOpen] = GAME_OPENS;
    await inSeason(SEASON_ONE, { reached: [firstOpen] });
    expect(await (await inSeason(SEASON_TWO, { reached: [secondOpen] })).json()).toEqual({
      reached: [firstOpen, secondOpen],
      seen: ["alerts-popup"],
    });
    expect(await (await inSeason(SEASON_ONE)).json()).toEqual({
      reached: ["barracks", firstOpen, secondOpen],
      seen: ["alerts-popup", "barracks", "tutorial-skipped"],
    });

    const newestNote = whatsNewLine("2026-12-08");
    const gift = giftLine(1, 0xabcn);
    await inSeason(SEASON_ONE, { seen: [newestNote, gift] });
    expect(await (await browser.request("/api/opening")).json()).toEqual({
      reached: [firstOpen, secondOpen],
      seen: ["alerts-popup", gift, newestNote],
    });

    const unseasoned = await browser.request("/api/opening", { body: { seen: ["barracks"] } });
    expect([unseasoned.status, await unseasoned.json()]).toEqual([400, { error: "season_required" }]);
    expect((await inSeason("season-one")).status).toBe(400);
    expect(await (await inSeason(SEASON_TWO)).json()).toEqual({
      reached: [firstOpen, secondOpen],
      seen: ["alerts-popup", gift, newestNote],
    });
  });

  it("keeps each account's Order once the season has started, changed only to another Order of its Aspect, and counts every Order's members", async () => {
    seasonPhases = seasonFrom(Date.now() - 1_000, 7);
    const first = createBrowser();
    await signInWithCode(first, "order-one@realms.test");
    const second = createBrowser();
    await signInWithCode(second, "order-two@realms.test");
    const choose = (browser: typeof first, body: unknown) => browser.request("/api/order-intent", { body });

    expect(await (await first.request("/api/order-intent")).json()).toEqual({ order: null, members: {} });
    expect(await (await choose(first, { order: 4 })).json()).toEqual({ order: 4, members: { 4: 1 } });
    expect(await (await choose(second, { order: 4 })).json()).toEqual({ order: 4, members: { 4: 2 } });
    expect(await (await choose(first, { order: 5 })).json()).toEqual({ order: 5, members: { 4: 1, 5: 1 } });
    const otherAspect = await choose(first, { order: 16 });
    expect([otherAspect.status, await otherAspect.json()]).toEqual([409, { error: "aspect_chosen" }]);
    expect(await (await second.request("/api/order-intent")).json()).toEqual({ order: 4, members: { 4: 1, 5: 1 } });
    expect((await choose(first, { order: 17 })).status).toBe(400);
    expect((await choose(first, { order: 0 })).status).toBe(400);
    expect((await choose(first, { order: "4" })).status).toBe(400);
    expect((await createBrowser().request("/api/order-intent")).status).toBe(401);
    seasonPhases = comingSeason();
  });

  it("lets an account change its Order to any Aspect's until the season starts, and only within its Aspect from the start", async () => {
    const player = createBrowser();
    await signInWithCode(player, "order-change@realms.test");
    const choose = (body: unknown) => player.request("/api/order-intent", { body });
    seasonPhases = seasonFrom(Date.now() + 3_600_000);
    expect(await (await choose({ order: 4 })).json()).toMatchObject({ order: 4 });
    expect(await (await choose({ order: 16 })).json()).toMatchObject({ order: 16 });
    seasonPhases = seasonFrom(Date.now() - 1_000);
    const afterStart = await choose({ order: 4 });
    expect([afterStart.status, await afterStart.json()]).toEqual([409, { error: "aspect_chosen" }]);
    expect(await (await player.request("/api/order-intent")).json()).toMatchObject({ order: 16 });
    seasonPhases = comingSeason();
  });

  it("starts every season's picks afresh: a pick of the season before neither counts nor binds, and a changed pick keeps its first time", async () => {
    const veteran = createBrowser();
    await signInWithCode(veteran, "two-seasons@realms.test");
    const { realmsId } = (await veteran.session())!.user;
    const choose = (body: unknown) => veteran.request("/api/order-intent", { body });
    const pick = () =>
      env.DB.prepare(`SELECT "order", "season", "chosen_at" FROM "order_intents" WHERE "owner" = ?`)
        .bind(realmsId)
        .first<{ order: number; season: number; chosen_at: number }>();
    seasonPhases = seasonFrom(Date.now() - 1_000, 20);
    expect(await (await choose({ order: 4 })).json()).toEqual({ order: 4, members: { 4: 1 } });
    await env.DB.prepare(`UPDATE "order_intents" SET "chosen_at" = 5 WHERE "owner" = ?`).bind(realmsId).run();

    seasonPhases = seasonFrom(Date.now() + 3_600_000, 21);
    expect(await (await veteran.request("/api/order-intent")).json()).toEqual({ order: null, members: {} });
    expect(await (await choose({ order: 16 })).json()).toEqual({ order: 16, members: { 16: 1 } });
    const registered = await pick();
    expect(registered).toMatchObject({ order: 16, season: 21 });
    expect(registered!.chosen_at).toBeGreaterThan(5);

    await env.DB.prepare(`UPDATE "order_intents" SET "chosen_at" = 6 WHERE "owner" = ?`).bind(realmsId).run();
    expect(await (await choose({ order: 4 })).json()).toEqual({ order: 4, members: { 4: 1 } });
    expect(await pick()).toEqual({ order: 4, season: 21, chosen_at: 6 });
    seasonPhases = comingSeason();
  });

  it("takes no pick while the calendar names no season", async () => {
    const player = createBrowser();
    await signInWithCode(player, "no-season@realms.test");
    seasonPhases = [];
    const refused = await player.request("/api/order-intent", { body: { order: 4 } });
    expect([refused.status, await refused.json()]).toEqual([409, { error: "no_season" }]);
    expect(await (await player.request("/api/order-intent")).json()).toEqual({ order: null, members: {} });
    seasonPhases = comingSeason();
  });

  it("credits through the relay's operator binding only with the operator token, passing each body and refusal through unchanged", async () => {
    const credit = (route: string, body: unknown, token = OPERATOR_TOKEN) =>
      createBrowser().request(`/api/operator/credits/${route}`, { body, token });
    const label = "S1 playtest";
    const fragments = { chainId: "0x1", gameId: 7, realmsId: "0x2", id: "s1-playtest:fragments:ada", amount: 100 };
    relay.mockClear();
    expect((await credit("fragments", fragments, "wrong-token")).status).toBe(401);
    expect((await credit("fragments", fragments, "")).status).toBe(401);
    expect((await credit("tickets", fragments)).status).toBe(404);
    expect(relay).not.toHaveBeenCalled();
    relay.mockResolvedValueOnce(Response.json({ id: "0x77" }));
    expect((await credit("fragments", fragments)).status).toBe(400);
    const paid = await credit("fragments", { ...fragments, label });
    expect([paid.status, await paid.json()]).toEqual([200, { id: "0x77" }]);
    relay.mockResolvedValueOnce(Response.json({ error: "pack_already_claimed" }, { status: 409 }));
    const pack = { chainId: "0x1", gameId: 7, realmsId: "0x2", id: "s1-playtest:welcome:ada", packId: "Welcome" };
    const claimed = await credit("pack", { ...pack, label });
    expect([claimed.status, await claimed.json()]).toEqual([409, { error: "pack_already_claimed" }]);
    const seal = { chainId: "0x1", gameId: 7, realmsId: "0x2", id: "s1-playtest:seal:ada" };
    expect((await credit("direct-seal", { ...seal, label })).status).toBe(200);
    expect(relay.mock.calls).toEqual([
      ["creditFragments", fragments],
      ["creditPack", pack],
      ["grantDirectSeal", seal],
    ]);
  });

  it("holds one free Seal code on an account: case-blind, the same answer again, none from a taken, expired or unknown code, a code issued under the legacy hash, no code spent on an account that has the Seal, and three tries a minute", async () => {
    const listedGames = "https://devices.realms.test/games";
    heralds.set(listedGames, { chain: CHAIN_ID, games: [] });
    onTestFinished(() => void heralds.delete(listedGames));
    const mintPlaytest = async () => {
      const response = await createBrowser().request("/api/operator/seal-codes", {
        body: { label: "playtest", count: 3, expiresAt: null },
        token: OPERATOR_TOKEN,
      });
      expect(response.status).toBe(201);
      return ((await response.json()) as { codes: string[] }).codes;
    };
    const codes = await mintPlaytest();
    expect(await mintPlaytest()).toEqual(codes);
    const [alpha, brave, charm] = codes as [string, string, string];
    const legacyHash = async (code: string) => (await sealCodeHashes(code, env.BETTER_AUTH_SECRET)).legacy;
    await env.DB.prepare('INSERT INTO "seal_codes" ("code_hash", "label", "expires_at") VALUES (?, ?, 1), (?, ?, NULL)')
      .bind(await legacyHash("LATE2345"), "playtest", await legacyHash("KEEP2345"), "playtest")
      .run();
    const player = async (name: string) => {
      const browser = createBrowser();
      await signInWithCode(browser, `${name}@realms.test`);
      const redeem = async (code: unknown) => {
        const response = await browser.request("/api/seal-code", { body: { code } });
        return [response.status, await response.json()];
      };
      const held = async () => (await browser.request("/api/seal-code")).json();
      return { redeem, held, realmsId: (await browser.session())!.user.realmsId };
    };
    const first = await player("seal-one");
    const second = await player("seal-two");
    const third = await player("seal-three");
    const fourth = await player("seal-four");
    const fifth = await player("seal-five");

    expect(await first.held()).toEqual({ held: false });
    expect(await first.redeem(` ${alpha.toLowerCase()} `)).toEqual([200, { held: true, granted: "seal" }]);
    expect(await first.redeem(alpha)).toEqual([200, { held: true, redeemed: { kind: "seal", queued: false } }]);
    expect(await first.redeem(brave)).toEqual([409, { error: "seal_already_held" }]);
    expect(await first.held()).toEqual({ held: true });
    expect(await second.redeem(alpha)).toEqual([410, { error: "code_unavailable" }]);
    expect(await second.held()).toEqual({ held: false });
    expect(await second.redeem(brave)).toEqual([200, { held: true, granted: "seal" }]);
    expect(await third.redeem("LATE2345")).toEqual([410, { error: "code_unavailable" }]);
    expect(await third.redeem("UNKN2345")).toEqual([410, { error: "code_unavailable" }]);
    expect(await third.redeem("NOPE")).toEqual([400, { error: "invalid_code" }]);
    expect(await third.redeem(charm)).toEqual([429, { error: "too_many_attempts" }]);
    expect(await fourth.redeem(42)).toEqual([400, { error: "invalid_code" }]);
    expect(await fourth.redeem("KEEP-2345")).toEqual([200, { held: true, granted: "seal" }]);
    expect(await fifth.redeem(charm)).toEqual([200, { held: true, granted: "seal" }]);
    expect((await createBrowser().request("/api/seal-code")).status).toBe(401);
  });

  it("saves preferences by revision, caps devices per account and revokes a device only with its token", async () => {
    const browser = createBrowser();
    await signInWithCode(browser, "preferences@realms.test");
    const owner = (await browser.session())!.user.realmsId;

    const save = (revision: number) =>
      browser.request("/api/notifications/preferences", {
        body: { owner, choices: { "guard-fell": false }, revision },
      });
    expect(((await (await save(0)).json()) as { revision: number }).revision).toBe(1);
    expect((await save(0)).status).toBe(409);

    const device = (index: number) => {
      const id = `00000000-0000-4000-8000-${index.toString().padStart(12, "0")}`;
      const subscription = {
        endpoint: `https://fcm.googleapis.com/fcm/send/device-${index}`,
        keys: { p256dh: "B".repeat(87), auth: "A".repeat(22) },
      };
      return { owner, id, token: id.replace("4000", "4001"), subscription };
    };
    for (let index = 0; index < 10; index++) {
      expect((await browser.request("/api/notifications/push/subscribe", { body: device(index) })).status).toBe(200);
    }
    const eleventh = await browser.request("/api/notifications/push/subscribe", { body: device(10) });
    expect(await eleventh.json()).toEqual({ error: "subscription_limit" });

    const first = device(0);
    const status = async () =>
      (
        (await (await browser.request("/api/notifications/push/status", { body: { owner, id: first.id } })).json()) as {
          registered: boolean;
        }
      ).registered;
    await createBrowser().request("/api/notifications/push/revoke", { body: { id: first.id, token: device(1).token } });
    expect(await status()).toBe(true);
    await createBrowser().request("/api/notifications/push/revoke", { body: { id: first.id, token: first.token } });
    expect(await status()).toBe(false);
  });

  it("lists the shard's live games, its settled ones in a paged history, a player's standing when asked, names the shard while it cannot be read, refuses another guardian's shard, and lists a replacing shard", async () => {
    const operator = createBrowser();
    const register = (url: string) =>
      operator.request("/api/directory/shard", { method: "PUT", body: { url }, token: OPERATOR_TOKEN });
    const game = (gameId: number, name: string) => ({
      game_id: gameId,
      name,
      status: "Running",
      slotId: null,
    });
    const settled = (gameId: number, name: string, endAt: number) => ({
      ...game(gameId, name),
      status: "Settled",
      slotId: null,
      clock: { end_at: endAt },
    });
    const live = { ...game(1, "calendar-season"), clock: { end_at: 900 } };
    launchDirectory = {
      chains: [{ chainId: "0xa", games: [1, 3, 4, 5].map((gameId) => ({ gameId, slotId: null })) }],
    };
    heralds.set("https://shard-a.test/manifest", shardManifest("0xa"));
    expect(await (await register("https://shard-a.test")).json()).toEqual({
      shard: { url: "https://shard-a.test", chainId: "0xa" },
    });
    heralds.set("https://shard-f.test/manifest", { ...shardManifest("0xf"), guardianPublicKey: "0x5eed" });
    expect(await (await register("https://shard-f.test")).json()).toEqual({ error: "account_identity_differs" });

    const list = async (query = "") =>
      ((await (await createBrowser().request(`/api/directory${query}`)).json()) as { shard: unknown }).shard;
    expect(await list()).toEqual({
      url: "https://shard-a.test",
      chainId: "0xa",
      games: null,
      manifest: null,
      error: "unavailable",
    });

    heralds.set("https://shard-a.test/games", {
      chain: "0xa",
      games: [
        live,
        game(2, "harness-game"),
        game(3, "blitz-slot"),
        settled(4, "a-first", 100),
        settled(5, "a-last", 300),
      ],
    });
    const listed = {
      url: "https://shard-a.test",
      chainId: "0xa",
      manifest: { ...shardManifest("0xa"), chainId: normalizeStarknetAddress("0xa") },
      games: [live, game(3, "blitz-slot")],
    };
    expect(await list()).toEqual(listed);

    const standing = {
      registered: true,
      settled: false,
      roster_wallet: null,
      held_realm_id: null,
      has_home_source: false,
      taken_realm_ids: [],
      fragments: null,
      ancient_seal: false,
      structures: [],
    };
    heralds.set("https://shard-a.test/games?player=0xabc", {
      chain: "0xa",
      games: [
        { ...live, player_state: standing },
        { ...game(2, "harness-game"), player_state: standing },
        { ...game(3, "blitz-slot"), player_state: standing },
        { ...settled(4, "a-first", 100), player_state: { ...standing, registered: false } },
        { ...settled(5, "a-last", 300), player_state: standing },
      ],
    });
    expect(await list("?player=0xabc")).toEqual({
      ...listed,
      games: [
        { ...live, player_state: standing },
        { ...game(3, "blitz-slot"), player_state: standing },
      ],
    });
    expect(await list()).toEqual(listed);
    expect((await createBrowser().request("/api/directory?player=nobody")).status).toBe(400);

    const history = async (query: string) =>
      (await (await createBrowser().request(`/api/directory/history${query}`)).json()) as {
        games: { name: string; chainId: string; shardUrl: string }[];
        next: string | null;
        failures: { url: string }[];
      };
    const first = await history("?limit=1");
    expect(first.games.map(({ name, chainId, shardUrl }) => [name, chainId, shardUrl])).toEqual([
      ["a-last", "0xa", "https://shard-a.test"],
    ]);
    expect(first.next).toBe("300:0xa:5");
    const second = await history(`?limit=1&cursor=${first.next}`);
    expect(second.games.map(({ name }) => name)).toEqual(["a-first"]);
    expect(second.next).toBeNull();
    expect(second.failures).toEqual([]);
    expect((await history("?player=0xabc")).games.map(({ name }) => name)).toEqual(["a-last"]);
    heralds.delete("https://shard-a.test/games?player=0xabc");
    expect(await history("?player=0xabc")).toEqual({
      games: [],
      next: null,
      failures: [{ url: "https://shard-a.test", error: "unavailable" }],
    });
    for (const query of ["?limit=0", "?limit=101", "?cursor=bogus", "?player=nobody"]) {
      expect((await createBrowser().request(`/api/directory/history${query}`)).status).toBe(400);
    }

    heralds.set("https://shard-e.test/manifest", shardManifest("0xe"));
    heralds.set("https://shard-e.test/games", { chain: "0xe", games: [live] });
    launchDirectory.chains.push({ chainId: "0xe", games: [{ gameId: 1, slotId: null }] });
    expect((await register("https://shard-e.test")).status).toBe(200);
    expect(await list()).toEqual({
      url: "https://shard-e.test",
      chainId: "0xe",
      manifest: { ...shardManifest("0xe"), chainId: normalizeStarknetAddress("0xe") },
      games: [live],
    });
  });

  it("requires a signed-in account before writing a wallet-link nonce", async () => {
    const address = createWallet();
    const browser = createBrowser();
    expect((await browser.request("/api/auth/siws/nonce", { body: { address } })).status).toBe(401);
    const before = await env.DB.prepare(
      "SELECT count(*) AS count FROM verification WHERE identifier LIKE 'siws_%'",
    ).first<{ count: number }>();
    await signInWithCode(browser, "nonce-owner@realms.test");
    expect((await browser.request("/api/auth/siws/nonce", { body: { address } })).status).toBe(200);
    const after = await env.DB.prepare(
      "SELECT count(*) AS count FROM verification WHERE identifier LIKE 'siws_%'",
    ).first<{ count: number }>();
    expect(after!.count).toBe(before!.count + 1);
  });

  it("accepts the environment proof chain and rejects a different-chain proof before signature verification", async () => {
    const browser = createBrowser();
    await signInWithCode(browser, "wrong-chain-proof@realms.test");
    const address = createWallet();
    verifyAsWallet.mockClear();
    const refused = await proveWallet(browser, address, "link", "SN_SEPOLIA");
    expect(refused.status).toBe(401);
    expect(verifyAsWallet).not.toHaveBeenCalled();
    expect((await browser.session())!.user.address).toBeNull();
    expect((await proveWallet(browser, address, "link")).status).toBe(200);
    expect(verifyAsWallet.mock.calls.at(-1)![0].domain.chainId).toBe("SN_MAIN");
  });

  it("names an undeployed wallet without linking it or consuming its nonce", async () => {
    const browser = createBrowser();
    await signInWithCode(browser, "undeployed-wallet@realms.test");
    const address = createWallet();
    verifyAsWallet.mockRejectedValueOnce(new WalletNotDeployedError("Wallet is not deployed"));
    const refused = await proveWallet(browser, address, "link");
    expect(refused.status).toBe(400);
    expect(await refused.json()).toMatchObject({ code: "WALLET_NOT_DEPLOYED" });
    expect((await browser.session())!.user.address).toBeNull();
    expect(
      await env.DB.prepare("SELECT count(*) AS count FROM verification WHERE identifier = ?")
        .bind(`siws_${(await browser.session())!.user.realmsId}_0x${BigInt(address).toString(16)}`)
        .first<number>("count"),
    ).toBe(1);
  });

  it("refuses to link a wallet that already belongs to another Realms account", async () => {
    const { wallet } = await playerWithWallet("holder@realms.test");

    const other = createBrowser();
    await signInWithCode(other, "other@realms.test");
    const refused = await proveWallet(other, wallet, "link");
    expect(refused.status).toBe(409);
    expect(((await refused.json()) as { message: string }).message).toBe("WALLET_LINKED_ELSEWHERE");
    expect((await other.session())?.user.address ?? null).toBeNull();
  });

  it("reads the account from the database on every session, whichever device changed it", async () => {
    const firstDevice = createBrowser();
    await signInWithCode(firstDevice, "two-devices@realms.test");
    const secondDevice = createBrowser();
    await signInWithCode(secondDevice, "two-devices@realms.test");
    expect((await secondDevice.session())?.user.address ?? null).toBeNull();

    const wallet = createWallet();
    expect((await proveWallet(firstDevice, wallet, "link")).status).toBe(200);
    // The second device signed in before the link; linking the same wallet there is the account's own wallet.
    expect((await proveWallet(secondDevice, wallet, "link")).status).toBe(200);
    for (const device of [firstDevice, secondDevice]) {
      expect(BigInt((await device.session())?.user.address ?? 0)).toBe(BigInt(wallet));
    }

    expect((await firstDevice.request("/api/auth/update-user", { body: { name: "Two Devices" } })).status).toBe(200);
    expect((await secondDevice.session())?.user.name).toBe("Two Devices");
  });

  // Measured at 2.5–3.2s, this wallet lifecycle exceeds 5s under suite contention.
  it("keeps one wallet per account: unlinking frees it, and a new link replaces the account's wallet", async () => {
    const { wallet: first } = await playerWithWallet("first-holder@realms.test");
    const holder = createBrowser();
    await signInWithCode(holder, "first-holder@realms.test");
    const other = createBrowser();
    await signInWithCode(other, "second-holder@realms.test");
    expect((await proveWallet(other, first, "link")).status).toBe(409);

    expect((await holder.request("/api/auth/siws/unlink", { body: { otp: await walletCode(holder) } })).status).toBe(
      200,
    );
    expect((await holder.session())?.user.address ?? null).toBeNull();
    expect((await proveWallet(other, first, "link")).status).toBe(200);

    const second = createWallet();
    expect((await proveWallet(other, second, "link")).status).toBe(200);
    expect(BigInt((await other.session())?.user.address ?? 0)).toBe(BigInt(second));
    expect((await proveWallet(holder, first, "link")).status).toBe(200);
  });

  it("keeps wallet linkage in identity without a ledger readiness state or account-link stores", async () => {
    const player = createBrowser();
    await signInWithCode(player, "identity-only-link@realms.test");
    expect((await proveWallet(player, createWallet(), "link")).status).toBe(200);
    expect((await player.session())!.user).not.toHaveProperty("ledgerLink");
    expect(
      (
        await env.DB.prepare(
          "SELECT name FROM sqlite_master WHERE name IN ('dirty_account_links','ledger_link_writes')",
        ).all()
      ).results,
    ).toEqual([]);
  });

  it("requires a fresh six-digit code from the account email for every wallet mutation", async () => {
    const browser = createBrowser();
    await signInWithCode(browser, "wallet-factor@realms.test");
    const address = createWallet();
    expect((await proveWallet(browser, address, "link")).status).toBe(200);
    expect(notices).toHaveBeenLastCalledWith(
      "wallet-factor@realms.test",
      expect.any(String),
      expect.any(String),
      "payout",
    );
    for (const otp of [undefined, "12345", "1234567", "12345678", "abcdef"]) {
      expect((await browser.request("/api/auth/siws/unlink", { body: { otp } })).status).toBe(400);
    }
    const otp = await walletCode(browser);
    expect(otp).toMatch(/^\d{6}$/);
    const wrong = otp === "000000" ? "111111" : "000000";
    expect((await browser.request("/api/auth/siws/unlink", { body: { otp: wrong } })).status).toBe(400);
    expect((await browser.session())!.user.address).not.toBeNull();
    expect((await browser.request("/api/auth/siws/unlink", { body: { otp } })).status).toBe(200);
    expect(notices).toHaveBeenLastCalledWith("wallet-factor@realms.test", null, expect.any(String), "payout");
    expect((await browser.request("/api/auth/siws/unlink", { body: { otp } })).status).toBe(400);
    const expired = await walletCode(browser);
    await env.DB.prepare("UPDATE verification SET expiresAt = ? WHERE identifier = ?")
      .bind(new Date(Date.now() - 1000).toISOString(), "sign-in-otp-wallet-factor@realms.test")
      .run();
    expect((await browser.request("/api/auth/siws/unlink", { body: { otp: expired } })).status).toBe(400);
  });

  it("blocks wallet changes after three wrong codes and accepts a freshly requested code", async () => {
    const browser = createBrowser();
    const email = "wallet-guesses@realms.test";
    await signInWithCode(browser, email);
    expect((await proveWallet(browser, createWallet(), "link")).status).toBe(200);
    const address = (await browser.session())!.user.address;
    const code = await walletCode(browser);
    const wrong = code === "000000" ? "111111" : "000000";
    const unlink = (otp: string) => browser.request("/api/auth/siws/unlink", { body: { otp } });

    for (let attempt = 0; attempt < 3; attempt += 1) expect((await unlink(wrong)).status).toBe(400);
    expect((await unlink(code)).status).toBe(403);
    expect((await browser.session())!.user.address).toBe(address);

    expect(
      (
        await browser.request("/api/auth/email-otp/send-verification-otp", {
          body: { email, type: "sign-in" },
        })
      ).status,
    ).toBe(200);
    expect((await unlink(sentCodes.get(email)!)).status).toBe(200);
    expect((await browser.session())!.user.address).toBeNull();
  });

  it("consumes one code once across concurrent changes and retries undelivered notices", async () => {
    const browser = createBrowser();
    await signInWithCode(browser, "wallet-race@realms.test");
    const otp = await walletCode(browser);
    notices.mockRejectedValueOnce(new Error("provider offline"));
    const results = await Promise.all([1, 2].map(() => browser.request("/api/auth/siws/unlink", { body: { otp } })));
    expect(results.map((r) => r.status).sort()).toEqual([200, 400]);
    expect(await env.DB.prepare("SELECT COUNT(*) AS n FROM wallet_change_notices").first<number>("n")).toBe(1);
    await Effect.runPromise(deliverWalletNotices(env.DB, notices));
    expect(await env.DB.prepare("SELECT COUNT(*) AS n FROM wallet_change_notices").first<number>("n")).toBe(0);
  });

  it("refuses a valid wallet signature made for another Realms account", async () => {
    const browser = createBrowser();
    await signInWithCode(browser, "wallet-binding@realms.test");
    const address = createWallet();
    const { nonce } = (await (await browser.request("/api/auth/siws/nonce", { body: { address } })).json()) as {
      nonce: string;
    };
    const message = buildSiwsMessage({
      address,
      chainId: environmentL2(env.ENVIRONMENT).chain,
      domain: new URL(ORIGIN).host,
      nonce,
      uri: ORIGIN,
      statement: payoutWalletStatement("0xdead"),
    });
    const { r, s } = ec.starkCurve.sign(
      typedData.getMessageHash(message as unknown as TypedData, address),
      walletKeys.get(BigInt(address).toString(16))!,
    );
    const response = await browser.request("/api/auth/siws/link", {
      body: {
        address,
        message: JSON.stringify(message),
        signature: [`0x${r.toString(16)}`, `0x${s.toString(16)}`],
        otp: await walletCode(browser),
      },
    });
    expect(response.status).toBe(401);
    expect((await browser.session())!.user.address).toBeNull();
  });

  it("exposes only the current linked wallet immediately after each change", async () => {
    const browser = createBrowser();
    await signInWithCode(browser, "wallet-link@realms.test");
    expect((await browser.session())!.user.address).toBeNull();
    const address = createWallet();
    expect((await proveWallet(browser, address, "link")).status).toBe(200);
    const user = (await browser.session())!.user;
    expect(user.address).toBeTruthy();
    expect(user).not.toHaveProperty("payoutWallet");
    expect((await proveWallet(browser, address, "link")).status).toBe(200);
    expect((await browser.session())!.user.walletLinkedAt).toBe(user.walletLinkedAt);
    expect((await proveWallet(browser, createWallet(), "link")).status).toBe(200);
    expect((await browser.session())!.user.address).not.toBe(user.address);
    expect((await browser.request("/api/auth/siws/unlink", { body: { otp: await walletCode(browser) } })).status).toBe(
      200,
    );
    expect((await browser.session())!.user.address).toBeNull();
  });

  it("keeps link history after replacement and unlink", async () => {
    const browser = createBrowser();
    await signInWithCode(browser, "wallet-history@realms.test");
    const first = createWallet();
    await proveWallet(browser, first, "link");
    const user = (await browser.session())!.user;
    // Historical interval fixture: the payment precedes the later wallet change.
    await env.DB.prepare("UPDATE wallet_link_history SET linked_at=? WHERE account=? AND replaced_at IS NULL")
      .bind(Date.now() - 172800000, user.realmsId)
      .run();
    const second = createWallet();
    await proveWallet(browser, second, "link");
    const stamps = () =>
      env.DB.prepare(
        `SELECT "walletLinkedAt" AS linked, CAST(unixepoch("updatedAt",'subsec')*1000 AS INTEGER) AS updated FROM "user" WHERE id=?`,
      )
        .bind(user.id)
        .first<{ linked: number | null; updated: number }>();
    const linked = await stamps();
    expect(linked!.linked).toBe(linked!.updated);
    await browser.request("/api/auth/siws/unlink", { body: { otp: await walletCode(browser) } });
    const unlinked = await stamps();
    expect(unlinked!.linked).toBeNull();
    expect(
      await env.DB.prepare(
        "SELECT replaced_at FROM wallet_link_history WHERE account=? ORDER BY linked_at DESC LIMIT 1",
      )
        .bind(user.realmsId)
        .first<number>("replaced_at"),
    ).toBe(unlinked!.updated);
    expect(
      await env.DB.prepare("SELECT COUNT(*) AS n FROM wallet_link_history WHERE account=?")
        .bind(user.realmsId)
        .first<number>("n"),
    ).toBe(2);
  });

  it("cannot bypass the wallet code through the generic account update", async () => {
    const browser = createBrowser();
    await signInWithCode(browser, "wallet-write-path@realms.test");
    const address = createWallet();
    expect((await proveWallet(browser, address, "link")).status).toBe(200);
    const before = (await browser.session())!.user;
    const proof = verifyAsWallet.mock.calls.at(-1)!;
    expect(
      (
        await browser.request("/api/auth/siws/link", {
          body: { address, message: JSON.stringify(proof[0]), signature: proof[1] },
        })
      ).status,
    ).toBe(400);
    await browser.request("/api/auth/update-user", { body: { address: createWallet(), walletLinkedAt: 0 } });
    const after = (await browser.session())!.user;
    expect(after.address).toBe(before.address);
    expect(after.walletLinkedAt).toBe(before.walletLinkedAt);
  });

  it("suggests a new player's display name from their Discord name, and nothing from their email", async () => {
    const byEmail = createBrowser();
    await signInWithCode(byEmail, "ser.galen+play@realms.test");
    expect((await byEmail.session())?.user.suggestedName).toBeNull();

    const discord = fakeDiscord();
    try {
      const byDiscord = createBrowser();
      await signInWithDiscord(byDiscord, {
        id: "80351110224678913",
        username: "nelly_b",
        email: "x@discord.test",
        verified: true,
      });
      expect((await byDiscord.session())?.user.suggestedName).toBe("nelly_b");
    } finally {
      discord.mockRestore();
    }
  });

  it("repairs through 0031 an email account linked to Discord where the original 0030 already ran, and its next sign-in has nothing to claim", async () => {
    const unnamed = createBrowser();
    await signInWithCode(unnamed, "old.unnamed@realms.test");
    const named = createBrowser();
    await signInWithCode(named, "old.named@realms.test");
    expect((await named.request("/api/auth/update-user", { body: { name: "oldnamed" } })).status).toBe(200);
    const linked = createBrowser();
    await signInWithCode(linked, "john.private@realms.test");
    const linkedId = (await linked.session())!.user.id;
    // Accounts made before email suggestions ended were suggested their email's local part.
    const suggest = (email: string, name: string) =>
      database.prepare(`UPDATE "user" SET "suggestedName" = ?1 WHERE "email" = ?2`).bind(name, email).run();
    await suggest("old.unnamed@realms.test", "oldunnamed");
    await suggest("old.named@realms.test", "oldnamed");
    await suggest("john.private@realms.test", "johnprivate");
    const johnOnDiscord = {
      id: "80351110224678915",
      username: "jp_rook",
      email: "john.private@realms.test",
      verified: true,
    };
    const discord = fakeDiscord();
    try {
      await signInWithDiscord(createBrowser(), {
        id: "80351110224678914",
        username: "old_rook",
        email: "rook@discord.test",
        verified: true,
      });
      // The email account signs in with Discord: the same account, now with a Discord login, still suggested its
      // email's local part.
      const viaDiscord = createBrowser();
      await signInWithDiscord(viaDiscord, johnOnDiscord);
      expect((await viaDiscord.session())?.user).toMatchObject({ id: linkedId, suggestedName: "johnprivate" });
    } finally {
      discord.mockRestore();
    }

    // Staging's history: the schema 0001–0029 leave, then 0030 as first merged (cfd96fd4a4b), which spared any account
    // with a Discord login, all recorded as applied.
    await markMigrationsApplied(database, (file) => file <= "0030_no_email_name_suggestion.sql");
    await database.exec(ORIGINAL_0030);
    expect(await suggestionOf(database, "john.private@realms.test")).toEqual({
      unnamed: 1,
      suggested: "johnprivate",
    });
    // The next deploy runs only what is pending: 0031.
    expect(await applyPendingMigrations(database, THROUGH_0031)).toEqual([THROUGH_0031]);
    const cleared = async () => {
      expect(await suggestionOf(database, "john.private@realms.test")).toEqual({ unnamed: 1, suggested: null });
      expect(await suggestionOf(database, "old.unnamed@realms.test")).toEqual({ unnamed: 1, suggested: null });
      // A Discord account not yet named cannot be told from a linked one: it picks its name too.
      expect(await suggestionOf(database, "rook@discord.test")).toEqual({ unnamed: 1, suggested: null });
      expect(await suggestionOf(database, "old.named@realms.test")).toEqual({ unnamed: 0, suggested: "oldnamed" });
    };
    await cleared();
    // A repeat deploy has nothing pending, and 0031 run again, as after a crash halfway, changes nothing.
    expect(await applyPendingMigrations(database, THROUGH_0031)).toEqual([]);
    await database.batch(
      migrationStatementsOf("0031_clear_unnamed_name_suggestions.sql").map((sql) => database.prepare(sql)),
    );
    await cleared();
    expect((await named.session())?.user.name).toBe("oldnamed");

    // The linked account's next sign-in: still unnamed (nothing named it by itself), with no suggestion for the app to
    // claim, so the app asks for a name (connect-flow.test.tsx) and the email's local part is never published.
    const again = fakeDiscord();
    try {
      const nextVisit = createBrowser();
      await signInWithDiscord(nextVisit, johnOnDiscord);
      expect((await nextVisit.session())?.user).toMatchObject({ id: linkedId, name: linkedId, suggestedName: null });
    } finally {
      again.mockRestore();
    }
  });

  it("keeps every shared link, visit and join through 0052, and then lets an Aspect invite, and only one, name no game", async () => {
    const fresh = createTestD1();
    await applyPendingMigrations(fresh, "0051_seal_codes.sql");
    const user = (id: string, realmsId: string) =>
      fresh
        .prepare(
          `INSERT INTO "user" ("id", "name", "email", "emailVerified", "createdAt", "updatedAt", "realmsId") VALUES (?1, ?1, ?1 || '@realms.test', 1, 1, 1, ?2)`,
        )
        .bind(id, realmsId);
    await fresh.batch([
      user("sharer", "0x1"),
      user("friend", "0x2"),
      fresh.prepare(
        `INSERT INTO "share_links" ("code", "sharer", "kind", "chain_id", "game_id", "moment", "created_at", "posted_at") VALUES ('DAYL1NK2', '0x1', 'frontier-day', '0x5', 7, 3, 10, 11)`,
      ),
      fresh.prepare(
        `INSERT INTO "share_visits" ("code", "browser", "at", "via") VALUES ('DAYL1NK2', 'browser-1', '2026-11-01T00:00:00.000Z', 'x')`,
      ),
      fresh.prepare(`INSERT INTO "share_joins" ("friend", "code", "joined_at") VALUES ('0x2', 'DAYL1NK2', 12)`),
    ]);

    expect(await applyPendingMigrations(fresh, "0052_season_invites.sql")).toEqual(["0052_season_invites.sql"]);
    expect((await fresh.prepare(`SELECT * FROM "share_links"`).all()).results).toEqual([
      {
        code: "DAYL1NK2",
        sharer: "0x1",
        kind: "frontier-day",
        chain_id: "0x5",
        game_id: 7,
        moment: 3,
        created_at: 10,
        posted_at: 11,
      },
    ]);
    expect((await fresh.prepare(`SELECT * FROM "share_visits"`).all()).results).toEqual([
      { code: "DAYL1NK2", browser: "browser-1", at: "2026-11-01T00:00:00.000Z", via: "x" },
    ]);
    expect((await fresh.prepare(`SELECT * FROM "share_joins"`).all()).results).toEqual([
      { friend: "0x2", code: "DAYL1NK2", joined_at: 12, activated_at: null },
    ]);

    const link = (code: string, kind: string, chainId: string | null, gameId: number | null) =>
      fresh
        .prepare(
          `INSERT INTO "share_links" ("code", "sharer", "kind", "chain_id", "game_id", "moment", "created_at") VALUES (?, '0x1', ?, ?, ?, 1, 20)`,
        )
        .bind(code, kind, chainId, gameId)
        .run();
    await link("SEASON22", "aspect", null, null);
    await expect(link("SEASON33", "aspect", null, null)).rejects.toThrow(/UNIQUE/);
    await expect(link("SEASON44", "frontier-day", null, null)).rejects.toThrow(/CHECK/);
    await expect(link("SEASON55", "aspect", "0x5", null)).rejects.toThrow(/CHECK/);
  });

  it("folds the directory to its one serving row at 0053, and to none when two chains serve", async () => {
    const directoryAfter0053 = async (rows: [url: string, chainId: string, status: string][]) => {
      const fresh = createTestD1();
      await applyPendingMigrations(fresh, "0052_season_invites.sql");
      await fresh.batch(
        rows.map(([url, chainId, status]) =>
          fresh
            .prepare(`INSERT INTO "shards" ("url", "chainId", "status", "addedAt") VALUES (?1, ?2, ?3, 1)`)
            .bind(url, chainId, status),
        ),
      );
      expect(await applyPendingMigrations(fresh, "0053_one_shard.sql")).toEqual(["0053_one_shard.sql"]);
      return (await fresh.prepare(`SELECT "slot", "chainId", "url" FROM "shards"`).all()).results;
    };
    expect(
      await directoryAfter0053([
        ["https://herald.dev.test", "0xd0", "active"],
        ["https://herald-s1.dev.test", "0x51", "active"],
      ]),
    ).toEqual([]);
    expect(
      await directoryAfter0053([
        ["https://herald.dev.test", "0xd0", "retired"],
        ["https://herald-s1.dev.test", "0x51", "draining"],
      ]),
    ).toEqual([{ slot: 1, chainId: "0x51", url: "https://herald-s1.dev.test" }]);
  });

  it("leaves 0031 nothing to change where the corrected 0030 ran, on a database brought up fresh, and again on a repeat", async () => {
    const fresh = createTestD1();
    const upTo0029 = await applyPendingMigrations(fresh, "0029_referral_browsers.sql");
    expect(upTo0029.at(-1)).toBe("0029_referral_browsers.sql");
    const accounts: [id: string, name: string, email: string, suggested: string, discord: boolean][] = [
      ["email", "email", "jane.private@realms.test", "janeprivate", false],
      ["linked", "linked", "john.private@realms.test", "johnprivate", true],
      ["discord", "discord", "rook@discord.test", "rook", true],
      ["named", "ChosenName", "named@realms.test", "named", false],
    ];
    await fresh.batch(
      accounts.flatMap(([id, name, email, suggested, discord]) => [
        fresh
          .prepare(
            `INSERT INTO "user" ("id", "name", "email", "emailVerified", "createdAt", "updatedAt", "suggestedName") VALUES (?1, ?2, ?3, 1, 1, 1, ?4)`,
          )
          .bind(id, name, email, suggested),
        ...(discord
          ? [
              fresh
                .prepare(
                  `INSERT INTO "account" ("id", "accountId", "providerId", "userId", "createdAt", "updatedAt") VALUES (?1, ?1, 'discord', ?2, 1, 1)`,
                )
                .bind(`discord-${id}`, id),
            ]
          : []),
      ]),
    );
    const cleared = async () => {
      expect(await suggestionOf(fresh, "jane.private@realms.test")).toEqual({ unnamed: 1, suggested: null });
      expect(await suggestionOf(fresh, "john.private@realms.test")).toEqual({ unnamed: 1, suggested: null });
      expect(await suggestionOf(fresh, "rook@discord.test")).toEqual({ unnamed: 1, suggested: null });
      expect(await suggestionOf(fresh, "named@realms.test")).toEqual({ unnamed: 0, suggested: "named" });
    };
    expect(await applyPendingMigrations(fresh, "0030_no_email_name_suggestion.sql")).toEqual([
      "0030_no_email_name_suggestion.sql",
    ]);
    await cleared();
    const before = (await fresh.prepare(`SELECT "id", "name", "suggestedName" FROM "user" ORDER BY "id"`).all())
      .results;
    expect(await applyPendingMigrations(fresh, THROUGH_0031)).toEqual([THROUGH_0031]);
    expect(await applyPendingMigrations(fresh, THROUGH_0031)).toEqual([]);
    await fresh.batch(
      migrationStatementsOf("0031_clear_unnamed_name_suggestions.sql").map((sql) => fresh.prepare(sql)),
    );
    expect(
      (await fresh.prepare(`SELECT "id", "name", "suggestedName" FROM "user" ORDER BY "id"`).all()).results,
    ).toEqual(before);
  });

  it("offers no way in but Discord and an emailed code", async () => {
    const stranger = createBrowser();
    for (const path of ["/api/auth/sign-in/anonymous", "/api/auth/siws/verify", "/api/auth/siws/recover"]) {
      expect((await stranger.request(path, { body: {} })).status).toBe(404);
    }
    expect((await stranger.request("/api/auth/passkey/generate-authenticate-options")).status).toBe(404);
    expect(await stranger.session()).toBeNull();
  });
});

// The proof that no bot shares a player's Realms id is domain separation, not a search: a player's id is Poseidon over a
// serialized ByteArray, which is never fewer than three felts ([data_len, ...data, pending_word, pending_word_len]),
// and a bot's is Poseidon over exactly two, ['REALMS_BOT', label]. Distinct inputs, so a shared id would be a Poseidon
// collision. This test pins both input shapes so a change to either derivation breaks it.
describe("bot and player Realms ids", () => {
  it("are derived from inputs of different lengths, so they never coincide", () => {
    for (const userId of ["", "a", crypto.randomUUID().replaceAll("-", ""), "x".repeat(31), "x".repeat(62)]) {
      expect(CallData.compile(byteArray.byteArrayFromString(userId)).length).toBeGreaterThanOrEqual(3);
    }
    const tag = `0x${Buffer.from("REALMS_BOT").toString("hex")}`;
    expect(botRealmsId("0xb07")).toBe(`0x${BigInt(hash.computePoseidonHashOnElements([tag, "0xb07"])).toString(16)}`);
    expect(botRealmsId("0xb07")).not.toBe(realmsIdOf("0xb07"));
  });
});

// Cairo fixes the Realms id and device-change vectors; the SDK derives the account address from the released class.
describe("the account's own arithmetic", () => {
  it("agrees with Cairo on the Realms id, the guardian message and the account address", () => {
    const realmsId = realmsIdOf("0x5a3c");
    expect(realmsId).toBe("0x734aaebc35ab0e92e58e896fd0ba9cbd02df71fb4eeac417c062061bfeb4c27");
    expect(
      deviceChangeHash({ chainId: CHAIN_ID, account: "0x1234", action: "REVOKE", deviceKey: "0xabc", counter: 7 }),
    ).toBe("0x6391ae16e59af5b3e7a103409189beb1ef6ac55e4a9e2c0e02898f6b7cb390a");
    expect(realmsAccountAddress(realmsId, SEASON_ONE_ACCOUNT_CLASS_HASH, ec.starkCurve.getStarkKey(GUARDIAN_KEY))).toBe(
      "0x3b5a624d64098f9369e61f21d89fc5a0bf2bd3137e7123f53234db67c8af69",
    );
  });
});

describe("default wallet", () => {
  /** A passkey as the browser makes it: its id and its P-256 public key as a SubjectPublicKeyInfo, base64url. */
  const makePasskey = () => {
    const { publicKey, privateKey } = generateKeyPairSync("ec", { namedCurve: "P-256" });
    return {
      privateKey,
      credentialId: Buffer.from(crypto.getRandomValues(new Uint8Array(16))).toString("base64url"),
      publicKey: Buffer.from(publicKey.export({ format: "der", type: "spki" })).toString("base64url"),
      x: `0x${BigInt(`0x${Buffer.from(publicKey.export({ format: "jwk" }).x!, "base64url").toString("hex")}`).toString(16)}`,
    };
  };
  const newPlayer = async () => {
    const browser = createBrowser();
    await signInWithCode(browser, `wallet-${crypto.randomUUID()}@realms.test`);
    return browser;
  };
  const create = (browser: ReturnType<typeof createBrowser>, body: Record<string, unknown>) =>
    browser.request("/api/auth/wallet/default", { body });
  const withWallet = async () => {
    const browser = await newPlayer();
    const passkey = makePasskey();
    const created = await create(browser, {
      passkey: { credentialId: passkey.credentialId, publicKey: passkey.publicKey },
    });
    expect(created.status).toBe(200);
    const { wallet } = (await created.json()) as { wallet: { address: string } };
    return { browser, passkey, wallet };
  };
  const LORDS = "0x124aeb495b947201f5fac96fd1138e326ad86195b98df6dec9009158a533b49";
  const transfer = { contractAddress: LORDS, entrypoint: "transfer", calldata: ["0x5", "0x64", "0x0"] };
  const executionFor = (calls = [transfer], nonce = "0x99") =>
    outsideExecution.getTypedData(
      encodeChainName(environmentL2(env.ENVIRONMENT).chain),
      { caller: "0x414e595f43414c4c4552", execute_after: 1, execute_before: 1_900_000_000 },
      nonce,
      calls,
      "2",
    );

  it("is made from the player's passkey at the Ready 0.5 address and written as the payout wallet", async () => {
    notices.mockClear();
    const { browser, passkey, wallet } = await withWallet();
    const { user } = (await browser.session())!;
    const expected = defaultWalletDeployment(
      { origin: ORIGIN, rpId: new URL(ORIGIN).hostname, publicKeyX: passkey.x },
      await env.GUARDIAN.publicKey(),
      user.realmsId,
    );
    expect(wallet.address).toBe(expected.address);
    expect(user.address).toBe(expected.address);
    expect(notices).toHaveBeenCalledWith(user.email, expected.address, expect.any(String), "payout");
    const history = await env.DB.prepare(
      "SELECT wallet FROM wallet_link_history WHERE account = ? AND replaced_at IS NULL",
    )
      .bind(user.realmsId)
      .first<{ wallet: string }>();
    expect(history?.wallet).toBe(expected.address);
    const read = (await (await browser.request("/api/auth/wallet/default")).json()) as { wallet: unknown };
    expect(read.wallet).toEqual({
      address: expected.address,
      credentialId: passkey.credentialId,
      publicKeyX: passkey.x,
      origin: ORIGIN,
      rpId: new URL(ORIGIN).hostname,
      coSignerReplacement: null,
    });
  });

  it("answers a retry, even with another passkey, with the first wallet", async () => {
    const { browser, wallet } = await withWallet();
    const again = makePasskey();
    const retried = await create(browser, {
      passkey: { credentialId: again.credentialId, publicKey: again.publicKey },
    });
    expect(((await retried.json()) as { wallet: { address: string } }).wallet.address).toBe(wallet.address);
  });

  /** Ages the browser's session past the minutes a sign-in vouches for a first wallet. */
  const ageSignIn = async (browser: ReturnType<typeof createBrowser>) => {
    const { user } = (await browser.session())!;
    await env.DB.prepare(`UPDATE session SET "createdAt" = ? WHERE "userId" = ?`)
      .bind(new Date(Date.now() - 11 * 60 * 1000).toISOString(), user.id)
      .run();
  };
  const signedBy = (passkey: ReturnType<typeof makePasskey>, digest: string) => {
    const rpId = new URL(ORIGIN).hostname;
    const authenticatorData = Buffer.concat([
      createHash("sha256").update(rpId).digest(),
      Buffer.from([0x1d, 0, 0, 0, 0]),
    ]);
    const challenge = Buffer.from(passkeyChallenge(digest)).toString("base64url");
    const clientDataJSON = Buffer.from(
      `{"type":"webauthn.get","challenge":"${challenge}","origin":"${ORIGIN}","crossOrigin":false}`,
    );
    const signed = Buffer.concat([authenticatorData, createHash("sha256").update(clientDataJSON).digest()]);
    return passkeyOwnerSignature({ origin: ORIGIN, rpId, publicKeyX: passkey.x }, digest, {
      authenticatorData,
      clientDataJSON,
      signature: sign("sha256", signed, passkey.privateKey),
    });
  };
  const waiting = { status: "waiting", readyAt: 1_900_000_000, newOwner: "0x1" } as const;
  const noEscape = { status: "none", readyAt: null, newOwner: null } as const;
  const passkeyBody = (passkey: ReturnType<typeof makePasskey>) => ({
    credentialId: passkey.credentialId,
    publicKey: passkey.publicKey,
  });

  it("takes an emailed code once the sign-in is more than minutes old, as any wallet change does", async () => {
    const browser = await newPlayer();
    await ageSignIn(browser);
    const passkey = makePasskey();
    const stale = await create(browser, { passkey: passkeyBody(passkey) });
    expect(stale.status).toBe(403);
    expect(((await stale.json()) as { message: string }).message).toBe("CODE_REQUIRED");
    expect((await browser.session())!.user.address ?? null).toBeNull();
    const linked = await create(browser, { passkey: passkeyBody(passkey), otp: await walletCode(browser) });
    expect(linked.status).toBe(200);
    const { wallet } = (await linked.json()) as { wallet: { address: string; publicKeyX: string } };
    expect(wallet.publicKeyX).toBe(passkey.x);
    expect((await browser.session())!.user.address).toBe(wallet.address);
  });

  it("keeps nothing of a passkey refused for want of a code, so a stolen session cannot plant one", async () => {
    const browser = await newPlayer();
    await ageSignIn(browser);
    // Someone holding the session cookie, but not the inbox, offers their own passkey.
    const planted = await create(browser, { passkey: passkeyBody(makePasskey()) });
    expect(planted.status).toBe(403);
    expect(
      ((await (await browser.request("/api/auth/wallet/default")).json()) as { wallet: unknown }).wallet,
    ).toBeNull();
    // The owner, with the code, makes the wallet from their own passkey.
    const owner = makePasskey();
    const made = await create(browser, { passkey: passkeyBody(owner), otp: await walletCode(browser) });
    expect(((await made.json()) as { wallet: { publicKeyX: string } }).wallet.publicKeyX).toBe(owner.x);
  });

  it("never replaces a linked wallet without a code", async () => {
    const browser = createBrowser();
    await signInWithCode(browser, `linked-${crypto.randomUUID()}@realms.test`);
    const linked = createWallet();
    expect((await proveWallet(browser, linked, "link")).status).toBe(200);
    const passkey = makePasskey();
    const refused = await create(browser, {
      passkey: { credentialId: passkey.credentialId, publicKey: passkey.publicKey },
    });
    expect(refused.status).toBe(400);
    expect(((await refused.json()) as { message: string }).message).toBe("WALLET_ALREADY_LINKED");
    expect(BigInt((await browser.session())!.user.address!)).toBe(BigInt(linked));
  });

  it("refuses a public key that is not P-256", async () => {
    const browser = await newPlayer();
    const refused = await create(browser, { passkey: { credentialId: "abc", publicKey: "AAAA" } });
    expect(((await refused.json()) as { message: string }).message).toBe("PASSKEY_INVALID");
  });

  it("sponsors a send of one transfer of a wallet token, deploying the wallet with its first, and builds any other send paid by the wallet with its fee", async () => {
    const { browser, passkey, wallet } = await withWallet();
    const { user } = (await browser.session())!;
    paymaster.build.mockResolvedValueOnce(built(executionFor()));
    const first = await browser.request("/api/auth/wallet/default/build", { body: { calls: [transfer] } });
    expect(await first.json()).toEqual({ typedData: JSON.parse(JSON.stringify(executionFor())), fee: null });
    expect(paymaster.build).toHaveBeenLastCalledWith(
      wallet.address,
      [transfer],
      defaultWalletDeployment(
        { origin: ORIGIN, rpId: new URL(ORIGIN).hostname, publicKeyX: passkey.x },
        await env.GUARDIAN.publicKey(),
        user.realmsId,
      ),
      "sponsor",
    );
    const fee = { estimated: "0x6d5e1a3a2b8c0000", max: "0x7e4a18b6f2a40000" };
    isDeployed.mockResolvedValueOnce(true);
    paymaster.build.mockResolvedValueOnce(built(executionFor([transfer, transfer]), fee));
    const paid = await browser.request("/api/auth/wallet/default/build", { body: { calls: [transfer, transfer] } });
    expect(((await paid.json()) as { fee: unknown }).fee).toEqual(fee);
    expect(paymaster.build).toHaveBeenLastCalledWith(wallet.address, [transfer, transfer], null, "wallet");
    const elsewhere = { contractAddress: "0x5ca1ab1e", entrypoint: "transfer", calldata: ["0x5"] };
    isDeployed.mockResolvedValueOnce(true);
    paymaster.build.mockResolvedValueOnce(built(executionFor([elsewhere]), fee));
    await browser.request("/api/auth/wallet/default/build", { body: { calls: [elsewhere] } });
    expect(paymaster.build).toHaveBeenLastCalledWith(wallet.address, [elsewhere], null, "wallet");
    paymaster.build.mockReset();
  });

  it("sponsors a convert of the wallet's tokens through Ekubo's router, and builds a shop payment in STRK at the wallet's fee", async () => {
    const { browser, wallet } = await withWallet();
    isDeployed.mockResolvedValue(true);
    try {
      const { eth, strk, usdc } = MAINNET_TOKENS;
      const pool = (token: string) => ({
        token0: usdc.address,
        token1: token,
        fee: 1n,
        tickSpacing: 200n,
        extension: "0x0",
      });
      const calls = convertCalls(
        [eth, strk].map(({ address }) => ({
          token: address,
          amount: 1_000n,
          minimum: 1n,
          routes: [{ pools: [pool(address)], amountIn: 1_000n }],
        })),
        usdc.address,
      );
      paymaster.build.mockResolvedValueOnce(built(executionFor()));
      const convert = await browser.request("/api/auth/wallet/default/build", { body: { calls } });
      expect(convert.status).toBe(200);
      expect(paymaster.build).toHaveBeenLastCalledWith(wallet.address, calls, null, "sponsor");
      const lordsWei = 803n * 10n ** 18n;
      const payment = [
        ...lordsPurchaseCalls(
          { sellToken: strk.address, lordsWei, slippageBps: 50n },
          [{ pools: [pool(strk.address)], lordsWei }],
          64n * 10n ** 18n,
        ),
        { contractAddress: LORDS, entrypoint: "transfer", calldata: ["0x7a57", "0x2b5e3af16b1880000", "0x0"] },
        { contractAddress: LORDS, entrypoint: "transfer", calldata: ["0x5e1f", "0x22b1c8c1227a0000", "0x0"] },
      ];
      paymaster.build.mockResolvedValueOnce(built(executionFor(payment)));
      const paid = await browser.request("/api/auth/wallet/default/build", { body: { calls: payment } });
      expect(paid.status).toBe(200);
      expect(paymaster.build).toHaveBeenLastCalledWith(wallet.address, payment, null, "wallet");
    } finally {
      isDeployed.mockResolvedValue(false);
      paymaster.build.mockReset();
    }
  });

  it("answers a build the paymaster refuses (too little LORDS for its fee) as proven not sent", async () => {
    const { browser } = await withWallet();
    paymaster.build.mockRejectedValueOnce(new PaymasterRefusedError("u256_sub Overflow"));
    const refused = await browser.request("/api/auth/wallet/default/build", { body: { calls: [transfer] } });
    expect(refused.status).toBe(502);
    expect(((await refused.json()) as { message: string }).message).toBe("PAYMASTER_REFUSED");
    paymaster.build.mockReset();
  });

  describe("with a newer co-signer", () => {
    const NEWER_KEY = "0x5ec0d";
    const NEWER = ec.starkCurve.getStarkKey(NEWER_KEY);
    const FIRST = ec.starkCurve.getStarkKey(WALLET_GUARDIAN_KEY);
    const installNewer = () => {
      const newer = createGuardian({ wallet: WALLET_GUARDIAN_KEY, walletReplacement: NEWER_KEY, device: GUARDIAN_KEY });
      const spies = [
        vi.spyOn(env.GUARDIAN, "replacementKey").mockImplementation(newer.replacementKey),
        vi.spyOn(env.GUARDIAN, "signWalletExecution").mockImplementation(newer.signWalletExecution),
      ];
      onTestFinished(() => {
        spies.forEach((spy) => spy.mockRestore());
        isCoSigner.mockReset().mockResolvedValue(false);
        paymaster.build.mockReset();
        paymaster.execute.mockReset();
      });
    };
    const keysOf = (address: string) =>
      env.DB.prepare("SELECT deploy_guardian_key, guardian_key FROM default_wallets WHERE address = ?")
        .bind(address)
        .first();
    const readWallet = async (browser: ReturnType<typeof createBrowser>) =>
      (
        (await (await browser.request("/api/auth/wallet/default")).json()) as {
          wallet: { coSignerReplacement: { from: string; to: string } | null };
        }
      ).wallet;
    const send = (browser: ReturnType<typeof createBrowser>, calls: (typeof transfer)[], nonce: string) =>
      browser.request("/api/auth/wallet/default/execute", {
        body: { typedData: executionFor(calls, nonce), ownerSignature: ["0x4", "0x1", "0x2"] },
      });

    it("asks nothing of a wallet while there is one key", async () => {
      const { browser, wallet } = await withWallet();
      expect((await readWallet(browser)).coSignerReplacement).toBeNull();
      expect(await keysOf(wallet.address)).toEqual({ deploy_guardian_key: null, guardian_key: null });
      expect(isCoSigner).not.toHaveBeenCalled();
    });

    it("creates an unused wallet with its first key and moves it in one step, then signs with the newer key", async () => {
      const { browser, passkey, wallet } = await withWallet();
      const { realmsId } = (await browser.session())!.user;
      installNewer();
      expect((await readWallet(browser)).coSignerReplacement).toEqual({ from: FIRST, to: NEWER });
      const call = coSignerReplacement(wallet.address, FIRST, NEWER);
      const replacement = { ...call, calldata: [...call.calldata] };
      paymaster.execute.mockResolvedValue("0xabc");
      expect((await send(browser, [replacement], "0xc1")).status).toBe(200);
      const [, , signature, deployment, payer] = paymaster.execute.mock.lastCall!;
      expect(BigInt(signature[5]!)).toBe(BigInt(FIRST));
      expect(payer).toBe("sponsor");
      const owner = { origin: ORIGIN, rpId: new URL(ORIGIN).hostname, publicKeyX: passkey.x };
      expect(deployment).toEqual(defaultWalletDeployment(owner, FIRST, realmsId));
      expect(await keysOf(wallet.address)).toEqual({ deploy_guardian_key: null, guardian_key: null });

      isCoSigner.mockResolvedValue(true);
      expect((await readWallet(browser)).coSignerReplacement).toBeNull();
      expect(isCoSigner).toHaveBeenLastCalledWith(wallet.address, NEWER);
      expect(await keysOf(wallet.address)).toEqual({ deploy_guardian_key: null, guardian_key: NEWER });
      expect((await send(browser, [transfer, transfer], "0xc2")).status).toBe(200);
      expect(BigInt(paymaster.execute.mock.lastCall![2][5]!)).toBe(BigInt(NEWER));
      expect((await send(browser, [replacement], "0xc3")).status).toBe(403);
    });

    it("refuses any other change of co-signer", async () => {
      const { browser, wallet } = await withWallet();
      installNewer();
      const call = coSignerReplacement(wallet.address, FIRST, "0x5eed");
      const refused = await send(browser, [{ ...call, calldata: [...call.calldata] }], "0xc4");
      expect(((await refused.json()) as { message: string }).message).toBe("WALLET_SELF_CALL");
      expect(paymaster.execute).not.toHaveBeenCalled();
    });

    it("makes a new wallet with the newer key", async () => {
      installNewer();
      const { browser, passkey, wallet } = await withWallet();
      const { realmsId } = (await browser.session())!.user;
      const owner = { origin: ORIGIN, rpId: new URL(ORIGIN).hostname, publicKeyX: passkey.x };
      expect(wallet.address).toBe(defaultWalletDeployment(owner, NEWER, realmsId).address);
      expect(await keysOf(wallet.address)).toEqual({ deploy_guardian_key: NEWER, guardian_key: NEWER });
      expect((await readWallet(browser)).coSignerReplacement).toBeNull();
    });
  });

  it("refuses to build a call to the wallet itself", async () => {
    const { browser, wallet } = await withWallet();
    const selfCall = { contractAddress: wallet.address, entrypoint: "trigger_escape_guardian", calldata: ["0x1"] };
    const refused = await browser.request("/api/auth/wallet/default/build", { body: { calls: [selfCall] } });
    expect(((await refused.json()) as { message: string }).message).toBe("WALLET_SELF_CALL");
    expect(paymaster.build).not.toHaveBeenCalled();
  });

  it("submits the passkey's signature with the guardian's over the execution's hash, the wallet paying, with no daily cap", async () => {
    const { browser, wallet } = await withWallet();
    const execution = executionFor([transfer, transfer]);
    const ownerSignature = ["0x4", "0x1", "0x2"];
    paymaster.execute.mockResolvedValue("0xabc");
    const sent = await browser.request("/api/auth/wallet/default/execute", {
      body: { typedData: execution, ownerSignature },
    });
    expect(await sent.json()).toEqual({ transactionHash: "0xabc" });
    const [address, submitted, signature, , payer] = paymaster.execute.mock.lastCall!;
    expect(address).toBe(wallet.address);
    expect(submitted).toEqual(execution);
    expect(payer).toBe("wallet");
    const guardian = await env.GUARDIAN.publicKey();
    expect(signature.slice(0, 6).map(BigInt)).toEqual([2n, 4n, 1n, 2n, 0n, BigInt(guardian)]);
    const digest = typedData.getMessageHash(execution, wallet.address);
    const [r, s] = signature.slice(6).map(BigInt);
    expect(
      ec.starkCurve.verify(
        new ec.starkCurve.Signature(r!, s!),
        digest,
        ec.starkCurve.getPublicKey(WALLET_GUARDIAN_KEY),
      ),
    ).toBe(true);
    // The wallet pays its own fees, so nothing caps how often it sends.
    for (let call = 1; call <= 4; call += 1) {
      const next = await browser.request("/api/auth/wallet/default/execute", {
        body: { typedData: executionFor([transfer, transfer], `0x${(0x100 + call).toString(16)}`), ownerSignature },
      });
      expect(next.status).toBe(200);
    }
    expect(paymaster.execute).toHaveBeenCalledTimes(5);
    paymaster.execute.mockReset();
  });

  it("answers a send the paymaster refuses as proven never sent", async () => {
    const { browser } = await withWallet();
    paymaster.execute.mockRejectedValueOnce(new PaymasterRefusedError("invalid signature"));
    const refused = await browser.request("/api/auth/wallet/default/execute", {
      body: { typedData: executionFor(), ownerSignature: ["0x4"] },
    });
    expect(refused.status).toBe(502);
    expect(((await refused.json()) as { message: string }).message).toBe("PAYMASTER_REFUSED");
    paymaster.execute.mockReset();
  });

  it("answers a lost paymaster answer as uncertain, and resubmits the same signed execution", async () => {
    const { browser } = await withWallet();
    const execution = executionFor([transfer], "0x77");
    // The paymaster accepted the execution, then its answer was lost.
    paymaster.execute.mockRejectedValueOnce(new TypeError("fetch failed"));
    const lost = await browser.request("/api/auth/wallet/default/execute", {
      body: { typedData: execution, ownerSignature: ["0x4"] },
    });
    expect(lost.status).toBe(503);
    expect(((await lost.json()) as { message: string }).message).toBe("SEND_UNCERTAIN");
    // The browser sends the same signed execution again: the same nonce, so it can run once.
    paymaster.execute.mockResolvedValueOnce("0xsame");
    const again = await browser.request("/api/auth/wallet/default/execute", {
      body: { typedData: execution, ownerSignature: ["0x4"] },
    });
    expect(await again.json()).toEqual({ transactionHash: "0xsame" });
    expect(paymaster.execute.mock.calls.map(([, submitted]) => submitted)).toEqual([execution, execution]);
    paymaster.execute.mockReset();
  });

  it("without the sponsor key still sends what the wallet pays for, and refuses a sponsored send, a cancel and a recovery before anything is spent", async () => {
    const { browser, passkey, wallet } = await withWallet();
    paymaster.canSponsor = false;
    try {
      const paidCalls = [transfer, transfer];
      paymaster.build.mockResolvedValueOnce(built(executionFor(paidCalls), { estimated: "0x1", max: "0x2" }));
      expect((await browser.request("/api/auth/wallet/default/build", { body: { calls: paidCalls } })).status).toBe(
        200,
      );
      paymaster.execute.mockResolvedValueOnce("0xpaid");
      const sent = await browser.request("/api/auth/wallet/default/execute", {
        body: { typedData: executionFor(paidCalls), ownerSignature: ["0x4"] },
      });
      expect(await sent.json()).toEqual({ transactionHash: "0xpaid" });
      const sponsoredSend = await browser.request("/api/auth/wallet/default/build", { body: { calls: [transfer] } });
      expect([sponsoredSend.status, ((await sponsoredSend.json()) as { message: string }).message]).toEqual([
        503,
        "SEND_UNAVAILABLE",
      ]);
      const cancel = { contractAddress: wallet.address, entrypoint: "cancel_escape", calldata: [] };
      readEscape.mockResolvedValue(waiting);
      const cancelBuild = await browser.request("/api/auth/wallet/default/build", { body: { calls: [cancel] } });
      expect(cancelBuild.status).toBe(503);
      expect(((await cancelBuild.json()) as { message: string }).message).toBe("SPONSOR_UNAVAILABLE");
      const cancelSend = await browser.request("/api/auth/wallet/default/execute", {
        body: {
          typedData: executionFor([cancel]),
          ownerSignature: signedBy(passkey, typedData.getMessageHash(executionFor([cancel]), wallet.address)),
        },
      });
      expect(((await cancelSend.json()) as { message: string }).message).toBe("SPONSOR_UNAVAILABLE");
      readEscape.mockResolvedValue(noEscape);
      const lost = makePasskey();
      const recovery = await browser.request("/api/auth/wallet/default/recovery", {
        body: { passkey: passkeyBody(lost), otp: await walletCode(browser) },
      });
      expect(recovery.status).toBe(503);
      expect(((await recovery.json()) as { message: string }).message).toBe("SPONSOR_UNAVAILABLE");
      expect(paymaster.build).toHaveBeenCalledTimes(1);
      expect(paymaster.execute).toHaveBeenCalledTimes(1);
    } finally {
      readEscape.mockResolvedValue(noEscape);
      paymaster.canSponsor = true;
      paymaster.build.mockReset();
      paymaster.execute.mockReset();
    }
  });

  it("co-signs only an outside execution for this chain", async () => {
    const { browser } = await withWallet();
    const other = { ...executionFor(), domain: { ...executionFor().domain, chainId: "0x534e5f5345504f4c4941" } };
    const refused = await browser.request("/api/auth/wallet/default/execute", {
      body: { typedData: other, ownerSignature: ["0x4"] },
    });
    expect(((await refused.json()) as { message: string }).message).toBe("NOT_AN_OUTSIDE_EXECUTION");
  });

  describe("recovery", () => {
    const rpId = new URL(ORIGIN).hostname;
    const recover = async (
      browser: ReturnType<typeof createBrowser>,
      passkey: ReturnType<typeof makePasskey>,
      otp: string,
    ) => browser.request("/api/auth/wallet/default/recovery", { body: { passkey: passkeyBody(passkey), otp } });
    const recoveryRow = (realmsId: string) =>
      env.DB.prepare("SELECT attempt, credential_id, public_key_x, nonce FROM wallet_recoveries WHERE realms_id = ?")
        .bind(realmsId)
        .first<{ attempt: string; credential_id: string; public_key_x: string; nonce: string | null }>();
    const walletRow = (realmsId: string) =>
      env.DB.prepare("SELECT credential_id, public_key_x, deploy_key_x FROM default_wallets WHERE realms_id = ?")
        .bind(realmsId)
        .first<{ credential_id: string; public_key_x: string; deploy_key_x: string }>();
    const recoveryNotices = (address: string) =>
      env.DB.prepare("SELECT id FROM wallet_change_notices WHERE kind = 'recovery' AND address = ?")
        .bind(address)
        .all<{ id: string }>();
    /** The escape's start as the player asked it: trigger_escape_owner naming the passkey just made. */
    const escapeStart = (wallet: string, passkey: ReturnType<typeof makePasskey>) => ({
      contractAddress: wallet,
      entrypoint: "trigger_escape_owner",
      calldata: passkeySigner({ origin: ORIGIN, rpId, publicKeyX: passkey.x }),
    });
    const escapeFinish = (wallet: string) => ({ contractAddress: wallet, entrypoint: "escape_owner", calldata: [] });
    const guidOf = (passkey: ReturnType<typeof makePasskey>) =>
      passkeySignerGuid({ origin: ORIGIN, rpId, publicKeyX: passkey.x });
    const resetPaymaster = () => {
      paymaster.build.mockReset();
      paymaster.execute.mockReset();
      notices.mockClear();
    };
    /** A wallet with a recovery started naming `lost`, its execution recorded; the paymaster's answer as `execute` says. */
    const startedRecovery = async (execute: () => Promise<string> = async () => "0xescape") => {
      const { browser, passkey, wallet } = await withWallet();
      const { user } = (await browser.session())!;
      const lost = makePasskey();
      paymaster.build.mockResolvedValueOnce(built(executionFor([escapeStart(wallet.address, lost)], "0xe5")));
      paymaster.execute.mockImplementationOnce(execute);
      const answer = await recover(browser, lost, await walletCode(browser));
      return { browser, realmsId: user.realmsId, passkey, lost, wallet, answer };
    };

    it("starts with the emailed code: the guardian alone signs the exact escape naming the new passkey, and the email is told", async () => {
      resetPaymaster();
      const { browser, passkey, wallet } = await withWallet();
      const { user } = (await browser.session())!;
      const lost = makePasskey();
      const start = executionFor([escapeStart(wallet.address, lost)], "0xe1");
      paymaster.build.mockResolvedValueOnce(built(start));
      paymaster.execute.mockResolvedValueOnce("0xescape");
      expect((await recover(browser, lost, "000000")).status).toBe(400);
      expect(paymaster.execute).not.toHaveBeenCalled();
      const started = await recover(browser, lost, await walletCode(browser));
      expect(await started.json()).toEqual({ transactionHash: "0xescape" });
      expect(paymaster.build.mock.lastCall![1]).toEqual([escapeStart(wallet.address, lost)]);
      // A recovery step is the wallet's single call, with no fee call after it: sponsored.
      expect(paymaster.build.mock.lastCall![3]).toBe("sponsor");
      expect(paymaster.execute.mock.lastCall![4]).toBe("sponsor");
      const [, , signature] = paymaster.execute.mock.lastCall!;
      expect(signature).toHaveLength(2);
      const digest = typedData.getMessageHash(start, wallet.address);
      expect(
        ec.starkCurve.verify(
          new ec.starkCurve.Signature(BigInt(signature[0]!), BigInt(signature[1]!)),
          digest,
          ec.starkCurve.getPublicKey(WALLET_GUARDIAN_KEY),
        ),
      ).toBe(true);
      expect(await recoveryRow(user.realmsId)).toMatchObject({
        credential_id: lost.credentialId,
        public_key_x: lost.x,
        nonce: "0xe1",
      });
      expect(notices).toHaveBeenCalledWith(user.email, wallet.address, expect.any(String), "recovery");
      // The wallet keeps its owner until the 7 days are up.
      expect((await walletRow(user.realmsId))?.public_key_x).toBe(passkey.x);
      resetPaymaster();
    });

    it("signs nothing a paymaster substitutes: another new owner, target, entrypoint, or an extra call", async () => {
      const { browser, wallet } = await withWallet();
      const { user } = (await browser.session())!;
      const asked = makePasskey();
      const asWanted = escapeStart(wallet.address, asked);
      const substitutes = [
        [escapeStart(wallet.address, makePasskey())],
        [{ ...asWanted, contractAddress: "0x1234" }],
        [{ ...asWanted, entrypoint: "trigger_escape_guardian" }],
        [asWanted, transfer],
      ];
      for (const calls of substitutes) {
        resetPaymaster();
        paymaster.build.mockResolvedValueOnce(built(executionFor(calls)));
        const refused = await recover(browser, asked, await walletCode(browser));
        expect(((await refused.json()) as { message: string }).message).toBe("PAYMASTER_REFUSED");
        expect(paymaster.execute).not.toHaveBeenCalled();
        expect(await recoveryRow(user.realmsId)).toBeNull();
        expect((await recoveryNotices(wallet.address)).results).toEqual([]);
      }
      resetPaymaster();
    });

    it("refuses a second start while the first is unsettled, even before the chain shows it, and keeps the first", async () => {
      resetPaymaster();
      // The first start's answer is lost: its escape may land later.
      const first = await startedRecovery(async () => {
        throw new TypeError("fetch failed");
      });
      expect(((await first.answer.json()) as { message: string }).message).toBe("SEND_UNCERTAIN");
      const kept = await recoveryRow(first.realmsId);
      expect(kept).toMatchObject({ credential_id: first.lost.credentialId, nonce: "0xe5" });
      paymaster.build.mockResolvedValueOnce(built(executionFor([escapeStart(first.wallet.address, makePasskey())])));
      const second = await recover(first.browser, makePasskey(), await walletCode(first.browser));
      expect(((await second.json()) as { message: string }).message).toBe("RECOVERY_UNDER_WAY");
      expect(await recoveryRow(first.realmsId)).toEqual(kept);
      resetPaymaster();
    });

    it("keeps the warning email of a start whose answer was lost, deliverable once", async () => {
      resetPaymaster();
      const lost = await startedRecovery(async () => {
        throw new TypeError("connection reset");
      });
      const queued = (await recoveryNotices(lost.wallet.address)).results;
      expect(queued).toHaveLength(1);
      const sent = vi.fn<SendWalletNotice>(async () => {});
      await Effect.runPromise(deliverWalletNotices(env.DB, sent));
      await Effect.runPromise(deliverWalletNotices(env.DB, sent));
      expect(
        sent.mock.calls.filter(([, address, , kind]) => address === lost.wallet.address && kind === "recovery"),
      ).toEqual([[expect.any(String), lost.wallet.address, queued[0]!.id, "recovery"]]);
      resetPaymaster();
    });

    it("never lets the send path start an escape", async () => {
      const { browser, wallet } = await withWallet();
      const start = { contractAddress: wallet.address, entrypoint: "trigger_escape_owner", calldata: ["0x1"] };
      const startBuild = await browser.request("/api/auth/wallet/default/build", { body: { calls: [start] } });
      expect(((await startBuild.json()) as { message: string }).message).toBe("WALLET_SELF_CALL");
      const startExecute = await browser.request("/api/auth/wallet/default/execute", {
        body: { typedData: executionFor([start]), ownerSignature: ["0x4"] },
      });
      expect(((await startExecute.json()) as { message: string }).message).toBe("WALLET_SELF_CALL");
    });

    /** The cron's pass, the chain answering as `chain` says. */
    const finishWith = (
      wallet: string,
      chain: {
        escape: WalletEscape;
        owner: boolean;
        succeeded?: boolean;
        nonceSpent?: boolean;
        chainTime?: number;
      },
      nonce = "0xf1",
    ) => {
      paymaster.build.mockResolvedValue(built(executionFor([escapeFinish(wallet)], nonce)));
      paymaster.execute.mockResolvedValue("0xfinish");
      return finishRecoveries({
        db: env.DB,
        paymaster,
        guardian: env.GUARDIAN,
        chainId: encodeChainName(environmentL2(env.ENVIRONMENT).chain),
        isDeployed: async () => true,
        readEscape: async () => chain.escape,
        isCoSigner: (address, publicKey) => isCoSigner(address, publicKey),
        readAttemptState: async () => ({
          escape: chain.escape,
          newOwnerOwns: chain.owner,
          nonceSpent: chain.nonceSpent ?? false,
          time: chain.chainTime ?? 1_000,
        }),
        succeeded: async () => chain.succeeded ?? true,
      });
    };

    /** The sponsored recovery steps an account has taken today. */
    const sponsoredSteps = async (realmsId: string) =>
      (
        await env.DB.prepare("SELECT COUNT(*) AS steps FROM sponsored_executions WHERE realms_id = ? AND day = ?")
          .bind(realmsId, new Date().toISOString().slice(0, 10))
          .first<{ steps: number }>()
      )?.steps;
    /** The next UTC day for this account: today's steps become yesterday's. */
    const nextDay = (realmsId: string) =>
      env.DB.prepare("UPDATE sponsored_executions SET day = '2000-01-01' WHERE realms_id = ?").bind(realmsId).run();
    const cancelOf = (wallet: string) => ({ contractAddress: wallet, entrypoint: "cancel_escape", calldata: [] });
    const cancelWith = (
      browser: ReturnType<typeof createBrowser>,
      wallet: string,
      nonce: string,
      ownerSignature: string[],
    ) =>
      browser.request("/api/auth/wallet/default/execute", {
        body: { typedData: executionFor([cancelOf(wallet)], nonce), ownerSignature },
      });
    const cancelSignature = (passkey: ReturnType<typeof makePasskey>, wallet: string, nonce: string) =>
      signedBy(passkey, typedData.getMessageHash(executionFor([cancelOf(wallet)], nonce), wallet));
    const cancelBy = (
      browser: ReturnType<typeof createBrowser>,
      passkey: ReturnType<typeof makePasskey>,
      wallet: string,
      nonce: string,
    ) => cancelWith(browser, wallet, nonce, cancelSignature(passkey, wallet, nonce));
    const buildCancel = (browser: ReturnType<typeof createBrowser>, wallet: string) =>
      browser.request("/api/auth/wallet/default/build", { body: { calls: [cancelOf(wallet)] } });
    const messageIn = async (response: Response) => ((await response.json()) as { message: string }).message;
    const cancelRows = async (realmsId: string) =>
      (await env.DB.prepare("SELECT nonce FROM wallet_cancels WHERE realms_id = ?").bind(realmsId).all()).results;
    const underRecovery = async () => {
      resetPaymaster();
      const started = await startedRecovery();
      resetPaymaster();
      readEscape.mockResolvedValue(waiting);
      onTestFinished(() => {
        readEscape.mockResolvedValue(noEscape);
        resetPaymaster();
      });
      return started;
    };

    it("checks a cancel against the wallet's owner key before it is relayed: three unsigned ones leave nothing, the owner's goes through", async () => {
      const { browser, passkey, wallet, realmsId } = await underRecovery();
      const cosign = vi.spyOn(env.GUARDIAN, "signWalletExecution");
      onTestFinished(() => cosign.mockRestore());
      for (const nonce of ["0x4a1", "0x4a2", "0x4a3"]) {
        const refused = await cancelWith(browser, wallet.address, nonce, ["0x4", "0x1"]);
        expect([refused.status, await messageIn(refused)]).toEqual([403, "CANCEL_REFUSED"]);
      }
      expect(cosign).not.toHaveBeenCalled();
      expect(paymaster.execute).not.toHaveBeenCalled();
      expect(await cancelRows(realmsId)).toEqual([]);
      expect(await sponsoredSteps(realmsId)).toBe(1);
      paymaster.build.mockResolvedValueOnce(built(executionFor([cancelOf(wallet.address)], "0x4a4")));
      expect((await buildCancel(browser, wallet.address)).status).toBe(200);
      expect(paymaster.build.mock.lastCall![3]).toBe("sponsor");
      paymaster.execute.mockResolvedValueOnce("0xcancel");
      const canceled = await cancelBy(browser, passkey, wallet.address, "0x4a4");
      expect(await canceled.json()).toEqual({ transactionHash: "0xcancel" });
      expect(BigInt(paymaster.execute.mock.lastCall![2][0]!)).toBe(2n);
      expect(paymaster.execute.mock.lastCall![4]).toBe("sponsor");
    });

    it("relays the owner's cancel the same after midnight, and once every step of the day is spent", async () => {
      const { browser, passkey, wallet, realmsId } = await underRecovery();
      await nextDay(realmsId);
      for (const nonce of ["0x4b1", "0x4b2", "0x4b3"]) await cancelWith(browser, wallet.address, nonce, ["0x4"]);
      paymaster.execute.mockResolvedValue("0xcancel");
      expect((await cancelBy(browser, passkey, wallet.address, "0x4b4")).status).toBe(200);
      await env.DB.batch(
        ["0xb1", "0xb2", "0xb3"].map((nonce) =>
          env.DB.prepare("INSERT INTO sponsored_executions (realms_id, nonce, day) VALUES (?, ?, ?)").bind(
            realmsId,
            nonce,
            new Date().toISOString().slice(0, 10),
          ),
        ),
      );
      paymaster.build.mockResolvedValueOnce(built(executionFor([cancelOf(wallet.address)], "0x4b5")));
      expect((await buildCancel(browser, wallet.address)).status).toBe(200);
      for (const nonce of ["0x4b5", "0x4b6", "0x4b7", "0x4b8"])
        expect((await cancelBy(browser, passkey, wallet.address, nonce)).status).toBe(200);
      expect(await sponsoredSteps(realmsId)).toBe(3);
    });

    it("refuses a cancel signed by another passkey, for another nonce or for another wallet, and keeps no row", async () => {
      const { browser, passkey, lost, wallet, realmsId } = await underRecovery();
      const other = await withWallet();
      const signatures = [
        cancelSignature(lost, wallet.address, "0x4c1"),
        cancelSignature(passkey, wallet.address, "0x4c2"),
        cancelSignature(passkey, other.wallet.address, "0x4c1"),
        cancelSignature(other.passkey, wallet.address, "0x4c1"),
      ];
      for (const signature of signatures) {
        const refused = await cancelWith(browser, wallet.address, "0x4c1", signature);
        expect([refused.status, await messageIn(refused)]).toEqual([403, "CANCEL_REFUSED"]);
      }
      expect(await cancelRows(realmsId)).toEqual([]);
      expect(paymaster.execute).not.toHaveBeenCalled();
    });

    it("takes the owner's cancel with no sign-in, and answers an unknown wallet, one not in recovery and a bad signature alike", async () => {
      const { passkey, wallet } = await underRecovery();
      const signedOut = createBrowser();
      paymaster.build.mockResolvedValueOnce(built(executionFor([cancelOf(wallet.address)], "0x4d1")));
      expect((await buildCancel(signedOut, wallet.address)).status).toBe(200);
      paymaster.build.mockClear();
      const answers = [
        await buildCancel(signedOut, "0x1234"),
        await cancelBy(signedOut, passkey, "0x1234", "0x4d1"),
        await cancelWith(signedOut, wallet.address, "0x4d1", ["0x4"]),
      ];
      readEscape.mockResolvedValue(noEscape);
      answers.push(await buildCancel(signedOut, wallet.address));
      answers.push(await cancelBy(signedOut, passkey, wallet.address, "0x4d1"));
      const told = await Promise.all(answers.map(async (answer) => [answer.status, await answer.text()]));
      expect(new Set(told.map((answer) => JSON.stringify(answer))).size).toBe(1);
      expect(told[0]![0]).toBe(403);
      expect(paymaster.build).not.toHaveBeenCalled();
      expect(paymaster.execute).not.toHaveBeenCalled();
      readEscape.mockResolvedValue(waiting);
      paymaster.execute.mockResolvedValueOnce("0xcancel");
      expect((await cancelBy(signedOut, passkey, wallet.address, "0x4d1")).status).toBe(200);
    });

    it("limits how often one client asks for wallet calls, before anything is read", async () => {
      const { browser, passkey, wallet } = await underRecovery();
      const asked: string[] = [];
      const limiter = env.PUBLIC_RATE_LIMIT;
      env.PUBLIC_RATE_LIMIT = { limit: async ({ key }) => ({ success: asked.push(key) < 1 }) };
      onTestFinished(() => void (env.PUBLIC_RATE_LIMIT = limiter));
      expect((await buildCancel(browser, wallet.address)).status).toBe(429);
      expect((await cancelBy(browser, passkey, wallet.address, "0x4d9")).status).toBe(429);
      expect(asked).toHaveLength(2);
      expect(paymaster.build).not.toHaveBeenCalled();
      expect(paymaster.execute).not.toHaveBeenCalled();
    });

    it("asks a sign-in for every other call", async () => {
      const { wallet } = await withWallet();
      const signedOut = createBrowser();
      const start = { contractAddress: wallet.address, entrypoint: "trigger_escape_owner", calldata: ["0x1"] };
      for (const calls of [[transfer], [start], [cancelOf(wallet.address), transfer]]) {
        expect((await signedOut.request("/api/auth/wallet/default/build", { body: { calls } })).status).toBe(401);
        const sent = await signedOut.request("/api/auth/wallet/default/execute", {
          body: { typedData: executionFor(calls), ownerSignature: ["0x4"] },
        });
        expect(sent.status).toBe(401);
      }
    });

    it("sends a double-tapped cancel once, and answers the second tap with it once it is sent", async () => {
      const { browser, passkey, wallet } = await underRecovery();
      let arrived!: () => void;
      const atPaymaster = new Promise<void>((resolve) => (arrived = resolve));
      let answer!: (hash: string) => void;
      paymaster.execute.mockImplementationOnce(() => {
        arrived();
        return new Promise<string>((resolve) => (answer = resolve));
      });
      const first = cancelBy(browser, passkey, wallet.address, "0x4e1");
      await atPaymaster;
      expect(await messageIn(await cancelBy(browser, passkey, wallet.address, "0x4e1"))).toBe("SEND_UNCERTAIN");
      answer("0xonce");
      expect(await (await first).json()).toEqual({ transactionHash: "0xonce" });
      const again = await cancelBy(browser, passkey, wallet.address, "0x4e1");
      expect(await again.json()).toEqual({ transactionHash: "0xonce" });
      expect(paymaster.execute).toHaveBeenCalledTimes(1);
    });

    it("sends the same signed cancel again after the paymaster refused it, lost its answer, or never answered at all", async () => {
      const { browser, passkey, wallet, realmsId } = await underRecovery();
      const cancel = () => cancelBy(browser, passkey, wallet.address, "0x4f1");
      paymaster.execute.mockRejectedValueOnce(new PaymasterRefusedError("busy"));
      expect(await messageIn(await cancel())).toBe("PAYMASTER_REFUSED");
      expect(await cancelRows(realmsId)).toEqual([]);
      paymaster.execute.mockRejectedValueOnce(new TypeError("fetch failed"));
      expect(await messageIn(await cancel())).toBe("SEND_UNCERTAIN");
      await env.DB.prepare("INSERT INTO wallet_cancels (realms_id, nonce, sent_at) VALUES (?, '0x4f1', ?)")
        .bind(realmsId, Date.now() - 60_000)
        .run();
      paymaster.execute.mockResolvedValueOnce("0xretried");
      expect(await (await cancel()).json()).toEqual({ transactionHash: "0xretried" });
      expect(paymaster.execute).toHaveBeenCalledTimes(3);
    });

    it("keeps an account from being deleted while a recovery stands on its wallet", async () => {
      const { browser, realmsId } = await underRecovery();
      const remove = async () =>
        browser.request("/api/account", { method: "DELETE", body: { otp: await walletCode(browser) } });
      const refused = await remove();
      expect([refused.status, await refused.json()]).toEqual([409, { error: "DELETE_DURING_RECOVERY" }]);
      await env.DB.prepare("DELETE FROM wallet_recoveries WHERE realms_id = ?").bind(realmsId).run();
      const rpc = vi.fn(async (_input: unknown, init: RequestInit) => {
        const { id } = JSON.parse(init.body as string) as { id: number };
        return Response.json({ jsonrpc: "2.0", id, result: ["0x713fb300", "0x2", "0x0", "0x4", "0x1", "0x1"] });
      });
      vi.stubGlobal("fetch", rpc);
      onTestFinished(() => void vi.unstubAllGlobals());
      expect((await remove()).status).toBe(409);
      expect(rpc).toHaveBeenCalledOnce();
      expect(await walletRow(realmsId)).not.toBeNull();
      expect((await browser.session())?.user.realmsId).toBe(realmsId);
    });

    it("keeps the wallet's record when its account is deleted, and the next account of that email starts with no wallet", async () => {
      resetPaymaster();
      const { browser, wallet, passkey } = await withWallet();
      const { realmsId, email } = (await browser.session())!.user;
      vi.stubGlobal("fetch", async (_input: unknown, init: RequestInit) => {
        const { id } = JSON.parse(init.body as string) as { id: number };
        return Response.json({ jsonrpc: "2.0", id, result: ["0x0", "0x0", "0x1", "0x0"] });
      });
      onTestFinished(() => void vi.unstubAllGlobals());
      const removed = await browser.request("/api/account", {
        method: "DELETE",
        body: { otp: await walletCode(browser) },
      });
      expect(removed.status).toBe(200);
      expect(await walletRow(realmsId)).toEqual({
        credential_id: passkey.credentialId,
        public_key_x: passkey.x,
        deploy_key_x: passkey.x,
      });
      expect(await env.DB.prepare(`SELECT 1 FROM "user" WHERE "email" = ?`).bind(email).first()).toBeNull();
      expect(
        await env.DB.prepare("SELECT realms_id FROM default_wallets WHERE address = ?").bind(wallet.address).first(),
      ).toEqual({ realms_id: realmsId });
      expect((await browser.request("/api/auth/wallet/default")).status).toBe(401);
      const next = createBrowser();
      expect((await signInWithCode(next, email)).status).toBe(200);
      const { user: newcomer } = (await next.session())!;
      expect(newcomer.email).toBe(email);
      expect(newcomer.realmsId).not.toBe(realmsId);
      expect(await (await next.request("/api/auth/wallet/default")).json()).toEqual({ wallet: null });
    });

    it("queues one push for each device of the account and one notice when a recovery starts, and none when it is refused", async () => {
      resetPaymaster();
      const { browser, wallet } = await withWallet();
      const { user } = (await browser.session())!;
      const devices = [crypto.randomUUID(), crypto.randomUUID()];
      await env.DB.batch(
        devices.map((id) =>
          env.DB.prepare(
            `INSERT INTO "notification_push_subscriptions" ("id", "owner", "kind", "apnsToken", "revocationHash", "createdAt")
             VALUES (?, ?, 'apns', ?, ?, 1)`,
          ).bind(id, user.realmsId, id.replaceAll("-", "").repeat(2), id),
        ),
      );
      const queued = async () =>
        (
          await env.DB.prepare("SELECT subscription_id FROM wallet_recovery_pushes WHERE realms_id = ?")
            .bind(user.realmsId)
            .all<{ subscription_id: string }>()
        ).results.map((row) => row.subscription_id);
      const start = async (nonce: string) => {
        const passkey = makePasskey();
        paymaster.build.mockResolvedValueOnce(built(executionFor([escapeStart(wallet.address, passkey)], nonce)));
        return recover(browser, passkey, await walletCode(browser));
      };
      paymaster.execute.mockRejectedValueOnce(new PaymasterRefusedError("refused"));
      await start("0x701");
      expect(await queued()).toEqual([]);
      notices.mockClear();
      paymaster.execute.mockResolvedValueOnce("0xescape");
      expect((await start("0x702")).status).toBe(200);
      expect((await queued()).sort()).toEqual([...devices].sort());
      expect(
        notices.mock.calls.filter(([email, , , kind]) => email === user.email && kind === "recovery"),
      ).toHaveLength(1);
      resetPaymaster();
    });

    it("allows two starts a day, whatever was canceled, and two more the next day", async () => {
      resetPaymaster();
      const { browser, passkey, wallet } = await withWallet();
      const { user } = (await browser.session())!;
      const start = async (nonce: string) => {
        readEscape.mockResolvedValue(noEscape);
        const next = makePasskey();
        paymaster.build.mockResolvedValueOnce(built(executionFor([escapeStart(wallet.address, next)], nonce)));
        paymaster.execute.mockResolvedValueOnce("0xescape");
        return recover(browser, next, await walletCode(browser));
      };
      const cancel = async (nonce: string) => {
        readEscape.mockResolvedValue(waiting);
        paymaster.execute.mockResolvedValueOnce("0xcancel");
        expect((await cancelBy(browser, passkey, wallet.address, nonce)).status).toBe(200);
        await finishWith(wallet.address, { escape: noEscape, owner: false, nonceSpent: true });
        resetPaymaster();
      };
      try {
        for (const day of [1, 2]) {
          for (const round of [1, 2]) {
            expect((await start(`0x8${day}${round}`)).status).toBe(200);
            await cancel(`0x9${day}${round}`);
          }
          const third = await start(`0x8${day}3`);
          expect([third.status, await messageIn(third)]).toEqual([429, "SPONSOR_CAP_REACHED"]);
          expect(paymaster.build).not.toHaveBeenCalled();
          expect(await recoveryRow(user.realmsId)).toBeNull();
          resetPaymaster();
          await nextDay(user.realmsId);
        }
      } finally {
        readEscape.mockResolvedValue(noEscape);
        resetPaymaster();
      }
    });

    it("tries a refused finish again, twice a day, and finishes it the next day", async () => {
      resetPaymaster();
      const { realmsId, lost, wallet } = await startedRecovery();
      await nextDay(realmsId);
      resetPaymaster();
      vi.spyOn(console, "error").mockImplementation(() => {});
      const ready = { status: "ready" as const, readyAt: 1, newOwner: guidOf(lost) };
      const pass = async (nonce: string, refusedByPaymaster: boolean) => {
        if (refusedByPaymaster) paymaster.execute.mockRejectedValueOnce(new PaymasterRefusedError("busy"));
        return finishWith(wallet.address, { escape: ready, owner: true }, nonce);
      };
      await pass("0xf11", true);
      await pass("0xf12", true);
      expect(paymaster.execute).toHaveBeenCalledTimes(2);
      await pass("0xf13", false);
      expect(paymaster.execute).toHaveBeenCalledTimes(2);
      expect(await recoveryRow(realmsId)).not.toBeNull();
      await nextDay(realmsId);
      await pass("0xf14", false);
      expect(paymaster.execute).toHaveBeenCalledTimes(3);
      expect(await recoveryRow(realmsId)).toBeNull();
      expect((await walletRow(realmsId))?.credential_id).toBe(lost.credentialId);
      vi.mocked(console.error).mockRestore();
      resetPaymaster();
    });

    it("counts no wallet-paid send: after many sends the account still has its sponsored steps", async () => {
      resetPaymaster();
      const { browser, user } = await withWallet().then(async (made) => ({
        ...made,
        user: (await made.browser.session())!.user,
      }));
      paymaster.execute.mockResolvedValue("0xpaid");
      for (let send = 0; send < 6; send += 1) {
        const sent = await browser.request("/api/auth/wallet/default/execute", {
          body: {
            typedData: executionFor([transfer, transfer], `0x${(0x500 + send).toString(16)}`),
            ownerSignature: ["0x4"],
          },
        });
        expect(sent.status).toBe(200);
      }
      expect(await sponsoredSteps(user.realmsId)).toBe(0);
      resetPaymaster();
    });

    it("sponsors five sends of one transfer a day apart from recovery's steps, and refuses the sixth before the paymaster", async () => {
      resetPaymaster();
      const { browser, user } = await withWallet().then(async (made) => ({
        ...made,
        user: (await made.browser.session())!.user,
      }));
      paymaster.execute.mockResolvedValue("0xsponsored");
      const send = (nonce: string) =>
        browser.request("/api/auth/wallet/default/execute", {
          body: { typedData: executionFor([transfer], nonce), ownerSignature: ["0x4"] },
        });
      for (const nonce of ["0x601", "0x602", "0x603", "0x604", "0x605"]) expect((await send(nonce)).status).toBe(200);
      expect(paymaster.execute.mock.calls.map((call) => call[4])).toEqual(Array(5).fill("sponsor"));
      expect((await send("0x603")).status).toBe(200);
      paymaster.execute.mockClear();
      const sixth = await send("0x606");
      expect([sixth.status, ((await sixth.json()) as { message: string }).message]).toEqual([429, "SEND_CAP_REACHED"]);
      expect(paymaster.execute).not.toHaveBeenCalled();
      const build = await browser.request("/api/auth/wallet/default/build", { body: { calls: [transfer] } });
      expect(((await build.json()) as { message: string }).message).toBe("SEND_CAP_REACHED");
      expect(paymaster.build).not.toHaveBeenCalled();
      paymaster.execute.mockResolvedValue("0xsponsored");
      await nextDay(user.realmsId);
      expect((await send("0x607")).status).toBe(200);
      resetPaymaster();
    });

    it("finishes a ready escape naming the saved passkey and hands the wallet to it, keeping its address", async () => {
      resetPaymaster();
      const { realmsId, passkey, lost, wallet } = await startedRecovery();
      resetPaymaster();
      await finishWith(wallet.address, {
        escape: { status: "ready", readyAt: 1, newOwner: guidOf(lost) },
        owner: true,
      });
      expect(paymaster.build.mock.lastCall).toEqual([wallet.address, [escapeFinish(wallet.address)], null, "sponsor"]);
      expect(await walletRow(realmsId)).toEqual({
        credential_id: lost.credentialId,
        public_key_x: lost.x,
        deploy_key_x: passkey.x,
      });
      expect(await recoveryRow(realmsId)).toBeNull();
      resetPaymaster();
    });

    it("never finishes an escape that names another owner", async () => {
      resetPaymaster();
      const { realmsId, passkey, wallet } = await startedRecovery();
      resetPaymaster();
      await finishWith(wallet.address, {
        escape: { status: "ready", readyAt: 1, newOwner: guidOf(makePasskey()) },
        owner: false,
      });
      expect(paymaster.build).not.toHaveBeenCalled();
      expect(paymaster.execute).not.toHaveBeenCalled();
      expect((await walletRow(realmsId))?.public_key_x).toBe(passkey.x);
      expect(await recoveryRow(realmsId)).not.toBeNull();
      resetPaymaster();
    });

    it("forgets an attempt only once the chain proves it over, and adopts a finish cut short", async () => {
      resetPaymaster();
      const none = { status: "none" as const, readyAt: null, newOwner: null };
      const delayed = await startedRecovery();
      // Not on chain yet, its nonce unspent and its window open: it may still land.
      await finishWith(delayed.wallet.address, { escape: none, owner: false, nonceSpent: false, chainTime: 1_000 });
      expect(await recoveryRow(delayed.realmsId)).not.toBeNull();
      // Its window closed with the nonce unspent: it never can run.
      await finishWith(delayed.wallet.address, {
        escape: none,
        owner: false,
        nonceSpent: false,
        chainTime: 1_900_000_000,
      });
      expect(await recoveryRow(delayed.realmsId)).toBeNull();
      const canceled = await startedRecovery();
      // It ran (nonce spent) and no escape stands: canceled.
      await finishWith(canceled.wallet.address, { escape: none, owner: false, nonceSpent: true });
      expect(await recoveryRow(canceled.realmsId)).toBeNull();
      expect((await walletRow(canceled.realmsId))?.public_key_x).toBe(canceled.passkey.x);
      const cutShort = await startedRecovery();
      await finishWith(cutShort.wallet.address, { escape: none, owner: true });
      expect((await walletRow(cutShort.realmsId))?.public_key_x).toBe(cutShort.lost.x);
      const unconfirmed = await startedRecovery();
      await finishWith(unconfirmed.wallet.address, {
        escape: { status: "ready", readyAt: 1, newOwner: guidOf(unconfirmed.lost) },
        owner: false,
        succeeded: false,
      });
      expect(await recoveryRow(unconfirmed.realmsId)).not.toBeNull();
      resetPaymaster();
    });

    it.each([
      ["tells nothing more once it is canceled", { owner: false, nonceSpent: true }, null],
      ["tells it finished, once, by email and on each device", { owner: true }, "recovered"],
    ])("drops what still waits about a recovery's start when it ends, and %s", async (_, chain, told) => {
      resetPaymaster();
      const { realmsId, wallet } = await startedRecovery(async () => {
        throw new TypeError("connection reset");
      });
      await env.DB.prepare(
        `INSERT INTO "notification_push_subscriptions" ("id", "owner", "kind", "apnsToken", "revocationHash", "createdAt")
         VALUES (?1, ?2, 'apns', ?1, ?1, 1)`,
      )
        .bind(crypto.randomUUID(), realmsId)
        .run();
      await env.DB.prepare(
        `INSERT INTO wallet_recovery_pushes (attempt, subscription_id, realms_id, created_at)
         SELECT attempt, 'device', realms_id, 1 FROM wallet_recoveries WHERE realms_id = ?`,
      )
        .bind(realmsId)
        .run();
      const waiting = async () => {
        const [emails, pushes] = await env.DB.batch<{ kind: string }>([
          env.DB.prepare("SELECT kind FROM wallet_change_notices WHERE address = ?").bind(wallet.address),
          env.DB.prepare("SELECT kind FROM wallet_recovery_pushes WHERE realms_id = ?").bind(realmsId),
        ]);
        return [emails, pushes].map((rows) => rows!.results.map(({ kind }) => kind));
      };
      expect(await waiting()).toEqual([["recovery"], ["recovery"]]);
      const over = { escape: { status: "none" as const, readyAt: null, newOwner: null }, ...chain };
      await Promise.all([finishWith(wallet.address, over), finishWith(wallet.address, over)]);
      const expected = told === null ? [] : [told];
      expect(await waiting()).toEqual([expected, expected]);
      const sent = vi.fn<SendWalletNotice>(async () => {});
      await Effect.runPromise(deliverWalletNotices(env.DB, sent));
      await finishWith(wallet.address, over);
      await Effect.runPromise(deliverWalletNotices(env.DB, sent));
      expect(sent.mock.calls.filter(([, address]) => address === wallet.address).map((call) => call[3])).toEqual(
        expected,
      );
      resetPaymaster();
    });

    /**
     * A chain that answers per block: at block 100 no escape and the nonce unspent; from block 101 the start has landed
     * (escape waiting, nonce spent). It moves to block 101 after the first read, as a real chain may between reads.
     */
    const advancingChain = (passkey: ReturnType<typeof makePasskey>) => {
      let head = 100;
      const blocks: unknown[] = [];
      const landed = ["0x6a000000", "0x2", "0x0", guidOf(passkey), "0x4", "0x1"];
      const before = ["0x0", "0x0", "0x1", "0x0"];
      return {
        blocks,
        provider: {
          getBlockWithTxHashes: async () => ({ block_number: head, timestamp: 1_000 }),
          callContract: async ({ entrypoint }: { entrypoint: string }, block: unknown) => {
            blocks.push(block);
            const at = typeof block === "number" ? block : ++head;
            head = 101;
            if (entrypoint === "get_escape_and_status") return at >= 101 ? landed : before;
            if (entrypoint === "is_owner") return ["0x0"];
            return [at >= 101 ? "0x0" : "0x1"];
          },
        } as unknown as ProviderInterface,
      };
    };

    it("reads an attempt's escape, ownership and nonce at one block, so a start landing mid-read is never a cancel", async () => {
      const lost = makePasskey();
      const chain = advancingChain(lost);
      const state = await readAttemptState(
        chain.provider,
        "0x123",
        { origin: ORIGIN, rpId, publicKeyX: lost.x },
        "0xe5",
      );
      // Block 100 throughout: no escape and the nonce unspent, never "no escape, nonce spent".
      expect(state).toEqual({
        escape: { status: "none", readyAt: null, newOwner: null },
        newOwnerOwns: false,
        nonceSpent: false,
        time: 1_000,
      });
      expect(chain.blocks).toEqual([100, 100, 100]);
    });

    it("reads a never-deployed wallet as having nothing, and a genuine read failure as a failure", async () => {
      const notFound = new RpcError({ code: 20, message: "Contract not found" } as never, "starknet_call", {});
      const absent = {
        getBlockWithTxHashes: async () => ({ block_number: 7, timestamp: 2_000 }),
        callContract: async () => {
          throw notFound;
        },
      } as unknown as ProviderInterface;
      const owner = { origin: ORIGIN, rpId, publicKeyX: "0x1" };
      expect(await readAttemptState(absent, "0x123", owner, "0x1")).toEqual({
        escape: { status: "none", readyAt: null, newOwner: null },
        newOwnerOwns: false,
        nonceSpent: false,
        time: 2_000,
      });
      const down = {
        ...absent,
        callContract: async () => Promise.reject(new TypeError("fetch failed")),
      } as unknown as ProviderInterface;
      await expect(readAttemptState(down, "0x123", owner, "0x1")).rejects.toThrow("fetch failed");
    });

    it("forgets an undeployed wallet's lost start once its window closed, and lets a new one start", async () => {
      resetPaymaster();
      const lostStart = await startedRecovery(async () => {
        throw new TypeError("fetch failed");
      });
      const none = { status: "none" as const, readyAt: null, newOwner: null };
      // The wallet was never deployed: nothing on chain, and the block is past the start's window.
      await finishWith(lostStart.wallet.address, {
        escape: none,
        owner: false,
        nonceSpent: false,
        chainTime: 1_900_000_000,
      });
      expect(await recoveryRow(lostStart.realmsId)).toBeNull();
      const next = makePasskey();
      paymaster.build.mockResolvedValueOnce(built(executionFor([escapeStart(lostStart.wallet.address, next)], "0xe6")));
      paymaster.execute.mockResolvedValueOnce("0xagain");
      const again = await recover(lostStart.browser, next, await walletCode(lostStart.browser));
      expect(await again.json()).toEqual({ transactionHash: "0xagain" });
      resetPaymaster();
    });

    it("keeps a start made after an older expired escape until its own nonce or window settles it", async () => {
      resetPaymaster();
      const expired = { status: "expired" as const, readyAt: 1, newOwner: "0xold" };
      // An older escape expired; this start's answer was lost, so it may still land.
      readEscape.mockResolvedValueOnce(expired);
      const later = await startedRecovery(async () => {
        throw new TypeError("fetch failed");
      });
      expect(((await later.answer.json()) as { message: string }).message).toBe("SEND_UNCERTAIN");
      await finishWith(later.wallet.address, { escape: expired, owner: false, nonceSpent: false, chainTime: 1_000 });
      expect(await recoveryRow(later.realmsId)).not.toBeNull();
      // Its window closed with its nonce unspent: it never can run.
      await finishWith(later.wallet.address, {
        escape: expired,
        owner: false,
        nonceSpent: false,
        chainTime: 1_900_000_000,
      });
      expect(await recoveryRow(later.realmsId)).toBeNull();
      resetPaymaster();
    });

    it("forgets the passkey and its email when the paymaster refuses the start", async () => {
      resetPaymaster();
      const refused = await startedRecovery(async () => {
        throw new PaymasterRefusedError("refused");
      });
      expect(((await refused.answer.json()) as { message: string }).message).toBe("PAYMASTER_REFUSED");
      expect(await recoveryRow(refused.realmsId)).toBeNull();
      expect((await recoveryNotices(refused.wallet.address)).results).toEqual([]);
      resetPaymaster();
    });
  });
});

describe("shared links", () => {
  const shard = "https://share-season.test";
  const chainId = "0x5348415245";
  const gameId = 52;
  const raceUrl = `${shard}/games/${gameId}/snapshot?models=RaceMember%2CStructure&aspect_members=true`;
  const glory = new Map<string, number>();
  const publishRace = () =>
    heralds.set(raceUrl, {
      game_id: String(gameId),
      confirmed_block: 1,
      models: [
        {
          model: "RaceMember",
          rows: [...glory].map(([, points], index) => ({
            key: `${gameId}:${index + 1}`,
            value: { game_id: gameId, entity_id: String(index + 1), glory: String(points * 1e9), contribution: "0" },
          })),
        },
        {
          model: "Structure",
          rows: [...glory].map(([account], index) => ({
            key: `${gameId}:${index + 1}`,
            value: { game_id: gameId, entity_id: String(index + 1), owner: account },
          })),
        },
      ],
    });
  const publishGames = (name = seasonGameName(1_801_000_000)) =>
    heralds.set(`${shard}/games`, {
      chain: chainId,
      games: [{ game_id: gameId, name, mode: "frontier", status: "Live", clock: { end_at: 0 } }],
    });

  beforeAll(async () => {
    await listShard(shard, chainId);
    publishGames();
    publishRace();
  });
  afterAll(async () => {
    await env.DB.prepare("DELETE FROM shards WHERE url = ?").bind(shard).run();
  });

  type Browser = ReturnType<typeof createBrowser>;
  const carriedCodes = new Map<Browser, string>();
  const signedInBrowsers = new Set<Browser>();
  const claimCarriedCode = async (browser: Browser) => {
    const code = carriedCodes.get(browser);
    if (code === undefined) return;
    const response = await browser.request("/api/seal-code", { body: { code } });
    if (response.status < 500) carriedCodes.delete(browser);
  };

  /** A player signed in on their own browser, which the app opened (so the browser is known for the account). */
  const player = async (name: string, browser = createBrowser()) => {
    await signInWithCode(browser, `${name}@share.test`);
    const { realmsId } = (await browser.session())!.user;
    signedInBrowsers.add(browser);
    await claimCarriedCode(browser);
    const account = accountKey(
      realmsAccountAddress(realmsId, SEASON_ONE_ACCOUNT_CLASS_HASH, await env.GUARDIAN.devicePublicKey()),
    );
    await recordApprovedAccount(env.DB, account, realmsId);
    return {
      browser,
      realmsId,
      account,
      share: async (moment: number) => {
        const response = await browser.request("/api/shares", {
          body: { kind: "frontier-day", chainId, gameId, moment },
        });
        expect(response.status).toBe(200);
        return ((await response.json()) as { code: string }).code;
      },
      tally: async () =>
        (await (await browser.request("/api/shares")).json()) as {
          links: number;
          posted: number;
          visits: number;
          joined: number;
          activated: number;
          friendsPaid: number;
          fragmentsEarned: number;
        },
      earn: (points: number) => {
        glory.set(account, points);
        publishRace();
      },
    };
  };
  const minuteCron = () => settleShareInvites(shareWorldOf(env, fetchShard));
  const pastFirstWeek = (who: { realmsId: string }) =>
    env.DB.prepare(
      `UPDATE "user" SET "createdAt" = strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-8 days') WHERE "realmsId" = ?`,
    )
      .bind(who.realmsId)
      .run();
  const visit = async (browser: Browser, code: string) => {
    const response = await browser.request(`/api/shares/${code}/visit`, { method: "POST" });
    if (response.ok && !carriedCodes.has(browser)) carriedCodes.set(browser, code);
    if (signedInBrowsers.has(browser)) await claimCarriedCode(browser);
    return [response.status, await response.json()] as [number, any];
  };

  it("gives a player one link per day, and says who shared it to whoever opens it", async () => {
    const sharer = await player("sharer-one");
    await env.DB.prepare(`UPDATE "user" SET "name" = 'Ashwalker' WHERE "realmsId" = ?`).bind(sharer.realmsId).run();
    const code = await sharer.share(12);
    expect(await sharer.share(12)).toBe(code);
    expect(await sharer.share(13)).not.toBe(code);
    expect(await visit(createBrowser(), code)).toEqual([200, { kind: "frontier-day", moment: 12, name: "Ashwalker" }]);
    expect((await visit(createBrowser(), "NOPE2345"))[0]).toBe(404);
  });

  it("refuses a link for anything but a moment of a game, and for a signed-out browser", async () => {
    const sharer = await player("sharer-refused");
    for (const body of [
      { kind: "season", chainId, gameId, moment: 1 },
      { kind: "frontier-day", chainId: "devnet", gameId, moment: 1 },
      { kind: "frontier-day", chainId, gameId, moment: 0 },
      { kind: "frontier-day", chainId, gameId: 1.5, moment: 1 },
    ])
      expect((await sharer.browser.request("/api/shares", { body })).status).toBe(400);
    const signedOut = createBrowser();
    expect(
      (await signedOut.request("/api/shares", { body: { kind: "frontier-day", chainId, gameId, moment: 1 } })).status,
    ).toBe(401);
  });

  it(`counts a friend who opened the link, then joined, then earned ${FRIEND_GLORY} Glory`, async () => {
    const sharer = await player("sharer-funnel");
    expect(await sharer.tally()).toEqual({
      links: 0,
      posted: 0,
      visits: 0,
      joined: 0,
      activated: 0,
      friendsPaid: 0,
      fragmentsEarned: 0,
    });
    const code = await sharer.share(3);
    expect((await sharer.browser.request(`/api/shares/${code}/posted`, { method: "POST" })).status).toBe(204);

    // The sharer opening their own post is no reach.
    await visit(sharer.browser, code);
    const friendBrowser = createBrowser();
    await visit(friendBrowser, code);
    await visit(friendBrowser, code);
    expect(await sharer.tally()).toEqual({
      links: 1,
      posted: 1,
      visits: 1,
      joined: 0,
      activated: 0,
      friendsPaid: 0,
      fragmentsEarned: 0,
    });

    const friend = await player("friend-funnel", friendBrowser);
    expect(await sharer.tally()).toEqual({
      links: 1,
      posted: 1,
      visits: 1,
      joined: 1,
      activated: 0,
      friendsPaid: 0,
      fragmentsEarned: 0,
    });
    friend.earn(FRIEND_GLORY - 1);
    await minuteCron();
    expect((await sharer.tally()).activated).toBe(0);
    friend.earn(FRIEND_GLORY);
    await minuteCron();
    expect(await sharer.tally()).toEqual({
      links: 1,
      posted: 1,
      visits: 1,
      joined: 1,
      activated: 1,
      friendsPaid: 1,
      fragmentsEarned: FRIEND_FRAGMENTS,
    });
  });

  it("dates a join from the account's making, and counts Glory earned in the link's game however late it is first settled", async () => {
    const sharer = await player("sharer-late-read");
    const friendBrowser = createBrowser();
    await visit(friendBrowser, await sharer.share(6));
    const friend = await player("friend-late-read", friendBrowser);
    friend.earn(200);
    vi.useFakeTimers({ toFake: ["Date"], now: Date.now() + 21 * 24 * 3_600_000, shouldAdvanceTime: true });
    onTestFinished(() => {
      vi.useRealTimers();
    });
    await minuteCron();
    expect(await sharer.tally()).toMatchObject({ joined: 1, activated: 1 });
    const row = await env.DB.prepare(
      `SELECT j."joined_at" AS "joinedAt", CAST(strftime('%s', u."createdAt") AS INTEGER) AS "madeAt"
       FROM "share_joins" j JOIN "user" u ON u."realmsId" = j."friend" WHERE j."friend" = ?`,
    )
      .bind(friend.realmsId)
      .first<{ joinedAt: number; madeAt: number }>();
    expect(row!.joinedAt).toBe(row!.madeAt);
  });

  it("settles a join whose Herald stayed silent for weeks once it answers, and a read of the tally or the friends settles nothing", async () => {
    const sharer = await player("sharer-silent-board");
    const friendBrowser = createBrowser();
    await visit(friendBrowser, await sharer.share(7));
    const friend = await player("friend-silent-board", friendBrowser);
    friend.earn(FRIEND_GLORY);
    const activatedAt = async () =>
      (
        await env.DB.prepare(`SELECT "activated_at" AS "at" FROM "share_joins" WHERE "friend" = ?`)
          .bind(friend.realmsId)
          .first<{ at: number | null }>()
      )?.at ?? null;
    expect((await sharer.browser.request("/api/shares/friends")).status).toBe(200);
    expect(await sharer.tally()).toMatchObject({ joined: 1, activated: 0 });
    expect(await activatedAt()).toBeNull();

    heralds.delete(raceUrl);
    await minuteCron();
    expect(await sharer.tally()).toMatchObject({ joined: 1, activated: 0 });
    vi.useFakeTimers({ toFake: ["Date"], now: Date.now() + 28 * 24 * 3_600_000, shouldAdvanceTime: true });
    onTestFinished(() => {
      vi.useRealTimers();
      publishRace();
    });
    publishRace();
    await minuteCron();
    expect(await sharer.tally()).toMatchObject({ joined: 1, activated: 1 });
  });

  it("joins the account that signs in on a browser to the first link that browser opened, once", async () => {
    const first = await player("sharer-first");
    const second = await player("sharer-second");
    const browser = createBrowser();
    await visit(browser, await first.share(4));
    await visit(browser, await second.share(4));
    await player("friend-first-touch", browser);
    await player("friend-second-touch", browser);
    expect([(await first.tally()).joined, (await second.tally()).joined]).toEqual([1, 0]);
  });

  it("joins no one's link to the sharer's own new account on their own browser", async () => {
    const sharer = await player("sharer-alt");
    const code = await sharer.share(5);
    await visit(sharer.browser, code);
    await player("sharer-alt-second", sharer.browser);
    expect((await sharer.tally()).joined).toBe(0);
  });

  const typeCode = async (who: Awaited<ReturnType<typeof player>>, code: string) => {
    const response = await who.browser.request("/api/seal-code", { body: { code } });
    return [response.status, await response.json()] as [number, unknown];
  };
  const typedInvite = async (who: Awaited<ReturnType<typeof player>>) =>
    ((await (await who.browser.request("/api/shares/invite", { method: "POST" })).json()) as { code: string }).code;

  it("joins a new account to the sharer whose invite code it types into the code field, once, and names them", async () => {
    const sharer = await player("typed-sharer");
    await env.DB.prepare(`UPDATE "user" SET "name" = 'Emberhand' WHERE "realmsId" = ?`).bind(sharer.realmsId).run();
    const friend = await player("typed-friend");
    const code = await typedInvite(sharer);
    expect(await typeCode(friend, code.toLowerCase())).toEqual([
      200,
      expect.objectContaining({ invite: { name: "Emberhand" } }),
    ]);
    expect((await sharer.tally()).joined).toBe(1);
    expect(await typeCode(friend, code)).toEqual([409, { error: "referrer_held" }]);
    expect((await sharer.tally()).joined).toBe(1);
  });

  it("joins a signed-in account to a link it opens right away, and names an unnamed sharer as no one", async () => {
    const sharer = await player("opened-sharer");
    const friend = await player("opened-friend");
    expect((await visit(friend.browser, await sharer.share(11)))[0]).toBe(200);
    expect((await sharer.tally()).joined).toBe(1);
    const own = await player("opened-own");
    await visit(own.browser, await own.share(11));
    expect((await own.tally()).joined).toBe(0);
    const unnamed = await player("typed-unnamed-sharer");
    const late = await player("typed-unnamed-friend");
    expect(await typeCode(late, await typedInvite(unnamed))).toEqual([
      200,
      expect.objectContaining({ invite: { name: null } }),
    ]);
  });

  it("refuses a typed invite code to its own sharer, and to an account on a browser the sharer signed in on, which may still type another's", async () => {
    const sharer = await player("typed-own");
    const code = await typedInvite(sharer);
    expect(await typeCode(sharer, code)).toEqual([409, { error: "own_invite_code" }]);
    const alt = await player("typed-own-alt", sharer.browser);
    expect(await typeCode(alt, code)).toEqual([409, { error: "own_invite_code" }]);
    expect((await sharer.tally()).joined).toBe(0);
    const other = await player("typed-own-other");
    expect((await typeCode(alt, await typedInvite(other)))[0]).toBe(200);
    expect((await other.tally()).joined).toBe(1);
  });

  it("keeps the referrer a link gave an account when it types another sharer's invite code", async () => {
    const first = await player("typed-first-link");
    const second = await player("typed-second-code");
    const browser = createBrowser();
    await visit(browser, await first.share(17));
    const friend = await player("typed-linked-friend", browser);
    expect(await typeCode(friend, await typedInvite(second))).toEqual([409, { error: "referrer_held" }]);
    expect((await first.tally()).joined).toBe(1);
    expect((await second.tally()).joined).toBe(0);
  });

  it("says whether the signed-in account can still join an invite: open in its first week, closed once joined, old or playing", async () => {
    const claimOpen = async (who: Awaited<ReturnType<typeof player>>) =>
      ((await (await who.browser.request("/api/shares/claim")).json()) as { open: boolean | null }).open;
    const sharer = await player("claim-open-sharer");
    const fresh = await player("claim-open-fresh");
    expect(await claimOpen(fresh)).toBe(true);
    expect((await typeCode(fresh, await typedInvite(sharer)))[0]).toBe(200);
    expect(await claimOpen(fresh)).toBe(false);
    const old = await player("claim-open-old");
    await pastFirstWeek(old);
    expect(await claimOpen(old)).toBe(false);
    const playing = await player("claim-open-playing");
    playing.earn(10);
    expect(await claimOpen(playing)).toBe(false);
    const unread = await player("claim-open-unread");
    const games = heralds.get(`${shard}/games`);
    heralds.delete(`${shard}/games`);
    expect(await claimOpen(unread)).toBeNull();
    heralds.set(`${shard}/games`, games);
    expect((await createBrowser().request("/api/shares/claim")).status).toBe(401);
  });

  it("takes a typed invite code only in an account's first week, and only before it earns Glory", async () => {
    const sharer = await player("typed-window");
    const code = await typedInvite(sharer);
    const old = await player("typed-old-friend");
    await pastFirstWeek(old);
    expect(await typeCode(old, code)).toEqual([409, { error: "account_too_old" }]);
    const playing = await player("typed-playing-friend");
    playing.earn(10);
    expect(await typeCode(playing, code)).toEqual([409, { error: "already_playing" }]);
    expect((await sharer.tally()).joined).toBe(0);
  });

  it("answers a typed invite code and an opened link while Herald's games are down, and joins neither", async () => {
    const sharer = await player("outage-sharer");
    const code = await typedInvite(sharer);
    const link = await sharer.share(8);
    const friend = await player("outage-friend");
    const games = heralds.get(`${shard}/games`);
    heralds.delete(`${shard}/games`);
    expect(await typeCode(friend, code)).toEqual([503, { error: "season_unavailable" }]);
    expect((await visit(friend.browser, link))[0]).toBe(200);
    heralds.set(`${shard}/games`, games);
    expect((await sharer.tally()).joined).toBe(0);
  });

  /** The shared game's facts Herald answers for an account: its realm, and every home's Aspect. */
  const publishAspects = (account: string, aspectOfRealm: number | null) =>
    heralds.set(`${shard}/games/${gameId}/snapshot?models=Structure%2CHomeAspect&owner=${account}`, {
      game_id: String(gameId),
      confirmed_block: 1,
      models: [
        { model: "Structure", rows: [{ key: "7", value: { entity_id: "7", owner: account } }] },
        {
          model: "HomeAspect",
          rows:
            aspectOfRealm === null
              ? [{ key: "8", value: { game_id: gameId, home: "8", aspect: 1 } }]
              : [{ key: "7", value: { game_id: gameId, home: "7", aspect: aspectOfRealm } }],
        },
      ],
    });
  const ownInvite = (who: Awaited<ReturnType<typeof player>>) =>
    who.browser.request("/api/shares/invite", { method: "POST" });
  const inviteCode = async (who: Awaited<ReturnType<typeof player>>) =>
    ((await (await ownInvite(who)).json()) as { code: string }).code;
  const withoutSeasonGame = () => {
    heralds.set(`${shard}/games`, { chain: chainId, games: [] });
    onTestFinished(() => void publishGames());
  };

  it("invites to the Aspect the game's Herald names for the sharer, whatever Order they pledge, and by no other route", async () => {
    const sharer = await player("inviter-luminary");
    await env.DB.prepare(`UPDATE "user" SET "name" = 'Linden' WHERE "realmsId" = ?`).bind(sharer.realmsId).run();
    publishAspects(sharer.account, 2);
    const code = await inviteCode(sharer);
    await sharer.browser.request("/api/order-intent", { body: { order: 13 } });
    expect(await inviteCode(sharer)).toBe(code);
    expect(await visit(createBrowser(), code)).toEqual([
      200,
      { kind: "aspect", moment: 2, name: "Linden", order: null, members: null },
    ]);
    const named = await sharer.browser.request("/api/shares", { body: { kind: "aspect", chainId, gameId, moment: 2 } });
    expect(named.status).toBe(400);
  });

  it("names a playing sharer's Aspect from the game's Herald alone, even while the calendar cannot answer", async () => {
    const sharer = await player("calendar-down-inviter");
    publishAspects(sharer.account, 3);
    seasonPhases = null;
    onTestFinished(() => void (seasonPhases = comingSeason()));
    const made = (await (await ownInvite(sharer)).json()) as { code: string; aspect: number };
    expect(made).toEqual({ code: expect.any(String), aspect: 3 });
    expect(await visit(createBrowser(), made.code)).toMatchObject([200, { kind: "aspect", moment: 3 }]);
  });

  it("invites to the coming season before any game, to the Aspect of the Order the sharer chose, and records the friend who came by it as joined", async () => {
    withoutSeasonGame();
    const sharer = await player("season-inviter");
    await env.DB.prepare(`UPDATE "user" SET "name" = 'Dana' WHERE "realmsId" = ?`).bind(sharer.realmsId).run();
    const titans = orders.find(({ fullOrderName }) => fullOrderName === "Order of Titans")!;

    const made = await ownInvite(sharer);
    expect(made.status).toBe(200);
    const { code } = (await made.json()) as { code: string };
    expect(await visit(createBrowser(), code)).toEqual([
      200,
      { kind: "aspect", moment: null, name: "Dana", order: null, members: null },
    ]);
    await sharer.browser.request("/api/order-intent", { body: { order: titans.orderId } });
    expect(await (await ownInvite(sharer)).json()).toEqual({ code, aspect: titans.aspect });

    const friendBrowser = createBrowser();
    const [status, seen] = await visit(friendBrowser, code);
    expect([status, seen]).toEqual([
      200,
      { kind: "aspect", moment: titans.aspect, name: "Dana", order: titans.orderId, members: expect.any(Number) },
    ]);
    const ally = await player("season-ally");
    const giants = orders.find(({ fullOrderName }) => fullOrderName === "Order of Giants")!;
    await ally.browser.request("/api/order-intent", { body: { order: giants.orderId } });
    expect((await visit(createBrowser(), code))[1]).toEqual({ ...seen, members: seen.members + 1 });
    const friend = await player("season-invited", friendBrowser);
    expect(await (await friend.browser.request("/api/shares/joined")).json()).toEqual({
      kind: "aspect",
      chainId: null,
      gameId: null,
      moment: titans.aspect,
      name: "Dana",
    });
    expect(await sharer.tally()).toEqual({
      links: 1,
      posted: 0,
      visits: 3,
      joined: 1,
      activated: 0,
      friendsPaid: 0,
      fragmentsEarned: 0,
    });
  });

  it("lands a pre-season invite in the Aspect its sharer plays for now, after a change before the season", async () => {
    withoutSeasonGame();
    const sharer = await player("season-switcher");
    const titans = orders.find(({ fullOrderName }) => fullOrderName === "Order of Titans")!;
    const elsewhere = orders.find(({ aspect }) => aspect !== null && aspect !== titans.aspect)!;
    await sharer.browser.request("/api/order-intent", { body: { order: titans.orderId } });
    const code = await inviteCode(sharer);
    expect((await visit(createBrowser(), code))[1]).toMatchObject({ moment: titans.aspect, order: titans.orderId });
    await sharer.browser.request("/api/order-intent", { body: { order: elsewhere.orderId } });
    expect(await (await ownInvite(sharer)).json()).toEqual({ code, aspect: elsewhere.aspect });
    const friendBrowser = createBrowser();
    expect((await visit(friendBrowser, code))[1]).toMatchObject({ moment: elsewhere.aspect, order: elsewhere.orderId });
    const friend = await player("season-switcher-friend", friendBrowser);
    expect(await (await friend.browser.request("/api/shares/joined")).json()).toMatchObject({
      moment: elsewhere.aspect,
    });
  });

  const joinBy = async (code: string, name: string) => {
    const browser = createBrowser();
    await visit(browser, code);
    return player(name, browser);
  };
  const fragmentCredits = () =>
    relay.mock.calls
      .filter(([operation]) => operation === "creditFragments")
      .map(([, credit]) => credit as Record<string, unknown>);

  it("names the Aspect a sharer picked before the season while they have not founded in it yet", async () => {
    const sharer = await player("pledged-unfounded");
    const titans = orders.find(({ fullOrderName }) => fullOrderName === "Order of Titans")!;
    await sharer.browser.request("/api/order-intent", { body: { order: titans.orderId } });
    publishAspects(sharer.account, null);
    expect(await (await ownInvite(sharer)).json()).toEqual({ code: expect.any(String), aspect: titans.aspect });
  });

  it("makes a player one invite link, ready before they have an Aspect, naming the Aspect its Herald knows for them, and keeps the link and the friend who opens it while Herald cannot answer", async () => {
    const sharer = await player("own-inviter");
    publishAspects(sharer.account, null);
    const made = await ownInvite(sharer);
    expect(made.status).toBe(200);
    const { code } = (await made.json()) as { code: string };
    publishAspects(sharer.account, 4);
    expect(await (await ownInvite(sharer)).json()).toEqual({ code, aspect: 4 });
    heralds.delete(`${shard}/games/${gameId}/snapshot?models=Structure%2CHomeAspect&owner=${sharer.account}`);
    expect([(await ownInvite(sharer)).status, await (await ownInvite(sharer)).json()]).toEqual([200, { code }]);
    const friendBrowser = createBrowser();
    expect(await visit(friendBrowser, code)).toEqual([200, { kind: "aspect", name: null, order: null, members: null }]);
    const friend = await player("own-inviter-friend", friendBrowser);
    expect((await friend.browser.request("/api/shares/joined")).status).toBe(503);
    expect(await sharer.tally()).toMatchObject({ visits: 1, joined: 1 });
    expect((await createBrowser().request("/api/shares/invite", { method: "POST" })).status).toBe(401);
  });

  it("lists the friends a player's invites brought, newest first, with their Glory and how far each went", async () => {
    const sharer = await player("friends-sharer");
    publishAspects(sharer.account, 2);
    const code = await inviteCode(sharer);
    const paid = await joinBy(code, "friends-paid");
    const playing = await joinBy(code, "friends-playing");
    const reached = await joinBy(code, "friends-reached");
    await env.DB.prepare(`UPDATE "user" SET "name" = 'Rowan' WHERE "realmsId" = ?`).bind(paid.realmsId).run();
    paid.earn(FRIEND_GLORY);
    playing.earn(FRIEND_GLORY - 1);
    await minuteCron();
    reached.earn(120);
    relay.mockResolvedValueOnce(Response.json({ error: "fragment_credit_unavailable" }, { status: 503 }));
    await minuteCron();
    const friends = await sharer.browser.request("/api/shares/friends");
    expect(friends.status).toBe(200);
    expect(await friends.json()).toEqual({
      friends: [
        { id: expect.any(Number), name: null, joinedAt: expect.any(Number), glory: 120, state: "reached" },
        {
          id: expect.any(Number),
          name: null,
          joinedAt: expect.any(Number),
          glory: FRIEND_GLORY - 1,
          state: "joined",
        },
        { id: expect.any(Number), name: "Rowan", joinedAt: expect.any(Number), glory: FRIEND_GLORY, state: "paid" },
      ],
      leader: null,
    });
    expect(await (await paid.browser.request("/api/shares/friends")).json()).toEqual({ friends: [], leader: null });
    expect((await createBrowser().request("/api/shares/friends")).status).toBe(401);
    await minuteCron();
    const delivered = (await (await sharer.browser.request("/api/shares/friends")).json()) as {
      friends: { state: string }[];
    };
    expect(delivered.friends.map(({ state }) => state)).toEqual(["paid", "joined", "paid"]);
  });

  it(`pays an Aspect invite's sharer ${FRIEND_FRAGMENTS} Fragments for each friend at ${FRIEND_GLORY} Glory, past ten, with no bonus`, async () => {
    const sharer = await player("payout-sharer");
    publishAspects(sharer.account, 2);
    const code = await inviteCode(sharer);
    const friends = await bringFriends(code, "payout-friend", 11);
    relay.mockClear();
    friends.earn(9);
    await minuteCron();
    expect(await sharer.tally()).toMatchObject({ activated: 9, friendsPaid: 9, fragmentsEarned: 9 * FRIEND_FRAGMENTS });
    friends.earn(11);
    await minuteCron();
    await minuteCron();
    expect(await sharer.tally()).toMatchObject({
      activated: 11,
      friendsPaid: 11,
      fragmentsEarned: 11 * FRIEND_FRAGMENTS,
    });
    const credits = fragmentCredits().filter(({ realmsId }) => realmsId === sharer.realmsId);
    expect(credits.map(({ amount }) => amount)).toEqual(Array(11).fill(FRIEND_FRAGMENTS));
  });

  it("pays nothing for a friend on the sharer's own mailbox, and the minute cron retries a credit the relay refused until it takes it, once", async () => {
    const sharer = await player("mailbox-sharer");
    publishAspects(sharer.account, 3);
    const code = await inviteCode(sharer);
    const alt = await joinBy(code, "mailbox-sharer+alt");
    const friend = await joinBy(code, "mailbox-friend");
    alt.earn(FRIEND_GLORY);
    friend.earn(FRIEND_GLORY);
    relay.mockClear();
    relay.mockResolvedValueOnce(Response.json({ error: "fragment_credit_unavailable" }, { status: 503 }));
    await minuteCron();
    expect(await sharer.tally()).toMatchObject({ activated: 2, friendsPaid: 0, fragmentsEarned: 0 });
    await minuteCron();
    await minuteCron();
    expect(await sharer.tally()).toMatchObject({ activated: 2, friendsPaid: 1, fragmentsEarned: FRIEND_FRAGMENTS });
    const paid = {
      id: `friend:${friend.realmsId}`,
      realmsId: sharer.realmsId,
      chainId,
      gameId,
      amount: FRIEND_FRAGMENTS,
    };
    expect(fragmentCredits()).toEqual([paid, paid]);
  });

  it("stops retrying a permanently refused invite payout without counting it as paid, while retrying 409 shard_chain_differs", async () => {
    const sharer = await player("refused-payout-sharer");
    publishAspects(sharer.account, 3);
    const code = await inviteCode(sharer);
    const permanentlyRefused = await joinBy(code, "refused-payout-friend");
    const transientChain = await joinBy(code, "transient-payout-friend");
    permanentlyRefused.earn(FRIEND_GLORY);
    relay.mockClear();
    relay.mockResolvedValueOnce(Response.json({ error: "already_credited" }, { status: 409 }));
    await minuteCron();
    await minuteCron();
    expect(await sharer.tally()).toMatchObject({ activated: 1, friendsPaid: 0, fragmentsEarned: 0 });
    expect(fragmentCredits()).toHaveLength(1);

    transientChain.earn(FRIEND_GLORY);
    relay.mockClear();
    relay.mockResolvedValueOnce(Response.json({ error: "shard_chain_differs" }, { status: 409 }));
    await minuteCron();
    expect(await sharer.tally()).toMatchObject({ activated: 2, friendsPaid: 0, fragmentsEarned: 0 });
    await minuteCron();
    await minuteCron();
    expect(await sharer.tally()).toMatchObject({ activated: 2, friendsPaid: 1, fragmentsEarned: FRIEND_FRAGMENTS });
    expect(fragmentCredits()).toHaveLength(2);
  });

  it("keeps the pre-season invite while only a testnet game runs, and its Glory neither pays the sharer nor uses up the friend", async () => {
    publishGames(testnetGameName(1_801_000_000));
    onTestFinished(() => void publishGames());
    const sharer = await player("testnet-sharer");
    const titans = orders.find(({ fullOrderName }) => fullOrderName === "Order of Titans")!;
    await sharer.browser.request("/api/order-intent", { body: { order: titans.orderId } });
    const made = await ownInvite(sharer);
    const invite = (await made.json()) as { code: string };
    expect(invite).toEqual({ code: expect.any(String), aspect: titans.aspect });
    const friend = await joinBy(invite.code, "testnet-friend");
    relay.mockClear();
    friend.earn(FRIEND_GLORY);
    await minuteCron();
    expect(await sharer.tally()).toMatchObject({ activated: 0, friendsPaid: 0, fragmentsEarned: 0 });
    expect(fragmentCredits()).toEqual([]);
    publishGames();
    await minuteCron();
    expect(await sharer.tally()).toMatchObject({ activated: 1, friendsPaid: 1, fragmentsEarned: FRIEND_FRAGMENTS });
    expect(fragmentCredits()).toEqual([
      {
        id: `friend:${friend.realmsId}`,
        realmsId: sharer.realmsId,
        chainId,
        gameId,
        amount: FRIEND_FRAGMENTS,
      },
    ]);
  });

  it("pays a sharer once per friend, whichever Season game the friend earned their Glory in, and counts none whose credit still waits", async () => {
    const otherGame = gameId + 1;
    withoutSeasonGame();
    const sharer = await player("two-games-sharer");
    const titans = orders.find(({ fullOrderName }) => fullOrderName === "Order of Titans")!;
    await sharer.browser.request("/api/order-intent", { body: { order: titans.orderId } });
    const code = await inviteCode(sharer);
    const first = await joinBy(code, "two-games-first");
    const third = await joinBy(code, "two-games-third");
    const second = await joinBy(code, "two-games-second");
    heralds.set(`${shard}/games`, {
      chain: chainId,
      games: [gameId, otherGame].map((id) => ({
        game_id: id,
        name: seasonGameName(1_801_000_000 + id),
        mode: "frontier",
        status: "Live",
        clock: { end_at: 0 },
      })),
    });
    onTestFinished(() => {
      publishGames();
      heralds.delete(`${shard}/games/${otherGame}/snapshot?models=RaceMember%2CStructure&aspect_members=true`);
    });
    first.earn(FRIEND_GLORY);
    third.earn(FRIEND_GLORY);
    await minuteCron();
    expect(await sharer.tally()).toMatchObject({ friendsPaid: 2, fragmentsEarned: 200 });
    heralds.set(`${shard}/games/${otherGame}/snapshot?models=RaceMember%2CStructure&aspect_members=true`, {
      game_id: String(otherGame),
      confirmed_block: 1,
      models: [
        {
          model: "RaceMember",
          rows: [1, 2].map((entity) => ({
            key: String(entity),
            value: { game_id: otherGame, entity_id: String(entity), glory: String(100e9) },
          })),
        },
        {
          model: "Structure",
          rows: [second, first].map(({ account }, index) => ({
            key: String(index + 1),
            value: { game_id: otherGame, entity_id: String(index + 1), owner: account },
          })),
        },
      ],
    });
    relay.mockClear();
    relay.mockResolvedValueOnce(Response.json({ error: "fragment_credit_unavailable" }, { status: 503 }));
    await minuteCron();
    expect(await sharer.tally()).toMatchObject({ activated: 3, friendsPaid: 2, fragmentsEarned: 2 * FRIEND_FRAGMENTS });
    await minuteCron();
    expect(await sharer.tally()).toMatchObject({ friendsPaid: 3, fragmentsEarned: 3 * FRIEND_FRAGMENTS });
    expect(fragmentCredits().map(({ id, gameId: paidIn }) => [id, paidIn])).toEqual([
      [`friend:${second.realmsId}`, otherGame],
      [`friend:${second.realmsId}`, otherGame],
    ]);
  });

  it("pays a sharer once for a friend who came by their shared day, as for one who came by their invite", async () => {
    const sharer = await player("day-sharer");
    const friend = await joinBy(await sharer.share(4), "day-sharer-friend");
    relay.mockClear();
    friend.earn(FRIEND_GLORY);
    for (const _ of [1, 2, 3]) await minuteCron();
    expect(await sharer.tally()).toMatchObject({ activated: 1, friendsPaid: 1, fragmentsEarned: FRIEND_FRAGMENTS });
    expect(fragmentCredits()).toEqual([
      { id: `friend:${friend.realmsId}`, realmsId: sharer.realmsId, chainId, gameId, amount: FRIEND_FRAGMENTS },
    ]);
  });

  it("pays nothing to a sharer who deleted their account, however late their friend earns the Glory", async () => {
    const sharer = await player("deleted-sharer");
    publishAspects(sharer.account, 4);
    const friend = await joinBy(await inviteCode(sharer), "deleted-sharer-friend");
    const user = await env.DB.prepare('SELECT * FROM "user" WHERE "realmsId" = ?').bind(sharer.realmsId).first<User>();
    await env.DB.batch(accountDeletion(env.DB, user!, sharer.realmsId, Date.now()));
    relay.mockClear();
    friend.earn(FRIEND_GLORY);
    await minuteCron();
    expect(fragmentCredits()).toEqual([]);
    expect(
      await env.DB.prepare('SELECT COUNT(*) AS "rows" FROM "share_payouts" WHERE "sharer" = ?')
        .bind(sharer.realmsId)
        .first<{ rows: number }>(),
    ).toEqual({ rows: 0 });
  });

  it("tells a new account the invite it came by, and nothing to an account no link brought", async () => {
    const sharer = await player("inviter-havoc");
    await env.DB.prepare(`UPDATE "user" SET "name" = 'Cael' WHERE "realmsId" = ?`).bind(sharer.realmsId).run();
    publishAspects(sharer.account, 3);
    const code = await inviteCode(sharer);
    const friendBrowser = createBrowser();
    await visit(friendBrowser, code);
    const friend = await player("invited-to-havoc", friendBrowser);
    expect(await (await friend.browser.request("/api/shares/joined")).json()).toEqual({
      kind: "aspect",
      chainId,
      gameId,
      moment: 3,
      name: "Cael",
    });
    const alone = await player("came-alone");
    expect(await (await alone.browser.request("/api/shares/joined")).json()).toBeNull();
    expect((await createBrowser().request("/api/shares/joined")).status).toBe(401);
  });

  it("offers an account past its first week the Aspect of the first invite it opened, and counts no join for it", async () => {
    const sharer = await player("inviter-of-old-hand");
    await env.DB.prepare(`UPDATE "user" SET "name" = 'Maren' WHERE "realmsId" = ?`).bind(sharer.realmsId).run();
    publishAspects(sharer.account, 2);
    const code = await inviteCode(sharer);
    const oldHand = await player("old-hand");
    await pastFirstWeek(oldHand);
    expect(await (await oldHand.browser.request("/api/shares/joined")).json()).toBeNull();
    await visit(sharer.browser, code);
    expect(await (await sharer.browser.request("/api/shares/joined")).json()).toBeNull();
    await visit(oldHand.browser, code);
    const offered = { kind: "aspect", chainId, gameId, moment: 2, name: "Maren" };
    expect(await (await oldHand.browser.request("/api/shares/joined")).json()).toEqual(offered);
    expect(await sharer.tally()).toMatchObject({ visits: 1, joined: 0 });

    const later = await player("later-inviter-of-old-hand");
    await env.DB.prepare(`UPDATE "user" SET "name" = 'Corin' WHERE "realmsId" = ?`).bind(later.realmsId).run();
    publishAspects(later.account, 4);
    const laterCode = await inviteCode(later);
    await visit(oldHand.browser, laterCode);
    expect(await sharer.tally()).toMatchObject({ visits: 1, joined: 0 });
    expect(await (await oldHand.browser.request("/api/shares/joined")).json()).toEqual(offered);
  });

  it("unfurls an invite as the sharer inviting to Frontier, whatever their Aspect", async () => {
    const sharer = await player("inviter-unfurl");
    await env.DB.prepare(`UPDATE "user" SET "name" = 'Orrin' WHERE "realmsId" = ?`).bind(sharer.realmsId).run();
    publishAspects(sharer.account, 4);
    const code = await inviteCode(sharer);
    const [status, html] = await page(code);
    expect(status).toBe(200);
    expect(tag(html, "og:title")).toBe("Orrin invites you to Frontier");
  });

  /** A JPEG as the share sheet's browser makes it: its start marker, then the rest of its bytes. */
  const jpeg = (size = 2_048) => {
    const bytes = new Uint8Array(size).fill(7);
    bytes.set([0xff, 0xd8, 0xff, 0xe0]);
    return bytes;
  };
  const upload = (who: Awaited<ReturnType<typeof player>>, code: string, bytes: Uint8Array, type = "image/jpeg") =>
    who.browser.request(`/api/shares/${code}/card`, { method: "PUT", file: { bytes, type } });
  const page = async (code: string) => {
    const response = await createBrowser().request(`/s/${code}`);
    return [response.status, await response.text()] as [number, string];
  };
  const tag = (html: string, name: string) =>
    new RegExp(`<meta (?:property|name)="${name}" content="([^"]*)"`).exec(html)?.[1];

  it("keeps the card a sharer's browser made for their link, and serves it to anyone", async () => {
    const sharer = await player("sharer-card");
    const code = await sharer.share(14);
    const card = jpeg();
    expect((await upload(sharer, code, card)).status).toBe(204);
    const served = await createBrowser().request(`/api/shares/${code}/card`);
    expect(served.status).toBe(200);
    expect(served.headers.get("content-type")).toBe("image/jpeg");
    expect(new Uint8Array(await served.arrayBuffer())).toEqual(card);
    expect((await createBrowser().request(`/api/shares/${await sharer.share(15)}/card`)).status).toBe(404);
    // A link that is gone (its account's rows cascade) serves no card, whatever R2 still holds.
    await env.DB.prepare(`DELETE FROM "share_links" WHERE "code" = ?`).bind(code).run();
    expect(shareCards.objects.has(`cards/${code}.jpg`)).toBe(true);
    expect((await createBrowser().request(`/api/shares/${code}/card`)).status).toBe(404);
  });

  it("takes a card only from the link's sharer, and only a JPEG of at most a megabyte", async () => {
    const sharer = await player("sharer-card-refused");
    const other = await player("other-card-refused");
    const code = await sharer.share(16);
    expect((await upload(other, code, jpeg())).status).toBe(404);
    expect((await upload(sharer, code, jpeg(), "image/png")).status).toBe(400);
    expect((await upload(sharer, code, new Uint8Array(2_048).fill(7))).status).toBe(400);
    expect((await upload(sharer, code, jpeg(1_000_001))).status).toBe(400);
    const signedOut = createBrowser();
    expect(
      (
        await signedOut.request(`/api/shares/${code}/card`, {
          method: "PUT",
          file: { bytes: jpeg(), type: "image/jpeg" },
        })
      ).status,
    ).toBe(401);
    expect(shareCards.objects.has(`cards/${code}.jpg`)).toBe(false);
  });

  it("unfurls a shared link as its own: who shared which day, the pitch, its address, and its card once made", async () => {
    const sharer = await player("sharer-unfurl");
    await env.DB.prepare(`UPDATE "user" SET "name" = 'Ash "Walker" <3' WHERE "realmsId" = ?`)
      .bind(sharer.realmsId)
      .run();
    const code = await sharer.share(21);
    const [status, before] = await page(code);
    expect(status).toBe(200);
    expect(tag(before, "og:title")).toBe("Ash &quot;Walker&quot; &lt;3 shared Day 21 of Frontier");
    expect(before).toContain("<title>Ash &quot;Walker&quot; &lt;3 shared Day 21 of Frontier</title>");
    expect(tag(before, "og:description")).toBe(
      "A new map every day. Send your armies into the fog and bring home what they find. Your realm is free.",
    );
    expect(tag(before, "og:url")).toBe(`${ORIGIN}/s/${code}`);
    // Until the sharer's browser made the card, the game's own preview stands.
    expect(tag(before, "og:image")).toBe(`${ORIGIN}/images/covers/link-preview.png`);

    await upload(sharer, code, jpeg());
    const [, after] = await page(code);
    expect(tag(after, "og:image")).toBe(`${ORIGIN}/api/shares/${code}/card`);
    expect(tag(after, "twitter:image")).toBe(`${ORIGIN}/api/shares/${code}/card`);
    expect(tag(after, "twitter:card")).toBe("summary_large_image");
  });

  it("serves the game's page as the host answered for a link that leads nowhere", async () => {
    expect(await page("NOPE2345")).toEqual([200, GAME_PAGE]);
    expect(await page("not-a-code")).toEqual([200, GAME_PAGE]);
  });

  it("counts first visits by the tag their link carried, never the sharer's own", async () => {
    const sharer = await player("sharer-channels");
    const code = await sharer.share(30);
    const via = (browser: ReturnType<typeof createBrowser>, channel: unknown) =>
      browser.request(`/api/shares/${code}/visit`, { body: { via: channel } });
    const tagsNow = async () =>
      (
        (await (await createBrowser().request("/api/operator/shares", { token: OPERATOR_TOKEN })).json()) as {
          firstVisitsByTag: { tag: string | null; visits: number }[];
        }
      ).firstVisitsByTag;
    const before = new Map((await tagsNow()).map(({ tag, visits }) => [tag, visits]));
    await via(createBrowser(), "x");
    await via(createBrowser(), "system");
    await via(createBrowser(), "system");
    await via(createBrowser(), "telegram");
    await via(sharer.browser, "x");
    const after = new Map((await tagsNow()).map(({ tag, visits }) => [tag, visits]));
    const added = (tag: string | null) => (after.get(tag) ?? 0) - (before.get(tag) ?? 0);
    expect([added("x"), added("system"), added(null)]).toEqual([1, 2, 1]);
  });

  it("reports every invite as one row, whatever game and Aspect an older one was kept with", async () => {
    const sharer = await player("invite-report");
    await inviteCode(sharer);
    await env.DB.prepare(
      `INSERT INTO "share_links" ("code", "sharer", "kind", "chain_id", "game_id", "moment", "created_at")
       VALUES ('RPRT2345', ?, 'aspect', ?, ?, 2, 1)`,
    )
      .bind(sharer.realmsId, chainId, gameId)
      .run();
    const { moments } = (await (
      await createBrowser().request("/api/operator/shares", { token: OPERATOR_TOKEN })
    ).json()) as { moments: { kind: string; links: number }[] };
    const invites = moments.filter(({ kind }) => kind === "aspect");
    expect(invites).toHaveLength(1);
    expect(invites[0]).toMatchObject({ chainId: null, gameId: null, moment: null });
    const links = await env.DB.prepare(`SELECT COUNT(*) AS "links" FROM "share_links" WHERE "kind" = 'aspect'`).first();
    expect(invites[0]!.links).toBe(links!.links);
  });

  it("reports every moment's funnel to the operator only, and leaves joins whose Herald cannot answer for later", async () => {
    const sharer = await player("sharer-report");
    const code = await sharer.share(9);
    const friendBrowser = createBrowser();
    await visit(friendBrowser, code);
    await player("friend-report", friendBrowser);
    expect((await createBrowser().request("/api/operator/shares")).status).toBe(401);

    heralds.delete(raceUrl);
    const waiting = (await (
      await createBrowser().request("/api/operator/shares", { token: OPERATOR_TOKEN })
    ).json()) as {
      unsettledJoins: number;
    };
    expect(waiting.unsettledJoins).toBeGreaterThan(0);
    publishRace();

    const report = (await (
      await createBrowser().request("/api/operator/shares", { token: OPERATOR_TOKEN })
    ).json()) as {
      unsettledJoins: number;
      moments: Record<string, unknown>[];
      topSharers: { realmsId: string; joined: number }[];
    };
    expect(report.unsettledJoins).toBe(0);
    expect(report.moments).toContainEqual({
      kind: "frontier-day",
      chainId,
      gameId,
      moment: 9,
      links: 1,
      posted: 0,
      visits: 1,
      joined: 1,
      activated: 0,
    });
    expect(report.topSharers.find((row) => row.realmsId === sharer.realmsId)?.joined).toBe(1);
  });

  const leaders = (method: "POST" | "DELETE", realmsId: string, token: string | undefined = OPERATOR_TOKEN) =>
    createBrowser().request("/api/operator/referral-leaders", { method, body: { realmsId }, token });
  const cashouts = async (realmsId?: string) => {
    const response = await createBrowser().request("/api/operator/referral-cashouts", {
      ...(realmsId ? { body: { realmsId, chainId, gameId } } : {}),
      token: OPERATOR_TOKEN,
    });
    return [response.status, await response.json()] as [number, any];
  };
  const friendsOf = async (who: Awaited<ReturnType<typeof player>>) =>
    (await (await who.browser.request("/api/shares/friends")).json()) as {
      friends: { id: number; name: string | null }[];
      leader: {
        bands: number[];
        earnedCents: number;
        leftCents: number;
        gifts: number;
        open: boolean;
        codes: string[];
      } | null;
    };
  const give = async (who: Awaited<ReturnType<typeof player>>, friend: number, fragments: number, after: number) => {
    const response = await who.browser.request("/api/referrals/gifts", { body: { friend, fragments, after } });
    return [response.status, await response.json()] as [number, any];
  };
  const nowSeconds = () => Math.floor(Date.now() / 1000);
  const leaderWorld = () => ({
    ...shareWorldOf(env, fetchShard),
    raceEndedAt: (season: NamedGame) => raceEndedAt(env, fetchShard, season),
    now: nowSeconds,
  });
  const leaderCron = () => settleLeaderFriends(leaderWorld());
  const listedLeader = async (realmsId: string) => {
    const [, listed] = await cashouts();
    return listed.leaders.find((row: { realmsId: string }) => row.realmsId === realmsId);
  };
  const bringFriends = async (code: string, tag: string, count: number) => {
    const friends = Array.from({ length: count }, (_, index) => ({
      realmsId: `0x${createHash("sha256").update(`${tag}-${index}`).digest("hex").slice(0, 62)}`,
      name: `${tag}-${index}`,
    }));
    await env.DB.batch(
      friends.flatMap(({ realmsId, name }) => [
        env.DB.prepare(
          `INSERT INTO "user" ("id", "name", "email", "emailVerified", "createdAt", "updatedAt", "realmsId")
           VALUES (?1, ?1, ?2, 1, '2026-12-01', '2026-12-01', ?3)`,
        ).bind(name, `${name}@friends.test`, realmsId),
        env.DB.prepare('INSERT INTO "realms_accounts" ("address", "realmsId") VALUES (?1, ?2), (?2, ?2)').bind(
          `0x1${realmsId.slice(2)}`,
          realmsId,
        ),
        env.DB.prepare(`INSERT INTO "share_joins" ("friend", "code", "joined_at") VALUES (?, ?, 1)`).bind(
          realmsId,
          code,
        ),
      ]),
    );
    const accounts = friends.map(({ realmsId }) => accountKey(realmsId));
    onTestFinished(() => {
      for (const account of accounts) glory.delete(account);
      publishRace();
    });
    return {
      realmsIds: friends.map(({ realmsId }) => realmsId),
      accounts,
      earn: (first: number) => {
        for (const account of accounts.slice(0, first)) glory.set(account, FRIEND_GLORY);
        publishRace();
      },
    };
  };
  const deleteAccountOf = async (realmsId: string, at = Date.now()) => {
    const user = await env.DB.prepare('SELECT * FROM "user" WHERE "realmsId" = ?').bind(realmsId).first<User>();
    await env.DB.batch(accountDeletion(env.DB, user!, realmsId, at));
  };
  const seasonEnds = (endAt: number) => {
    heralds.set(`${shard}/games`, {
      chain: chainId,
      games: [
        {
          game_id: gameId,
          name: seasonGameName(1_801_000_000),
          mode: "frontier",
          status: endAt > nowSeconds() ? "Live" : "Ended",
          clock: { end_at: endAt },
        },
      ],
    });
    onTestFinished(() => void publishGames());
  };
  const raceResultUrl = `${shard}/games/${gameId}/snapshot?models=RaceResult`;
  const raceResults = (endedAt: number) => {
    heralds.set(raceResultUrl, {
      game_id: String(gameId),
      confirmed_block: 1,
      models: [
        { model: "RaceResult", rows: [{ key: "1", value: { game_id: gameId, winner: null, ended_at: endedAt } }] },
      ],
    });
    onTestFinished(() => void heralds.delete(raceResultUrl));
  };
  const closeSeason = async (endAt = nowSeconds() - 1) => {
    seasonEnds(endAt);
    raceResults(endAt);
    await leaderCron();
  };
  const oldPayout = (id: string, sharer: string, friend: string | null, game: number) =>
    env.DB.prepare(
      `INSERT INTO "share_payouts" ("id", "sharer", "friend", "chain_id", "game_id", "amount", "created_at", "paid_at")
       VALUES (?, ?, ?, ?, ?, 100, 1, 1)`,
    ).bind(id, sharer, friend, chainId, game);

  it("earns a leader each band's dollars at its edges and nothing past the last friend it pays", async () => {
    const leader = await player("leader-edges");
    await leaders("POST", leader.realmsId);
    const brought = await bringFriends(await inviteCode(leader), "edge", 121);
    for (const [friends, counted, leftCents] of [
      [40, 40, 4_000],
      [41, 41, 4_200],
      [80, 80, 12_000],
      [81, 81, 12_300],
      [120, 120, 24_000],
      [121, 120, 24_000],
    ] as const) {
      brought.earn(friends);
      await leaderCron();
      await leaderCron();
      expect(await listedLeader(leader.realmsId)).toMatchObject({ friends: counted, leftCents });
    }
  });

  it("takes from a leader only what a deleted friend earned them: each friend who stayed keeps their place, and the next friend takes the freed one", async () => {
    const leader = await player("leader-places");
    await leaders("POST", leader.realmsId);
    const brought = await bringFriends(await inviteCode(leader), "place", 121);
    brought.earn(41);
    await leaderCron();
    await deleteAccountOf(brought.realmsIds[0]!);
    await leaderCron();
    expect(await listedLeader(leader.realmsId)).toMatchObject({ friends: 40, leftCents: 4_100 });
    brought.earn(120);
    await leaderCron();
    expect(await listedLeader(leader.realmsId)).toMatchObject({ friends: 119, leftCents: 23_700 });
    brought.earn(121);
    await leaderCron();
    expect(await listedLeader(leader.realmsId)).toMatchObject({ friends: 120, leftCents: 24_000 });
  });

  it("lets the 121st friend take a place a deleted friend freed, at that place's price", async () => {
    const leader = await player("leader-full");
    await leaders("POST", leader.realmsId);
    const brought = await bringFriends(await inviteCode(leader), "full", 121);
    brought.earn(121);
    await leaderCron();
    await deleteAccountOf(brought.realmsIds[0]!);
    expect(await listedLeader(leader.realmsId)).toMatchObject({ friends: 119, leftCents: 23_900 });
    await leaderCron();
    expect(await listedLeader(leader.realmsId)).toMatchObject({ friends: 120, leftCents: 24_000 });
  });

  it("claws back nothing spent when a friend is deleted, and takes no gift until the balance is positive again", async () => {
    const leader = await player("leader-below");
    await leaders("POST", leader.realmsId);
    const code = await inviteCode(leader);
    const brought = await bringFriends(code, "below", 4);
    brought.earn(1);
    await leaderCron();
    const friend = async () => (await friendsOf(leader)).friends[0]!.id;
    const stays = await friend();
    for (const after of [0, 1]) expect((await give(leader, stays, 100, after))[0]).toBe(200);
    await deleteAccountOf(brought.realmsIds[0]!);
    await leaderCron();
    relay.mockClear();
    expect((await friendsOf(leader)).leader).toMatchObject({
      bands: [0, 0, 0],
      earnedCents: 0,
      leftCents: 0,
      open: true,
    });
    expect((await give(leader, stays, 100, 2))[1]).toEqual({ error: "bank_short" });
    glory.set(brought.accounts[1]!, FRIEND_GLORY);
    publishRace();
    await leaderCron();
    expect((await give(leader, stays, 100, 2))[1]).toEqual({ error: "bank_short" });
    glory.set(brought.accounts[2]!, FRIEND_GLORY);
    publishRace();
    await leaderCron();
    expect((await give(leader, stays, 100, 2))[1].bank).toMatchObject({
      earnedCents: 200,
      leftCents: 50,
    });
    expect(fragmentCredits()).toHaveLength(1);
  });

  it("fixes a leader's payout at the season's close: a friend deleted just before it is not counted, one deleted just after it changes nothing", async () => {
    const leader = await player("leader-fixed");
    await leaders("POST", leader.realmsId);
    const brought = await bringFriends(await inviteCode(leader), "fixed", 3);
    brought.earn(3);
    await leaderCron();
    const closedAt = nowSeconds() - 10;
    await deleteAccountOf(brought.realmsIds[0]!, (closedAt - 1) * 1000);
    await deleteAccountOf(brought.realmsIds[1]!, (closedAt + 1) * 1000);
    expect(await cashouts(leader.realmsId)).toEqual([409, { error: "season_open" }]);
    await closeSeason(closedAt);
    expect(await listedLeader(leader.realmsId)).toMatchObject({ friends: 2, leftCents: 200, paid: false });
    await deleteAccountOf(brought.realmsIds[2]!);
    await leaderCron();
    expect(await listedLeader(leader.realmsId)).toMatchObject({ friends: 2, leftCents: 200 });
    for (const _ of [1, 2])
      expect(await cashouts(leader.realmsId)).toEqual([
        200,
        { id: `cashout:${leader.realmsId}:${chainId}:${gameId}`, cents: 200, currency: LEADER_PAYOUT_CURRENCY },
      ]);
  });

  it("counts at the close a friend who earned their Glory before it, and takes no missing or running game for a close", async () => {
    const leader = await player("leader-last-minute");
    await leaders("POST", leader.realmsId);
    const brought = await bringFriends(await inviteCode(leader), "lastminute", 1);
    withoutSeasonGame();
    await leaderCron();
    expect(await cashouts(leader.realmsId)).toEqual([409, { error: "season_open" }]);
    seasonEnds(nowSeconds() + 3_600);
    await leaderCron();
    expect(await cashouts(leader.realmsId)).toEqual([409, { error: "season_open" }]);
    brought.earn(1);
    await closeSeason();
    expect((await cashouts(leader.realmsId))[1].cents).toBe(100);
  });

  it("waits for the finished race: Glory settled after the season's end is counted before the payout is fixed", async () => {
    const leader = await player("leader-late-glory");
    await leaders("POST", leader.realmsId);
    const brought = await bringFriends(await inviteCode(leader), "lateglory", 1);
    const endedAt = nowSeconds() - 30;
    seasonEnds(endedAt);
    await leaderCron();
    expect(await cashouts(leader.realmsId)).toEqual([409, { error: "season_open" }]);
    brought.earn(1);
    raceResults(endedAt);
    await leaderCron();
    expect((await cashouts(leader.realmsId))[1].cents).toBe(100);
  });

  it("pays a place once when an early win ends the season before the place was freed and filled again", async () => {
    const leader = await player("leader-early-win");
    await leaders("POST", leader.realmsId);
    const brought = await bringFriends(await inviteCode(leader), "earlywin", 3);
    brought.earn(2);
    await leaderCron();
    await deleteAccountOf(brought.realmsIds[0]!);
    brought.earn(3);
    await leaderCron();
    expect(await listedLeader(leader.realmsId)).toMatchObject({ friends: 2, leftCents: 200 });
    await closeSeason(nowSeconds() - 60);
    expect((await cashouts(leader.realmsId))[1].cents).toBe(200);
  });

  it("fixes nothing while the closed game's Glory cannot be read, and keeps the friends deleted meanwhile", async () => {
    const leader = await player("leader-silent");
    await leaders("POST", leader.realmsId);
    const brought = await bringFriends(await inviteCode(leader), "silent", 1);
    brought.earn(1);
    await leaderCron();
    const race = heralds.get(raceUrl);
    heralds.delete(raceUrl);
    await closeSeason();
    expect(await cashouts(leader.realmsId)).toEqual([409, { error: "season_open" }]);
    await deleteAccountOf(brought.realmsIds[0]!);
    heralds.set(raceUrl, race);
    await leaderCron();
    expect((await cashouts(leader.realmsId))[1].cents).toBe(100);
  });

  it("pays no cash-out on a balance below zero, and keeps one already paid when a friend is deleted after it", async () => {
    const below = await player("leader-below-out");
    await leaders("POST", below.realmsId);
    const belowFriends = await bringFriends(await inviteCode(below), "belowout", 2);
    belowFriends.earn(1);
    const paid = await player("leader-paid-out");
    await leaders("POST", paid.realmsId);
    const paidFriends = await bringFriends(await inviteCode(paid), "paidout", 1);
    paidFriends.earn(1);
    await leaderCron();
    const stays = (await friendsOf(below)).friends[0]!.id;
    expect((await give(below, stays, 100, 0))[0]).toBe(200);
    await deleteAccountOf(belowFriends.realmsIds[0]!, Date.now() - 60_000);
    await closeSeason();
    expect(await cashouts(below.realmsId)).toEqual([409, { error: "nothing_left" }]);
    const [, first] = await cashouts(paid.realmsId);
    expect(first.cents).toBe(100);
    await deleteAccountOf(paidFriends.realmsIds[0]!);
    expect(await cashouts(paid.realmsId)).toEqual([200, first]);
    expect(await listedLeader(paid.realmsId)).toMatchObject({ friends: 1, leftCents: 0, paid: true });
  });

  it("counts a leader's friends by their join and their Glory in the leader's own season game, never by payout rows or an earlier activation", async () => {
    const otherGame = gameId + 7;
    const leader = await player("leader-ledger");
    await leaders("POST", leader.realmsId);
    const code = await inviteCode(leader);
    const brought = await bringFriends(code, "ledger", 4);
    const [activated, paidBefore, , idle] = brought.realmsIds;
    await env.DB.batch([
      env.DB.prepare(`UPDATE "share_joins" SET "activated_at" = 1 WHERE "friend" = ?`).bind(activated),
      oldPayout("old:a", leader.realmsId, paidBefore!, otherGame),
      oldPayout("old:b", leader.realmsId, paidBefore!, otherGame + 1),
      oldPayout("old:c", leader.realmsId, idle!, gameId),
      oldPayout("old:bonus", leader.realmsId, null, gameId),
    ]);
    heralds.set(`${shard}/games`, {
      chain: chainId,
      games: [gameId, otherGame].map((id) => ({
        game_id: id,
        name: seasonGameName(1_801_000_000 + id),
        mode: "frontier",
        status: "Live",
        clock: { end_at: 0 },
      })),
    });
    const otherRace = `${shard}/games/${otherGame}/snapshot?models=RaceMember%2CStructure&aspect_members=true`;
    heralds.set(otherRace, {
      game_id: String(otherGame),
      confirmed_block: 1,
      models: [
        {
          model: "RaceMember",
          rows: [{ key: "1", value: { game_id: otherGame, entity_id: "1", glory: String(100e9) } }],
        },
        {
          model: "Structure",
          rows: [
            {
              key: "1",
              value: { game_id: otherGame, entity_id: "1", owner: brought.accounts[2] },
            },
          ],
        },
      ],
    });
    onTestFinished(() => {
      publishGames();
      heralds.delete(otherRace);
    });
    await leaderCron();
    expect((await friendsOf(leader)).leader).toMatchObject({
      bands: [0, 0, 0],
      earnedCents: 0,
      leftCents: 0,
      open: true,
    });
    glory.set(brought.accounts[0]!, FRIEND_GLORY);
    publishRace();
    await leaderCron();
    expect((await friendsOf(leader)).leader).toMatchObject({
      bands: [1, 0, 0],
      earnedCents: 100,
      leftCents: 100,
      open: true,
    });
  });

  it("counts a friend who joined during the testnet once they earn Glory in the season, and none on a mailbox already counted", async () => {
    publishGames(testnetGameName(1_801_000_000));
    onTestFinished(() => void publishGames());
    const leader = await player("leader-testnet");
    const code = await inviteCode(leader);
    const friend = await joinBy(code, "leader-testnet-friend");
    const own = await joinBy(code, "leader-testnet+alt");
    const twin = await joinBy(code, "leader-testnet-friend+alt");
    for (const joined of [friend, own, twin]) joined.earn(FRIEND_GLORY);
    expect((await leaders("POST", leader.realmsId)).status).toBe(409);
    await leaderCron();
    publishGames();
    await leaders("POST", leader.realmsId);
    await leaderCron();
    expect((await friendsOf(leader)).leader).toMatchObject({
      bands: [1, 0, 0],
      earnedCents: 100,
      leftCents: 100,
      open: true,
    });
  });

  it("keeps a removed leader's balance on the cash-out list, earns them no more, and pays it once the season closes", async () => {
    const leader = await player("leader-removed");
    await leaders("POST", leader.realmsId);
    const brought = await bringFriends(await inviteCode(leader), "removed", 2);
    brought.earn(1);
    await leaderCron();
    await leaders("DELETE", leader.realmsId);
    brought.earn(2);
    await leaderCron();
    expect(await listedLeader(leader.realmsId)).toMatchObject({ friends: 1, leftCents: 100, paid: false });
    expect(await cashouts(leader.realmsId)).toEqual([409, { error: "season_open" }]);
    await closeSeason();
    for (const _ of [1, 2])
      expect(await cashouts(leader.realmsId)).toEqual([
        200,
        {
          id: `cashout:${leader.realmsId}:${chainId}:${gameId}`,
          cents: 100,
          currency: LEADER_PAYOUT_CURRENCY,
        },
      ]);
    expect(await listedLeader(leader.realmsId)).toMatchObject({ friends: 1, leftCents: 0, paid: true });
  });

  it("makes a leader with five Ancient Seal codes, once however often the operator asks, pays out no empty bank, and takes the bank away on removal", async () => {
    const leader = await player("leader-made");
    await env.DB.prepare(`UPDATE "user" SET "name" = 'Nexo' WHERE "realmsId" = ?`).bind(leader.realmsId).run();
    const named = async (name?: string) => {
      const query = name === undefined ? "" : `?name=${encodeURIComponent(name)}`;
      const response = await createBrowser().request(`/api/operator/referral-leaders${query}`, {
        token: OPERATOR_TOKEN,
      });
      return [response.status, await response.json()] as [number, any];
    };
    expect(await named("nexo")).toEqual([200, { realmsId: leader.realmsId, name: "Nexo", leader: false }]);
    expect(await named("nobody-here")).toEqual([404, { error: "unknown_account" }]);
    expect((await named())[0]).toBe(400);
    expect((await leaders("POST", leader.realmsId, "wrong-token")).status).toBe(401);
    for (const _ of [1, 2])
      expect(await (await leaders("POST", leader.realmsId)).json()).toEqual({
        realmsId: leader.realmsId,
        leader: true,
        codes: LEADER_SEAL_CODES,
      });
    const codes = await env.DB.prepare('SELECT COUNT(*) AS "codes" FROM "seal_codes" WHERE "gifted_by" = ?')
      .bind(leader.realmsId)
      .first<{ codes: number }>();
    expect(codes).toEqual({ codes: LEADER_SEAL_CODES });
    const shown = (await (await leader.browser.request("/api/seal-code/gifted")).json()) as {
      gifts: { eventId: string; kind: string; code: string | null }[];
    };
    expect(shown.gifts.map(({ kind }) => kind)).toEqual(Array(LEADER_SEAL_CODES).fill("seal"));
    expect(new Set(shown.gifts.map(({ code }) => code)).size).toBe(LEADER_SEAL_CODES);
    expect(shown.gifts.map(({ code }) => code)).not.toContain(null);
    expect(new Set((await friendsOf(leader)).leader?.codes)).toEqual(
      new Set(shown.gifts.map(({ eventId }) => eventId)),
    );
    expect(await named("NEXO")).toEqual([200, { realmsId: leader.realmsId, name: "Nexo", leader: true }]);
    expect((await friendsOf(leader)).leader).toMatchObject({
      bands: [0, 0, 0],
      earnedCents: 0,
      leftCents: 0,
      open: true,
    });
    await leaders("DELETE", leader.realmsId);
    expect((await friendsOf(leader)).leader).toBeNull();
    expect((await leaders("POST", "0xabc")).status).toBe(404);
    await closeSeason();
    expect(await cashouts(leader.realmsId)).toEqual([409, { error: "nothing_left" }]);
  });

  it("gives a leader's own friends shop bundles at half price, never past the bank, and lists nothing left to pay", async () => {
    const leader = await player("leader-bank");
    await env.DB.prepare(`UPDATE "user" SET "name" = 'Mira' WHERE "realmsId" = ?`).bind(leader.realmsId).run();
    await leaders("POST", leader.realmsId);
    const friend = await joinBy(await inviteCode(leader), "leader-bank-friend");
    const stranger = await player("leader-bank-stranger");
    const strangersFriend = await joinBy(await inviteCode(stranger), "leader-bank-strangers-friend");
    friend.earn(FRIEND_GLORY);
    await leaderCron();
    const { friends, leader: bank } = await friendsOf(leader);
    expect(bank).toMatchObject({ bands: [1, 0, 0], earnedCents: 100, leftCents: 100, open: true });
    const friendId = friends[0]!.id;
    const strangersFriendId = (await friendsOf(stranger)).friends[0]!.id;
    expect(strangersFriend.realmsId).not.toBe(friend.realmsId);

    relay.mockClear();
    expect((await give(leader, friendId, 500, 0))[1]).toEqual({ error: "bank_short" });
    expect((await give(leader, friendId, 250, 0))[0]).toBe(400);
    expect((await give(leader, strangersFriendId, 100, 0))[0]).toBe(404);
    expect((await give(stranger, strangersFriendId, 100, 0))[1]).toEqual({ error: "not_leader" });
    const left = 100 - leaderGiftCents(100);
    for (const _ of [1, 2])
      expect(await give(leader, friendId, 100, 0)).toEqual([
        200,
        {
          id: `gift:${leader.realmsId}:1`,
          fragments: 100,
          bank: { bands: [1, 0, 0], earnedCents: 100, leftCents: left, gifts: 1 },
        },
      ]);
    expect(fragmentCredits()).toEqual([
      { id: `gift:${leader.realmsId}:1`, realmsId: friend.realmsId, chainId, gameId, amount: 100 },
    ]);
    await give(leader, friendId, 100, 1);
    expect((await give(leader, friendId, 100, 2))[1]).toEqual({ error: "bank_short" });

    await closeSeason();
    expect(await cashouts(leader.realmsId)).toEqual([409, { error: "nothing_left" }]);
    expect(await listedLeader(leader.realmsId)).toEqual({
      realmsId: leader.realmsId,
      chainId,
      gameId,
      name: "Mira",
      wallet: null,
      friends: 1,
      leftCents: 0,
      paid: false,
    });
  });

  it("sends again with the cron a gift the relay could not take yet, and gives the bank back for one it refuses for good", async () => {
    const leader = await player("leader-retry");
    await leaders("POST", leader.realmsId);
    const friend = await joinBy(await inviteCode(leader), "leader-retry-friend");
    friend.earn(FRIEND_GLORY);
    await leaderCron();
    const { id } = (await friendsOf(leader)).friends[0]!;
    const left = 100 - leaderGiftCents(100);
    relay.mockClear();
    relay.mockResolvedValueOnce(Response.json({ error: "settlement_not_open" }, { status: 503 }));
    expect((await give(leader, id, 100, 0))[1].bank.leftCents).toBe(left);
    await deliverLeaderGifts(leaderWorld());
    await deliverLeaderGifts(leaderWorld());
    const sent = `gift:${leader.realmsId}:1`;
    expect(fragmentCredits().map((credit) => credit.id)).toEqual([sent, sent]);
    relay.mockResolvedValueOnce(Response.json({ error: "game_ended" }, { status: 409 }));
    expect(await give(leader, id, 100, 1)).toEqual([409, { error: "game_ended" }]);
    expect((await friendsOf(leader)).leader).toMatchObject({ leftCents: left, gifts: 2 });
    expect(await give(leader, id, 100, 1)).toEqual([409, { error: "gift_refused" }]);
    expect((await give(leader, id, 100, 2))[1]).toMatchObject({ id: `gift:${leader.realmsId}:3`, bank: { gifts: 3 } });
    expect(fragmentCredits().map((credit) => credit.id)).toEqual([
      sent,
      sent,
      `gift:${leader.realmsId}:2`,
      `gift:${leader.realmsId}:3`,
    ]);
  });

  it("pays one gift once, however often it is sent from the same bank: after a lost answer, twice at once, or from a second tab", async () => {
    const leader = await player("leader-once");
    await leaders("POST", leader.realmsId);
    const code = await inviteCode(leader);
    for (const name of ["once-one", "once-two"]) (await joinBy(code, name)).earn(FRIEND_GLORY);
    await leaderCron();
    const { friends, leader: bank } = await friendsOf(leader);
    expect(bank).toMatchObject({ leftCents: 200, gifts: 0 });
    const [first, second] = friends.map(({ id }) => id);
    relay.mockClear();
    const answers = await Promise.all([1, 2, 3].map(() => give(leader, first!, 100, 0)));
    answers.push(await give(leader, first!, 100, 0));
    expect(answers.map(([status, { id }]) => [status, id])).toEqual(
      answers.map(() => [200, `gift:${leader.realmsId}:1`]),
    );
    expect(new Set(fragmentCredits().map((credit) => credit.id))).toEqual(new Set([`gift:${leader.realmsId}:1`]));
    const paid = { leftCents: 200 - leaderGiftCents(100), gifts: 1 };
    expect((await friendsOf(leader)).leader).toMatchObject(paid);
    expect(await give(leader, second!, 100, 0)).toEqual([409, { error: "bank_moved" }]);
    expect(await give(leader, first!, 250, 0)).toEqual([400, { error: "invalid_gift" }]);
    expect((await friendsOf(leader)).leader).toMatchObject(paid);
    expect((await give(leader, first!, 100, 1))[1].bank).toMatchObject({ leftCents: 100, gifts: 2 });
  });

  it("gives nothing under a gift's old name, or from a bank the leader has not seen", async () => {
    const leader = await player("leader-names");
    await leaders("POST", leader.realmsId);
    const friend = await joinBy(await inviteCode(leader), "leader-names-friend");
    friend.earn(FRIEND_GLORY);
    await leaderCron();
    const { id } = (await friendsOf(leader)).friends[0]!;
    relay.mockClear();
    const unnamed = await leader.browser.request("/api/referrals/gifts", {
      body: { friend: id, fragments: 100, id: "gift-old-0001" },
    });
    expect(unnamed.status).toBe(400);
    expect((await give(leader, id, 100, 7))[0]).toBe(409);
    expect(fragmentCredits()).toEqual([]);
    expect((await friendsOf(leader)).leader).toMatchObject({ leftCents: 100, gifts: 0 });
  });

  it("deletes with an account every table column tied to it, but for the ones a deletion keeps by name", async () => {
    const tables = await env.DB.prepare(`SELECT "name", "sql" FROM "sqlite_master" WHERE "type" = 'table'`).all<{
      name: string;
      sql: string | null;
    }>();
    const tied = tables.results.flatMap(({ name, sql }) =>
      [...(sql ?? "").matchAll(/"?\b(realmsId|realms_id|owner|sharer|friend|leader|gifted_by)\b"?\s+text/gi)].map(
        ([, column]) => `${name}.${column}`,
      ),
    );
    const deleted = new Set(DELETED_BY_REALMS_ID.map(([table, column]) => `${table}.${column}`));
    expect(tied.filter((key) => !deleted.has(key)).sort()).toEqual([
      "account_deletions.realms_id",
      "default_wallets.realms_id",
      "external_payment_quotes.owner",
      "fragment_quotes.owner",
      "referral_bank.friend",
      "referral_friends.friend",
      "refused_payments.owner",
      "seal_codes.gifted_by",
      "seal_codes.owner",
      "share_joins.friend",
      "share_links.sharer",
      "share_payouts.friend",
      "store_receipts.owner",
      "stripe_payment_intents.owner",
      "user.realmsId",
    ]);
  });

  it("forgets a leader who deleted their account: no bank left to pay out, no row of theirs kept", async () => {
    const leader = await player("leader-deleted");
    await leaders("POST", leader.realmsId);
    const user = await env.DB.prepare('SELECT * FROM "user" WHERE "realmsId" = ?').bind(leader.realmsId).first<User>();
    await env.DB.batch(accountDeletion(env.DB, user!, leader.realmsId, Date.now()));
    const [, listed] = await cashouts();
    expect(listed.leaders.map((row: { realmsId: string }) => row.realmsId)).not.toContain(leader.realmsId);
  });

  it("uncounts a friend who deleted their account, gives back a gift still on its way to them, and gives them no other", async () => {
    const leader = await player("leader-left");
    await leaders("POST", leader.realmsId);
    const code = await inviteCode(leader);
    const brought = await bringFriends(code, "staying", 1);
    const friend = await joinBy(code, "leader-left-friend");
    brought.earn(1);
    friend.earn(FRIEND_GLORY);
    await leaderCron();
    const id = (await friendsOf(leader)).friends.find(({ name }) => name === null)!.id;
    relay.mockResolvedValueOnce(Response.json({ error: "settlement_not_open" }, { status: 503 }));
    expect((await give(leader, id, 100, 0))[1].bank.leftCents).toBe(150);
    const user = await env.DB.prepare('SELECT * FROM "user" WHERE "realmsId" = ?').bind(friend.realmsId).first<User>();
    await env.DB.batch(accountDeletion(env.DB, user!, friend.realmsId, Date.now()));
    await deliverLeaderGifts(leaderWorld());
    await leaderCron();
    expect((await friendsOf(leader)).leader).toMatchObject({
      bands: [1, 0, 0],
      earnedCents: 100,
      leftCents: 100,
      open: true,
    });
    expect(await give(leader, id, 100, 1)).toEqual([404, { error: "friend_unknown" }]);
  });

  it("stops a leader's gifts once no Season game is open", async () => {
    const leader = await player("leader-closed");
    await leaders("POST", leader.realmsId);
    const friend = await joinBy(await inviteCode(leader), "leader-closed-friend");
    friend.earn(FRIEND_GLORY);
    await leaderCron();
    const { id } = (await friendsOf(leader)).friends[0]!;
    withoutSeasonGame();
    expect(await give(leader, id, 100, 0)).toEqual([409, { error: "season_closed" }]);
  });
});
