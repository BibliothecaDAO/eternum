import { catalogOrder } from "@bibliothecadao/types";

import { findOwnEntry } from "@/ui/features/frontier/board/standings";

import { type DirectoryGame, isAspectSeason, useDirectory, useLeaderboard } from "../herald";
import { useOrderIntent } from "../play/order-intent";
import { seasonPlayerHome } from "../season";
import { chooseSeason } from "../season-pick";

export const useSeasonStanding = (account: string, own: boolean, opened: DirectoryGame | null) => {
  const games = useDirectory().data?.games ?? [];
  const season = opened ?? chooseSeason(games, true);
  const aspectSeason = isAspectSeason(season);
  const board = useLeaderboard(season ?? null);
  const entries = board.data?.entries;
  const standing = entries && findOwnEntry(entries, account);
  const home = own && aspectSeason ? seasonPlayerHome(season) : null;
  const standingOrder = standing ? catalogOrder(standing.order) : (home?.order ?? null);
  const aspect = home?.aspect ?? standingOrder?.aspect ?? null;
  return { season, standing, order: standingOrder, aspect };
};

export type SeasonStanding = ReturnType<typeof useSeasonStanding>;

export const useOwnSeasonStanding = (account: string) => {
  const standing = useSeasonStanding(account, true, null);
  const { intent } = useOrderIntent();
  const chosenOrderId = intent.data?.order ?? null;
  const chosenOrder = chosenOrderId !== null ? catalogOrder(chosenOrderId) : null;
  const order = standing.order ?? chosenOrder;
  const aspect = standing.aspect ?? order?.aspect ?? null;
  return { ...standing, order, aspect };
};
