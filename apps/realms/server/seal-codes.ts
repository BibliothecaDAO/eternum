import { Data, Effect } from "effect";
import { creditIdOf } from "@realms-world/identity/account";
import {
  fragmentGiftEventId,
  giftLine,
  normalizeStarknetAddress,
  REDEEM_CODE_KINDS,
  type RedeemCodeKind,
  sealGiftLine,
  type SealCodeRefusal,
  type ShopRelayRefusal,
} from "@realms-world/identity";

import { readHerald } from "@bibliothecadao/eternum/game-sync";
import type { IdentityAuth } from "./auth";
import { whileAwaited } from "./directory";
import type { InviteClaim } from "./shares";
import { readSealStanding, type SealStanding } from "./day-open";
import {
  deriveGiftSealCode,
  deriveSealCodes,
  formatSealCode,
  readSealCode,
  SEAL_CODE_LABEL_PATTERN,
  sealCodeHashes,
  type SealCodeHashes,
} from "./public-codes";
import {
  creditPackOf,
  grantDirectSealOf,
  isPermanentRelayRefusal,
  permanentRelayRefusalOutcome,
  type DirectSealGrant,
  type PackCredit,
} from "./fragment-credit";
import { json, readBody } from "./http";
import type { IdentityEnv } from "./env";
import type { AwardCode } from "./operator-credits";
import { playerAccounts } from "./account-chain";
import { accountKey } from "./player-accounts";
import { realmsIdsOfAccounts } from "./realms-accounts";
import {
  enteredGamesOf,
  frontierGames,
  namedGame,
  openFrontierGames,
  shopEntitlementsOf,
  type EnteredGames,
  type FrontierGame,
  type NamedGame,
  type OpenFrontierGame,
  type ReadShopEntitlements,
  type ShardGame,
} from "./shop-game";
import { signedInRealmsId } from "./session";

const BODY_BYTES = 256;
const OPERATOR_BODY_BYTES = 1024;
const MAX_SEAL_CODE_MINT_COUNT = 200;
const ROWS_PER_INSERT = 25;
const GIFT_ROWS_PER_INSERT = 15;
const BUYERS_PER_READ = 90;
const GIFT_SEAL_LABEL = "gift-seal";
const GIFT_EVENT_PATTERN = /^(?:gift|bought|award):(0x[0-9a-f]+):(\d+):(\d+)$/;

export interface SealCodeWorld {
  db: D1Database;
  hashKey: string;
  allowsAttempt: (owner: string) => Promise<boolean>;
  enteredGames: EnteredGames;
  openGames: () => Promise<OpenFrontierGame[]>;
  readStanding: (game: OpenFrontierGame) => Promise<SealStanding>;
  grantSeal: (grant: DirectSealGrant) => Promise<Response>;
  creditPack: (credit: PackCredit) => Promise<Response>;
  readEntitlements: ReadShopEntitlements;
}

export interface SealCodeKeys {
  secret: string;
  hashKey: string;
}

export const sealCodeKeysOf = (env: Pick<IdentityEnv, "OPERATOR_TOKEN" | "BETTER_AUTH_SECRET">): SealCodeKeys => ({
  secret: env.OPERATOR_TOKEN,
  hashKey: env.BETTER_AUTH_SECRET,
});

export interface BoughtGift {
  receipt: string;
  owner: string;
  chainId: string;
  gameId: number;
  kind: RedeemCodeKind;
}

const giftEventIdOf = async (source: "bought" | "award", key: string, chainId: string, gameId: number) => {
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(key)));
  const event = digest.slice(0, 6).reduce((value, byte) => value * 256n + BigInt(byte), 0n);
  return `${source}:${chainId.toLowerCase()}:${gameId}:${event}`;
};

export const awardGiftEventId = ({ id, chainId, gameId }: AwardCode) => giftEventIdOf("award", id, chainId, gameId);

export const boughtGiftEventId = ({
  receipt,
  chainId,
  gameId,
}: Pick<BoughtGift, "receipt" | "chainId" | "gameId">): Promise<string> =>
  giftEventIdOf("bought", receipt, chainId, gameId);

type GiftCodeKeys = Pick<IdentityEnv, "DB" | "OPERATOR_TOKEN" | "BETTER_AUTH_SECRET">;

const insertGiftCode = async (env: GiftCodeKeys, eventId: string, owner: string, kind: RedeemCodeKind) => {
  const keys = sealCodeKeysOf(env);
  const code = await deriveGiftSealCode(keys.secret, eventId);
  const hash = (await sealCodeHashes(readSealCode(code)!, keys.hashKey)).keyed;
  await env.DB.prepare(
    `INSERT INTO "seal_codes" ("code_hash", "label", "kind", "expires_at", "gift_event_id", "gifted_by")
     VALUES (?1, ?2, ?3, NULL, ?4, ?5) ON CONFLICT("gift_event_id") DO NOTHING`,
  )
    .bind(hash, GIFT_SEAL_LABEL, kind, eventId, owner)
    .run();
};

export const giftCodeMinterOf =
  (env: GiftCodeKeys) =>
  async (gift: BoughtGift): Promise<void> =>
    insertGiftCode(env, await boughtGiftEventId(gift), gift.owner, gift.kind);

export const awardCodeMinterOf =
  (env: GiftCodeKeys) =>
  async (award: AwardCode): Promise<void> =>
    insertGiftCode(env, await awardGiftEventId(award), award.realmsId, award.kind);

export const sealCodeWorldOf = (
  env: Pick<
    IdentityEnv,
    "DB" | "GUARDIAN" | "VALUE_RELAY" | "OPERATOR_TOKEN" | "BETTER_AUTH_SECRET" | "CODE_RATE_LIMIT"
  >,
  fetchShard: typeof fetch,
): SealCodeWorld => ({
  db: env.DB,
  hashKey: sealCodeKeysOf(env).hashKey,
  allowsAttempt: async (owner) => (await env.CODE_RATE_LIMIT.limit({ key: `seal-code:${owner}` })).success,
  enteredGames: enteredGamesOf(env, fetchShard, () => Math.floor(Date.now() / 1000)),
  openGames: () => openFrontierGames(env, fetchShard, Math.floor(Date.now() / 1000)),
  readStanding: ({ shardUrl, gameId }) => readSealStanding(shardUrl, gameId),
  grantSeal: grantDirectSealOf(env),
  creditPack: creditPackOf(env),
  readEntitlements: shopEntitlementsOf(env, () => Math.floor(Date.now() / 1000)),
});

export async function deliverQueuedWelcomePacks(world: SealCodeWorld): Promise<void> {
  const queued = await world.db
    .prepare(`SELECT "owner" FROM "seal_grants" WHERE "kind" = 'welcome-pack' ORDER BY "queued_at"`)
    .all<{ owner: string }>();
  for (const { owner } of queued.results) await deliverWelcomePack(world, owner);
}

const deliverGrant = async (
  world: SealCodeWorld,
  owner: string,
  kind: RedeemCodeKind,
  hashes: SealCodeHashes,
): Promise<string | null> => {
  if (kind === "welcome-pack") return deliverWelcomePack(world, owner);
  await deliverSeals(world, owner).catch((error: unknown) =>
    console.warn("[seal-code] a redeemed Seal waits for the next cron", owner, error),
  );
  const { season } = grantedSeasonOf(await redeemedCode(world.db, hashes));
  return season ? sealGiftLine(season.gameId) : null;
};

export const isSealCode = async (db: D1Database, code: string, hashKey: string): Promise<boolean> => {
  const hashes = await sealCodeHashes(code, hashKey);
  const held = await db
    .prepare(`SELECT 1 AS "held" FROM "seal_codes" WHERE "code_hash" IN (?, ?)`)
    .bind(hashes.keyed, hashes.legacy)
    .first();
  return held !== null;
};

type ClaimInvite = (friend: string, code: string) => Promise<InviteClaim>;

export function handleSealCode(
  request: Request,
  auth: IdentityAuth,
  world: SealCodeWorld,
  claimInvite: ClaimInvite,
): Promise<Response> {
  return Effect.runPromise(
    serveSealCode(request, auth, world, claimInvite).pipe(
      Effect.catchTag("SealCodeError", (error) => Effect.succeed(json({ error: error.code }, error.status))),
    ),
  );
}

function serveSealCode(request: Request, auth: IdentityAuth, world: SealCodeWorld, claimInvite: ClaimInvite) {
  return Effect.gen(function* () {
    const { db } = world;
    const owner = yield* Effect.promise(() => signedInRealmsId(request, auth));
    if (typeof owner !== "string") return owner;
    if (request.method === "GET") return json(yield* sealCodeOf(world, owner));
    if (request.method !== "POST") return json({ error: "method_not_allowed" }, 405);
    if (!(yield* sealStorage(() => world.allowsAttempt(owner)))) return json({ error: "too_many_attempts" }, 429);
    if (request.headers.get("content-type")?.split(";")[0]?.trim().toLowerCase() !== "application/json")
      return json({ error: "json_required" }, 415);
    const code = yield* Effect.tryPromise({
      try: async () => readSealCode((JSON.parse(await readBody(request, BODY_BYTES)) as { code?: unknown }).code),
      catch: () => new SealCodeError({ code: "invalid_code", status: 400 }),
    });
    if (code === null) return refuse("invalid_code", 400);
    if (!(yield* Effect.promise(() => isSealCode(db, code, world.hashKey)))) {
      const claimed = yield* Effect.promise(() => claimInvite(owner, code));
      if (claimed !== null) return yield* answerInviteClaim(world, owner, claimed);
    }
    const hashes = yield* Effect.promise(() => sealCodeHashes(code, world.hashKey));
    const unspent = yield* unspentKindOf(db, hashes);
    if (unspent && (yield* alreadyOwns(world, owner, unspent))) return refuse(OWNED_REFUSALS[unspent], 409);
    const redeemed = yield* holdAndQueueCode(db, owner, hashes);
    const granted = yield* heldKindOf(db, owner, hashes);
    if (!granted) return yield* answerUnheldCode(db, owner, hashes);
    if (!redeemed)
      return json({
        ...(yield* sealCodeOf(world, owner)),
        redeemed: {
          kind: granted,
          queued: granted === "welcome-pack" && (yield* isPackQueued(db, owner)),
          ...(granted === "seal" ? yield* redeemedSeasonOf(world, hashes) : {}),
        },
      });
    const line = yield* Effect.promise(() => deliverGrant(world, owner, granted, hashes));
    return json({ ...(yield* sealCodeOf(world, owner)), granted, ...(line ? { giftLine: line } : {}) });
  });
}

const answerInviteClaim = (world: SealCodeWorld, owner: string, claimed: Exclude<InviteClaim, null>) =>
  Effect.gen(function* () {
    if (claimed === "unknown") return json({ error: "season_unavailable" }, 503);
    if ("refused" in claimed) return refuse(claimed.refused, 409);
    return json({ ...(yield* sealCodeOf(world, owner)), invite: claimed.invite });
  });

const refuse = (refusal: SealCodeRefusal | ShopRelayRefusal, status: 400 | 409 | 410) =>
  json({ error: refusal }, status);

const OWNED_REFUSALS = {
  seal: "seal_already_held",
  "welcome-pack": "welcome_pack_held",
} satisfies Record<RedeemCodeKind, SealCodeRefusal | ShopRelayRefusal>;

const answerUnheldCode = (db: D1Database, owner: string, hashes: SealCodeHashes) =>
  Effect.gen(function* () {
    const kind = yield* unspentKindOf(db, hashes);
    if (kind && (yield* holdsUngrantedCode(db, owner, kind))) return refuse(OWNED_REFUSALS[kind], 409);
    return refuse("code_unavailable", 410);
  });

interface HeldSealCode extends CodeSeason {
  hash: string;
  owner: string;
  accounts: string;
}

const heldSealCodes = async (db: D1Database, owner: string | null): Promise<HeldSealCode[]> =>
  (
    await db
      .prepare(
        `SELECT c."code_hash" AS "hash", c."owner", ${CODE_SEASON},
                (SELECT GROUP_CONCAT(a."address") FROM "realms_accounts" a WHERE a."realmsId" = c."owner") AS "accounts"
         FROM "seal_codes" c
         WHERE c."kind" = 'seal' AND (?1 IS NULL OR c."owner" = ?1)
           AND c."owner" IN (SELECT "realmsId" FROM "realms_accounts")`,
      )
      .bind(owner)
      .all<HeldSealCode>()
  ).results;

export async function deliverSeals(world: SealCodeWorld, owner: string | null = null): Promise<void> {
  const codes = await heldSealCodes(world.db, owner);
  if (codes.length === 0) return;
  const games = await world.openGames();
  const pass = sealPass(games, codes);
  const delivered = await Promise.allSettled(games.map((game) => deliverGameSeals(world, pass, game)));
  const failed = games.flatMap((game, index) => {
    const result = delivered[index]!;
    return result.status === "rejected" ? [`${game.gameId}: ${String(result.reason)}`] : [];
  });
  if (failed.length > 0) throw new Error(`seals_undelivered: ${failed.join(", ")}`);
}

interface SealPass {
  codesOf: ReadonlyMap<string, readonly HeldSealCode[]>;
  isOpen: (season: NamedGame) => boolean;
}

const sealPass = (games: readonly OpenFrontierGame[], codes: readonly HeldSealCode[]): SealPass => {
  const codesOf = new Map<string, HeldSealCode[]>();
  for (const code of codes) codesOf.set(code.owner, [...(codesOf.get(code.owner) ?? []), code]);
  return { codesOf, isOpen: isOpenAmong(games) };
};

const isOpenAmong = (games: readonly OpenFrontierGame[]) => {
  const open = new Set(games.map((game) => seasonKey(game)));
  return (season: NamedGame) => open.has(seasonKey(season));
};

const seasonKey = ({ chainId, gameId }: NamedGame) => `${chainId}:${gameId}`;

const deliverGameSeals = async (world: SealCodeWorld, pass: SealPass, game: OpenFrontierGame) => {
  const { entered, sealed } = await world.readStanding(game);
  const failures: string[] = [];
  for (const [owner, codes] of pass.codesOf) {
    const accounts = codes[0]!.accounts.split(",").map(BigInt);
    if (!accounts.some((account) => entered.has(account))) continue;
    try {
      const code = await claimCodeFor(
        world.db,
        pass,
        game,
        codes,
        accounts.some((account) => sealed.has(account)),
      );
      if (code) await sendSeal(world, game, code);
    } catch (error) {
      failures.push(`${error instanceof Error ? error.message : String(error)} ${owner}`);
    }
  }
  if (failures.length > 0) throw new Error(failures.join(", "));
};

const sendSeal = async (world: SealCodeWorld, game: NamedGame, code: HeldSealCode) => {
  const { chainId, gameId } = game;
  const sent = await world.grantSeal({ chainId, gameId, realmsId: code.owner, id: `seal-code:${code.hash}` });
  if (sent.ok) return recordGranted(world.db, code, game);
  const refusal = await permanentRelayRefusalOutcome("seal", sent);
  if (refusal === null) throw new Error(`seal_grant_${sent.status}`);
  if (refusal === "unfulfilled_already_held") return releaseCode(world.db, code, game);
  console.warn("[seal-code] a redeemed Seal was refused", code.owner, gameId);
};

const claimCodeFor = async (
  db: D1Database,
  pass: SealPass,
  game: OpenFrontierGame,
  codes: readonly HeldSealCode[],
  sealed: boolean,
): Promise<HeldSealCode | null> => {
  if (!game.season) return sealed ? null : codes[0]!;
  const bound = codes.find((code) => isBoundTo(code, game));
  if (bound) return bound.grantedAt === null ? bound : null;
  if (sealed) return null;
  const free = codes.find((code) => !boundSeason(code).season) ?? codes.find((code) => isFreed(pass, code));
  return free && (await moveCodeTo(db, free, game)) ? free : null;
};

const isBoundTo = (code: CodeSeason, game: NamedGame): boolean => {
  const { season } = boundSeason(code);
  return season !== undefined && seasonKey(season) === seasonKey(game);
};

const isFreed = (pass: SealPass, code: CodeSeason): boolean => {
  const { season } = boundSeason(code);
  return season !== undefined && code.grantedAt === null && !pass.isOpen(season);
};

const recordGranted = async (db: D1Database, code: HeldSealCode, game: NamedGame) => {
  await db
    .prepare(
      `UPDATE "seal_codes" SET "season_granted_at" = ?4
       WHERE "code_hash" = ?1 AND "season_chain" = ?2 AND "season_game" = ?3 AND "season_granted_at" IS NULL`,
    )
    .bind(code.hash, game.chainId, game.gameId, Math.floor(Date.now() / 1000))
    .run();
};

const releaseCode = async (db: D1Database, code: HeldSealCode, game: NamedGame) => {
  await db
    .prepare(
      `UPDATE "seal_codes" SET "season_chain" = NULL, "season_game" = NULL
       WHERE "code_hash" = ?1 AND "season_chain" = ?2 AND "season_game" = ?3 AND "season_granted_at" IS NULL`,
    )
    .bind(code.hash, game.chainId, game.gameId)
    .run();
};

const moveCodeTo = async (db: D1Database, code: HeldSealCode, game: NamedGame): Promise<boolean> => {
  const moved = await db
    .prepare(
      `UPDATE "seal_codes" SET "season_chain" = ?2, "season_game" = ?3
       WHERE "code_hash" = ?1 AND "season_chain" IS ?4 AND "season_game" IS ?5
       AND "season_granted_at" IS NULL
       AND NOT EXISTS (
         SELECT 1 FROM "seal_codes" AS "bound"
         WHERE "bound"."owner" = "seal_codes"."owner" AND "bound"."kind" = 'seal'
         AND "bound"."season_chain" = ?2 AND "bound"."season_game" = ?3
       )`,
    )
    .bind(code.hash, game.chainId, game.gameId, code.chainId, code.gameId)
    .run();
  return moved.meta.changes === 1;
};

const deliverWelcomePack = async (world: SealCodeWorld, owner: string): Promise<string | null> => {
  try {
    const held = await world.db
      .prepare(`SELECT "code_hash" AS "codeHash" FROM "seal_codes" WHERE "owner" = ? AND "kind" = 'welcome-pack'`)
      .bind(owner)
      .first<{ codeHash: string }>();
    if (!held) return null;
    const game = (await boundWelcomeGame(world.db, owner)) ?? (await bindWelcomeGame(world, owner));
    if (!game) return null;
    const id = `welcome-pack-code:${held.codeHash}`;
    const sent = await world.creditPack({ ...game, realmsId: owner, id, packId: "Welcome" });
    if (sent.ok || (await isDeliveredPack(sent))) {
      await clearWelcomePackGrant(world.db, owner);
      return giftLine(game.gameId, creditIdOf(id));
    }
    if (await isPermanentRelayRefusal(sent)) await refuseWelcomeGame(world.db, owner, game);
  } catch (error) {
    console.warn("[seal-code] a held code's Welcome Pack waits for the next cron", owner, error);
  }
  return null;
};

const boundWelcomeGame = async (db: D1Database, owner: string): Promise<NamedGame | null> => {
  const row = await db
    .prepare(
      `SELECT "chain_id" AS "chainId", "game_id" AS "gameId" FROM "seal_grants"
       WHERE "owner" = ? AND "kind" = 'welcome-pack' AND "game_id" IS NOT NULL`,
    )
    .bind(owner)
    .first<NamedGame>();
  return row ?? null;
};

const welcomeGameKey = (game: NamedGame) => `${game.chainId.toLowerCase()}:${game.gameId}`;

const bindWelcomeGame = async (world: SealCodeWorld, owner: string): Promise<NamedGame | null> => {
  const grant = await world.db
    .prepare(`SELECT "refused_games" AS "refused" FROM "seal_grants" WHERE "owner" = ? AND "kind" = 'welcome-pack'`)
    .bind(owner)
    .first<{ refused: string }>();
  const refused = new Set(grant?.refused.split(" ") ?? []);
  for (const game of await world.enteredGames(owner)) {
    if (refused.has(welcomeGameKey(game))) continue;
    if ((await world.readEntitlements(owner, game)).claimedPacks.has("Welcome")) continue;
    await world.db
      .prepare(
        `UPDATE "seal_grants" SET "chain_id" = ?, "game_id" = ?
         WHERE "owner" = ? AND "kind" = 'welcome-pack' AND "game_id" IS NULL`,
      )
      .bind(game.chainId, game.gameId, owner)
      .run();
    return boundWelcomeGame(world.db, owner);
  }
  return null;
};

const refuseWelcomeGame = async (db: D1Database, owner: string, game: NamedGame) => {
  await db
    .prepare(
      `UPDATE "seal_grants" SET "chain_id" = NULL, "game_id" = NULL, "refused_games" = trim("refused_games" || ' ' || ?)
       WHERE "owner" = ? AND "kind" = 'welcome-pack'`,
    )
    .bind(welcomeGameKey(game), owner)
    .run();
};

const isDeliveredPack = async (sent: Response) =>
  sent.status === 409 &&
  (
    (await sent
      .clone()
      .json()
      .catch(() => null)) as { error?: unknown } | null
  )?.error === "already_credited";

const clearWelcomePackGrant = async (db: D1Database, owner: string) => {
  await db.prepare(`DELETE FROM "seal_grants" WHERE "owner" = ? AND "kind" = 'welcome-pack'`).bind(owner).run();
};

interface CodeSeason {
  chainId: string | null;
  gameId: number | null;
  grantedAt: number | null;
}

const CODE_SEASON = '"season_chain" AS "chainId", "season_game" AS "gameId", "season_granted_at" AS "grantedAt"';

const boundSeason = (code: CodeSeason | null): { season?: NamedGame } =>
  code && code.chainId !== null && code.gameId !== null
    ? { season: { chainId: code.chainId, gameId: code.gameId } }
    : {};

const openSeasonAmong = (world: SealCodeWorld, granted: readonly CodeSeason[]) =>
  Effect.promise(async (): Promise<NamedGame | undefined> => {
    const seasons = granted.flatMap((code) => boundSeason(code).season ?? []);
    if (seasons.length === 0) return undefined;
    try {
      return seasons.find(isOpenAmong(await world.openGames()));
    } catch (error) {
      console.warn("[seal-code] the open games cannot be read; a granted code reads as still held", error);
      return seasons[0];
    }
  });

const ownedSealCodes = (db: D1Database, owner: string) =>
  sealStorage(
    async () =>
      (
        await db
          .prepare(
            `SELECT ${CODE_SEASON} FROM "seal_codes" WHERE "owner" = ? AND "kind" = 'seal'
             ORDER BY "redeemed_at" DESC`,
          )
          .bind(owner)
          .all<CodeSeason>()
      ).results,
  );

const sealCodeOf = (world: SealCodeWorld, owner: string) =>
  Effect.gen(function* () {
    const codes = yield* ownedSealCodes(world.db, owner);
    const granted = codes.filter((code) => code.grantedAt !== null);
    if (granted.length < codes.length) return { held: true };
    const season = yield* openSeasonAmong(world, granted);
    return season ? { held: true, season } : { held: false };
  });

const redeemedCode = (db: D1Database, hashes: SealCodeHashes) =>
  db
    .prepare(`SELECT ${CODE_SEASON} FROM "seal_codes" WHERE "code_hash" IN (?, ?)`)
    .bind(hashes.keyed, hashes.legacy)
    .first<CodeSeason>();

const grantedSeasonOf = (code: CodeSeason | null): { season?: NamedGame } =>
  code?.grantedAt === null ? {} : boundSeason(code);

const redeemedSeasonOf = (world: SealCodeWorld, hashes: SealCodeHashes) =>
  Effect.gen(function* () {
    const code = yield* sealStorage(() => redeemedCode(world.db, hashes));
    const { season } = grantedSeasonOf(code);
    if (!season) return {};
    return { season: { ...season, open: (yield* openSeasonAmong(world, [code!])) !== undefined } };
  });

type Entitlements = Awaited<ReturnType<ReadShopEntitlements>>;

const OWNED_IN_GAMES = {
  seal: (games) => games.length > 0 && games.every(({ sealHeld }) => sealHeld),
  "welcome-pack": (games) => games.some(({ claimedPacks }) => claimedPacks.has("Welcome")),
} satisfies Record<RedeemCodeKind, (games: readonly Entitlements[]) => boolean>;

const alreadyOwns = (world: SealCodeWorld, owner: string, kind: RedeemCodeKind) =>
  sealStorage(async () => {
    const games = await world.enteredGames(owner);
    return OWNED_IN_GAMES[kind](await Promise.all(games.map((game) => world.readEntitlements(owner, game))));
  });

const holdsUngrantedCode = (db: D1Database, owner: string, kind: RedeemCodeKind) =>
  sealStorage(
    async () =>
      (await db
        .prepare('SELECT 1 FROM "seal_codes" WHERE "owner" = ? AND "kind" = ? AND "season_granted_at" IS NULL')
        .bind(owner, kind)
        .first()) !== null,
  );

const isPackQueued = (db: D1Database, owner: string) =>
  sealStorage(
    async () =>
      (await db
        .prepare(`SELECT 1 FROM "seal_grants" WHERE "owner" = ? AND "kind" = 'welcome-pack'`)
        .bind(owner)
        .first()) !== null,
  );

const unspentKindOf = (db: D1Database, hashes: SealCodeHashes) =>
  sealStorage(async () => {
    const row = await db
      .prepare(
        `SELECT "kind" FROM "seal_codes" WHERE "code_hash" IN (?1, ?2) AND "owner" IS NULL
         AND ("expires_at" IS NULL OR "expires_at" > ?3)`,
      )
      .bind(hashes.keyed, hashes.legacy, Math.floor(Date.now() / 1000))
      .first<{ kind: RedeemCodeKind }>();
    return row?.kind ?? null;
  });

const heldKindOf = (db: D1Database, owner: string, hashes: SealCodeHashes) =>
  sealStorage(async () => {
    const row = await db
      .prepare('SELECT "kind" FROM "seal_codes" WHERE "code_hash" IN (?1, ?2) AND "owner" = ?3')
      .bind(hashes.keyed, hashes.legacy, owner)
      .first<{ kind: RedeemCodeKind }>();
    return row?.kind ?? null;
  });

const holdAndQueueCode = (db: D1Database, owner: string, hashes: SealCodeHashes) =>
  sealStorage(async () => {
    const now = Math.floor(Date.now() / 1000);
    const [held] = await db.batch([
      db
        .prepare(
          `UPDATE "seal_codes" SET "owner" = ?1, "redeemed_at" = ?2
           WHERE "code_hash" IN (?3, ?4) AND "owner" IS NULL AND ("expires_at" IS NULL OR "expires_at" > ?2)
           AND NOT EXISTS (
             SELECT 1 FROM "seal_codes" AS "held"
             WHERE "held"."owner" = ?1 AND "held"."kind" = "seal_codes"."kind" AND "held"."season_granted_at" IS NULL
           )`,
        )
        .bind(owner, now, hashes.keyed, hashes.legacy),
      db
        .prepare(
          `INSERT OR IGNORE INTO "seal_grants" ("owner", "kind", "queued_at")
           SELECT "owner", "kind", ?2 FROM "seal_codes"
           WHERE "code_hash" IN (?3, ?4) AND "owner" = ?1 AND "kind" = 'welcome-pack' AND changes() = 1`,
        )
        .bind(owner, now, hashes.keyed, hashes.legacy),
    ]);
    return held!.meta.changes === 1;
  });

const sealStorage = <T>(read: () => Promise<T>) =>
  Effect.tryPromise({ try: read, catch: () => new SealCodeError({ code: "seal_codes_unavailable", status: 503 }) });

class SealCodeError extends Data.TaggedError("SealCodeError")<{
  readonly code: string;
  readonly status: 400 | 503;
}> {}

interface SealCodeLabelSummaryRow {
  label: string;
  kind: RedeemCodeKind;
  issued: number;
  redeemed: number;
  remaining: number;
  expired: number;
}

export async function handleOperatorSealCodes(
  request: Request,
  db: D1Database,
  keys: SealCodeKeys,
  now: () => number = () => Math.floor(Date.now() / 1000),
): Promise<Response> {
  if (request.method === "GET") return summarizeSealCodes(db, now());
  if (request.method === "POST") return mintOperatorSealCodes(request, db, keys, now());
  return json({ error: "method_not_allowed" }, 405);
}

const summarizeSealCodes = async (db: D1Database, now: number): Promise<Response> => {
  try {
    const rows = await db
      .prepare(
        `SELECT
           "label",
           "kind",
           COUNT(*) AS "issued",
           SUM(CASE WHEN "owner" IS NOT NULL THEN 1 ELSE 0 END) AS "redeemed",
           SUM(CASE WHEN "owner" IS NULL AND ("expires_at" IS NULL OR "expires_at" > ?1) THEN 1 ELSE 0 END) AS "remaining",
           SUM(CASE WHEN "owner" IS NULL AND "expires_at" IS NOT NULL AND "expires_at" <= ?1 THEN 1 ELSE 0 END) AS "expired"
         FROM "seal_codes"
         GROUP BY "label", "kind"
         ORDER BY "label" ASC`,
      )
      .bind(now)
      .all<SealCodeLabelSummaryRow>();
    return json({
      labels: rows.results.map((row) => ({
        label: row.label,
        kind: row.kind,
        issued: Number(row.issued),
        redeemed: Number(row.redeemed),
        remaining: Number(row.remaining),
        expired: Number(row.expired),
      })),
    });
  } catch {
    return json({ error: "seal_codes_unavailable" }, 503);
  }
};

const mintOperatorSealCodes = async (
  request: Request,
  db: D1Database,
  keys: SealCodeKeys,
  now: number,
): Promise<Response> => {
  if (request.headers.get("content-type")?.split(";")[0]?.trim().toLowerCase() !== "application/json")
    return json({ error: "json_required" }, 415);
  const parsed = await readMintOrder(request, now);
  if ("error" in parsed) return json({ error: parsed.error }, 400);
  try {
    const existing = (
      await db
        .prepare(
          'SELECT "code_hash" AS "codeHash", "expires_at" AS "expiresAt", "kind" FROM "seal_codes" WHERE "label" = ?1',
        )
        .bind(parsed.label)
        .all<{ codeHash: string; expiresAt: number | null; kind: RedeemCodeKind }>()
    ).results;
    if (existing.length > 0 && existing.some((row) => row.expiresAt !== parsed.expiresAt))
      return json({ error: "label_expiry_mismatch" }, 409);
    if (existing.some((row) => row.kind !== parsed.kind)) return json({ error: "label_kind_mismatch" }, 409);
    const derivedCount = Math.max(parsed.count, existing.length);
    const allRawCodes = await deriveSealCodes(parsed.label, derivedCount, keys.secret);
    const allHashes = await Promise.all(allRawCodes.map((code) => sealCodeHashes(code, keys.hashKey)));
    const stored = new Set(existing.map((row) => row.codeHash));
    const derived = new Set(allHashes.flatMap(({ keyed, legacy }) => [keyed, legacy]));
    if ([...stored].some((hash) => !derived.has(hash))) return json({ error: "label_key_mismatch" }, 409);
    const rawCodes = allRawCodes.slice(0, parsed.count);
    const hashes = allHashes
      .slice(0, parsed.count)
      .filter(({ legacy }) => !stored.has(legacy))
      .map(({ keyed }) => keyed);
    if (hashes.length > 0) await db.batch(buildInsertStatements(db, hashes, parsed));
    return json(
      { label: parsed.label, kind: parsed.kind, expiresAt: parsed.expiresAt, codes: rawCodes.map(formatSealCode) },
      201,
    );
  } catch {
    return json({ error: "seal_codes_unavailable" }, 503);
  }
};

const readMintOrder = async (request: Request, now: number): Promise<MintOrder | { error: string }> => {
  let body: Record<string, unknown>;
  try {
    const parsed: unknown = JSON.parse(await readBody(request, OPERATOR_BODY_BYTES));
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return { error: "invalid_body" };
    body = parsed as Record<string, unknown>;
  } catch {
    return { error: "invalid_body" };
  }
  if (typeof body.label !== "string" || !SEAL_CODE_LABEL_PATTERN.test(body.label)) return { error: "invalid_label" };
  if (
    typeof body.count !== "number" ||
    !Number.isInteger(body.count) ||
    body.count < 1 ||
    body.count > MAX_SEAL_CODE_MINT_COUNT
  )
    return { error: "invalid_count" };
  const kind = body.kind ?? "seal";
  if (!isRedeemCodeKind(kind)) return { error: "invalid_kind" };
  if (body.expiresAt !== undefined && body.expiresAt !== null) {
    if (typeof body.expiresAt !== "number" || !Number.isSafeInteger(body.expiresAt) || body.expiresAt <= now)
      return { error: "invalid_expiry" };
    return { label: body.label, count: body.count, kind, expiresAt: body.expiresAt };
  }
  return { label: body.label, count: body.count, kind, expiresAt: null };
};

interface MintOrder {
  label: string;
  count: number;
  kind: RedeemCodeKind;
  expiresAt: number | null;
}

const isRedeemCodeKind = (value: unknown): value is RedeemCodeKind => REDEEM_CODE_KINDS.some((kind) => kind === value);

const buildInsertStatements = (db: D1Database, hashes: string[], order: MintOrder): D1PreparedStatement[] => {
  const statements: D1PreparedStatement[] = [];
  for (let start = 0; start < hashes.length; start += ROWS_PER_INSERT) {
    const chunk = hashes.slice(start, start + ROWS_PER_INSERT);
    const placeholders = chunk.map(() => "(?, ?, ?, ?)").join(", ");
    const params: (string | number | null)[] = [];
    for (const codeHash of chunk) params.push(codeHash, order.label, order.kind, order.expiresAt);
    statements.push(
      db
        .prepare(
          `INSERT INTO "seal_codes" ("code_hash", "label", "kind", "expires_at") VALUES ${placeholders} ON CONFLICT DO NOTHING`,
        )
        .bind(...params),
    );
  }
  return statements;
};

export interface GiftSealWorld {
  db: D1Database;
  secret: string;
  hashKey: string;
  buyerAccount: (realmsId: string) => Promise<string>;
  games: () => Promise<FrontierGame[]>;
  fetchShard: typeof fetch;
}

export const giftSealWorldOf = (
  env: Pick<IdentityEnv, "DB" | "GUARDIAN" | "OPERATOR_TOKEN" | "BETTER_AUTH_SECRET">,
  fetchShard: typeof fetch,
): GiftSealWorld => ({
  db: env.DB,
  ...sealCodeKeysOf(env),
  buyerAccount: playerAccounts(env),
  games: () => frontierGames(env, fetchShard),
  fetchShard,
});

interface HeraldGiftSealPurchase {
  id: string;
  buyer: string;
}

interface StoredGiftSealRow {
  codeHash: string;
  giftEventId: string;
  kind: RedeemCodeKind;
  redeemedAt: number | null;
}

export async function handleGiftedSealCodes(
  request: Request,
  auth: IdentityAuth,
  world: GiftSealWorld,
): Promise<Response> {
  if (request.method !== "GET") return json({ error: "method_not_allowed" }, 405);
  const owner = await signedInRealmsId(request, auth);
  if (typeof owner !== "string") return owner;
  const requested = readRequestedGiftGame(new URL(request.url));
  if (requested === "invalid") return json({ error: "invalid_game" }, 400);
  try {
    await mintBoughtGiftSeals(world, await world.buyerAccount(owner));
  } catch (error) {
    console.warn("[seal-code] Fragments gifts wait for Herald; the stored codes are listed", owner, error);
  }
  try {
    return json({ gifts: await readBuyerGiftSeals(world, owner, requested) });
  } catch {
    return json({ error: "gift_seals_unavailable" }, 503);
  }
}

const readRequestedGiftGame = (url: URL): NamedGame | null | "invalid" => {
  const chain = url.searchParams.get("chain");
  const game = url.searchParams.get("game");
  if (chain === null && game === null) return null;
  return namedGame(chain, game) ?? "invalid";
};

export async function mintBoughtGiftSeals(world: GiftSealWorld, buyerAccount: string | null = null): Promise<void> {
  const games = await world.games();
  const minted = await Promise.allSettled(games.map((game) => mintGameGiftSeals(world, game, buyerAccount)));
  const unread = games.flatMap((game, index) => {
    const result = minted[index]!;
    return result.status === "rejected" ? [{ ...game, error: String(result.reason) }] : [];
  });
  for (const { chainId, gameId, settled, error } of unread)
    console.error(JSON.stringify({ event: "gift_seals_unread", chainId, gameId, settled, error }));
  const unsettled = unread.filter(({ settled }) => !settled).map(({ gameId }) => gameId);
  if (unsettled.length > 0) throw new Error(`gift_seals_unread: ${unsettled.join(", ")}`);
}

const mintGameGiftSeals = async (world: GiftSealWorld, game: ShardGame, buyerAccount: string | null) => {
  const purchases = await fetchConfirmedGiftSeals(world.fetchShard, game, buyerAccount);
  const unminted = await withoutCode(world.db, game, purchases);
  const owners = await ownersOfBuyers(world.db, unminted);
  const rows: GiftCodeRow[] = [];
  for (const { eventId, buyer } of unminted) {
    const owner = owners.get(normalizeStarknetAddress(buyer));
    if (!owner) continue;
    const code = await deriveGiftSealCode(world.secret, eventId);
    rows.push({ codeHash: (await sealCodeHashes(readSealCode(code)!, world.hashKey)).keyed, eventId, owner });
  }
  if (rows.length > 0) await world.db.batch(buildGiftInsertStatements(world.db, rows));
};

interface UnmintedGift {
  eventId: string;
  buyer: string;
}

const giftEventRange = (chainId: string, gameId: number): [string, string] => {
  const prefix = fragmentGiftEventId(chainId, gameId, "");
  return [prefix, `${prefix.slice(0, -1)};`];
};

const withoutCode = async (
  db: D1Database,
  { chainId, gameId }: NamedGame,
  purchases: readonly HeraldGiftSealPurchase[],
): Promise<UnmintedGift[]> => {
  if (purchases.length === 0) return [];
  const { results } = await db
    .prepare('SELECT "gift_event_id" AS "eventId" FROM "seal_codes" WHERE "gift_event_id" >= ? AND "gift_event_id" < ?')
    .bind(...giftEventRange(chainId, gameId))
    .all<{ eventId: string }>();
  const minted = new Set(results.map(({ eventId }) => eventId));
  return purchases
    .map(({ id, buyer }) => ({ eventId: fragmentGiftEventId(chainId, gameId, id), buyer }))
    .filter(({ eventId }) => !minted.has(eventId));
};

const ownersOfBuyers = async (db: D1Database, gifts: readonly UnmintedGift[]): Promise<Map<string, string>> => {
  const buyers = [...new Set(gifts.map(({ buyer }) => normalizeStarknetAddress(buyer)))];
  const owners = new Map<string, string>();
  for (let start = 0; start < buyers.length; start += BUYERS_PER_READ)
    for (const [address, realmsId] of await realmsIdsOfAccounts(db, buyers.slice(start, start + BUYERS_PER_READ)))
      owners.set(address, realmsId);
  return owners;
};

const fetchConfirmedGiftSeals = async (
  fetchShard: typeof fetch,
  target: ShardGame,
  buyerAccount: string | null,
): Promise<HeraldGiftSealPurchase[]> => {
  const payload = (await readHerald(
    target.shardUrl,
    "giftSeals",
    { id: target.gameId, buyer: buyerAccount },
    whileAwaited(fetchShard),
  )) as {
    confirmed_block?: unknown;
    game_id?: unknown;
    purchases?: unknown;
  };
  if (
    typeof payload.confirmed_block !== "number" ||
    !Number.isInteger(payload.confirmed_block) ||
    payload.confirmed_block < 0
  )
    throw new Error("gift_seals_missing_confirmed_block");
  if (BigInt(String(payload.game_id ?? "")) !== BigInt(target.gameId)) throw new Error("gift_seals_wrong_game");
  if (!Array.isArray(payload.purchases)) throw new Error("gift_seals_invalid_purchases");
  const verified: HeraldGiftSealPurchase[] = [];
  for (const entry of payload.purchases) {
    if (!entry || typeof entry !== "object") throw new Error("gift_seals_invalid_entry");
    const { id, buyer } = entry as { id?: unknown; buyer?: unknown };
    if (typeof id !== "string" || !/^\d+$/.test(id) || typeof buyer !== "string")
      throw new Error("gift_seals_invalid_entry");
    if (buyerAccount && accountKey(buyer) !== accountKey(buyerAccount)) throw new Error("gift_seals_buyer_mismatch");
    verified.push({ id, buyer });
  }
  return verified;
};

interface GiftCodeRow {
  codeHash: string;
  eventId: string;
  owner: string;
}

const buildGiftInsertStatements = (db: D1Database, rows: readonly GiftCodeRow[]): D1PreparedStatement[] => {
  const statements: D1PreparedStatement[] = [];
  for (let start = 0; start < rows.length; start += GIFT_ROWS_PER_INSERT) {
    const chunk = rows.slice(start, start + GIFT_ROWS_PER_INSERT);
    const placeholders = chunk.map(() => "(?, ?, NULL, ?, ?)").join(", ");
    const params: string[] = [];
    for (const row of chunk) params.push(row.codeHash, GIFT_SEAL_LABEL, row.eventId, row.owner);
    statements.push(
      db
        .prepare(
          `INSERT INTO "seal_codes" ("code_hash", "label", "expires_at", "gift_event_id", "gifted_by") VALUES ${placeholders} ON CONFLICT("gift_event_id") DO NOTHING`,
        )
        .bind(...params),
    );
  }
  return statements;
};

const readBuyerGiftSeals = async (world: GiftSealWorld, owner: string, requested: NamedGame | null) => {
  const rows = (
    await world.db
      .prepare(
        `SELECT "code_hash" AS "codeHash", "gift_event_id" AS "giftEventId", "kind", "redeemed_at" AS "redeemedAt"
         FROM "seal_codes"
         WHERE "gifted_by" = ?1 AND "gift_event_id" IS NOT NULL`,
      )
      .bind(owner)
      .all<StoredGiftSealRow>()
  ).results;
  const parsed = rows
    .map((row) => ({ row, event: parseGiftEventId(row.giftEventId) }))
    .filter((item): item is { row: StoredGiftSealRow; event: ParsedGiftEvent } => item.event !== null)
    .filter(
      ({ event }) => requested === null || (event.chainId === requested.chainId && event.gameId === requested.gameId),
    )
    .sort((left, right) => compareGiftEvents(left.event, right.event));
  return Promise.all(
    parsed.map(async ({ row, event }) => {
      if (row.redeemedAt !== null) {
        return {
          eventId: event.eventId,
          chainId: event.chainId,
          gameId: event.gameId,
          purchaseId: event.purchaseId,
          kind: row.kind,
          redeemed: true,
          redeemedAt: row.redeemedAt,
          code: null,
        };
      }
      const derived = await deriveGiftSealCode(world.secret, event.eventId);
      const derivedHash = (await sealCodeHashes(readSealCode(derived)!, world.hashKey)).keyed;
      if (derivedHash !== row.codeHash) {
        const refreshed = await refreshUnredeemedGiftHash(world.db, event.eventId, derivedHash);
        if (refreshed !== null) {
          return {
            eventId: event.eventId,
            chainId: event.chainId,
            gameId: event.gameId,
            purchaseId: event.purchaseId,
            kind: row.kind,
            redeemed: true,
            redeemedAt: refreshed,
            code: null,
          };
        }
      }
      return {
        eventId: event.eventId,
        chainId: event.chainId,
        gameId: event.gameId,
        purchaseId: event.purchaseId,
        kind: row.kind,
        redeemed: false,
        redeemedAt: null,
        code: derived,
      };
    }),
  );
};

const refreshUnredeemedGiftHash = async (db: D1Database, eventId: string, codeHash: string): Promise<number | null> => {
  const result = await db
    .prepare('UPDATE "seal_codes" SET "code_hash" = ?1 WHERE "gift_event_id" = ?2 AND "owner" IS NULL')
    .bind(codeHash, eventId)
    .run();
  if ((result.meta?.changes ?? 0) > 0) return null;
  const current = await db
    .prepare('SELECT "redeemed_at" AS "redeemedAt" FROM "seal_codes" WHERE "gift_event_id" = ?1')
    .bind(eventId)
    .first<{ redeemedAt: number | null }>();
  if (current?.redeemedAt !== null && current?.redeemedAt !== undefined) return current.redeemedAt;
  throw new Error("gift_seal_refresh_failed");
};

interface ParsedGiftEvent {
  eventId: string;
  chainId: string;
  gameId: number;
  purchaseId: string;
}

const parseGiftEventId = (eventId: string): ParsedGiftEvent | null => {
  const match = GIFT_EVENT_PATTERN.exec(eventId);
  if (!match) return null;
  const gameId = Number(match[2]);
  if (!Number.isSafeInteger(gameId)) return null;
  return { eventId, chainId: match[1]!, gameId, purchaseId: match[3]! };
};

const compareGiftEvents = (left: ParsedGiftEvent, right: ParsedGiftEvent): number => {
  if (left.chainId !== right.chainId) return left.chainId.localeCompare(right.chainId);
  if (left.gameId !== right.gameId) return left.gameId - right.gameId;
  const a = BigInt(left.purchaseId);
  const b = BigInt(right.purchaseId);
  return a < b ? -1 : a > b ? 1 : 0;
};
