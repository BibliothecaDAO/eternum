import { sharedWords } from "@bibliothecadao/types";
import { buildEntryHref } from "@/play/navigation/play-route";

import type { DirectoryGame } from "./herald";

export const modeLabel = (game: Pick<DirectoryGame, "mode">): string => sharedWords.gameModeNames[game.mode];

export const entryHref = (game: Pick<DirectoryGame, "chainId" | "game_id">): string =>
  buildEntryHref({ chainId: game.chainId, gameId: game.game_id });
