import { type BattleEventSystemUpdate } from "@bibliothecadao/eternum";
import { type HexPosition, type ID } from "@bibliothecadao/types";

import type { CombatPresentationCoordinator } from "@/three/combat/combat-presentation-coordinator";
import { fightPlays } from "@/ui/features/frontier/sites/fight-playback";
import type { ArmyData } from "@/three/types/common";

import { type Vector3 } from "three";

import { getWorldPositionForHex } from "../utils";

type CombatPresentationArmies = {
  getArmy(entityId: ID): Pick<ArmyData, "category" | "tier"> | undefined;
  playCombatClips(attackerId: ID, defenderId: ID, origin: Vector3, target: Vector3): Promise<void>;
};

export interface WorldmapCombatPresentationDeps {
  armyManager: CombatPresentationArmies;
  getCombatPresentation: () => CombatPresentationCoordinator | undefined;
  getArmyDisplayPosition: (entityId: ID) => HexPosition | undefined;
  getStructureHexPosition: (entityId: ID) => HexPosition | undefined;
  onStructureCombat?: (
    entityId: ID,
    options: { targetPosition: Readonly<Vector3>; defeated: boolean },
  ) => Promise<void>;
}

export class WorldmapCombatPresentation {
  constructor(private readonly deps: WorldmapCombatPresentationDeps) {}

  replayIndexed(update: BattleEventSystemUpdate): void {
    const { attackerId, defenderId, winnerId } = update.battleData;
    const attacker = this.deps.armyManager.getArmy(attackerId);
    const attackerArmyHex = attacker ? this.deps.getArmyDisplayPosition(attackerId) : undefined;
    const attackerStructureHex = attackerArmyHex ? undefined : this.deps.getStructureHexPosition(attackerId);
    const attackerHex = attackerArmyHex ?? attackerStructureHex;
    const defenderArmyHex = this.deps.getArmyDisplayPosition(defenderId);
    const defenderStructureHex = defenderArmyHex ? undefined : this.deps.getStructureHexPosition(defenderId);
    const defenderHex = defenderArmyHex ?? defenderStructureHex;
    if (!attackerHex || !defenderHex) return;
    const origin = getWorldPositionForHex(attackerHex);
    const target = getWorldPositionForHex(defenderHex);
    const played = [this.deps.armyManager.playCombatClips(attackerId, defenderId, origin, target)];
    const effects = this.deps.getCombatPresentation();
    if (attacker && effects) {
      played.push(
        new Promise<void>((landed) => {
          const replayed = effects.replayIndexed(
            { attackerId, defenderId, origin, target, tier: attacker.tier, troopType: attacker.category },
            landed,
          );
          if (!replayed) landed();
        }),
      );
    }
    if (attackerStructureHex && this.deps.onStructureCombat) {
      played.push(
        this.deps.onStructureCombat(attackerId, { targetPosition: target, defeated: winnerId === defenderId }),
      );
    }
    if (defenderStructureHex && this.deps.onStructureCombat) {
      played.push(
        this.deps.onStructureCombat(defenderId, { targetPosition: origin, defeated: winnerId === attackerId }),
      );
    }
    fightPlays(
      Number(attackerId),
      Promise.all(played).then(() => undefined),
    );
  }
}
