import type { HeraldPlayerStructure } from "@bibliothecadao/eternum/game-sync";
import { devCosmeticsUnlocked, REALM_SKIN_FAMILIES } from "@bibliothecadao/eternum";
import { gameKey, getActiveGame } from "@/runtime/world/store";

import type { RealmSkinFacts } from "@/three/cosmetics/realm-skins";

import { type DirectoryGame, gameRefOf, useDirectory } from "../herald";
import { hasSeasonRealm, seasonRealm } from "../season-pick";
import { playedSeasonGame } from "../value/holdings-pill";

export interface CosmeticStanding {
  readonly facts: RealmSkinFacts;
  readonly rank: number | null;
  readonly game: DirectoryGame | null;
  readonly realm: HeraldPlayerStructure | null;
}

const cosmeticStandingOf = (game: DirectoryGame | undefined): CosmeticStanding => {
  const realm = game ? seasonRealm(game) : null;
  return {
    facts: {
      skins: game?.player_state?.skins ?? [],
      aspect: realm?.aspect ?? null,
      hasWonder: realm?.has_wonder ?? false,
      slots: game?.player_state?.equipped_skins,
      equipped: game?.player_state?.equipped_skins?.[0] ?? realm?.realm_skin ?? REALM_SKIN_FAMILIES.DEFAULT_REALM_SKIN,
      devUnlocked: devCosmeticsUnlocked(game),
    },
    rank: realm?.level ?? null,
    game: game ?? null,
    realm,
  };
};

export const useCosmeticStanding = (): CosmeticStanding | null => {
  const directory = useDirectory().data;
  if (directory === undefined) return null;
  const games = directory.games;
  const held = games.filter(hasSeasonRealm);
  const playable = games.filter((game) => game.realm_skin_enabled === true);
  const active = getActiveGame();
  const lastPlayed =
    active && playable.find((game) => game.mode === "frontier" && gameKey(gameRefOf(game)) === gameKey(active));
  return cosmeticStandingOf(
    lastPlayed ||
      playedSeasonGame(playable.filter(hasSeasonRealm)) ||
      playedSeasonGame(playable) ||
      playedSeasonGame(held) ||
      playedSeasonGame(games),
  );
};
