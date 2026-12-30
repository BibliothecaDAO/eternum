import {
  isShopPackId,
  needsBlitzSeason,
  shopOfferState,
  type PackClaim,
  type PackForSale,
} from "@bibliothecadao/eternum/game-client";
import { FRAGMENTS_A_DAY } from "@bibliothecadao/types";

import { fragmentsReservedOn } from "./fragment-payments";
import { json } from "./http";
import {
  seatRefusal,
  type NamedGame,
  type ReadShopEntitlements,
  type ReadShopStanding,
  type ShopAccess,
} from "./shop-game";
import { directTargetConflict, type AdmittedDirectPurchase, type AskedDirectPurchase } from "./shop-targets";

interface AdmissionWorld {
  db: D1Database;
  readEntitlements: ReadShopEntitlements;
  readStanding?: ReadShopStanding | undefined;
  now: () => number;
}

export async function admitSeatedPurchase(
  world: AdmissionWorld & { access: ShopAccess },
  owner: string,
  game: NamedGame,
  purchase: AskedDirectPurchase,
): Promise<AdmittedDirectPurchase | Response> {
  const [unseated, admitted] = await Promise.all([
    seatRefusal(world.access, owner, game),
    admitPurchase(world, owner, game, purchase),
  ]);
  return unseated ?? admitted;
}

export async function admitPurchase(
  world: AdmissionWorld,
  owner: string,
  game: NamedGame,
  purchase: AskedDirectPurchase,
): Promise<AdmittedDirectPurchase | Response> {
  if (purchase.targetKind === "fragments") {
    const remaining = FRAGMENTS_A_DAY - (await fragmentsReservedOn(world.db, owner, world.now()));
    return purchase.fragments > remaining
      ? json({ error: "daily_cap", remaining: Math.max(remaining, 0) }, 429)
      : { ...purchase, packId: null };
  }
  try {
    const packId =
      purchase.target.kind === "pack" ? await claimOfPack(world, owner, game, purchase.target.packId) : null;
    if (packId instanceof Response) return packId;
    const conflict = await directTargetConflict(world.db, {
      owner,
      game,
      targetKind: purchase.targetKind,
      packId,
      gift: purchase.gift,
      now: world.now(),
      includeInFlight: true,
      readEntitlements: world.readEntitlements,
    });
    return conflict ? json({ error: conflict }, 409) : { ...purchase, packId };
  } catch (error) {
    console.error("[shop] the purchase could not be checked", error);
    return json({ error: "shop_unavailable" }, 503);
  }
}

async function claimOfPack(
  world: AdmissionWorld,
  owner: string,
  game: NamedGame,
  packId: PackForSale,
): Promise<PackClaim | Response> {
  if (isShopPackId(packId) && !needsBlitzSeason(packId)) return packId;
  if (!world.readStanding) throw new Error("shop_standing_unread");
  const [standing, { claimedPacks }] = await Promise.all([
    world.readStanding(owner, game),
    world.readEntitlements(owner, game),
  ]);
  const offer = shopOfferState(packId, standing, claimedPacks);
  if (offer.state === "open") return offer.claim;
  return json({ error: offer.state === "taken" ? "pack_already_claimed" : "offer_not_open" }, 409);
}
