import { divideByPrecision, Position, type BattleEventSystemUpdate, type PlacedFighter } from "@bibliothecadao/eternum";
import { type HexPosition, type ID, type TroopType } from "@bibliothecadao/types";

import { type BattleSideCount, FightPlayer, fightOutcome, type Fighter } from "@/three/combat/fight-choreography";
import { blowOf, shotOf, stepToward, type Blow, type Shot } from "@/three/combat/blow";
import { troopReach } from "@/three/combat/fighters";
import { TROOP_NUMBER_HEIGHT } from "@/three/constants/army-constants";
import type { FightLoss, FoughtTroops, TroopNumberPlace } from "@/three/managers/fx-manager";
import type { Aim } from "@/three/managers/path-renderer";
import type { ArmyData } from "@/three/types/common";
import { type Attack, letGoOfAllFights, takeFightHold } from "@/three/combat/fight-hold";

import { type Vector3 } from "three";

import { getWorldPositionForHex } from "../utils";

type CombatArmy = Pick<ArmyData, "category" | "tier">;

type CombatPresentationArmies = {
  getArmy(entityId: ID): CombatArmy | undefined;
  combatFighter(entityId: ID, foe: Vector3, fallsInFight: boolean): Fighter | undefined;
  isOnItsWay(entityId: ID): boolean;
};

export interface WorldmapCombatPresentationDeps {
  armyManager: CombatPresentationArmies;
  showBlow: (blow: Blow) => void;
  showArrow: (shot: Shot) => void;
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
    fightTells(entityId: ID, troops: FoughtTroops, place: TroopNumberPlace): FightLoss;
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
interface SideLoss {
  blow(cameUp: number): void;
  over(): void;
}

type Losses = Record<"attacker" | "defender", SideLoss | undefined>;

interface ShownFight {
  sides: Readonly<Record<keyof Fighters, ID>>;
  ownAttack: Aim | null;
}

interface AwaitedFight extends ShownFight {
  waitedSeconds: number;
  drawn: Partial<Fighters>;
  drawMissing: () => void;
  begin: () => void;
}

interface PlayingFight extends ShownFight {
  player: FightPlayer;
}

interface Defeat {
  show: () => void;
}

const UNCOVERED_DRAWN_WITHIN_SECONDS = 1;
const COMES_TO_STAND_WITHIN_SECONDS = 2;

export class WorldmapCombatPresentation {
  private readonly awaited = new Set<AwaitedFight>();
  private readonly fights = new Set<PlayingFight>();
  private readonly defeats = new Map<ID, Promise<void>>();

  constructor(private readonly deps: WorldmapCombatPresentationDeps) {}

  defeatOn(entityId: ID): Promise<void> {
    return this.defeats.get(entityId) ?? Promise.resolve();
  }

  isInAFight(entityId: ID): boolean {
    const isWaiting = [...this.awaited].some(({ sides }) => [sides.attacker, sides.defender].includes(entityId));
    return isWaiting || this.idsHeldByFights().has(entityId);
  }

  ownAttacks(): Aim[] {
    const foeStillFights = [...this.fights].filter(({ player }) => player.holds("defender"));
    return [...this.awaited, ...foeStillFights].flatMap(({ ownAttack }) => ownAttack ?? []);
  }

  replayIndexed({ battleData }: BattleEventSystemUpdate): void {
    const outcome = fightOutcome(battleData.attacker, battleData.defender, battleData.ambush);
    const attacker = this.sideOf(battleData.attackerId, outcome.attackerFalls, battleData.placed);
    const defender = this.sideOf(battleData.defenderId, outcome.defenderFalls, battleData.placed);
    if (!attacker || !defender) return;

    const defeats = [this.expectDefeat(attacker), this.expectDefeat(defender)] as const;
    const attack: Attack = [attacker.id, defender.id];
    const [isAttackerOwn, isDefenderOwn] = attack.map((id) => Boolean(this.deps.troopNumbers?.placeOf(id)?.mine));
    const hold = (id: ID) => takeFightHold(id, attack, isAttackerOwn || isDefenderOwn);
    const losses = {
      attacker: this.lossOf(attacker, defender, battleData.attacker, hold),
      defender: this.lossOf(defender, attacker, battleData.defender, hold),
    };
    const ownAttack = isAttackerOwn
      ? { army: Number(attacker.id), from: attacker.position, to: defender.position, isStriking: false }
      : null;
    const drawn: Partial<Fighters> = {
      defender: defender.held ? (this.fighterOf(defender, attacker) ?? standIn(defender)) : undefined,
      attacker: attacker.held ? (this.fighterOf(attacker, defender) ?? standIn(attacker)) : undefined,
    };
    this.awaited.add({
      sides: { attacker: attacker.id, defender: defender.id },
      ownAttack,
      waitedSeconds: 0,
      drawn,
      drawMissing: () => {
        drawn.attacker ??= this.fighterOf(attacker, defender);
        drawn.defender ??= this.fighterOf(defender, attacker);
      },
      begin: () =>
        this.play(
          {
            attacker: drawn.attacker ?? standIn(attacker),
            defender: drawn.defender ?? standIn(defender),
          },
          { sides: { attacker: attacker.id, defender: defender.id }, ownAttack },
          outcome,
          defeats,
          losses,
        ),
    });
    this.beginAwaitedFights(0);
  }

  update(deltaSeconds: number): void {
    this.beginAwaitedFights(deltaSeconds);
    for (const fight of this.fights) {
      fight.player.update(deltaSeconds);
      if (fight.player.isOver) this.fights.delete(fight);
    }
  }

  breakOffFights(): void {
    for (const fight of this.awaited) fight.begin();
    this.awaited.clear();
    for (const { player } of this.fights) player.breakOff();
    this.fights.clear();
    letGoOfAllFights();
  }

  private beginAwaitedFights(deltaSeconds: number): void {
    const inEarlierFights = this.idsHeldByFights();
    for (const fight of this.awaited) {
      const ids = [fight.sides.attacker, fight.sides.defender];
      const isBusy = ids.some((id) => inEarlierFights.has(id));
      ids.forEach((id) => inEarlierFights.add(id));
      if (isBusy) continue;
      fight.waitedSeconds += deltaSeconds;
      if (!this.canBegin(fight, ids)) continue;
      this.awaited.delete(fight);
      fight.begin();
    }
  }

  private canBegin({ drawn, drawMissing, waitedSeconds }: AwaitedFight, ids: readonly ID[]): boolean {
    drawMissing();
    const areDrawn = (drawn.attacker && drawn.defender) || waitedSeconds >= UNCOVERED_DRAWN_WITHIN_SECONDS;
    const stand =
      waitedSeconds >= COMES_TO_STAND_WITHIN_SECONDS || !ids.some((id) => this.deps.armyManager.isOnItsWay(id));
    return Boolean(areDrawn) && stand;
  }

  private idsHeldByFights(): Set<ID> {
    return new Set(
      [...this.fights].flatMap(({ sides, player }) =>
        (["attacker", "defender"] as const).flatMap((side) => (player.holds(side) ? [sides[side]] : [])),
      ),
    );
  }

  private play(
    fighters: Fighters,
    { sides, ownAttack }: ShownFight,
    outcome: ReturnType<typeof fightOutcome>,
    [attackerDefeat, defenderDefeat]: readonly [Defeat | undefined, Defeat | undefined],
    losses: Losses,
  ): void {
    this.fights.add({
      sides,
      ownAttack: ownAttack && { ...ownAttack, isStriking: true },
      player: new FightPlayer(
        {
          attacker: toldOnTheMap(fighters.attacker, losses.attacker, losses.defender, attackerDefeat),
          defender: toldOnTheMap(fighters.defender, losses.defender, losses.attacker, defenderDefeat),
        },
        outcome,
      ),
    });
  }

  private lossOf(
    { id, position, falls }: FightSide,
    foe: FightSide,
    { before, after }: BattleSideCount,
    hold: (id: ID) => () => void,
  ): SideLoss | undefined {
    const { troopNumbers } = this.deps;
    const overTheHex = { mine: false, at: position.clone().setY(position.y + TROOP_NUMBER_HEIGHT) };
    const told = troopNumbers?.fightTells(
      id,
      { before: divideByPrecision(before), after: divideByPrecision(after) },
      troopNumbers.placeOf(id) ?? overTheHex,
    );
    if (!told) return undefined;
    const loss = releasingFigures(told, hold(id), falls);
    return { ...loss, blow: (cameUp) => loss.blow(stepToward(position, foe.position, cameUp)) };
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
    if (!drawn || drawn.timing().reach === "spell") return drawn;
    return {
      ...drawn,
      looses: (arrow) => this.deps.showArrow(shotOf(side.position, foe.position, arrow)),
      strikeLands: (strike) => {
        drawn.strikeLands?.(strike);
        this.deps.showBlow(blowOf(side.position, foe.position, strike));
      },
    };
  }

  private drawnFighterOf(side: FightSide, foe: FightSide): Fighter | undefined {
    const army = side.army ?? this.deps.armyManager.getArmy(side.id);
    if (!army) return this.deps.structureFighter?.(side.id, foe.position, side.falls, side.troops);
    const fighter = this.deps.armyManager.combatFighter(side.id, foe.position, side.falls);
    return fighter ?? (side.held ? standIn({ army }) : undefined);
  }
}

const releasingFigures = (told: FightLoss, release: () => void, falls: boolean): FightLoss => ({
  blow: (step) => {
    told.blow(step);
    if (!falls) release();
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

const toldOnTheMap = (
  fighter: Fighter,
  ownLoss: SideLoss | undefined,
  foeLoss: SideLoss | undefined,
  defeat: Defeat | undefined,
): Fighter => ({
  ...fighter,
  strikeLands: (strike) => {
    fighter.strikeLands?.(strike);
    foeLoss?.blow(strike.foeCameUp);
  },
  fightOver: () => {
    fighter.fightOver?.();
    ownLoss?.over();
    defeat?.show();
  },
});

const standIn = ({ army }: Pick<FightSide, "army">): Fighter => ({
  timing: () => ({
    reach: army ? troopReach(army.category) : "melee",
    walksUp: null,
    strikes: [],
    hitSeconds: 0,
    fallLiesAt: 0,
  }),
  faces: () => {},
  walkUp: () => {},
  walkHome: () => {},
  standAtHome: () => {},
  strike: () => {},
  struck: () => {},
  flinch: () => {},
  fall: () => {},
});
