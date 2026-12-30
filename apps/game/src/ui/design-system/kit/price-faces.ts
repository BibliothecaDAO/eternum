import { ResourcesIds, sharedWords, formatCharge } from "@bibliothecadao/types";
import { type IconMeaning, resourceMeaning } from "@/ui/design-system/icon-meaning";
import { FRONTIER_STORES } from "@/ui/features/frontier/stores";

import { words } from "./words";

/** What a price is paid in: a resource, LORDS, or stamina. */
export type PriceKind = "essence" | "labor" | "wheat" | "fish" | "wood" | "troops" | "lords" | "stamina";

/** Each price's word and painting, the words any element showing a price reads. */
export const PRICE_FACES: Record<PriceKind, { word: string; icon?: IconMeaning; resource?: ResourcesIds }> = {
  essence: {
    get word() {
      return words.essence;
    },
    icon: "essence",
    resource: FRONTIER_STORES.essence.resource,
  },
  labor: {
    get word() {
      return words.labor;
    },
    icon: "labor",
    resource: FRONTIER_STORES.labor.resource,
  },
  wheat: {
    get word() {
      return words.wheat;
    },
    icon: "wheat",
    resource: FRONTIER_STORES.wheat.resource,
  },
  fish: {
    get word() {
      return words.fish;
    },
    icon: resourceMeaning(ResourcesIds.Fish),
    resource: ResourcesIds.Fish,
  },
  wood: {
    get word() {
      return words.wood;
    },
    icon: resourceMeaning(ResourcesIds.Wood),
    resource: ResourcesIds.Wood,
  },
  troops: {
    get word() {
      return words.troops;
    },
    icon: "troops",
    resource: FRONTIER_STORES.troops.resource,
  },
  lords: {
    get word() {
      return sharedWords.lords;
    },
    icon: "lords",
  },
  stamina: {
    get word() {
      return words.stamina;
    },
    icon: "stamina",
  },
};

const PRICE_KINDS = Object.keys(PRICE_FACES) as PriceKind[];

export const resourcePriceKind = (resource: number): PriceKind => {
  const kind = PRICE_KINDS.find((each) => PRICE_FACES[each].resource === resource);
  if (!kind) throw new Error(`A price in resource ${resource} has no face`);
  return kind;
};

/** What a verb pays: one of the game's stores and how much, unknown (a dash) until its facts arrive. */
export type Price = { of: PriceKind; amount: number | undefined };

export const costLine = (prices: readonly Price[]): string =>
  prices.length === 0
    ? words.free
    : prices.map(({ of, amount }) => `${formatCharge(amount)} ${PRICE_FACES[of].word}`).join(" · ");
