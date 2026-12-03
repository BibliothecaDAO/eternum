import { type BattleEventSystemUpdate } from "@bibliothecadao/eternum";
import { type HexPosition, type ID } from "@bibliothecadao/types";

import type { CombatPresentationCoordinator } from "@/three/combat/combat-presentation-coordinator";
import {
  FALL_SHOWN_WITHIN_SECONDS,
  FightPlayer,
  fightOutcome,
  type Fighter,
  type Reach,
} from "@/three/combat/fight-choreography";
import { troopReach } from "@/three/combat/fighters";
import type { ArmyData } from "@/three/types/common";

import { type Vector3 } from "three";

import { getWorldPositionForHex } from "../utils";

type CombatArmy = Pick<ArmyData, "category" | "tier">;

type CombatPresentationArmies = {
  getArmy(entityId: ID): CombatArmy | undefined;
  combatFighter(entityId: ID, foe: Vector3, fallsInFight: boolean): Fighter | undefined;
};

export interface WorldmapCombatPresentationDeps {
  armyManager: CombatPresentationArmies;
  getCombatPresentation: () => CombatPresentationCoordinator | undefined;
  getArmyDisplayPosition: (entityId: ID) => HexPosition | undefined;
  getStructureHexPosition: (entityId: ID) => HexPosition | undefined;
  structureFighter?: (entityId: ID, foe: Vector3, fallsInFight: boolean) => Fighter | undefined;
}

interface FightSide {
  id: ID;
  army: CombatArmy | undefined;
  position: Vector3;
}

interface PlayingFight {
  player: FightPlayer;
  defenderFell: () => void;
}

const shownByAtLatest = (fell: Promise<void>): Promise<void> =>
  Promise.race([fell, new Promise<void>((shown) => setTimeout(shown, FALL_SHOWN_WITHIN_SECONDS * 1000))]);

export class WorldmapCombatPresentation {
  private readonly fights = new Set<PlayingFight>();
  private readonly defeats = new Map<ID, Promise<void>>();

  constructor(private readonly deps: WorldmapCombatPresentationDeps) {}

  defeatOn(defenderId: ID): Promise<void> {
    const fell = this.defeats.get(defenderId);
    return fell ? shownByAtLatest(fell) : Promise.resolve();
  }

  replayIndexed(update: BattleEventSystemUpdate): void {
    const { attackerId, defenderId, attacker: attackerTroops, defender: defenderTroops } = update.battleData;
    const attacker = this.sideOf(attackerId);
    const defender = this.sideOf(defenderId);
    if (!attacker || !defender) return;
    const outcome = fightOutcome(attackerTroops, defenderTroops);
    let defenderFell = () => {};
    const fell = new Promise<void>((fallen) => (defenderFell = fallen));
    const defenderFighter = this.fighterOf(defender, attacker, outcome.defenderFalls);
    const fighters = {
      attacker: this.fighterOf(attacker, defender, outcome.attackerFalls),
      defender: {
        ...defenderFighter,
        fall: (rate: number) => {
          defenderFighter.fall(rate);
          defenderFell();
        },
      },
    };
    this.fights.add({ player: new FightPlayer(fighters, outcome), defenderFell });
    this.defeats.set(defenderId, fell);
    void fell.then(() => {
      if (this.defeats.get(defenderId) === fell) this.defeats.delete(defenderId);
    });
  }

  update(deltaSeconds: number): void {
    for (const fight of this.fights) {
      fight.player.update(deltaSeconds);
      if (fight.player.seconds < fight.player.plan.endsAt) continue;
      this.fights.delete(fight);
      fight.defenderFell();
    }
  }

  private sideOf(entityId: ID): FightSide | undefined {
    const army = this.deps.armyManager.getArmy(entityId);
    const hex =
      (army ? this.deps.getArmyDisplayPosition(entityId) : undefined) ?? this.deps.getStructureHexPosition(entityId);
    return hex ? { id: entityId, army, position: getWorldPositionForHex(hex) } : undefined;
  }

  private fighterOf(side: FightSide, foe: FightSide, fallsInFight: boolean): Fighter {
    const fighter = side.army
      ? this.deps.armyManager.combatFighter(side.id, foe.position, fallsInFight)
      : this.deps.structureFighter?.(side.id, foe.position, fallsInFight);
    const shown = fighter ?? standIn(side.army ? troopReach(side.army.category) : "melee");
    const { army } = side;
    if (!army) return shown;
    return {
      ...shown,
      strikeLands: () =>
        this.deps.getCombatPresentation()?.replayIndexed({
          origin: side.position,
          target: foe.position,
          tier: army.tier,
          troopType: army.category,
        }),
    };
  }
}

const standIn = (reach: Reach): Fighter => ({
  timing: { reach, strikes: [], hitSeconds: 0, fallLiesAt: 0 },
  strike: () => {},
  flinch: () => {},
  fall: () => {},
});
