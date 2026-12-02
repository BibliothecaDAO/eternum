import { type BattleEventSystemUpdate } from "@bibliothecadao/eternum";
import { type HexPosition, type ID } from "@bibliothecadao/types";

import type { StrikeSends } from "@/three/characters/clip-troops/clip-troop-army-layer";
import type { CombatPresentationCoordinator } from "@/three/combat/combat-presentation-coordinator";
import type { ArmyData } from "@/three/types/common";

import { type Vector3 } from "three";

import { getWorldPositionForHex } from "../utils";

type CombatPresentationArmies = {
  getArmy(entityId: ID): Pick<ArmyData, "category" | "tier"> | undefined;
  playCombatClips(attackerId: ID, defenderId: ID, origin: Vector3, target: Vector3, sends?: StrikeSends): Promise<void>;
};

interface StructureFight {
  targetPosition: Readonly<Vector3>;
  defeated: boolean;
  struck: boolean;
  fallsAt?: Promise<void>;
  strikesBack?: boolean;
  onFall?: () => void;
}

interface Defeat {
  readonly blow: Promise<void>;
  readonly fall: Promise<void> | null;
}

export interface WorldmapCombatPresentationDeps {
  armyManager: CombatPresentationArmies;
  getCombatPresentation: () => CombatPresentationCoordinator | undefined;
  getArmyDisplayPosition: (entityId: ID) => HexPosition | undefined;
  getStructureHexPosition: (entityId: ID) => HexPosition | undefined;
  onStructureCombat?: (entityId: ID, options: StructureFight) => void;
}

const BLOW_LANDS_BY_MS = 3_000;

const landsByAtLatest = (blow: Promise<void>): Promise<void> =>
  Promise.race([blow, new Promise<void>((landed) => setTimeout(landed, BLOW_LANDS_BY_MS))]);

export class WorldmapCombatPresentation {
  private readonly defeats = new Map<ID, Defeat>();

  constructor(private readonly deps: WorldmapCombatPresentationDeps) {}

  defeatOn(defenderId: ID): Promise<void> {
    const defeat = this.defeats.get(defenderId);
    return defeat ? landsInTurn(defeat) : Promise.resolve();
  }

  replayIndexed(update: BattleEventSystemUpdate): void {
    const { attackerId, defenderId, attackerFell, attackerTookLosses, defenderFell } = update.battleData;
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
    const effects = this.deps.getCombatPresentation();
    const sends: StrikeSends | undefined =
      attacker && effects
        ? () =>
            new Promise<void>((landed) => {
              const replayed = effects.replayIndexed(
                { attackerId, defenderId, origin, target, tier: attacker.tier, troopType: attacker.category },
                landed,
              );
              if (!replayed) landed();
            })
        : undefined;
    const blow = this.deps.armyManager.playCombatClips(attackerId, defenderId, origin, target, sends);
    const fall = defenderStructureHex && defenderFell && attackerTookLosses ? fallOnceStruckBack() : null;
    this.keepDefeat(defenderId, { blow, fall: fall?.fell ?? null });
    if (attackerStructureHex) {
      this.deps.onStructureCombat?.(attackerId, { targetPosition: target, defeated: attackerFell, struck: false });
    }
    if (defenderStructureHex) {
      this.deps.onStructureCombat?.(defenderId, {
        targetPosition: origin,
        defeated: defenderFell,
        struck: true,
        fallsAt: blow,
        ...(fall && { strikesBack: true, onFall: fall.falls }),
      });
    }
  }

  private keepDefeat(defenderId: ID, defeat: Defeat): void {
    this.defeats.set(defenderId, defeat);
    void Promise.all([defeat.blow, defeat.fall]).then(() => {
      if (this.defeats.get(defenderId) === defeat) this.defeats.delete(defenderId);
    });
  }
}

const landsInTurn = async ({ blow, fall }: Defeat): Promise<void> => {
  await landsByAtLatest(blow);
  if (fall) await landsByAtLatest(fall);
};

const fallOnceStruckBack = (): { fell: Promise<void>; falls: () => void } => {
  let falls = () => {};
  const fell = new Promise<void>((fallen) => (falls = fallen));
  return { fell, falls };
};
