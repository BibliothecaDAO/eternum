import { FRAGMENT_CENTS, MIN_FRAGMENTS } from "@bibliothecadao/types";
import {
  directShopTargetCents,
  isOnceOnlyShopPack,
  SHOP_PACK_IDS,
  type ShopPackId,
} from "@bibliothecadao/eternum/game-client";

import type { DirectSealGrant, PackCredit } from "./fragment-credit";
import { readRelayErrorCode } from "./fragment-payments";
import type { NamedGame, ReadShopEntitlements } from "./shop-game";

export type DirectShopTargetKind = "fragments" | "pack" | "seal";

export type DirectShopTarget =
  | { readonly kind: "fragments"; readonly usdCents: number }
  | { readonly kind: "pack"; readonly packId: ShopPackId }
  | { readonly kind: "seal" };

export interface ResolvedDirectPurchase {
  readonly target: DirectShopTarget;
  readonly targetKind: DirectShopTargetKind;
  readonly packId: ShopPackId | null;
  readonly fragments: number;
  readonly cents: number;
  readonly responseFragments: number;
}

export const STRIPE_RESERVATION_SECONDS = 600;

const isShopPackId = (value: unknown): value is ShopPackId =>
  typeof value === "string" && (SHOP_PACK_IDS as readonly string[]).includes(value);

const isFragmentCount = (fragments: number) => Number.isSafeInteger(fragments) && fragments >= MIN_FRAGMENTS;

const fragmentsPurchase = (fragments: number): ResolvedDirectPurchase | { error: string } => {
  if (!isFragmentCount(fragments)) return { error: "invalid_fragments" };
  const cents = fragments * FRAGMENT_CENTS;
  return {
    target: { kind: "fragments", usdCents: cents },
    targetKind: "fragments",
    packId: null,
    fragments,
    cents,
    responseFragments: fragments,
  };
};

const packPurchase = (packId: unknown): ResolvedDirectPurchase | { error: string } => {
  if (!isShopPackId(packId)) return { error: "invalid_pack" };
  const cents = directShopTargetCents({ kind: "pack", packId });
  return {
    target: { kind: "pack", packId },
    targetKind: "pack",
    packId,
    fragments: cents,
    cents,
    responseFragments: 0,
  };
};

const sealPurchase = (): ResolvedDirectPurchase => {
  const cents = directShopTargetCents({ kind: "seal" });
  return {
    target: { kind: "seal" },
    targetKind: "seal",
    packId: null,
    fragments: cents,
    cents,
    responseFragments: 0,
  };
};

export const parseDirectTargetBody = (body: Record<string, unknown>): ResolvedDirectPurchase | { error: string } => {
  if (body.target === undefined) return fragmentsPurchase(Number(body.fragments));
  if (typeof body.target !== "object" || body.target === null) return { error: "invalid_target" };
  const target = body.target as Record<string, unknown>;
  if (target.kind === "fragments") {
    const usdCents = Number(target.usdCents);
    if (!Number.isSafeInteger(usdCents) || usdCents % FRAGMENT_CENTS !== 0) return { error: "invalid_fragments" };
    return fragmentsPurchase(usdCents / FRAGMENT_CENTS);
  }
  if (target.kind === "pack") return packPurchase(target.packId);
  if (target.kind === "seal") return sealPurchase();
  return { error: "invalid_target" };
};

export const parseDirectTargetQuery = (params: URLSearchParams): ResolvedDirectPurchase | { error: string } => {
  const kind = params.get("targetKind");
  if (!kind) return fragmentsPurchase(Number(params.get("fragments")));
  if (kind === "fragments") {
    const rawCents = params.get("usdCents");
    if (rawCents !== null) {
      const usdCents = Number(rawCents);
      if (!Number.isSafeInteger(usdCents) || usdCents % FRAGMENT_CENTS !== 0) return { error: "invalid_fragments" };
      return fragmentsPurchase(usdCents / FRAGMENT_CENTS);
    }
    return fragmentsPurchase(Number(params.get("fragments")));
  }
  if (kind === "pack") return packPurchase(params.get("packId"));
  if (kind === "seal") return sealPurchase();
  return { error: "invalid_target" };
};

export const targetOfRow = (row: {
  targetKind: DirectShopTargetKind;
  packId: string | null;
  cents?: number;
  fragments: number;
}): DirectShopTarget => {
  if (row.targetKind === "seal") return { kind: "seal" };
  if (row.targetKind === "pack" && isShopPackId(row.packId)) return { kind: "pack", packId: row.packId };
  return { kind: "fragments", usdCents: row.cents ?? row.fragments * FRAGMENT_CENTS };
};

export const isOnceOnlyDirectTarget = (targetKind: DirectShopTargetKind, packId: string | null): boolean =>
  targetKind === "seal" || (targetKind === "pack" && isShopPackId(packId) && isOnceOnlyShopPack(packId));

type DirectTargetConflict = "seal_already_held" | "pack_already_claimed";

export async function directTargetConflict(
  db: D1Database,
  input: {
    owner: string;
    game: NamedGame;
    targetKind: DirectShopTargetKind;
    packId: string | null;
    now: number;
    includeInFlight: boolean;
    excludeReceipt?: string | undefined;
    readEntitlements?: ReadShopEntitlements | undefined;
  },
): Promise<DirectTargetConflict | null> {
  if (!isOnceOnlyDirectTarget(input.targetKind, input.packId)) return null;
  const code: DirectTargetConflict = input.targetKind === "seal" ? "seal_already_held" : "pack_already_claimed";
  if (!input.readEntitlements) throw new Error("shop_entitlements_reader_required");

  const entitlements = await input.readEntitlements(input.owner, input.game);
  if (input.targetKind === "seal" && entitlements.sealHeld) return code;
  if (input.targetKind === "pack" && isShopPackId(input.packId) && entitlements.claimedPacks.has(input.packId)) {
    return code;
  }

  const fulfilled = await db
    .prepare(
      `SELECT 1 AS "hit" FROM "direct_shop_fulfillments"
       WHERE "owner" = ?1 AND "chain_id" = ?2 AND "game_id" = ?3 AND "target_kind" = ?4
       AND (("pack_id" IS NULL AND ?5 IS NULL) OR "pack_id" = ?5)
       AND "status" IN ('pending', 'delivered') AND (?6 IS NULL OR "receipt" <> ?6)
       LIMIT 1`,
    )
    .bind(
      input.owner,
      input.game.chainId,
      input.game.gameId,
      input.targetKind,
      input.packId,
      input.excludeReceipt ?? null,
    )
    .first<number>("hit");
  if (fulfilled) return code;

  if (!input.includeInFlight) return null;

  const [inFlightLords, inFlightExternal, inFlightStripe] = await Promise.all([
    db
      .prepare(
        `SELECT 1 AS "hit" FROM "fragment_quotes" q
         WHERE q."owner" = ?1 AND q."chain_id" = ?2 AND q."game_id" = ?3 AND q."target_kind" = ?4
         AND ((q."pack_id" IS NULL AND ?5 IS NULL) OR q."pack_id" = ?5)
         AND q."transaction_hash" IS NOT NULL AND q."refused" = 0
         AND NOT EXISTS (SELECT 1 FROM "store_receipts" r
           WHERE r."receipt" = 'lords:' || q."transaction_hash" AND r."outcome" NOT IN ('pack', 'seal'))
         LIMIT 1`,
      )
      .bind(input.owner, input.game.chainId, input.game.gameId, input.targetKind, input.packId)
      .first<number>("hit"),
    db
      .prepare(
        `SELECT 1 AS "hit" FROM "external_payment_quotes" q
         WHERE q."owner" = ?1 AND q."chain_id" = ?2 AND q."game_id" = ?3 AND q."target_kind" = ?4
         AND ((q."pack_id" IS NULL AND ?5 IS NULL) OR q."pack_id" = ?5)
         AND q."receipt" IS NOT NULL AND q."refused" = 0
         AND NOT EXISTS (SELECT 1 FROM "store_receipts" r
           WHERE r."receipt" = q."receipt" AND r."outcome" NOT IN ('pack', 'seal'))
         LIMIT 1`,
      )
      .bind(input.owner, input.game.chainId, input.game.gameId, input.targetKind, input.packId)
      .first<number>("hit"),
    db
      .prepare(
        `SELECT 1 AS "hit" FROM "stripe_payment_intents" s
         WHERE s."owner" = ?1 AND s."chain_id" = ?2 AND s."game_id" = ?3 AND s."target_kind" = ?4
         AND ((s."pack_id" IS NULL AND ?5 IS NULL) OR s."pack_id" = ?5)
         AND s."status" = 'succeeded'
         AND NOT EXISTS (SELECT 1 FROM "store_receipts" r
           WHERE r."receipt" = 'stripe:' || s."intent_id" AND r."outcome" NOT IN ('pack', 'seal'))
         LIMIT 1`,
      )
      .bind(input.owner, input.game.chainId, input.game.gameId, input.targetKind, input.packId)
      .first<number>("hit"),
  ]);

  return inFlightLords || inFlightExternal || inFlightStripe ? code : null;
}

interface DirectFulfillmentWorld {
  db: D1Database;
  creditPack?: ((credit: PackCredit) => Promise<Response>) | undefined;
  grantDirectSeal?: ((grant: DirectSealGrant) => Promise<Response>) | undefined;
}

export const queueDirectFulfillmentStatement = (
  db: D1Database,
  input: {
    receipt: string;
    owner: string;
    chainId: string;
    gameId: number;
    targetKind: "pack" | "seal";
    packId: string | null;
    now: number;
  },
) =>
  db
    .prepare(
      `INSERT INTO "direct_shop_fulfillments" ("receipt", "owner", "chain_id", "game_id", "target_kind", "pack_id", "created_at")
       SELECT ?1, ?2, ?3, ?4, ?5, ?6, ?7
       WHERE EXISTS (SELECT 1 FROM "store_receipts" WHERE "receipt" = ?1 AND "outcome" = ?5)
       ON CONFLICT ("receipt") DO NOTHING`,
    )
    .bind(input.receipt, input.owner, input.chainId, input.gameId, input.targetKind, input.packId, input.now);

const permanentPackRefusal = (
  errorCode: string | null,
): "unfulfilled_game_ended" | "unfulfilled_already_claimed" | null => {
  if (errorCode === "game_ended") return "unfulfilled_game_ended";
  if (errorCode === "pack_already_claimed") return "unfulfilled_already_claimed";
  return null;
};

const permanentSealRefusal = (
  errorCode: string | null,
): "unfulfilled_game_ended" | "unfulfilled_already_held" | null => {
  if (errorCode === "game_ended") return "unfulfilled_game_ended";
  if (errorCode === "seal_already_held") return "unfulfilled_already_held";
  return null;
};

export async function deliverDirectShopFulfillments(world: DirectFulfillmentWorld, only?: string) {
  const pending = await world.db
    .prepare(
      `SELECT "receipt", "owner", "chain_id" AS "chainId", "game_id" AS "gameId", "target_kind" AS "targetKind", "pack_id" AS "packId"
       FROM "direct_shop_fulfillments"
       WHERE "status" = 'pending' AND (?1 IS NULL OR "receipt" = ?1) ORDER BY "created_at"`,
    )
    .bind(only ?? null)
    .all<{
      receipt: string;
      owner: string;
      chainId: string;
      gameId: number;
      targetKind: "pack" | "seal";
      packId: string | null;
    }>();

  for (const item of pending.results) {
    if (item.targetKind === "pack") {
      if (!world.creditPack || !item.packId) continue;
      const sent = await world
        .creditPack({
          chainId: item.chainId,
          gameId: item.gameId,
          realmsId: item.owner,
          id: item.receipt,
          packId: item.packId,
        })
        .catch(() => null);
      if (sent?.ok) {
        await world.db
          .prepare(`UPDATE "direct_shop_fulfillments" SET "status" = 'delivered' WHERE "receipt" = ?`)
          .bind(item.receipt)
          .run();
      } else if (sent?.status === 409) {
        const outcome = permanentPackRefusal(await readRelayErrorCode(sent));
        if (outcome) {
          await world.db.batch([
            world.db
              .prepare(`UPDATE "direct_shop_fulfillments" SET "status" = 'refused' WHERE "receipt" = ?`)
              .bind(item.receipt),
            world.db
              .prepare(`UPDATE "store_receipts" SET "outcome" = ? WHERE "receipt" = ?`)
              .bind(outcome, item.receipt),
          ]);
        }
      }
      continue;
    }

    if (!world.grantDirectSeal) continue;
    const sent = await world
      .grantDirectSeal({
        chainId: item.chainId,
        gameId: item.gameId,
        realmsId: item.owner,
        id: item.receipt,
      })
      .catch(() => null);
    if (sent?.ok) {
      await world.db
        .prepare(`UPDATE "direct_shop_fulfillments" SET "status" = 'delivered' WHERE "receipt" = ?`)
        .bind(item.receipt)
        .run();
    } else if (sent?.status === 409) {
      const outcome = permanentSealRefusal(await readRelayErrorCode(sent));
      if (outcome) {
        await world.db.batch([
          world.db
            .prepare(`UPDATE "direct_shop_fulfillments" SET "status" = 'refused' WHERE "receipt" = ?`)
            .bind(item.receipt),
          world.db.prepare(`UPDATE "store_receipts" SET "outcome" = ? WHERE "receipt" = ?`).bind(outcome, item.receipt),
        ]);
      }
    }
  }
}
