import { splitLordsPayment } from "@realms-world/chain";

import type { IdentityAuth } from "./auth";
import { json } from "./http";
import { signedInRealmsId } from "./session";
import { quoteLordsWei, type LordsQuoteReader } from "./lords-price";
import type { LordsPayee } from "./fragment-payments";
import {
  namedGame,
  type NamedGame,
  type ReadShopEntitlements,
  type ReadShopStanding,
  type ShopAccess,
} from "./shop-game";
import { QUOTE_SECONDS } from "./shop-quote";
import { admitSeatedPurchase } from "./shop-admission";
import { parseDirectTargetQuery, type AdmittedDirectPurchase } from "./shop-targets";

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
  readStanding?: ReadShopStanding | undefined;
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
  const owner = await signedInRealmsId(request, auth);
  if (typeof owner !== "string") return owner;
  if (!game) return json({ error: "invalid_game" }, 400);
  const parsed = parseDirectTargetQuery(url.searchParams);
  if ("error" in parsed) return json({ error: parsed.error }, 400);
  const [admitted, current] = await Promise.all([
    admitSeatedPurchase(world, owner, game, parsed),
    quoteLordsWei(parsed.cents, world.readLordsQuote),
  ]);
  if (admitted instanceof Response) return admitted;
  const base = {
    fragments: parsed.responseFragments,
    cents: parsed.cents,
    ...(parsed.targetKind !== "fragments" ? { target: parsed.target } : {}),
  };
  if (current === null) return json({ ...base, quote: null });
  return json({ ...base, quote: await recordQuote(world, owner, game, admitted, current) });
}

async function recordQuote(
  world: FragmentPriceWorld,
  owner: string,
  game: NamedGame,
  purchase: AdmittedDirectPurchase,
  totalWei: bigint,
): Promise<LordsQuote> {
  const now = world.now();
  const split = splitLordsPayment(world.payee, totalWei);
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
