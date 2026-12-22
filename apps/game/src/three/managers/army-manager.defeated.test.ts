import { expect, it, vi } from "vitest";
import { ArmyManager } from "./army-manager";

const armyOnTheMap = () => {
  const fall = vi.fn();
  const playTroopDiffFx = vi.fn();
  const presentations = new Map([[42, { entityId: 42, isMine: false, hexCoords: { col: 3, row: 4 } }]]);
  const manager = Object.create(ArmyManager.prototype) as ArmyManager;
  Object.assign(manager, {
    armyPresentations: presentations,
    armyModel: { setMovementCompleteCallback: vi.fn(), releaseEntity: vi.fn() },
    pathRenderer: { removePath: vi.fn() },
    clipTroopArmyLayer: { fall },
    fxManager: { playTroopDiffFx },
    toNumericId: (id: number) => id,
    cleanupMovementSourceBucket: vi.fn(),
    removeVisibleArmy: () => 0,
    markVisibleArmyPresentationDirty: vi.fn(),
  });
  return { manager, fall, presentations, playTroopDiffFx };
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
