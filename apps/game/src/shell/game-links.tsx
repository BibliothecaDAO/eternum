import type { AspectId } from "@bibliothecadao/types";

import { buildEntryHref } from "@/play/navigation/play-route";

import type { DirectoryGame } from "./herald";

export const entryHref = (
  game: Pick<DirectoryGame, "chainId" | "game_id">,
  picked: AspectId | null = null,
  changesKept = false,
): string => buildEntryHref({ chainId: game.chainId, gameId: game.game_id }, picked, changesKept);
