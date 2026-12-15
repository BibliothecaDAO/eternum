import { ResourcesIds, sharedWords, formatCharge } from "@bibliothecadao/types";
import { type IconMeaning, resourceMeaning } from "@/ui/design-system/icon-meaning";

import { words } from "./words";

/** What a price is paid in: a resource, LORDS, or stamina. */
export type PriceKind = "essence" | "labor" | "wheat" | "fish" | "troops" | "lords" | "stamina";

/** Each price's word and painting, the words any element showing a price reads. */
export const PRICE_FACES: Record<PriceKind, { word: string; icon?: IconMeaning }> = {
  essence: { word: words.essence, icon: "essence" },
  labor: { word: words.labor, icon: "labor" },
  wheat: { word: words.wheat, icon: "wheat" },
  fish: { word: words.fish, icon: resourceMeaning(ResourcesIds.Fish) },
  troops: { word: words.troops, icon: "troops" },
  lords: { word: sharedWords.lords, icon: "lords" },
  stamina: { word: words.stamina, icon: "stamina" },
};

/** What a verb pays: one of the game's stores and how much, unknown (a dash) until its facts arrive. */
export type Price = { of: PriceKind; amount: number | undefined };

export const costLine = (prices: readonly Price[]): string =>
  prices.length === 0
    ? words.free
    : prices.map(({ of, amount }) => `${formatCharge(amount)} ${PRICE_FACES[of].word}`).join(" · ");
