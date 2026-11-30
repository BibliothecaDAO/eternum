import { FRAGMENTS_A_DAY } from "@bibliothecadao/types";
import { splitLordsPayment } from "@realms-world/chain";

import type { IdentityAuth } from "./auth";
import { json } from "./http";
import { quoteLords, type LordsQuoteReader } from "./lords-price";
import { fragmentsReservedOn, type LordsPayee } from "./fragment-payments";
import { authorizeShop, namedGame, type NamedGame, type ReadShopEntitlements, type ShopAccess } from "./shop-game";
import { QUOTE_SECONDS, reusableQuote } from "./shop-quote";
import { directTargetConflict, parseDirectTargetQuery, type ResolvedDirectPurchase } from "./shop-targets";

const WEI_PER_LORDS = 10n ** 18n;

interface LordsQuote {
  id: string;
  lordsWei: string;
  token: string;
  treasury: string;
  treasuryWei: string;
  veLords: string;
  veLordsWei: string;
  expiresAt: number;
}

export interface FragmentPriceWorld {
  db: D1Database;
  access: ShopAccess;
  readEntitlements?: ReadShopEntitlements | undefined;
  readLordsQuote: LordsQuoteReader;
  payee: LordsPayee;
  now: () => number;
}

export async function handleFragmentPrice(
  request: Request,
  auth: IdentityAuth,
  world: FragmentPriceWorld,
): Promise<Response> {
  if (request.method !== "GET") return json({ error: "method_not_allowed" }, 405);
  const url = new URL(request.url);
  const game = namedGame(url.searchParams.get("chain"), url.searchParams.get("game"));
  const seat = await authorizeShop(request, auth, world.access, game);
  if (seat instanceof Response) return seat;
  const parsed = parseDirectTargetQuery(url.searchParams);
  if ("error" in parsed) return json({ error: parsed.error }, 400);
  if (parsed.targetKind === "fragments") {
    const remaining = FRAGMENTS_A_DAY - (await fragmentsReservedOn(world.db, seat.owner, world.now()));
    if (parsed.fragments > remaining) return json({ error: "daily_cap", remaining: Math.max(remaining, 0) }, 429);
  } else {
    try {
      const conflict = await directTargetConflict(world.db, {
        owner: seat.owner,
        game: game!,
        targetKind: parsed.targetKind,
        packId: parsed.packId,
        now: world.now(),
        includeInFlight: true,
        readEntitlements: world.readEntitlements,
      });
      if (conflict) return json({ error: conflict }, 409);
    } catch (error) {
      console.error("[shop] entitlements check failed", error);
      return json({ error: "shop_unavailable" }, 503);
    }
  }
  const lords = await quoteLords(parsed.cents, world.readLordsQuote);
  const base = {
    fragments: parsed.responseFragments,
    cents: parsed.cents,
    ...(parsed.targetKind !== "fragments" ? { target: parsed.target } : {}),
  };
  if (lords === null) return json({ ...base, quote: null });
  const current = BigInt(lords) * WEI_PER_LORDS;
  const open = await openQuoteFor(world, seat.owner, game!, parsed);
  const reused = reusableQuote(open, (quote) => BigInt(quote.lordsWei), current, world.now());
  return json({ ...base, quote: reused ?? (await recordQuote(world, seat.owner, game!, parsed, current)) });
}

const openQuoteFor = (world: FragmentPriceWorld, owner: string, game: NamedGame, purchase: ResolvedDirectPurchase) =>
  world.db
    .prepare(
      `SELECT "id", "lords_wei" AS "lordsWei", "token", "treasury", "treasury_wei" AS "treasuryWei", "ve_lords" AS "veLords",
       "ve_lords_wei" AS "veLordsWei", "expires_at" AS "expiresAt" FROM "fragment_quotes"
       WHERE "owner" = ? AND "chain_id" = ? AND "game_id" = ? AND "fragments" = ? AND "target_kind" = ? AND "pack_id" IS ?
       AND "cents" = ? AND "token" = ? AND "treasury" = ? AND "ve_lords" = ?
       AND "transaction_hash" IS NULL AND "refused" = 0 AND "expires_at" >= ?
       ORDER BY "created_at" DESC LIMIT 1`,
    )
    .bind(
      owner,
      game.chainId,
      game.gameId,
      purchase.fragments,
      purchase.targetKind,
      purchase.packId,
      purchase.cents,
      world.payee.token,
      world.payee.treasury,
      world.payee.veLords,
      world.now(),
    )
    .first<LordsQuote>();

async function recordQuote(
  world: FragmentPriceWorld,
  owner: string,
  game: NamedGame,
  purchase: ResolvedDirectPurchase,
  totalWei: bigint,
): Promise<LordsQuote> {
  const now = world.now();
  const split = splitLordsPayment(totalWei);
  const quote = {
    id: crypto.randomUUID(),
    lordsWei: totalWei.toString(),
    token: world.payee.token,
    treasury: world.payee.treasury,
    treasuryWei: split.treasuryWei.toString(),
    veLords: world.payee.veLords,
    veLordsWei: split.veLordsWei.toString(),
    expiresAt: now + QUOTE_SECONDS,
  };
  await world.db
    .prepare(
      `INSERT INTO "fragment_quotes" ("id", "owner", "chain_id", "game_id", "fragments", "target_kind", "pack_id",
       "cents", "lords_wei", "token", "treasury", "treasury_wei", "ve_lords", "ve_lords_wei", "expires_at", "created_at")
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .bind(
      quote.id,
      owner,
      game.chainId,
      game.gameId,
      purchase.fragments,
      purchase.targetKind,
      purchase.packId,
      purchase.cents,
      quote.lordsWei,
      quote.token,
      quote.treasury,
      quote.treasuryWei,
      quote.veLords,
      quote.veLordsWei,
      quote.expiresAt,
      now,
    )
    .run();
  return quote;
}
