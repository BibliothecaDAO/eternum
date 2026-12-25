import { areFightFiguresHeld, holdFightFigures, useFightHoldStore } from "@/three/combat/fight-hold";
import { configManager, type BattleEventSystemUpdate } from "@bibliothecadao/eternum";
import { RESOURCE_PRECISION, TroopTier, TroopType } from "@bibliothecadao/types";
import { PerspectiveCamera, Scene, Vector3 } from "three";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { blowCue } from "@/three/combat/blow";
import type { Fighter, FighterTiming } from "@/three/combat/fight-choreography";
import { TURN_SECONDS } from "@/three/combat/walk-up";
import { createWorldFxRuntime } from "@/three/fx/world-fx-runtime";

import { getWorldPositionForHex } from "../utils";

import { WorldmapCombatPresentation, type WorldmapCombatPresentationDeps } from "./worldmap-combat-presentation";

const KNIGHT_TIMING: FighterTiming = {
  reach: "melee",
  walksUp: null,
  strikes: [{ clip: "attack", blowAt: 0.3, seconds: 1 }],
  hitSeconds: 1,
  fallLiesAt: 1,
};

function recordingFighter(name: string, played: string[], timing = KNIGHT_TIMING): Fighter {
  return {
    timing: () => timing,
    faces: () => {},
    walkUp: () => played.push(`${name} walks up`),
    walkHome: () => played.push(`${name} walks home`),
    standAtHome: () => {},
    strike: (clip) => played.push(`${name} ${clip}`),
    struck: () => {},
    flinch: () => played.push(`${name} hit`),
    fall: () => played.push(`${name} death`),
  };
}

function createHarness(over: Partial<WorldmapCombatPresentationDeps> = {}) {
  const played: string[] = [];
  const armyManager = {
    getArmy: vi.fn((id: number): { tier: TroopTier; category: TroopType } | undefined => ({
      tier: TroopTier.T2,
      category: id === 2 ? TroopType.Archer : TroopType.Knight,
    })),
    combatFighter: vi.fn((id: number): Fighter | undefined => recordingFighter(`army ${id}`, played)),
    isOnItsWay: vi.fn((_id: number) => false),
  } satisfies WorldmapCombatPresentationDeps["armyManager"];
  const showBlow = vi.fn();
  const deps: WorldmapCombatPresentationDeps = {
    armyManager,
    showBlow,
    getArmyDisplayPosition: vi.fn((id: number) => ({ col: id, row: id })),
    getStructureHexPosition: vi.fn(() => undefined),
    ...over,
  };
  return { runtime: new WorldmapCombatPresentation(deps), deps, armyManager, showBlow, played };
}

const battle = (attackerId: number, defenderId: number, attackerAfter: number, defenderAfter: number) =>
  ({
    battleData: {
      attackerId,
      defenderId,
      attacker: { before: 100, after: attackerAfter },
      defender: { before: 100, after: defenderAfter },
    },
  }) as unknown as BattleEventSystemUpdate;

const DRAW = [60, 50] as const;
const DEFENDER_KILLED_UNANSWERED = [100, 0] as const;
const DEFENDER_KILLED_ANSWERED = [70, 0] as const;
const BEAST_POSITION = { col: 3, row: 4 };
const beastDefender = (over: Partial<WorldmapCombatPresentationDeps> = {}) => ({
  getArmyDisplayPosition: vi.fn((id: number) => (id === 1 ? { col: 1, row: 1 } : undefined)),
  getStructureHexPosition: vi.fn((id: number) => (id === 2 ? BEAST_POSITION : undefined)),
  ...over,
});

describe("WorldmapCombatPresentation", () => {
  it("has both armies of a draw strike each other, each fighter facing its foe and told it stands", () => {
    const h = createHarness();
    h.armyManager.getArmy.mockImplementation(() => ({ tier: TroopTier.T1, category: TroopType.Knight }));

    h.runtime.replayIndexed(battle(1, 2, ...DRAW));
    h.runtime.update(4);

    expect(h.armyManager.combatFighter.mock.calls).toEqual([
      [2, getWorldPositionForHex({ col: 1, row: 1 }), false],
      [1, getWorldPositionForHex({ col: 2, row: 2 }), false],
    ]);
    expect(h.played).toEqual(["army 1 attack", "army 2 hit", "army 2 attack", "army 1 hit"]);
  });

  it("tells the fighter of a defender the battle left with no troops that its fight fells it", () => {
    const h = createHarness();
    h.runtime.replayIndexed(battle(1, 2, ...DEFENDER_KILLED_UNANSWERED));
    h.runtime.update(4);
    expect(h.armyManager.combatFighter).toHaveBeenCalledWith(2, expect.anything(), true);
    expect(h.played).toEqual(["army 1 attack", "army 2 hit", "army 2 death"]);
  });

  it("shows an army's impact on its foe as its blow lands, from where the army stands", () => {
    const h = createHarness();
    h.armyManager.getArmy.mockImplementation(() => ({ tier: TroopTier.T2, category: TroopType.Knight }));
    h.runtime.replayIndexed(battle(1, 2, ...DEFENDER_KILLED_UNANSWERED));

    h.runtime.update(0.2);
    expect(h.showBlow).not.toHaveBeenCalled();
    h.runtime.update(0.3);
    expect(h.showBlow.mock.calls).toEqual([
      [
        {
          from: getWorldPositionForHex({ col: 1, row: 1 }),
          on: getWorldPositionForHex({ col: 2, row: 2 }),
          isGreat: true,
        },
      ],
    ]);
  });

  it("draws no projectile from an Archer: nothing until its shot is loosed, then its blow on the foe and the loss at once", () => {
    const told: string[] = [];
    const effects = createWorldFxRuntime({ camera: new PerspectiveCamera(), scene: new Scene() });
    const h = createHarness({
      showBlow: (blow) => {
        told.push("blow");
        effects.emit(blowCue(blow));
      },
      troopNumbers: {
        placeOf: () => undefined,
        fightTells: (id) => ({ blow: () => told.push(`loss of ${id}`), over: () => {} }),
      },
    });
    h.armyManager.combatFighter.mockImplementation(() =>
      recordingFighter("archer", h.played, { ...KNIGHT_TIMING, reach: "bow" }),
    );
    h.runtime.replayIndexed(battle(1, 2, ...DEFENDER_KILLED_UNANSWERED));
    const drawn = () => [h.played.length, told.length, effects.getStats().drawCalls];

    h.runtime.update(TURN_SECONDS);
    expect(drawn()).toEqual([1, 0, 0]);
    h.runtime.update(KNIGHT_TIMING.strikes[0].blowAt - 0.05);
    expect(drawn()).toEqual([1, 0, 0]);
    h.runtime.update(0.1);
    expect([told.toSorted(), h.played]).toEqual([
      ["blow", "loss of 2"],
      ["archer attack", "archer hit"],
    ]);
    expect(effects.getStats().drawCalls).toBeGreaterThan(0);
    effects.dispose();
  });

  it("holds the player's figures through a rival's fight on the same army, until the player's own blow", () => {
    const told: string[] = [];
    const h = createHarness({
      troopNumbers: {
        placeOf: () => undefined,
        fightTells: (id) => ({
          blow: () => told.push(`${id} hit, held: ${areFightFiguresHeld(1)}`),
          over: () => {},
        }),
      },
    });
    holdFightFigures([1, 2]);
    h.runtime.replayIndexed(battle(3, 1, ...DRAW));
    h.runtime.replayIndexed(battle(1, 2, ...DRAW));
    const heldWhile = (isTold: () => boolean) => {
      for (let step = 0; step < 200 && !isTold(); step += 1) h.runtime.update(0.05);
      return areFightFiguresHeld(1);
    };
    expect(heldWhile(() => told.length === 2)).toBe(true);
    expect(told.map((each) => each.split(" ")[0]).toSorted()).toEqual(["1", "3"]);
    expect(heldWhile(() => told.length === 4)).toBe(false);
  });

  it("holds both sides of a fight nobody pressed until its blows, a battle it cannot show holding nobody", () => {
    const h = createHarness({
      getArmyDisplayPosition: vi.fn((id: number) => (id < 9 ? { col: id, row: id } : undefined)),
      troopNumbers: {
        placeOf: (id) => ({ mine: id === 1, at: new Vector3() }),
        fightTells: () => ({ blow: () => {}, over: () => {} }),
      },
    });
    const ownFights = () => useFightHoldStore.getState().presses.filter(({ isOwn }) => isOwn).length;
    h.runtime.replayIndexed(battle(3, 9, ...DRAW));
    expect(areFightFiguresHeld(3)).toBe(false);
    h.runtime.replayIndexed(battle(3, 4, ...DRAW));
    expect([areFightFiguresHeld(3), areFightFiguresHeld(4), ownFights()]).toEqual([true, true, 0]);
    h.runtime.replayIndexed(battle(2, 1, ...DRAW));
    expect([areFightFiguresHeld(1), ownFights()]).toEqual([true, 2]);
    for (let step = 0; step < 200; step += 1) h.runtime.update(0.05);
    expect(useFightHoldStore.getState().presses).toEqual([]);
  });

  it("leaves a spell its own look: no blow", () => {
    const h = createHarness();
    h.armyManager.combatFighter.mockImplementation(() =>
      recordingFighter("caster", h.played, { ...KNIGHT_TIMING, reach: "spell" }),
    );
    h.runtime.replayIndexed(battle(1, 2, ...DEFENDER_KILLED_UNANSWERED));
    h.runtime.update(4);
    expect(h.played).toEqual(["caster attack", "caster hit", "caster death"]);
    expect(h.showBlow).not.toHaveBeenCalled();
  });

  it("raises an army's loss over where it has walked up to, not over the hex it left", () => {
    const steps = new Map<number, number>();
    const h = createHarness({
      troopNumbers: {
        placeOf: () => undefined,
        fightTells: (id) => ({ blow: (step) => steps.set(id, step.length()), over: () => {} }),
      },
    });
    const walksUp = { clip: "walk", rate: 1, way: 0.6, seconds: 0.8 };
    h.armyManager.combatFighter.mockImplementation((id) =>
      recordingFighter(`army ${id}`, [], id === 1 ? { ...KNIGHT_TIMING, walksUp } : KNIGHT_TIMING),
    );
    h.runtime.replayIndexed(battle(1, 2, ...DRAW));
    h.runtime.update(5);
    expect(steps.get(1)).toBeCloseTo(0.6);
    expect(steps.get(2)).toBe(0);
  });

  it("lets the foe's hex go as the foe has fallen, while the winner still walks home", () => {
    const h = createHarness({
      troopNumbers: {
        placeOf: (id) => ({ mine: id === 1, at: new Vector3() }),
        fightTells: () => ({ blow: () => {}, over: () => {} }),
      },
    });
    const walksUp = { clip: "walk", rate: 1, way: 0.6, seconds: 0.8 };
    h.armyManager.combatFighter.mockImplementation((id) => ({
      ...recordingFighter(`army ${id}`, h.played, id === 1 ? { ...KNIGHT_TIMING, walksUp } : KNIGHT_TIMING),
      fightOver: () => h.played.push(`army ${id} is free`),
    }));
    h.runtime.replayIndexed(battle(1, 2, ...DEFENDER_KILLED_UNANSWERED));
    const edgedUntilFree = new Map<string, number>();
    const winnerFightsUntil: string[] = [];
    expect(h.runtime.isInAFight(1)).toBe(true);
    for (let step = 0; step < 100; step++) {
      h.runtime.update(0.05);
      if (h.runtime.isInAFight(1)) winnerFightsUntil.push(h.played.at(-1)!);
      edgedUntilFree.set(h.played.at(-1)!, h.runtime.ownAttacks().length);
    }
    expect(h.played.slice(-2)).toEqual(["army 2 is free", "army 1 is free"]);
    expect(winnerFightsUntil.at(-1)).toBe("army 2 is free");
    expect(h.runtime.isInAFight(1)).toBe(false);
    expect([...edgedUntilFree].slice(-3)).toEqual([
      ["army 1 walks home", 1],
      ["army 2 is free", 0],
      ["army 1 is free", 0],
    ]);
  });

  it("names the player's own attack from its battle to the end of its fight, and nobody else's", () => {
    const h = createHarness({
      troopNumbers: {
        placeOf: (id) => ({ mine: id === 1, at: new Vector3() }),
        fightTells: () => ({ blow: () => {}, over: () => {} }),
      },
    });
    h.runtime.replayIndexed(battle(3, 4, ...DRAW));
    expect(h.runtime.ownAttacks()).toEqual([]);

    h.runtime.replayIndexed(battle(1, 2, ...DEFENDER_KILLED_UNANSWERED));
    const attack = {
      army: 1,
      from: getWorldPositionForHex({ col: 1, row: 1 }),
      to: getWorldPositionForHex({ col: 2, row: 2 }),
      isStriking: true,
    };
    expect(h.runtime.ownAttacks()).toEqual([attack]);
    h.runtime.update(0.2);
    expect(h.runtime.ownAttacks()).toEqual([attack]);
    h.runtime.update(20);
    expect(h.runtime.ownAttacks()).toEqual([]);
  });

  it("tells each side's loss as the blow on it lands, and lets both fighters go before it lets go of their counts", () => {
    const told: string[] = [];
    const placeOf = vi.fn((id: number) => (id === 1 ? { mine: true, at: new Vector3(1, 2, 3) } : undefined));
    const h = createHarness({
      troopNumbers: {
        placeOf,
        fightTells: (id, { before, after }, { mine }) => ({
          blow: () => told.push(`${mine ? "own" : "foe"} ${id} -${before - after}`),
          over: () => told.push(`${id} over`),
        }),
      },
    });
    h.armyManager.getArmy.mockImplementation(() => ({ tier: TroopTier.T1, category: TroopType.Knight }));
    h.armyManager.combatFighter.mockImplementation((id) => ({
      ...recordingFighter(`army ${id}`, []),
      fightOver: () => told.push(`${id} let go`),
    }));
    const { battleData } = battle(1, 2, 0, 0);
    const troops = (before: number, after: number) => ({
      before: before * RESOURCE_PRECISION,
      after: after * RESOURCE_PRECISION,
    });
    h.runtime.replayIndexed({
      battleData: { ...battleData, attacker: troops(1_704, 1_626), defender: troops(233, 0) },
    } as unknown as BattleEventSystemUpdate);
    placeOf.mockReturnValue(undefined);

    expect(told).toEqual([]);
    h.runtime.update(0.45);
    expect(told).toEqual(["own 1 -78"]);
    h.runtime.update(4);
    expect(told).toEqual(["own 1 -78", "foe 2 -233", "1 let go", "1 over", "2 let go", "2 over"]);
  });

  it("skips a battle whose attacker or defender stands nowhere on the map", () => {
    const unknownAttacker = createHarness({ getArmyDisplayPosition: vi.fn(() => undefined) });
    unknownAttacker.runtime.replayIndexed(battle(1, 2, ...DRAW));
    expect(unknownAttacker.armyManager.combatFighter).not.toHaveBeenCalled();

    const unknownDefender = createHarness({
      getArmyDisplayPosition: vi.fn((id: number) => (id === 1 ? { col: 1, row: 1 } : undefined)),
    });
    unknownDefender.armyManager.getArmy.mockImplementation((id: number) =>
      id === 1 ? { tier: TroopTier.T1, category: TroopType.Knight } : undefined,
    );
    unknownDefender.runtime.replayIndexed(battle(1, 2, ...DRAW));
    expect(unknownDefender.armyManager.combatFighter).not.toHaveBeenCalled();
  });

  it("fights a beast on its site through the structures' fighter, which strikes back and falls when the battle says so", () => {
    const played: string[] = [];
    const structureFighter = vi.fn(() => recordingFighter("beast", played));
    const h = createHarness(beastDefender({ structureFighter }));
    h.armyManager.getArmy.mockImplementation((id: number) =>
      id === 1 ? { tier: TroopTier.T1, category: TroopType.Knight } : undefined,
    );
    const walksUp = { clip: "walk", rate: 1, way: 0.85, seconds: 0.8 };
    h.armyManager.combatFighter.mockImplementation(() =>
      recordingFighter("army", played, { ...KNIGHT_TIMING, walksUp }),
    );

    h.runtime.replayIndexed(battle(1, 2, ...DEFENDER_KILLED_ANSWERED));
    h.runtime.update(4);

    expect(structureFighter).toHaveBeenCalledWith(2, getWorldPositionForHex({ col: 1, row: 1 }), true, undefined);
    expect(played).toEqual([
      "army walks up",
      "beast attack",
      "army hit",
      "army attack",
      "beast hit",
      "beast death",
      "army walks home",
    ]);
    const [army, beast] = [getWorldPositionForHex({ col: 1, row: 1 }), getWorldPositionForHex(BEAST_POSITION)];
    const besideTheBeast = army.clone().addScaledVector(beast.clone().sub(army).normalize(), 0.85);
    expect(h.showBlow.mock.calls).toEqual([
      [{ from: beast, on: besideTheBeast, isGreat: true }],
      [{ from: army, on: beast, isGreat: true }],
    ]);
  });

  it("tells when the defender it just fought lies on the ground, and at once for a defender no fight is playing on", async () => {
    const h = createHarness();
    h.runtime.replayIndexed(battle(1, 2, ...DEFENDER_KILLED_UNANSWERED));
    const order: string[] = [];
    const waited = h.runtime.defeatOn(2).then(() => order.push("defender 2"));
    await h.runtime.defeatOn(9).then(() => order.push("defender 9"));
    expect(order).toEqual(["defender 9"]);

    h.runtime.update(0.2);
    await Promise.resolve();
    expect(order).toEqual(["defender 9"]);
    h.runtime.update(0.3);
    await Promise.resolve();
    expect(h.played).toContain("army 2 hit");
    expect(order).toEqual(["defender 9"]);
    h.runtime.update(4);
    await waited;
    expect(order).toEqual(["defender 9", "defender 2"]);
  });

  it("plays a battle whose armies have no drawn troop to its end, and tells of the defeat when it is over", async () => {
    const h = createHarness();
    h.armyManager.combatFighter.mockReturnValue(undefined);
    h.runtime.replayIndexed(battle(1, 2, ...DEFENDER_KILLED_UNANSWERED));
    let told = false;
    void h.runtime.defeatOn(2).then(() => (told = true));
    h.runtime.update(4);
    await vi.waitFor(() => expect(told).toBe(true));
  });

  it("ends every fight and tells its defeat when the map is left, the ones still waiting their turn too", async () => {
    const h = createHarness();
    const told: string[] = [];
    h.armyManager.combatFighter.mockImplementation((id: number) => ({
      ...recordingFighter(`army ${id}`, h.played),
      fightOver: () => told.push(`army ${id} let go`),
    }));
    h.runtime.replayIndexed(battle(1, 2, ...DEFENDER_KILLED_UNANSWERED));
    h.runtime.replayIndexed(battle(1, 3, ...DEFENDER_KILLED_UNANSWERED));
    h.runtime.update(0.1);
    void h.runtime.defeatOn(2).then(() => told.push("2 lost"));
    void h.runtime.defeatOn(3).then(() => told.push("3 lost"));
    h.runtime.breakOffFights();
    await vi.waitFor(() => expect(told).toHaveLength(6));
    expect([...told].sort()).toEqual([
      "2 lost",
      "3 lost",
      "army 1 let go",
      "army 1 let go",
      "army 2 let go",
      "army 3 let go",
    ]);
    const playedByThen = [...h.played];
    h.runtime.update(8);
    expect(h.played).toEqual(playedByThen);
  });

  it("holds a defeat back until its own fight, third in a row at one camp, has struck the blow", async () => {
    const h = createHarness();
    for (const army of [1, 4]) h.runtime.replayIndexed(battle(army, 2, ...DRAW));
    h.runtime.replayIndexed(battle(5, 2, ...DEFENDER_KILLED_UNANSWERED));
    let told = false;
    void h.runtime.defeatOn(2).then(() => (told = true));
    let seconds = 0;
    while (!h.played.includes("army 2 death")) {
      await Promise.resolve();
      expect(told).toBe(false);
      h.runtime.update(0.1);
      seconds += 0.1;
      expect(seconds).toBeLessThan(20);
    }
    h.runtime.update(4);
    await vi.waitFor(() => expect(told).toBe(true));
  });

  it("begins a fight once its fighters are out of the one before it, and stand where they were going", () => {
    const h = createHarness();
    h.runtime.replayIndexed(battle(1, 2, ...DEFENDER_KILLED_UNANSWERED));
    h.runtime.replayIndexed(battle(1, 3, ...DEFENDER_KILLED_UNANSWERED));
    h.runtime.update(0.2);
    expect(h.played).toEqual(["army 1 attack"]);
    h.runtime.update(4);
    h.armyManager.isOnItsWay.mockReturnValue(true);
    h.runtime.update(0.1);
    expect(h.played).not.toContain("army 3 hit");
    h.armyManager.isOnItsWay.mockReturnValue(false);
    h.runtime.update(0);
    h.runtime.update(4);
    expect(h.played.slice(-2)).toEqual(["army 3 hit", "army 3 death"]);
  });

  describe("when the event comes before the rows that uncover its site", () => {
    const FOE = 710;
    beforeEach(() => void vi.spyOn(configManager, "getMapCenter").mockReturnValue(10));
    afterEach(() => vi.restoreAllMocks());
    const ARMY = 1;
    const ambush = (siteAfter: number, armyAfter: number) => {
      const { battleData } = battle(FOE, ARMY, siteAfter, armyAfter);
      const placed = { entityId: FOE, coord: { x: 12, y: 34 }, troops: TroopType.Knight };
      return { battleData: { ...battleData, ambush: true, placed } } as unknown as BattleEventSystemUpdate;
    };
    const archersAmbushed = () => {
      const played: string[] = [];
      const drawn = { foe: false };
      const structureFighter = vi.fn((..._: unknown[]) => (drawn.foe ? recordingFighter("foe", played) : undefined));
      const h = createHarness({
        getArmyDisplayPosition: vi.fn((id: number) => (id === ARMY ? { col: 1, row: 1 } : undefined)),
        structureFighter,
      });
      h.armyManager.getArmy.mockImplementation((id: number) =>
        id === ARMY ? { tier: TroopTier.T1, category: TroopType.Archer } : undefined,
      );
      h.armyManager.combatFighter.mockImplementation(() =>
        recordingFighter("army", played, { ...KNIGHT_TIMING, reach: "bow" }),
      );
      return { ...h, played, drawn, structureFighter };
    };

    it("holds the fight until the site is drawn, then has the foe strike first", () => {
      const h = archersAmbushed();
      h.runtime.replayIndexed(ambush(30, 90));
      h.runtime.update(0.5);
      expect(h.played).toEqual([]);

      h.drawn.foe = true;
      h.runtime.update(0);
      h.runtime.update(4);
      expect(h.played).toEqual(["foe attack", "army hit", "army attack", "foe hit"]);
      expect(h.structureFighter).toHaveBeenLastCalledWith(
        FOE,
        getWorldPositionForHex({ col: 1, row: 1 }),
        false,
        TroopType.Knight,
      );
    });

    it("claims the army as the event arrives, before the rows of the fight that fells it, and drops it after the blow", () => {
      const h = archersAmbushed();
      h.runtime.replayIndexed(ambush(30, 0));
      expect(h.armyManager.combatFighter.mock.calls).toEqual([
        [ARMY, getWorldPositionForHex({ col: 2, row: 24 }), true],
      ]);

      h.armyManager.getArmy.mockReturnValue(undefined);
      h.drawn.foe = true;
      h.runtime.update(0);
      h.runtime.update(4);
      expect(h.played).toEqual(["foe attack", "army hit", "army attack", "foe hit", "army death"]);
    });

    it("tells of a foe felled by the army it ambushed only once it has fallen", async () => {
      const h = archersAmbushed();
      h.runtime.replayIndexed(ambush(0, 90));
      let told = false;
      const defeat = h.runtime.defeatOn(FOE).then(() => (told = true));
      h.drawn.foe = true;
      h.runtime.update(0);
      await Promise.resolve();
      expect(told).toBe(false);
      h.runtime.update(4);
      await defeat;
      expect(h.played).toEqual(["foe attack", "army hit", "army attack", "foe hit", "foe death"]);
    });

    it("plays the army's side alone when the site is not drawn within a second", () => {
      const h = archersAmbushed();
      h.runtime.replayIndexed(ambush(30, 90));
      h.runtime.update(0.9);
      expect(h.played).toEqual([]);
      h.runtime.update(0.1);
      h.runtime.update(4);
      expect(h.played).toEqual(["army hit", "army attack"]);
    });
  });
});
