import { type BattleEventSystemUpdate } from "@bibliothecadao/eternum";
import { TroopTier, TroopType } from "@bibliothecadao/types";
import { describe, expect, it, vi } from "vitest";

import type { CombatPresentationCoordinator } from "@/three/combat/combat-presentation-coordinator";

import { getWorldPositionForHex } from "../utils";
import { WorldmapCombatPresentation, type WorldmapCombatPresentationDeps } from "./worldmap-combat-presentation";

const clips = (blow: Promise<void> = Promise.resolve()) => ({ blow, played: Promise.resolve() });

function createHarness(over: Partial<WorldmapCombatPresentationDeps> = {}) {
  const armyManager = {
    getArmy: vi.fn(() => ({ tier: TroopTier.T2, category: TroopType.Knight })),
    playCombatClips: vi.fn((..._call: unknown[]) => clips()),
  } satisfies WorldmapCombatPresentationDeps["armyManager"];

  const combatPresentation = {
    replayIndexed: vi.fn(() => true),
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

const battle = (attackerId: number, defenderId: number, winnerId = defenderId) =>
  ({
    battleData: {
      attackerId,
      defenderId,
      attackerFell: winnerId === defenderId,
      defenderFell: winnerId === attackerId,
    },
  }) as unknown as BattleEventSystemUpdate;

describe("WorldmapCombatPresentation", () => {
  it("replays a confirmed battle in one coordinator call without animating actors", () => {
    const h = createHarness();

    h.runtime.replayIndexed(battle(1, 2));

    expect(h.combatPresentation.replayIndexed).toHaveBeenCalledTimes(1);
    expect(h.combatPresentation.replayIndexed).toHaveBeenCalledWith(
      expect.objectContaining({ attackerId: 1, defenderId: 2, tier: TroopTier.T2, troopType: TroopType.Knight }),
      expect.any(Function),
    );
  });

  it("has both armies play the fight facing each other with attacker origin and defender target", () => {
    const playCombatClips = vi.fn((..._call: unknown[]) => clips());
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

  it("lets a defeated site's beast fall at the attacker's hit, and at an archer's arrows landing", () => {
    let landHit = () => {};
    const hit = new Promise<void>((landed) => (landHit = landed));
    const onStructureCombat = vi.fn(() => Promise.resolve());
    const knights = createHarness({
      armyManager: {
        getArmy: () => ({ tier: TroopTier.T1, category: TroopType.Knight }),
        playCombatClips: () => clips(hit),
      },
      getArmyDisplayPosition: vi.fn((id: number) => (id === 1 ? { col: 1, row: 1 } : undefined)),
      getStructureHexPosition: vi.fn((id: number) => (id === 2 ? { col: 3, row: 4 } : undefined)),
      onStructureCombat,
    });
    knights.runtime.replayIndexed(battle(1, 2, 1));
    expect(onStructureCombat).toHaveBeenCalledWith(2, expect.objectContaining({ defeated: true, fallsAt: hit }));
    landHit();

    let landArrows = () => {};
    const archers = createHarness({
      armyManager: {
        getArmy: () => ({ tier: TroopTier.T1, category: TroopType.Archer }),
        playCombatClips: (
          _attacker: number,
          _defender: number,
          _origin: unknown,
          _target: unknown,
          landing?: Promise<void>,
        ) => clips(landing ?? hit),
      },
      getArmyDisplayPosition: vi.fn((id: number) => (id === 1 ? { col: 1, row: 1 } : undefined)),
      getStructureHexPosition: vi.fn((id: number) => (id === 2 ? { col: 3, row: 4 } : undefined)),
      onStructureCombat,
    });
    (archers.combatPresentation.replayIndexed as ReturnType<typeof vi.fn>).mockImplementation(
      (_presentation: unknown, landed: () => void) => {
        landArrows = landed;
        return true;
      },
    );
    archers.runtime.replayIndexed(battle(1, 2, 1));
    const { fallsAt } = (onStructureCombat.mock.calls.at(-1) as unknown as [number, { fallsAt: Promise<void> }])[1];
    expect(fallsAt).not.toBe(hit);
    landArrows();
    return expect(fallsAt).resolves.toBeUndefined();
  });

  it("turns both a beast attacker and a defending army toward each other", () => {
    const onStructureCombat = vi.fn();
    const playCombatClips = vi.fn((..._call: unknown[]) => clips());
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
});
