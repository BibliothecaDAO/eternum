import type { GameRef } from "@bibliothecadao/eternum/shard";

import { resultsHref } from "@/shell/season-tab/results-link";
import { openXPost } from "@/utils/x-post";

export const shareResults = (game: GameRef, line: string): void => {
  const url = new URL(resultsHref(game), window.location.origin).href;
  if (!navigator.share) return openXPost(line, url);
  void navigator.share({ text: line, url }).catch((error: unknown) => {
    if ((error as { name?: string }).name !== "AbortError") openXPost(line, url);
  });
};
