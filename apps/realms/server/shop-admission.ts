import { FRAGMENTS_A_DAY } from "@bibliothecadao/types";

import { fragmentsReservedOn } from "./fragment-payments";
import { json } from "./http";
import { seatRefusal, type NamedGame, type ReadShopEntitlements, type ShopAccess } from "./shop-game";
import { directTargetConflict, type ResolvedDirectPurchase } from "./shop-targets";

interface AdmissionWorld {
  db: D1Database;
  readEntitlements: ReadShopEntitlements;
  now: () => number;
}

export async function admissionRefusal(
  world: AdmissionWorld & { access: ShopAccess },
  owner: string,
  game: NamedGame,
  purchase: ResolvedDirectPurchase,
): Promise<Response | null> {
  const [unseated, refused] = await Promise.all([
    seatRefusal(world.access, owner, game),
    purchaseRefusal(world, owner, game, purchase),
  ]);
  return unseated ?? refused;
}

export async function purchaseRefusal(
  world: AdmissionWorld,
  owner: string,
  game: NamedGame,
  purchase: ResolvedDirectPurchase,
): Promise<Response | null> {
  if (purchase.targetKind === "fragments") {
    const remaining = FRAGMENTS_A_DAY - (await fragmentsReservedOn(world.db, owner, world.now()));
    return purchase.fragments > remaining ? json({ error: "daily_cap", remaining: Math.max(remaining, 0) }, 429) : null;
  }
  try {
    const conflict = await directTargetConflict(world.db, {
      owner,
      game,
      targetKind: purchase.targetKind,
      packId: purchase.packId,
      gift: purchase.gift,
      now: world.now(),
      includeInFlight: true,
      readEntitlements: world.readEntitlements,
    });
    return conflict ? json({ error: conflict }, 409) : null;
  } catch (error) {
    console.error("[shop] entitlements check failed", error);
    return json({ error: "shop_unavailable" }, 503);
  }
}
