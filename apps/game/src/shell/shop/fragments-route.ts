import { SHOP_PACK_IDS, type ShopPackId } from "@bibliothecadao/eternum/game-client";
import { safeNextPath } from "../return-path";

export type DirectPurchaseTarget = { readonly kind: "pack"; readonly packId: ShopPackId } | { readonly kind: "seal" };

export const FRAGMENTS_PATH = "/shop";

export const fragmentsHref = (
  game: { chainId: string; gameId: number },
  next: string,
  target?: DirectPurchaseTarget,
): string => {
  const params = new URLSearchParams({
    chain: game.chainId,
    game: String(game.gameId),
    next: safeNextPath(next),
  });
  if (target) {
    params.set("target", target.kind);
    if (target.kind === "pack") params.set("pack", target.packId);
  }
  return `${FRAGMENTS_PATH}?${params}`;
};

export const directTargetFromSearch = (search: string): DirectPurchaseTarget | null => {
  const params = new URLSearchParams(search);
  const kind = params.get("target");
  if (kind === "seal") return { kind: "seal" };
  if (kind === "pack") {
    const packId = params.get("pack");
    if (packId && (SHOP_PACK_IDS as readonly string[]).includes(packId)) {
      return { kind: "pack", packId: packId as ShopPackId };
    }
  }
  return null;
};
