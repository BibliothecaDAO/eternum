import { FRAGMENTS_A_DAY } from "@bibliothecadao/types";
import { splitLordsPayment } from "@realms-world/chain";

import type { IdentityAuth } from "./auth";
import { json } from "./http";
import { quoteLordsWei, type LordsQuoteReader } from "./lords-price";
import { fragmentsReservedOn, type LordsPayee } from "./fragment-payments";
import { authorizeShop, namedGame, type NamedGame, type ReadShopEntitlements, type ShopAccess } from "./shop-game";
import { QUOTE_SECONDS } from "./shop-quote";
import { directTargetConflict, parseDirectTargetQuery, type ResolvedDirectPurchase } from "./shop-targets";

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
  readEntitlements: ReadShopEntitlements;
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
        gift: parsed.gift,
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
  const current = await quoteLordsWei(parsed.cents, world.readLordsQuote);
  const base = {
    fragments: parsed.responseFragments,
    cents: parsed.cents,
    ...(parsed.targetKind !== "fragments" ? { target: parsed.target } : {}),
  };
  if (current === null) return json({ ...base, quote: null });
  return json({ ...base, quote: await recordQuote(world, seat.owner, game!, parsed, current) });
}

const quoteSplitFor = (payee: LordsPayee, totalWei: bigint) =>
  BigInt(payee.veLords) === BigInt(payee.treasury)
    ? { treasuryWei: totalWei, veLordsWei: 0n }
    : splitLordsPayment(totalWei);

async function recordQuote(
  world: FragmentPriceWorld,
  owner: string,
  game: NamedGame,
  purchase: ResolvedDirectPurchase,
  totalWei: bigint,
): Promise<LordsQuote> {
  const now = world.now();
  const split = quoteSplitFor(world.payee, totalWei);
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
      `INSERT INTO "fragment_quotes" ("id", "owner", "chain_id", "game_id", "fragments", "target_kind", "pack_id", "gift",
       "cents", "lords_wei", "token", "treasury", "treasury_wei", "ve_lords", "ve_lords_wei", "expires_at", "created_at")
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .bind(
      quote.id,
      owner,
      game.chainId,
      game.gameId,
      purchase.fragments,
      purchase.targetKind,
      purchase.packId,
      purchase.gift ? 1 : 0,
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
