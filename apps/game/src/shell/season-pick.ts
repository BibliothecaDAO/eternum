import { isRealmCategory } from "@bibliothecadao/eternum/expeditions";
import type { HeraldPlayerStructure } from "@bibliothecadao/eternum/game-sync";
import { type GloryTier, gloryTierOf, isSeasonGame } from "@bibliothecadao/types";

import { isGameOver } from "@/runtime/world/directory";

import type { DirectoryGame } from "./herald";

export const isRehearsal = (game: Pick<DirectoryGame, "name">): boolean => !isSeasonGame(game.name);

const isEnteredRealm = (structure: HeraldPlayerStructure): boolean =>
  isRealmCategory(structure.category) && structure.realm_id !== 0;

export const seasonRealm = (season: Pick<DirectoryGame, "player_state">): HeraldPlayerStructure | null =>
  season.player_state?.structures.find(isEnteredRealm) ?? null;

export const hasSeasonRealm = (season: Pick<DirectoryGame, "player_state">): boolean => seasonRealm(season) !== null;

export const isOpenFrontier = (game: DirectoryGame) => game.mode === "frontier" && !isGameOver(game);

export const isOpenSeason = (game: DirectoryGame): boolean => isOpenFrontier(game) && !isRehearsal(game);

const chooseFrontier =
  (kept: (game: DirectoryGame) => boolean) =>
  (games: readonly DirectoryGame[], signedIn: boolean): DirectoryGame | undefined => {
    const open = games
      .filter((game) => isOpenFrontier(game) && kept(game))
      .toSorted((a, b) => b.clock.start_main_at - a.clock.start_main_at || a.game_id - b.game_id);
    const live = open.filter((game) => game.status === "Live");
    const available = live.length > 0 ? live : open;
    return (signedIn ? available.find(hasSeasonRealm) : undefined) ?? available[0];
  };

export const chooseSeason = chooseFrontier((game) => !isRehearsal(game));

export const ownEternalGlory = (games: readonly DirectoryGame[]): string | undefined => {
  const seasonsFirst = [chooseSeason(games, true), ...games.filter((game) => !isRehearsal(game)), ...games];
  const eternal = seasonsFirst.map((game) => game?.player_state?.eternal_glory);
  return eternal.find((glory) => glory !== undefined);
};

export const ownGloryTier = (games: readonly DirectoryGame[]): GloryTier | undefined =>
  gloryTierOf(ownEternalGlory(games));

export const chooseRehearsal = chooseFrontier(isRehearsal);
