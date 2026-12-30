import { sharedWords } from "@bibliothecadao/types";
import { BOON_KINDS, type BoonKind } from "@bibliothecadao/eternum/game-client";

import { words } from "../../../game/src/ui/design-system/kit/words";

type Steps = Record<BoonKind, number>;

export const boonTable = (steps: Steps): string =>
  BOON_KINDS.map((kind) => {
    const { boon, bane } = sharedWords.boons[kind];
    const figure = words.dayBanner.boonFigures[kind];
    const [raised, lowered] = [`${figure} ${100 + steps[kind]}%`, `${figure} ${100 - steps[kind]}%`];
    const [good, bad] = kind === "Warrior" ? [lowered, raised] : [raised, lowered];
    return [kind, `${boon}: ${good}`, `${bane}: ${bad}`].join(" | ");
  }).join("\n");
