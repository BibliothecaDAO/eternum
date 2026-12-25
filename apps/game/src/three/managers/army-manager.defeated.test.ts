import { Vector3 } from "three";
import { expect, it, vi } from "vitest";
import { ArmyManager } from "./army-manager";

const armyOnTheMap = () => {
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
    clipTroopArmyLayer: { fighter: () => fighter, fallsInItsFight: () => fighter.falls },
    armiesOfLastFights: new Set(),
    fxManager: { playTroopDiffFx },
    toNumericId: (id: number) => id,
    cleanupMovementSourceBucket: vi.fn(),
    removeVisibleArmy: () => 0,
    markVisibleArmyPresentationDirty: vi.fn(),
  });
  return { manager, fighter, presentations, playTroopDiffFx };
};

it("lets an army whose row goes with no fight leave where it stands: no fall, no number", () => {
  const { manager, fighter, presentations, playTroopDiffFx } = armyOnTheMap();
  const fall = vi.spyOn(fighter, "fall");

  manager.removeArmy(42);

  expect(presentations.has(42)).toBe(false);
  expect(fall).not.toHaveBeenCalled();
  expect(playTroopDiffFx).not.toHaveBeenCalled();
});

it.each(["fall", "fightOver"] as const)(
  "keeps an army with its ring and plate until its last fight's %s, then lets it go",
  (ending) => {
    const { manager, fighter, presentations } = armyOnTheMap();
    const last = manager.combatFighter(42, new Vector3(), true)!;
    fighter.falls = true;

    manager.removeArmy(42);
    expect(presentations.has(42)).toBe(true);

    last[ending]!({ rate: 1, from: 0 });
    expect(presentations.has(42)).toBe(false);
  },
);
