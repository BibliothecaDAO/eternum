import { sharedWords } from "./table";

const AGES = sharedWords.ages;
export const ageLine = (game: keyof typeof AGES): string => sharedWords.ageLine(AGES[game].game, AGES[game].age);

export type GameModeName = keyof typeof sharedWords.gameModeNames;
export const GAME_MODES = Object.keys(sharedWords.gameModeNames) as readonly GameModeName[];
