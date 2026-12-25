import type { NativeFactStore, SitePayoutSystemUpdate } from "@bibliothecadao/eternum";

export type SiteClear = Pick<SitePayoutSystemUpdate, "siteId" | "kind" | "reward">;

export const isFirstWin = (store: NativeFactStore, gameId: number, siteId: SiteClear["siteId"]): boolean => {
  const home = store.get("ExpeditionSite", { game_id: gameId, entity_id: BigInt(siteId) })?.clear?.home_id;
  return ![...store.rows("ExpeditionSite")].some(
    ({ game_id, entity_id, clear }) =>
      game_id === gameId && entity_id !== BigInt(siteId) && clear !== null && clear.home_id === home,
  );
};

const MIN_SPRITES = 6;
const MAX_SPRITES = 20;

/** How many icons fly home for a payout: six to twenty, growing with the amount's order of magnitude. */
export const payoutSprites = (amount: number): number =>
  Math.round(Math.min(MAX_SPRITES, Math.max(MIN_SPRITES, 4 * Math.log10(Math.max(1, amount)))));
