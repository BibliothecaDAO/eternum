import { type BattleEventSystemUpdate } from "@bibliothecadao/eternum";
import { TroopTier, TroopType } from "@bibliothecadao/types";
import { describe, expect, it, vi } from "vitest";

import type { StrikeLands } from "@/three/characters/clip-troops/clip-troop-army-layer";
import type { CombatPresentationCoordinator } from "@/three/combat/combat-presentation-coordinator";

import { getWorldPositionForHex } from "../utils";

import { WorldmapCombatPresentation, type WorldmapCombatPresentationDeps } from "./worldmap-combat-presentation";

const releasedAtOnce = (lands?: StrikeLands) => {
  lands?.();
  return Promise.resolve();
};

function createHarness(over: Partial<WorldmapCombatPresentationDeps> = {}) {
  const armyManager = {
    getArmy: vi.fn(() => ({ tier: TroopTier.T2, category: TroopType.Knight })),
    playCombatClips: vi.fn((...call: unknown[]) => releasedAtOnce(call[4] as StrikeLands | undefined)),
  } satisfies WorldmapCombatPresentationDeps["armyManager"];

  const combatPresentation = {
    replayIndexed: vi.fn(),
  } as unknown as CombatPresentationCoordinator;

  const deps: WorldmapCombatPresentationDeps = {
    armyManager,
    getCombatPresentation: () => combatPresentation,
    getArmyDisplayPosition: vi.fn((id: number) => ({ col: id, row: id })),
    getStructureHexPosition: vi.fn(() => undefined),
    ...over,
  };

  return { runtime: new WorldmapCombatPresentation(deps), deps, armyManager, combatPresentation };
}

const battle = (attackerId: number, defenderId: number, winnerId = defenderId, attackerTookLosses = false) =>
  ({
    battleData: {
      attackerId,
      defenderId,
      attackerFell: winnerId === defenderId,
      attackerTookLosses,
      defenderFell: winnerId === attackerId,
    },
  }) as unknown as BattleEventSystemUpdate;

describe("WorldmapCombatPresentation", () => {
  it("replays a confirmed battle in one coordinator call without animating actors", () => {
    const h = createHarness();

    h.runtime.replayIndexed(battle(1, 2));

    expect(h.combatPresentation.replayIndexed).toHaveBeenCalledTimes(1);
    expect(h.combatPresentation.replayIndexed).toHaveBeenCalledWith(
      expect.objectContaining({ tier: TroopTier.T2, troopType: TroopType.Knight }),
    );
  });

  it("has both armies play the fight facing each other with attacker origin and defender target", () => {
    const playCombatClips = vi.fn((...call: unknown[]) => releasedAtOnce(call[4] as StrikeLands | undefined));
    const armyManager = { getArmy: () => ({ tier: TroopTier.T1, category: TroopType.Knight }), playCombatClips };
    const h = createHarness({ armyManager });

    h.runtime.replayIndexed(battle(1, 2));

    expect(playCombatClips).toHaveBeenCalledTimes(1);
    const [attackerId, defenderId, origin, target] = playCombatClips.mock.calls[0];
    expect([attackerId, defenderId]).toEqual([1, 2]);
    expect(origin).toEqual(getWorldPositionForHex({ col: 1, row: 1 }));
    expect(target).toEqual(getWorldPositionForHex({ col: 2, row: 2 }));
  });

  it("skips replay when the attacker is unknown", () => {
    const h = createHarness();
    (h.armyManager.getArmy as ReturnType<typeof vi.fn>).mockReturnValue(undefined);

    h.runtime.replayIndexed(battle(1, 2));

    expect(h.combatPresentation.replayIndexed).not.toHaveBeenCalled();
  });

  it("skips replay when neither the defender army nor structure has a hex", () => {
    const h = createHarness({
      getArmyDisplayPosition: vi.fn((id: number) => (id === 1 ? { col: 1, row: 1 } : undefined)),
      getStructureHexPosition: vi.fn(() => undefined),
    });

    h.runtime.replayIndexed(battle(1, 2));

    expect(h.combatPresentation.replayIndexed).not.toHaveBeenCalled();
  });

  it("falls back to the defender structure hex when the defender is not an army and notifies structure combat", () => {
    const onStructureCombat = vi.fn();
    const h = createHarness({
      getArmyDisplayPosition: vi.fn((id: number) => (id === 1 ? { col: 1, row: 1 } : undefined)),
      getStructureHexPosition: vi.fn((id: number) => (id === 2 ? { col: 3, row: 4 } : undefined)),
      onStructureCombat,
    });

    h.runtime.replayIndexed(battle(1, 2, 2));

    expect(h.combatPresentation.replayIndexed).toHaveBeenCalledTimes(1);
    expect(onStructureCombat).toHaveBeenCalledWith(2, expect.objectContaining({ defeated: false, struck: true }));

    h.runtime.replayIndexed(battle(1, 2, 1));
    expect(onStructureCombat).toHaveBeenLastCalledWith(2, expect.objectContaining({ defeated: true }));
  });

  it("lands an archer's blow at its release and lets a defeated beast fall then, with no volley to wait for", async () => {
    let release = () => {};
    const released = new Promise<void>((loosed) => (release = loosed));
    const onStructureCombat = vi.fn();
    const archers = createHarness({
      armyManager: {
        getArmy: () => ({ tier: TroopTier.T1, category: TroopType.Archer }),
        playCombatClips: (...call: unknown[]) => released.then(() => (call[4] as StrikeLands)()),
      },
      getArmyDisplayPosition: vi.fn((id: number) => (id === 1 ? { col: 1, row: 1 } : undefined)),
      getStructureHexPosition: vi.fn((id: number) => (id === 2 ? { col: 3, row: 4 } : undefined)),
      onStructureCombat,
    });
    archers.runtime.replayIndexed(battle(1, 2, 1));
    const { fallsAt } = (onStructureCombat.mock.calls.at(-1) as unknown as [number, { fallsAt: Promise<void> }])[1];
    let fell = false;
    void fallsAt.then(() => (fell = true));
    await Promise.resolve();
    expect(fell).toBe(false);
    expect(archers.combatPresentation.replayIndexed).not.toHaveBeenCalled();
    release();
    await expect(fallsAt).resolves.toBeUndefined();
    expect(archers.combatPresentation.replayIndexed).toHaveBeenCalledTimes(1);
  });

  it("turns both a beast attacker and a defending army toward each other", () => {
    const onStructureCombat = vi.fn();
    const playCombatClips = vi.fn((...call: unknown[]) => releasedAtOnce(call[4] as StrikeLands | undefined));
    const armyManager = {
      getArmy: vi.fn((id: number) => (id === 1 ? { tier: TroopTier.T1, category: TroopType.Knight } : undefined)),
      playCombatClips,
    };
    const h = createHarness({
      armyManager,
      getArmyDisplayPosition: vi.fn((id: number) => (id === 1 ? { col: 1, row: 1 } : undefined)),
      getStructureHexPosition: vi.fn((id: number) => (id === 2 ? { col: 3, row: 4 } : undefined)),
      onStructureCombat,
    });

    h.runtime.replayIndexed(battle(2, 1, 2));

    const beastPos = getWorldPositionForHex({ col: 3, row: 4 });
    const armyPos = getWorldPositionForHex({ col: 1, row: 1 });
    expect(playCombatClips).toHaveBeenCalledWith(2, 1, beastPos, armyPos, undefined);
    expect(onStructureCombat).toHaveBeenCalledWith(2, { targetPosition: armyPos, defeated: false, struck: false });
    expect(h.combatPresentation.replayIndexed).not.toHaveBeenCalled();
  });

  it("tells when the blow lands on the defender it just fought, and at once for a defender no fight is playing on", async () => {
    let land = () => {};
    const blow = new Promise<void>((landed) => (land = landed));
    const h = createHarness();
    h.armyManager.playCombatClips.mockReturnValueOnce(blow);
    h.runtime.replayIndexed(battle(1, 2, 1));

    const order: string[] = [];
    const waited = h.runtime.defeatOn(2).then(() => order.push("defender 2"));
    await h.runtime.defeatOn(9).then(() => order.push("defender 9"));
    expect(order).toEqual(["defender 9"]);

    land();
    await waited;
    expect(order).toEqual(["defender 9", "defender 2"]);
  });

  it("has a beast that wounded the army strike back before it falls, and holds its defeat until it fell; one that did not falls at the blow", async () => {
    const beastFight = (attackerTookLosses: boolean) => {
      let land = () => {};
      const blow = new Promise<void>((landed) => (land = landed));
      const onStructureCombat = vi.fn();
      const h = createHarness({
        getArmyDisplayPosition: vi.fn((id: number) => (id === 1 ? { col: 1, row: 1 } : undefined)),
        getStructureHexPosition: vi.fn((id: number) => (id === 2 ? { col: 3, row: 4 } : undefined)),
        onStructureCombat,
      });
      h.armyManager.playCombatClips.mockReturnValueOnce(blow);
      h.runtime.replayIndexed(battle(1, 2, 1, attackerTookLosses));
      const fight = (onStructureCombat.mock.calls.at(-1) as unknown as [number, Record<string, unknown>])[1];
      const order: string[] = [];
      void h.runtime.defeatOn(2).then(() => order.push("defeat"));
      return { fight, order, land };
    };
    const settle = () => new Promise((settled) => setTimeout(settled, 0));

    const wounded = beastFight(true);
    expect(wounded.fight).toMatchObject({ defeated: true, struck: true, strikesBack: true });
    wounded.land();
    await settle();
    expect(wounded.order).toEqual([]);
    (wounded.fight.onFall as () => void)();
    await settle();
    expect(wounded.order).toEqual(["defeat"]);

    const unhurt = beastFight(false);
    expect(unhurt.fight).not.toHaveProperty("strikesBack");
    expect(unhurt.fight).not.toHaveProperty("onFall");
    unhurt.land();
    await settle();
    expect(unhurt.order).toEqual(["defeat"]);
  });

  it("lands a blow its clips never play, as when the map stops drawing mid-fight, within three seconds", async () => {
    vi.useFakeTimers();
    const h = createHarness();
    h.armyManager.playCombatClips.mockReturnValueOnce(new Promise<void>(() => {}));
    h.runtime.replayIndexed(battle(1, 2, 1));
    let landed = false;
    void h.runtime.defeatOn(2).then(() => (landed = true));
    await vi.advanceTimersByTimeAsync(2_900);
    expect(landed).toBe(false);
    await vi.advanceTimersByTimeAsync(100);
    expect(landed).toBe(true);
    vi.useRealTimers();
  });
});
