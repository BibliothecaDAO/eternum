import { Vector3 } from "three";
import { expect, it, vi } from "vitest";
import { ArmyManager } from "./army-manager";

const armyOnTheMap = () => {
  const fall = vi.fn();
  const fighter = {
    falls: false,
    faces: vi.fn(),
    fall: () => (fighter.falls = false),
    fightOver: () => (fighter.falls = false),
  };
  const playTroopDiffFx = vi.fn();
  const presentations = new Map([[42, { entityId: 42, isMine: false, hexCoords: { col: 3, row: 4 } }]]);
  const manager = Object.create(ArmyManager.prototype) as ArmyManager;
  Object.assign(manager, {
    armyPresentations: presentations,
    armyModel: { setMovementCompleteCallback: vi.fn(), releaseEntity: vi.fn() },
    pathRenderer: { removePath: vi.fn() },
    clipTroopArmyLayer: { fall, fighter: () => fighter, fallsInItsFight: () => fighter.falls },
    armiesOfLastFights: new Set(),
    fxManager: { playTroopDiffFx },
    toNumericId: (id: number) => id,
    cleanupMovementSourceBucket: vi.fn(),
    removeVisibleArmy: () => 0,
    markVisibleArmyPresentationDirty: vi.fn(),
  });
  return { manager, fall, fighter, presentations, playTroopDiffFx };
};

it("draws no marker where a defeated army leaves the map: its troops fall and no effect is spawned", () => {
  const { manager, fall, playTroopDiffFx } = armyOnTheMap();

  manager.removeArmy(42);

  expect(fall).toHaveBeenCalledWith(42);
  expect(playTroopDiffFx).not.toHaveBeenCalled();
});

it("lets an army that leaves the map undefeated go without a fall", () => {
  const { manager, fall, presentations } = armyOnTheMap();

  manager.removeArmy(42, { defeated: false });

  expect(presentations.has(42)).toBe(false);
  expect(fall).not.toHaveBeenCalled();
});

it.each(["fall", "fightOver"] as const)(
  "keeps an army with its ring and plate until its last fight's %s, then lets it go",
  (ending) => {
    const { manager, fall, fighter, presentations } = armyOnTheMap();
    const last = manager.combatFighter(42, new Vector3(), true)!;
    fighter.falls = true;

    manager.removeArmy(42);
    expect(presentations.has(42)).toBe(true);
    expect(fall).not.toHaveBeenCalled();

    last[ending]!({ rate: 1, from: 0 });
    expect(presentations.has(42)).toBe(false);
    expect(fall.mock.calls).toEqual([[42]]);
  },
);
