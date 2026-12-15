import { words } from "@/ui/design-system/kit/words";

import type { ThemedHeadline } from "./headline-types";

export const gameStartHeadline = (startAt: number): ThemedHeadline => ({
  id: `game-start:${startAt}`,
  type: "game-start",
  icon: "game-start",
  title: words.headline.gameBegun,
  description: [],
  timestamp: Date.now(),
});
