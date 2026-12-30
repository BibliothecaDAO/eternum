import { normalizeStarknetAddress as canonicalFelt } from "@realms-world/identity";
import { Data, Effect, Schema } from "effect";
import { constants } from "starknet";
import {
  botRealmsId,
  firstAccountClassOn,
  isPermanentChain,
  playerAccountOn,
  type DeviceChange,
} from "@realms-world/identity/account";
import type { Guardian } from "@realms-world/guardian";

import { hasVerifiedSignIn, type IdentityAuth } from "./auth";
import { listedAccountChain } from "./account-chain";
import { directoryShardOf } from "./directory";
import type { ValueOperatorPort } from "./fragment-credit";
import { json } from "./http";
import { recordApprovedAccount } from "./realms-accounts";
import { isSessionRefusal, signedInSession } from "./session";

const FIELD_PRIME = 2n ** 251n + 17n * 2n ** 192n + 1n;

/** A field element as the account checks it: hex below the prime, so nothing is silently reduced before signing. */
export const Felt = Schema.String.pipe(
  Schema.check(Schema.isPattern(/^0x[0-9a-fA-F]{1,64}$/)),
  Schema.check(Schema.makeFilter((value: string) => BigInt(value) < FIELD_PRIME || "must be below the field prime")),
);

export const DeviceCounter = Schema.Int.pipe(
  Schema.check(Schema.isBetween({ minimum: 1, maximum: Number.MAX_SAFE_INTEGER })),
);

const DeviceChangeRequest = Schema.Struct({
  chainId: Felt,
  account: Felt,
  action: Schema.Literals(["ADD", "REVOKE"]),
  deviceKey: Felt,
  counter: DeviceCounter,
});

export class DeviceRequestError extends Data.TaggedError("DeviceRequestError")<{ code: string; status: number }> {}

export interface DeviceChangeDependencies {
  auth: IdentityAuth;
  db: D1Database;
  guardian: Guardian;
  relay: Pick<ValueOperatorPort, "joinDevice" | "removeDevice">;
  allowsChange: (realmsId: string) => Promise<boolean>;
}

/**
 * POST /api/devices: the guardian's approval for one device change on the caller's own account. The account must be
 * the one the caller's Realms id places on every shard, and the caller must have signed in through a provider or an email
 * code, so no account without a verified way in obtains an approval.
 */
export const handleDeviceChange = (request: Request, dependencies: DeviceChangeDependencies): Promise<Response> =>
  Effect.runPromise(
    approveDeviceChange(request, dependencies).pipe(
      Effect.map((approval) => json(approval)),
      Effect.catchTag("DeviceRequestError", (error) => Effect.succeed(json({ error: error.code }, error.status))),
    ),
  );

const approveDeviceChange = (request: Request, { auth, db, guardian, relay, allowsChange }: DeviceChangeDependencies) =>
  Effect.gen(function* () {
    const session = yield* Effect.promise(() => signedInSession(request, auth));
    if (isSessionRefusal(session))
      return yield* new DeviceRequestError({ code: session.error, status: session.status });
    const realmsId = session.user.realmsId;
    if (!(yield* Effect.promise(() => allowsChange(realmsId))))
      return yield* new DeviceRequestError({ code: "too_many_requests", status: 429 });
    const change = yield* readDeviceChange(request);
    if (!(yield* Effect.promise(() => hasVerifiedSignIn(db, session.user.id)))) {
      return yield* new DeviceRequestError({ code: "account_not_secured", status: 403 });
    }
    const chain = yield* listedChainOf(db, guardian, change.chainId);
    const ownAccount = playerAccountOn(chain, realmsId);
    if (BigInt(change.account) !== BigInt(ownAccount)) {
      return yield* new DeviceRequestError({ code: "not_your_account", status: 403 });
    }
    if (change.action === "ADD" && (yield* isRevokedDevice(db, realmsId, change.deviceKey))) {
      return yield* new DeviceRequestError({ code: "device_revoked", status: 403 });
    }
    const signature = yield* signDeviceChange(db, guardian, change);
    if (change.action === "ADD") {
      yield* Effect.promise(() => recordApprovedAccount(db, ownAccount, realmsId));
      yield* recordDeviceSession(db, realmsId, change.deviceKey, session.session.id);
      if (isPermanentChain(chain.chainId)) yield* joinDeviceOnChain(relay, realmsId, change, signature);
    }
    if (change.action === "REVOKE") {
      yield* recordRemovedDevice(db, realmsId, change.deviceKey, session.session.id);
      yield* removeDeviceOnShard(relay, change, signature);
    }
    return { ...change, signature: [signature.r, signature.s] };
  });

const BotDeviceRequest = Schema.Struct({
  label: Felt,
  gamesAddress: Schema.optional(Felt),
  chainId: Felt,
  account: Felt,
  action: Schema.Literals(["ADD", "REVOKE"]),
  deviceKey: Felt,
  counter: DeviceCounter,
});

/**
 * POST /api/devices/bots (operator token): the guardian's approval for a bot account's first device, so bots enrol
 * through the same guardian as players. The account must be the one the bot's label places on every shard, and a bot's
 * Realms id is domain-separated from every player's, so the token never approves a device on a player's account. Only
 * the first device (ADD at counter 1) is approved, never a later ADD or a REVOKE: an account accepts a change only at
 * its next counter, so a leaked token can neither add a device to nor remove one from any account that already has one,
 * a shard's operator included. Bots are never recorded as Realms accounts: they have no name and receive no alerts.
 */
export const handleBotDeviceApproval = (
  request: Request,
  { db, guardian, relay }: Omit<DeviceChangeDependencies, "auth" | "allowsChange">,
): Promise<Response> =>
  Effect.runPromise(
    Effect.gen(function* () {
      const { label, gamesAddress, ...requested } = yield* Effect.tryPromise({
        try: () => request.json(),
        catch: () => undefined,
      }).pipe(
        Effect.flatMap(Schema.decodeUnknownEffect(BotDeviceRequest)),
        Effect.mapError(() => new DeviceRequestError({ code: "invalid_device_change", status: 400 })),
      );
      if (requested.action !== "ADD" || requested.counter !== 1) {
        return yield* new DeviceRequestError({ code: "bot_first_device_only", status: 403 });
      }
      const guardianPublicKey = yield* Effect.promise(() => guardian.devicePublicKey());
      const { chainId } = requested;
      const chain = {
        chainId,
        accountClassHash: firstAccountClassOn(chainId),
        guardianPublicKey,
        contracts: gamesAddress ? { games: gamesAddress } : {},
      };
      const botAccount = yield* Effect.try({
        try: () => playerAccountOn(chain, botRealmsId(label)),
        catch: () => new DeviceRequestError({ code: "invalid_device_change", status: 400 }),
      });
      if (BigInt(requested.account) !== BigInt(botAccount)) {
        return yield* new DeviceRequestError({ code: "not_a_bot_account", status: 403 });
      }
      const change: DeviceChange = requested;
      const signature = yield* signDeviceChange(db, guardian, change);
      const listed = yield* Effect.promise(() => directoryShardOf(db, chainId));
      if (listed && isPermanentChain(chainId)) yield* joinDeviceOnChain(relay, botRealmsId(label), change, signature);
      return json({ ...change, signature: [signature.r, signature.s] });
    }).pipe(
      Effect.catchTag("DeviceRequestError", (error) => Effect.succeed(json({ error: error.code }, error.status))),
    ),
  );

export const listedChainOf = (db: D1Database, guardian: Guardian, chainId: string) =>
  Effect.gen(function* () {
    const chain = yield* Effect.tryPromise({
      try: () => listedAccountChain({ DB: db, GUARDIAN: guardian }),
      catch: () => new DeviceRequestError({ code: "shard_list_unavailable", status: 503 }),
    });
    if (!chain || BigInt(chain.chainId) !== BigInt(chainId))
      return yield* new DeviceRequestError({ code: "chain_not_approved", status: 403 });
    return chain;
  });

const isPublicStarknet = (chainId: string) =>
  Object.values(constants.StarknetChainId).some((chain) => BigInt(chain) === BigInt(chainId));

export const signDeviceChange = (db: D1Database, guardian: Guardian, change: DeviceChange) =>
  Effect.gen(function* () {
    if (isPublicStarknet(change.chainId))
      return yield* new DeviceRequestError({ code: "chain_not_approved", status: 403 });
    if (change.action === "ADD") yield* recordApprovedDevice(db, change);
    return yield* Effect.promise(() => guardian.signDeviceChange(change));
  });

const recordApprovedDevice = (db: D1Database, { account, deviceKey }: DeviceChange) =>
  Effect.promise(() =>
    db
      .prepare(
        'INSERT INTO "approved_devices" ("account", "deviceKey", "approvedAt") VALUES (?, ?, ?) ON CONFLICT DO NOTHING',
      )
      .bind(canonicalFelt(account), canonicalFelt(deviceKey), Date.now())
      .run(),
  );

const readDeviceChange = (request: Request) =>
  Effect.tryPromise({ try: () => request.json(), catch: () => undefined }).pipe(
    Effect.flatMap(Schema.decodeUnknownEffect(DeviceChangeRequest)),
    Effect.map((change): DeviceChange => change),
    Effect.mapError(() => new DeviceRequestError({ code: "invalid_device_change", status: 400 })),
  );

/** Once a key is revoked from a Realms account, no shard's account gets it back, even after a fresh sign-in. */
const isRevokedDevice = (db: D1Database, realmsId: string, deviceKey: string) =>
  Effect.promise(
    async () =>
      (await db
        .prepare('SELECT 1 FROM "revoked_devices" WHERE "realmsId" = ? AND "deviceKey" = ?')
        .bind(realmsId, canonicalFelt(deviceKey))
        .first()) !== null,
  );

/** The session that asked for a key's approval is that device's session: removing the key ends it. */
const recordDeviceSession = (db: D1Database, realmsId: string, deviceKey: string, sessionId: string) =>
  Effect.promise(() =>
    db
      .prepare(
        'INSERT INTO "device_sessions" ("realmsId", "deviceKey", "sessionId") VALUES (?, ?, ?) ON CONFLICT DO NOTHING',
      )
      .bind(realmsId, canonicalFelt(deviceKey), sessionId)
      .run(),
  );

/**
 * Revokes the key for the whole Realms account and signs out every session that obtained an approval for it, in one
 * write. A removed browser keeps its cookie, and a live session could mint a new key and ask for its approval.
 */
const recordRemovedDevice = (db: D1Database, realmsId: string, deviceKey: string, removedBy: string) =>
  Effect.promise(() =>
    db.batch([
      db
        .prepare(
          'INSERT INTO "revoked_devices" ("realmsId", "deviceKey", "revokedAt") VALUES (?, ?, ?) ON CONFLICT DO NOTHING',
        )
        .bind(realmsId, canonicalFelt(deviceKey), Date.now()),
      db
        .prepare(
          'DELETE FROM "session" WHERE "id" <> ? AND "id" IN (SELECT "sessionId" FROM "device_sessions" WHERE "realmsId" = ? AND "deviceKey" = ?)',
        )
        .bind(removedBy, realmsId, canonicalFelt(deviceKey)),
    ]),
  );

const joinDeviceOnChain = (
  relay: DeviceChangeDependencies["relay"],
  realmsId: string,
  { chainId, deviceKey }: DeviceChange,
  { r, s }: { r: string; s: string },
) =>
  sentByRelay("device_join_unavailable", () => relay.joinDevice({ chainId, realmsId, deviceKey, signature: [r, s] }));

export const removeDeviceOnShard = (
  relay: DeviceChangeDependencies["relay"],
  { chainId, account, deviceKey }: DeviceChange,
  { r, s }: { r: string; s: string },
) =>
  sentByRelay("device_removal_unavailable", () =>
    relay.removeDevice({ chainId, account, deviceKey, signature: [r, s] }),
  );

const sentByRelay = (unavailable: string, send: () => ReturnType<ValueOperatorPort["removeDevice"]>) =>
  Effect.gen(function* () {
    const answer = yield* Effect.tryPromise({
      try: send,
      catch: () => new DeviceRequestError({ code: unavailable, status: 503 }),
    });
    if ("error" in answer) return yield* new DeviceRequestError(answer.error);
  });
