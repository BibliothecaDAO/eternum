import { formatClockTime } from "@bibliothecadao/types";

import type { DirectoryGame } from "../herald";
import { ageOf, type AgeMode } from "../play/ages";
import { seasonTitle } from "../season";

export const ageOfGame = (game: DirectoryGame): AgeMode => (game.mode === "frontier" ? "frontier" : "blitz");

export const gameTitle = (game: DirectoryGame) =>
  game.mode === "frontier"
    ? seasonTitle(game)
    : `${ageOf(ageOfGame(game)).name} ${formatClockTime(game.clock.start_main_at)}`;
