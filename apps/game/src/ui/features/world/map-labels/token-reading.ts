import { formatExact, formatPercent, type AspectId } from "@bibliothecadao/types";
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

/**
 * What a token says: whose, what kind, how strong (tier and count, or undefended), an army's stamina. Never what a site
 * holds (the owner, 2026-10-20: "dont display the rift essence and the camp labor"): its opened plate tells it.
 */
export interface TokenReading {
  icon: IconMeaning;
  /**
   * The strongest tier and the whole count: an army's troops, a structure's guard; none for an undefended one. A beast's
   * guard has no tier to tell: its species (the disk's portrait, `beast` in words) stands for its strength.
   */
  strength: { tier: PlateTroops["tier"] | null; count: number } | null;
  /** A Frontier beast guarding the site, by its species' name. */
  beast: string | null;
  /** A structure with guard slots and none filled; a Frontier realm, with no guard to tell, is not undefended. */
  undefended: boolean;
  combat: CombatMarkLook | null;
  /** An army's stamina. */
  stamina: StaminaBar | null;
  /** To a watching viewer, its player's initial on the disk, in their seat's colour. */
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

/** A mark in words, for whoever reads the map without seeing it: its strength and stamina. */
export const tokenWords = (reading: TokenReading): string =>
  [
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
    reading.stamina !== null && `Stamina ${formatPercent(reading.stamina.current / reading.stamina.max)}`,
    reading.distance !== null && words.deep.fromGate(reading.distance),
  ]
    .filter(Boolean)
    .join(", ");
