import type { TroopType } from "@bibliothecadao/types";
import { type CombatMark, troopMark } from "@bibliothecadao/eternum";
import type { IconMeaning } from "@/ui/design-system/icon-meaning";
import { words } from "@/ui/design-system/kit/words";

export interface CombatMarkLook {
  label: (typeof words.combatMark)[keyof typeof words.combatMark];
  icon: IconMeaning;
  tip?: string;
}

const MARK_LOOKS = {
  blade: {
    get label() {
      return words.combatMark.blade;
    },
    icon: "combat-blade",
  },
  bow: {
    get label() {
      return words.combatMark.bow;
    },
    icon: "combat-bow",
  },
} satisfies Record<CombatMark, CombatMarkLook>;

export const combatMarkOf = (category: TroopType): CombatMarkLook => MARK_LOOKS[troopMark(category)];

export const beastMarkOf = (category: TroopType): CombatMarkLook => ({
  ...combatMarkOf(category),
  tip: words.beastMarkTips[troopMark(category)],
});
