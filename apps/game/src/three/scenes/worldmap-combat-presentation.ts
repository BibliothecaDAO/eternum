import { divideByPrecision, Position, type BattleEventSystemUpdate, type PlacedFighter } from "@bibliothecadao/eternum";
import { type HexPosition, type ID, type TroopType } from "@bibliothecadao/types";

import {
  type BattleSideCount,
  FALL_SHOWN_WITHIN_SECONDS,
  FightPlayer,
  fightOutcome,
  type Fighter,
} from "@/three/combat/fight-choreography";
import { blowOf, type Blow } from "@/three/combat/blow";
import { troopReach } from "@/three/combat/fighters";
import { TROOP_NUMBER_HEIGHT } from "@/three/constants/army-constants";
import type { FightLoss, TroopNumberPlace } from "@/three/managers/fx-manager";
import type { Aim } from "@/three/managers/path-renderer";
import type { ArmyData } from "@/three/types/common";
import { takeFightHold } from "@/three/combat/fight-hold";

import { type Vector3 } from "three";

import { getWorldPositionForHex } from "../utils";

type CombatArmy = Pick<ArmyData, "category" | "tier">;

type CombatPresentationArmies = {
  getArmy(entityId: ID): CombatArmy | undefined;
  combatFighter(entityId: ID, foe: Vector3, fallsInFight: boolean): Fighter | undefined;
};

export interface WorldmapCombatPresentationDeps {
  armyManager: CombatPresentationArmies;
  showBlow: (blow: Blow) => void;
  getArmyDisplayPosition: (entityId: ID) => HexPosition | undefined;
  getStructureHexPosition: (entityId: ID) => HexPosition | undefined;
  structureFighter?: (
    entityId: ID,
    foe: Vector3,
    fallsInFight: boolean,
    troops: TroopType | undefined,
  ) => Fighter | undefined;
  troopNumbers?: {
    placeOf(entityId: ID): TroopNumberPlace | undefined;
    fightTells(entityId: ID, loss: number, place: TroopNumberPlace): FightLoss;
  };
}

interface FightSide {
  id: ID;
  army: CombatArmy | undefined;
  position: Vector3;
  troops: TroopType | undefined;
  held: boolean;
  falls: boolean;
}

type Fighters = Record<"attacker" | "defender", Fighter>;
type Losses = Record<"attacker" | "defender", FightLoss | undefined>;

interface ShownFight {
  ownAttack: Aim | null;
}

interface AwaitedFight extends ShownFight {
  waitedSeconds: number;
  drawUncovered: () => Fighter | undefined;
  begin: (uncovered: Fighter | undefined) => void;
}

interface PlayingFight extends ShownFight {
  player: FightPlayer;
  end: () => void;
}

interface Defeat {
  show: () => void;
}

const UNCOVERED_DRAWN_WITHIN_SECONDS = 1;

const shownByAtLatest = (fell: Promise<void>): Promise<void> =>
  Promise.race([fell, new Promise<void>((shown) => setTimeout(shown, FALL_SHOWN_WITHIN_SECONDS * 1000))]);

export class WorldmapCombatPresentation {
  private readonly awaited = new Set<AwaitedFight>();
  private readonly fights = new Set<PlayingFight>();
  private readonly defeats = new Map<ID, Promise<void>>();

  constructor(private readonly deps: WorldmapCombatPresentationDeps) {}

  defeatOn(entityId: ID): Promise<void> {
    const fell = this.defeats.get(entityId);
    return fell ? shownByAtLatest(fell) : Promise.resolve();
  }

  ownAttacks(): Aim[] {
    return [...this.awaited, ...this.fights].flatMap(({ ownAttack }) => ownAttack ?? []);
  }

  replayIndexed({ battleData }: BattleEventSystemUpdate): void {
    const outcome = fightOutcome(battleData.attacker, battleData.defender, battleData.ambush);
    const attacker = this.sideOf(battleData.attackerId, outcome.attackerFalls, battleData.placed);
    const defender = this.sideOf(battleData.defenderId, outcome.defenderFalls, battleData.placed);
    if (!attacker || !defender) return;

    const defeats = [this.expectDefeat(attacker), this.expectDefeat(defender)] as const;
    const losses = {
      attacker: this.lossOf(attacker, battleData.attacker),
      defender: this.lossOf(defender, battleData.defender),
    };
    const ownAttack = this.deps.troopNumbers?.placeOf(attacker.id)?.mine
      ? { army: Number(attacker.id), from: attacker.position, to: defender.position, isStriking: false }
      : null;
    const begin = (fighters: Fighters) => this.play(fighters, outcome, defeats, losses, ownAttack);
    const drawnDefender = defender.held ? this.fighterOf(defender, attacker) : undefined;
    const drawnAttacker = attacker.held ? this.fighterOf(attacker, defender) : undefined;
    if (attacker.held && defender.held) {
      return begin({ attacker: drawnAttacker ?? standIn(attacker), defender: drawnDefender ?? standIn(defender) });
    }

    const [uncovered, foe] = attacker.held ? [defender, attacker] : [attacker, defender];
    this.awaited.add({
      ownAttack,
      waitedSeconds: 0,
      drawUncovered: () => this.fighterOf(uncovered, foe),
      begin: (drawn) =>
        begin({
          attacker: (attacker.held ? drawnAttacker : drawn) ?? standIn(attacker),
          defender: (defender.held ? drawnDefender : drawn) ?? standIn(defender),
        }),
    });
  }

  update(deltaSeconds: number): void {
    this.beginFightsWithTheUncovered(deltaSeconds);
    for (const fight of this.fights) {
      fight.player.update(deltaSeconds);
      if (fight.player.seconds < fight.player.plan.endsAt) continue;
      this.fights.delete(fight);
      fight.end();
    }
  }

  private beginFightsWithTheUncovered(deltaSeconds: number): void {
    for (const fight of this.awaited) {
      fight.waitedSeconds += deltaSeconds;
      const drawn = fight.drawUncovered();
      if (!drawn && fight.waitedSeconds < UNCOVERED_DRAWN_WITHIN_SECONDS) continue;
      this.awaited.delete(fight);
      fight.begin(drawn);
    }
  }

  private play(
    fighters: Fighters,
    outcome: ReturnType<typeof fightOutcome>,
    [attackerDefeat, defenderDefeat]: readonly [Defeat | undefined, Defeat | undefined],
    losses: Losses,
    ownAttack: Aim | null,
  ): void {
    const player = new FightPlayer(
      {
        attacker: tellingItsBlow(tellingItsFall(fighters.attacker, attackerDefeat), losses.defender),
        defender: tellingItsBlow(tellingItsFall(fighters.defender, defenderDefeat), losses.attacker),
      },
      outcome,
    );
    this.fights.add({
      ownAttack: ownAttack && { ...ownAttack, isStriking: true },
      player,
      end: () => {
        losses.attacker?.over();
        losses.defender?.over();
        attackerDefeat?.show();
        defenderDefeat?.show();
      },
    });
  }

  private lossOf({ id, position }: FightSide, { before, after }: BattleSideCount): FightLoss | undefined {
    const { troopNumbers } = this.deps;
    const overTheHex = { mine: false, at: position.clone().setY(position.y + TROOP_NUMBER_HEIGHT) };
    const told = troopNumbers?.fightTells(
      id,
      divideByPrecision(before) - divideByPrecision(after),
      troopNumbers.placeOf(id) ?? overTheHex,
    );
    return told && releasingFigures(told, takeFightHold(id));
  }

  private expectDefeat({ id, falls }: FightSide): Defeat | undefined {
    if (!falls) return undefined;
    let show = () => {};
    const shown = new Promise<void>((resolve) => (show = resolve));
    this.defeats.set(id, shown);
    void shown.then(() => {
      if (this.defeats.get(id) === shown) this.defeats.delete(id);
    });
    return { show: () => show() };
  }

  private sideOf(id: ID, falls: boolean, placed: PlacedFighter | undefined): FightSide | undefined {
    const army = this.deps.armyManager.getArmy(id);
    const heldAt = (army ? this.deps.getArmyDisplayPosition(id) : undefined) ?? this.deps.getStructureHexPosition(id);
    const named = placed?.entityId === id ? placed : undefined;
    const hex = heldAt ?? (named && hexOf(named));
    if (!hex) return undefined;
    return {
      id,
      army,
      position: getWorldPositionForHex(hex),
      troops: named?.troops,
      held: heldAt !== undefined,
      falls,
    };
  }

  private fighterOf(side: FightSide, foe: FightSide): Fighter | undefined {
    const drawn = this.drawnFighterOf(side, foe);
    if (drawn?.timing.reach !== "melee") return drawn;
    return {
      ...drawn,
      strikeLands: (strike) => this.deps.showBlow(blowOf(side.position, foe.position, strike)),
    };
  }

  private drawnFighterOf(side: FightSide, foe: FightSide): Fighter | undefined {
    const army = side.army ?? this.deps.armyManager.getArmy(side.id);
    if (!army) return this.deps.structureFighter?.(side.id, foe.position, side.falls, side.troops);
    const fighter = this.deps.armyManager.combatFighter(side.id, foe.position, side.falls);
    return fighter ?? (side.held ? standIn({ army }) : undefined);
  }
}

const releasingFigures = (told: FightLoss, release: () => void): FightLoss => ({
  blow: () => {
    told.blow();
    release();
  },
  over: () => {
    told.over();
    release();
  },
});

const hexOf = ({ coord }: PlacedFighter): HexPosition => {
  const { x, y } = Position.fromContract(coord).getNormalized();
  return { col: x, row: y };
};

const tellingItsFall = (fighter: Fighter, defeat: Defeat | undefined): Fighter =>
  defeat
    ? {
        ...fighter,
        fall: (rate) => {
          fighter.fall(rate);
          defeat.show();
        },
      }
    : fighter;

const tellingItsBlow = (fighter: Fighter, foeLoss: FightLoss | undefined): Fighter => ({
  ...fighter,
  strikeLands: (strike) => {
    fighter.strikeLands?.(strike);
    foeLoss?.blow();
  },
});

const standIn = ({ army }: Pick<FightSide, "army">): Fighter => ({
  timing: { reach: army ? troopReach(army.category) : "melee", strikes: [], hitSeconds: 0, fallLiesAt: 0 },
  strike: () => {},
  struck: () => {},
  flinch: () => {},
  fall: () => {},
});
