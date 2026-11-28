import { type BattleEventSystemUpdate } from "@bibliothecadao/eternum";
import { type HexPosition, type ID } from "@bibliothecadao/types";

import type { CombatPresentationCoordinator } from "@/three/combat/combat-presentation-coordinator";
import type { ArmyData } from "@/three/types/common";

import { type Vector3 } from "three";

import { getWorldPositionForHex } from "../utils";

type CombatPresentationArmies = {
  getArmy(entityId: ID): Pick<ArmyData, "category" | "tier"> | undefined;
  /** Left out by a stage whose armies are not rigged troops. */
  playCombatClips?(attackerId: ID, defenderId: ID, target: Vector3): void;
};

export interface WorldmapCombatPresentationDeps {
  armyManager: CombatPresentationArmies;
  getCombatPresentation: () => CombatPresentationCoordinator | undefined;
  getArmyDisplayPosition: (entityId: ID) => HexPosition | undefined;
  getStructureHexPosition: (entityId: ID) => HexPosition | undefined;
  onStructureCombat?: (entityId: ID, options: { targetPosition: Readonly<Vector3>; defeated: boolean }) => void;
}

export class WorldmapCombatPresentation {
  constructor(private readonly deps: WorldmapCombatPresentationDeps) {}

  replayIndexed(update: BattleEventSystemUpdate): void {
    const { attackerId, defenderId, winnerId } = update.battleData;
    const attacker = this.deps.armyManager.getArmy(attackerId);
    if (!attacker) return;
    const attackerHex = this.deps.getArmyDisplayPosition(attackerId);
    const defenderArmyHex = this.deps.getArmyDisplayPosition(defenderId);
    const defenderStructureHex = defenderArmyHex ? undefined : this.deps.getStructureHexPosition(defenderId);
    const defenderHex = defenderArmyHex ?? defenderStructureHex;
    if (!attackerHex || !defenderHex) return;
    const origin = getWorldPositionForHex(attackerHex);
    const target = getWorldPositionForHex(defenderHex);
    this.deps.armyManager.playCombatClips?.(attackerId, defenderId, target);
    const presentation = {
      attackerId,
      defenderId,
      origin,
      target,
      tier: attacker.tier,
      troopType: attacker.category,
    };
    this.deps.getCombatPresentation()?.replayIndexed(presentation);
    if (defenderStructureHex) {
      this.deps.onStructureCombat?.(defenderId, {
        targetPosition: origin,
        defeated: winnerId === attackerId,
      });
    }
  }
}
