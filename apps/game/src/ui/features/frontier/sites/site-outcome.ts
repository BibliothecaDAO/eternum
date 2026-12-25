import type { SitePayoutSystemUpdate } from "@bibliothecadao/eternum";
import type { NativeFactStore } from "@bibliothecadao/eternum/game-client";
import type { ID } from "@bibliothecadao/types";

export type SiteClear = Pick<SitePayoutSystemUpdate, "siteId" | "kind" | "reward">;

export const isFirstWin = (
  store: NativeFactStore,
  gameId: number,
  { siteId, home }: { siteId: ID; home: ID },
): boolean =>
  ![...store.rows("ExpeditionSite")].some(
    ({ game_id, entity_id, clear }) =>
      game_id === gameId && entity_id !== BigInt(siteId) && clear !== null && clear.home_id === BigInt(home),
  );

const MIN_SPRITES = 6;
const MAX_SPRITES = 20;

/** How many icons fly home for a payout: six to twenty, growing with the amount's order of magnitude. */
export const payoutSprites = (amount: number): number =>
  Math.round(Math.min(MAX_SPRITES, Math.max(MIN_SPRITES, 4 * Math.log10(Math.max(1, amount)))));
