import playerAccount from "../../../contracts/l3/player-account/class-hash.json";
import { SOCIAL_PROVIDERS, type SocialProvider } from "@realms-world/identity";
import { shopReceiverOf } from "@realms-world/chain";
import { Schema } from "effect";
import { identityL2Configuration } from "./l2";
import type { Guardian } from "@realms-world/guardian";
import type { ApnsCredentials } from "./apns-push";

/**
 * The identity Worker's environment. Plain values are decoded loudly, so a misconfigured deployment fails on its first
 * request instead of answering with defaults. Secrets (`BETTER_AUTH_SECRET`, `L2_RPC_URL`,
 * `OPERATOR_TOKEN`, the `WEB_PUSH_VAPID_*` keys, the `APNS_*` key, each sign-in provider's `<PROVIDER>_CLIENT_ID` and
 * `<PROVIDER>_CLIENT_SECRET`, `RESEND_API_KEY`) are set per environment and never committed. `AVNU_PAYMASTER_API_KEY` sponsors default wallets' recovery steps; setup's
 * apply installs it from `avnuPaymasterApiKey` in the environment's inputs.json when present. Without it a default wallet
 * still receives and sends (paying its own fee in LORDS), and a recovery is refused with SPONSOR_UNAVAILABLE.
 */
const IdentityVars = Schema.Struct({
  ENVIRONMENT: Schema.Literals(["staging", "production"]),
  /** The app's origin; identity is served under its /api. */
  BASE_URL: Schema.NonEmptyString,
  BETTER_AUTH_SECRET: Schema.NonEmptyString,
  /** Only the configured chain's HTTPS Alchemy RPC is accepted. */
  L2_RPC_URL: Schema.NonEmptyString,
  /** The marketplace API (its base, before `/v1`): the Realm holdings index, and at `/rpc` the relay for point reads. */
  MARKETPLACE_API_URL: Schema.String.pipe(Schema.check(Schema.isPattern(/^https:\/\/[^/]+/))),
  OPERATOR_TOKEN: Schema.NonEmptyString,
  GOOGLE_CLIENT_ID: Schema.optional(Schema.String),
  GOOGLE_CLIENT_SECRET: Schema.optional(Schema.String),
  APPLE_CLIENT_ID: Schema.optional(Schema.String),
  APPLE_CLIENT_SECRET: Schema.optional(Schema.String),
  DISCORD_CLIENT_ID: Schema.optional(Schema.String),
  DISCORD_CLIENT_SECRET: Schema.optional(Schema.String),
  TWITTER_CLIENT_ID: Schema.optional(Schema.String),
  TWITTER_CLIENT_SECRET: Schema.optional(Schema.String),
  /** The email provider's key, for one-time sign-in codes. */
  RESEND_API_KEY: Schema.NonEmptyString,
  /** The environment's VAPID key pair (base64url) and contact, which sign every web push. */
  WEB_PUSH_VAPID_PUBLIC_KEY: Schema.NonEmptyString,
  WEB_PUSH_VAPID_PRIVATE_KEY: Schema.NonEmptyString,
  /**
   * The APNs signing key that pushes to the iOS app (Apple's token-based connection): the team id, the key's id and the
   * .p8 file's PEM. Set all three or none; without them the iOS app's devices are refused at registration.
   */
  APNS_TEAM_ID: Schema.optional(Schema.String),
  APNS_KEY_ID: Schema.optional(Schema.String),
  APNS_PRIVATE_KEY: Schema.optional(Schema.String),
  /** AVNU's paymaster key: it sponsors default wallets' recovery steps (server/paymaster.ts). */
  AVNU_PAYMASTER_API_KEY: Schema.optional(Schema.NonEmptyString),
  EVM_RPC_URL: Schema.optional(Schema.String),
  SOLANA_RPC_URL: Schema.optional(Schema.String),
  STRIPE_SECRET_KEY: Schema.optional(Schema.String),
  STRIPE_WEBHOOK_SECRET: Schema.optional(Schema.String),
  STRIPE_PUBLISHABLE_KEY: Schema.optional(Schema.String),
  LAYERSWAP_API_KEY: Schema.optional(Schema.String),
  LAYERSWAP_WEBHOOK_SECRET: Schema.optional(Schema.String),
  SHOP_RECEIVER_KEY: Schema.optional(Schema.String),
  PRIVY_APP_ID: Schema.optional(Schema.NonEmptyString),
});

export interface IdentityEnv extends Schema.Schema.Type<typeof IdentityVars> {
  DB: D1Database;
  /** The guardian Worker, reached by service binding only. */
  GUARDIAN: Guardian;
  /** The launch Worker, reached by service binding only. */
  LAUNCH: { fetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response> };
  VALUE_RELAY: import("./fragment-credit").ValueOperatorPort;
  RATING_READER: DurableObjectNamespace<import("./rating-reader").RatingReader>;
  PUBLIC_RATE_LIMIT: RateLimit;
  /** 100 viewers behind one NAT: four polls and two history reads each per minute. */
  DIRECTORY_RATE_LIMIT: RateLimit;
  CODE_RATE_LIMIT: RateLimit;
  /** The deployed version, so a deploy can tell its own answers from its predecessor's. */
  VERSION: WorkerVersionMetadata;
  /** One notifier per listed shard, named by the shard's URL. */
  SHARD_NOTIFIER: DurableObjectNamespace<import("./shard-notifier").ShardNotifier>;
  /** One chat room per room id, and one direct-message inbox per Realms account. */
  CHAT_ROOM: DurableObjectNamespace<import("./chat/chat-room").ChatRoom>;
  CHAT_INBOX: DurableObjectNamespace<import("./chat/chat-inbox").ChatInbox>;
  /** Shared links' cards, one per link, which the links unfurl as (share-cards.ts). */
  SHARE_CARDS: import("./share-cards").ShareCards;
}

const decodeIdentityVars = Schema.decodeUnknownSync(IdentityVars, { onExcessProperty: "ignore" });

export const decodeIdentityEnv = (raw: Record<string, unknown>): IdentityEnv => {
  // Validate private RPC configuration without putting its value in a schema error.
  identityL2Configuration(raw as unknown as IdentityEnv);
  const vars = decodeWithoutValues(raw);
  socialProvidersOf(vars);
  apnsCredentialsOf(vars);
  stripeCredentialsOf(vars);
  evmRpcUrlOf(vars);
  solanaRpcUrlOf(vars);
  return {
    ...vars,
    DB: raw.DB as D1Database,
    GUARDIAN: raw.GUARDIAN as Guardian,
    LAUNCH: raw.LAUNCH as IdentityEnv["LAUNCH"],
    VALUE_RELAY: raw.VALUE_RELAY as IdentityEnv["VALUE_RELAY"],
    RATING_READER: raw.RATING_READER as IdentityEnv["RATING_READER"],
    PUBLIC_RATE_LIMIT: raw.PUBLIC_RATE_LIMIT as RateLimit,
    DIRECTORY_RATE_LIMIT: raw.DIRECTORY_RATE_LIMIT as RateLimit,
    CODE_RATE_LIMIT: raw.CODE_RATE_LIMIT as RateLimit,
    VERSION: raw.VERSION as WorkerVersionMetadata,
    SHARD_NOTIFIER: raw.SHARD_NOTIFIER as IdentityEnv["SHARD_NOTIFIER"],
    CHAT_ROOM: raw.CHAT_ROOM as IdentityEnv["CHAT_ROOM"],
    CHAT_INBOX: raw.CHAT_INBOX as IdentityEnv["CHAT_INBOX"],
    SHARE_CARDS: raw.SHARE_CARDS as IdentityEnv["SHARE_CARDS"],
  };
};

const decodeWithoutValues = (raw: Record<string, unknown>) => {
  try {
    return decodeIdentityVars(raw);
  } catch {
    throw new Error("identity_environment_invalid");
  }
};
export const vapidKeysOf = (env: IdentityEnv) => ({
  publicKey: env.WEB_PUSH_VAPID_PUBLIC_KEY,
  privateKey: env.WEB_PUSH_VAPID_PRIVATE_KEY,
  subject: "mailto:ops@realms.party",
});

/** The APNs key, when the environment pushes to the iOS app. One part set alone fails the environment, naming no value. */
export const apnsCredentialsOf = (
  env: Pick<IdentityEnv, "APNS_TEAM_ID" | "APNS_KEY_ID" | "APNS_PRIVATE_KEY">,
): ApnsCredentials | null => {
  const { APNS_TEAM_ID: teamId, APNS_KEY_ID: keyId, APNS_PRIVATE_KEY: privateKey } = env;
  if (!teamId && !keyId && !privateKey) return null;
  if (!teamId || !keyId || !privateKey)
    throw new Error("identity_environment_invalid: APNS_TEAM_ID, APNS_KEY_ID and APNS_PRIVATE_KEY are set together");
  return { teamId, keyId, privateKey };
};

export interface StripeCredentials {
  secretKey: string;
  webhookSecret: string;
  publishableKey: string;
}

export const stripeCredentialsOf = (
  env: Pick<IdentityEnv, "ENVIRONMENT" | "STRIPE_SECRET_KEY" | "STRIPE_WEBHOOK_SECRET" | "STRIPE_PUBLISHABLE_KEY">,
): StripeCredentials | null => {
  const {
    ENVIRONMENT: environment,
    STRIPE_SECRET_KEY: secretKey,
    STRIPE_WEBHOOK_SECRET: webhookSecret,
    STRIPE_PUBLISHABLE_KEY: publishableKey,
  } = env;
  if (!secretKey && !webhookSecret && !publishableKey) return null;
  if (!secretKey || !webhookSecret || !publishableKey)
    throw new Error(
      "identity_environment_invalid: STRIPE_SECRET_KEY, STRIPE_WEBHOOK_SECRET and STRIPE_PUBLISHABLE_KEY are set together",
    );
  if (environment === "production") {
    if (!secretKey.startsWith("sk_live_") || !publishableKey.startsWith("pk_live_"))
      throw new Error("identity_environment_invalid: production requires live Stripe keys");
  } else if (secretKey.startsWith("sk_live_") || publishableKey.startsWith("pk_live_")) {
    throw new Error("identity_environment_invalid: non-production refuses live Stripe keys");
  }
  return { secretKey, webhookSecret, publishableKey };
};

export const layerswapRailOf = (
  env: Pick<IdentityEnv, "ENVIRONMENT" | "LAYERSWAP_API_KEY" | "LAYERSWAP_WEBHOOK_SECRET">,
): { apiKey: string; receiver: string; webhookSecret: string | null } | null => {
  const receiver = shopReceiverOf(env.ENVIRONMENT);
  if (!env.LAYERSWAP_API_KEY || !receiver) return null;
  return { apiKey: env.LAYERSWAP_API_KEY, receiver, webhookSecret: env.LAYERSWAP_WEBHOOK_SECRET || null };
};

export const evmRpcUrlOf = (env: Pick<IdentityEnv, "EVM_RPC_URL">): string | null =>
  optionalHttpsUrl("EVM_RPC_URL", env.EVM_RPC_URL);

export const solanaRpcUrlOf = (env: Pick<IdentityEnv, "SOLANA_RPC_URL">): string | null =>
  optionalHttpsUrl("SOLANA_RPC_URL", env.SOLANA_RPC_URL);

const optionalHttpsUrl = (name: string, value: string | undefined): string | null => {
  if (!value) return null;
  let parsed: URL;
  try {
    parsed = new URL(value);
  } catch {
    throw new Error(`identity_environment_invalid: ${name} must be an HTTPS URL`);
  }
  if (parsed.protocol !== "https:") throw new Error(`identity_environment_invalid: ${name} must be an HTTPS URL`);
  return value;
};

export const ACCOUNT_CLASS_HASH = playerAccount.accountClassHash;

/** Each provider's OAuth client, as the environment names its two secrets. */
export type SocialCredentials = {
  readonly [P in SocialProvider as `${Uppercase<P>}_CLIENT_ID` | `${Uppercase<P>}_CLIENT_SECRET`]?: string | undefined;
};
interface SocialClient {
  clientId: string;
  clientSecret: string;
}

/**
 * The providers whose OAuth client is configured, in the sheet's order. A provider with one of its two secrets set is a
 * misconfiguration, never a provider quietly left off: it fails the environment, naming the provider and not the value.
 */
export const socialProvidersOf = (env: SocialCredentials): Partial<Record<SocialProvider, SocialClient>> =>
  Object.fromEntries(
    SOCIAL_PROVIDERS.flatMap((provider) => {
      const client = socialClientOf(env, provider);
      return client ? [[provider, client]] : [];
    }),
  );

const socialClientOf = (env: SocialCredentials, provider: SocialProvider): SocialClient | null => {
  const name = provider.toUpperCase() as Uppercase<SocialProvider>;
  const clientId = env[`${name}_CLIENT_ID`];
  const clientSecret = env[`${name}_CLIENT_SECRET`];
  if (!clientId && !clientSecret) return null;
  if (!clientId || !clientSecret)
    throw new Error(`identity_environment_invalid: ${name}_CLIENT_ID and ${name}_CLIENT_SECRET are set together`);
  return { clientId, clientSecret };
};
