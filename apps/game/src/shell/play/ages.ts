import { sharedWords, type GameModeName } from "@bibliothecadao/types";
import type { Painting } from "@/three/constants/paintings";

/** The modes as the lore's four ages, each with the lore's painting and words, for the app's paintings and labels. */
export type AgeMode = GameModeName | "dominion";

type Age = {
  mode: AgeMode;
  numeral: string;
  name: string;
  /** The lore site's painting of the age (public/images/landscapes/SOURCE.md). */
  painting: Painting;
};

const AGES: readonly Age[] = [
  {
    mode: "blitz",
    numeral: "I",
    get name() {
      return sharedWords.gameModeNames.blitz;
    },
    painting: "blitz-spires",
  },
  {
    mode: "frontier",
    numeral: "II",
    get name() {
      return sharedWords.gameModeNames.frontier;
    },
    painting: "frontier-mist",
  },
  {
    mode: "eternum",
    numeral: "III",
    get name() {
      return sharedWords.gameModeNames.eternum;
    },
    painting: "eternum-restoration",
  },
  {
    mode: "dominion",
    numeral: "IV",
    // No game is created in Dominion yet, so the catalog of modes has no row for it.
    name: "Dominion",
    painting: "dominion-first-adventurer",
  },
];

export const ageOf = (mode: AgeMode): Age => AGES.find((age) => age.mode === mode)!;
