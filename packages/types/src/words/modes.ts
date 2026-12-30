import { sharedWords } from "./table";

export const ageLine = (game: keyof typeof sharedWords.ages): string =>
  sharedWords.ageLine(sharedWords.ages[game].game, sharedWords.ages[game].age);

export type GameModeName = keyof typeof sharedWords.gameModeNames;
export const GAME_MODES = Object.keys(sharedWords.gameModeNames) as readonly GameModeName[];
