import { type BattleEventSystemUpdate } from "@bibliothecadao/eternum";
import { TroopTier, TroopType } from "@bibliothecadao/types";
import { describe, expect, it, vi } from "vitest";

import type { CombatPresentationCoordinator } from "@/three/combat/combat-presentation-coordinator";
import type { Fighter, FighterTiming } from "@/three/combat/fight-choreography";

import { getWorldPositionForHex } from "../utils";

import { WorldmapCombatPresentation, type WorldmapCombatPresentationDeps } from "./worldmap-combat-presentation";

const KNIGHT_TIMING: FighterTiming = {
  reach: "melee",
  strikes: [{ clip: "attack", blowAt: 0.3, seconds: 1 }],
  hitSeconds: 1,
  fallLiesAt: 1,
};

function recordingFighter(name: string, played: string[], timing = KNIGHT_TIMING): Fighter {
  return {
    timing,
    strike: (clip) => played.push(`${name} ${clip}`),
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
  } satisfies WorldmapCombatPresentationDeps["armyManager"];
  const combatPresentation = { replayIndexed: vi.fn() } as unknown as CombatPresentationCoordinator;
  const deps: WorldmapCombatPresentationDeps = {
    armyManager,
    getCombatPresentation: () => combatPresentation,
    getArmyDisplayPosition: vi.fn((id: number) => ({ col: id, row: id })),
    getStructureHexPosition: vi.fn(() => undefined),
    ...over,
  };
  return { runtime: new WorldmapCombatPresentation(deps), deps, armyManager, combatPresentation, played };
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
    h.runtime.update(2);

    expect(h.armyManager.combatFighter.mock.calls).toEqual([
      [2, getWorldPositionForHex({ col: 1, row: 1 }), false],
      [1, getWorldPositionForHex({ col: 2, row: 2 }), false],
    ]);
    expect(h.played).toEqual(["army 1 attack", "army 2 attack", "army 1 hit"]);
  });

  it("tells the fighter of a defender the battle left with no troops that its fight fells it", () => {
    const h = createHarness();
    h.runtime.replayIndexed(battle(1, 2, ...DEFENDER_KILLED_UNANSWERED));
    h.runtime.update(2);
    expect(h.armyManager.combatFighter).toHaveBeenCalledWith(2, expect.anything(), true);
    expect(h.played).toEqual(["army 1 attack", "army 2 death"]);
  });

  it("shows an army's impact on its foe as its blow lands, with the striking army's troop", () => {
    const h = createHarness();
    h.armyManager.getArmy.mockImplementation(() => ({ tier: TroopTier.T2, category: TroopType.Knight }));
    h.runtime.replayIndexed(battle(1, 2, ...DEFENDER_KILLED_UNANSWERED));

    h.runtime.update(0.2);
    expect(h.combatPresentation.replayIndexed).not.toHaveBeenCalled();
    h.runtime.update(0.2);
    expect(h.combatPresentation.replayIndexed).toHaveBeenCalledTimes(1);
    expect(h.combatPresentation.replayIndexed).toHaveBeenCalledWith({
      origin: getWorldPositionForHex({ col: 1, row: 1 }),
      target: getWorldPositionForHex({ col: 2, row: 2 }),
      tier: TroopTier.T2,
      troopType: TroopType.Knight,
    });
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
    h.armyManager.combatFighter.mockImplementation(() => recordingFighter("army", played));

    h.runtime.replayIndexed(battle(1, 2, ...DEFENDER_KILLED_ANSWERED));
    h.runtime.update(2);

    expect(structureFighter).toHaveBeenCalledWith(2, getWorldPositionForHex({ col: 1, row: 1 }), true);
    expect(played).toEqual(["army attack", "beast attack", "army hit", "beast death"]);
  });

  it("tells when the defender it just fought has fallen, and at once for a defender no fight is playing on", async () => {
    const h = createHarness();
    h.runtime.replayIndexed(battle(1, 2, ...DEFENDER_KILLED_UNANSWERED));
    const order: string[] = [];
    const waited = h.runtime.defeatOn(2).then(() => order.push("defender 2"));
    await h.runtime.defeatOn(9).then(() => order.push("defender 9"));
    expect(order).toEqual(["defender 9"]);

    h.runtime.update(0.2);
    await Promise.resolve();
    expect(order).toEqual(["defender 9"]);
    h.runtime.update(0.2);
    await waited;
    expect(order).toEqual(["defender 9", "defender 2"]);
  });

  it("plays a battle whose armies have no drawn troop to its end, and tells of the defeat when it is over", async () => {
    const h = createHarness();
    h.armyManager.combatFighter.mockReturnValue(undefined);
    h.runtime.replayIndexed(battle(1, 2, ...DEFENDER_KILLED_UNANSWERED));
    let told = false;
    void h.runtime.defeatOn(2).then(() => (told = true));
    h.runtime.update(0.01);
    await new Promise((settled) => setTimeout(settled, 0));
    expect(told).toBe(true);
  });

  it("tells of a defeat its fight never plays, as when the map stops drawing mid-fight, within three seconds", async () => {
    vi.useFakeTimers();
    const h = createHarness();
    h.runtime.replayIndexed(battle(1, 2, ...DEFENDER_KILLED_UNANSWERED));
    let told = false;
    void h.runtime.defeatOn(2).then(() => (told = true));
    await vi.advanceTimersByTimeAsync(2_900);
    expect(told).toBe(false);
    await vi.advanceTimersByTimeAsync(100);
    expect(told).toBe(true);
    vi.useRealTimers();
  });
});
