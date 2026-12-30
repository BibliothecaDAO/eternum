import { formatExact, formatPercent, sharedWords, type AspectId } from "@bibliothecadao/types";
import type { IconMeaning } from "@/ui/design-system/icon-meaning";
import type { StaminaBar } from "@/ui/design-system/kit/hud-elements";
import { words } from "@/ui/design-system/kit/words";
import { combatMarkOf, type CombatMarkLook } from "@/ui/features/frontier/sites/combat-mark";

import {
  attackOrder,
  plateTroopCategory,
  plateTroopMeaning,
  type MapPlate,
  type PlateTroops,
  type PlateWatched,
} from "@/three/map-plates/map-plate-model";

export interface TokenReading {
  icon: IconMeaning;
  strength: { tier: PlateTroops["tier"] | null; count: number } | null;
  beast: string | null;
  undefended: boolean;
  combat: CombatMarkLook | null;
  stamina: StaminaBar | null;
  mark: PlateWatched["mark"];
  crest: AspectId | null;
  distance: number | null;
}

export const tokenReading = (plate: MapPlate): TokenReading => {
  if (plate.kind === "army")
    return {
      icon: plateTroopMeaning(plate.troops),
      strength: { tier: plate.troops.tier, count: plate.troops.count },
      beast: null,
      undefended: false,
      combat: combatOfStack(plate.troops),
      stamina: plate.stamina ?? null,
      mark: plate.watched?.mark ?? null,
      crest: plate.crest ?? null,
      distance: null,
    };
  const guards = plate.guards ?? [];
  const firstMet = attackOrder(guards)[0];
  return {
    icon: plate.icon,
    strength:
      guards.length === 0
        ? null
        : {
            tier: guards.some((slot) => slot.beast || slot.tier === null)
              ? null
              : (guards.reduce<number>((top, slot) => Math.max(top, slot.tier ?? 1), 1) as PlateTroops["tier"]),
            count: guards.reduce((sum, slot) => sum + slot.count, 0),
          },
    beast: plate.beast ?? null,
    undefended: plate.guards !== null && guards.length === 0,
    combat: firstMet ? combatOfStack(firstMet) : null,
    stamina: null,
    mark: plate.watched?.mark ?? null,
    crest: plate.crest ?? null,
    distance: plate.distance ?? null,
  };
};

export const combatOfStack = (troops: PlateTroops): CombatMarkLook => combatMarkOf(plateTroopCategory(troops.type));

export const tokenWords = (plate: MapPlate, reading: TokenReading): string =>
  [
    plate.kind === "army" && plate.troops.tier === null && plate.owner,
    plate.kind === "army" &&
      plate.troops.tier === null &&
      sharedWords.frontierTroopNames[plateTroopCategory(plate.troops.type)].other,
    reading.combat?.label,
    reading.undefended
      ? words.undefended
      : reading.strength &&
        [
          reading.strength.tier === null ? reading.beast : `T${reading.strength.tier}`,
          formatExact(reading.strength.count),
        ]
          .filter(Boolean)
          .join(" "),
    reading.stamina !== null && words.staminaWithReading(formatPercent(reading.stamina.current / reading.stamina.max)),
    reading.distance !== null && words.deep.fromGate(reading.distance),
  ]
    .filter(Boolean)
    .join(", ");
