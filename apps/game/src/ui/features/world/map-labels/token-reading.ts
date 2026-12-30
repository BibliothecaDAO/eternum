import { aspectName, formatExact, formatPercent, sharedWords, type AspectId } from "@bibliothecadao/types";
import type { IconMeaning } from "@/ui/design-system/icon-meaning";
import type { StaminaBar } from "@/ui/design-system/kit/hud-elements";
import { words } from "@/ui/design-system/kit/words";
import { combatMarkOf, type CombatMarkLook } from "@/ui/features/frontier/sites/combat-mark";

import {
  attackOrder,
  standsAtFeet,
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
  const stack = plate.kind === "army" ? plate.troops : attackOrder(plate.guards ?? [])[0];
  const combat = stack ? combatOfStack(plate, stack) : null;
  const crest = stack?.tier === null && !plate.watched && plate.relation !== "enemy" ? null : (plate.crest ?? null);
  if (plate.kind === "army")
    return {
      icon: plateTroopMeaning(plate.troops),
      strength: { tier: plate.troops.tier, count: plate.troops.count },
      beast: null,
      undefended: false,
      combat,
      stamina: plate.stamina ?? null,
      mark: plate.watched?.mark ?? null,
      crest,
      distance: null,
    };
  const guards = plate.guards ?? [];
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
    combat,
    stamina: null,
    mark: plate.watched?.mark ?? null,
    crest,
    distance: plate.distance ?? null,
  };
};

export const combatOfStack = (plate: MapPlate, troops: PlateTroops): CombatMarkLook | null =>
  troops.tier === null && !plate.watched && !standsAtFeet(plate) ? null : combatMarkOf(plateTroopCategory(troops.type));

export const tokenWords = (plate: MapPlate, reading: TokenReading): string =>
  [
    plate.kind === "army" && plate.troops.tier === null && plate.owner,
    plate.kind === "army" &&
      plate.troops.tier === null &&
      sharedWords.frontierTroopNames[plateTroopCategory(plate.troops.type)].other,
    reading.strength?.tier === null && reading.crest !== null && aspectName(reading.crest),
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
