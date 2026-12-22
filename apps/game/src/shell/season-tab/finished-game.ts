import type { GameRef } from "@bibliothecadao/eternum/shard";

import { useIdentitySession } from "@/hooks/context/identity-session";

import {
  type DirectoryGame,
  useDirectory,
  useOwnSeasonOne,
  useRealmsPlayer,
  useRecentResults,
  useSettledGames,
} from "../herald";
import { ARCHIVED_SEASONS } from "./archive/archive";
import { isSeasonOne } from "./archive/season-one";

export const useFinishedGame = (ref: GameRef | null): DirectoryGame | null | undefined => {
  const { status } = useIdentitySession();
  const { data: player, isError: playerUnknown } = useRealmsPlayer();
  const directory = useDirectory();
  const history = useRecentResults(50, player);
  const everyone = useRecentResults(50);
  const settled = useSettledGames();
  const seasonOne = useOwnSeasonOne();
  const matches = (game: DirectoryGame) => ref !== null && game.chainId === ref.chainId && game.game_id === ref.gameId;
  if (ref && isSeasonOne(ref)) return seasonOne;
  const ownOnTheWay =
    status === "loading" || (status === "signed-in" && player === null && !playerUnknown) || history.isPending;
  const listed = directory.data?.games.find(matches);
  if (!listed && ownOnTheWay) return undefined;
  const found =
    listed ??
    history.data?.games.find(matches) ??
    everyone.data?.games.find(matches) ??
    settled.data?.find(matches) ??
    ARCHIVED_SEASONS.find(matches);
  if (found) return found;
  return [directory, history, everyone, settled].some((list) => list.isPending) ? undefined : null;
};
