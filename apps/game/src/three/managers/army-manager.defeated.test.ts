import { Scene } from "three";
import { expect, it, vi } from "vitest";
import type { WorldFxBackend } from "../fx/world-fx-backends";
import { ArmyManager } from "./army-manager";
import { FXManager } from "./fx-manager";

const spyBackend = () => {
  const handle = { end: vi.fn(), promise: Promise.resolve() };
  return {
    kind: "legacy-sprite",
    setVisible: vi.fn(),
    spawnIconFx: vi.fn(() => handle),
    spawnTextFx: vi.fn(() => handle),
    update: vi.fn(),
    destroy: vi.fn(),
  } as unknown as WorldFxBackend & { spawnIconFx: ReturnType<typeof vi.fn>; spawnTextFx: ReturnType<typeof vi.fn> };
};

const armyOnTheMap = (backend: WorldFxBackend) => {
  const fall = vi.fn();
  const presentations = new Map([[42, { entityId: 42, isMine: false, hexCoords: { col: 3, row: 4 } }]]);
  const manager = Object.create(ArmyManager.prototype) as ArmyManager;
  Object.assign(manager, {
    armyPresentations: presentations,
    armyModel: { setMovementCompleteCallback: vi.fn(), releaseEntity: vi.fn() },
    pathRenderer: { removePath: vi.fn() },
    clipTroopArmyLayer: { fall },
    fxManager: new FXManager(new Scene(), { backendFactory: () => backend }),
    toNumericId: (id: number) => id,
    cleanupMovementSourceBucket: vi.fn(),
    removeVisibleArmy: () => 0,
    markVisibleArmyPresentationDirty: vi.fn(),
  });
  return { manager, fall, presentations };
};

it("draws no marker where a defeated army leaves the map: its troops fall and no effect is spawned", () => {
  const backend = spyBackend();
  const { manager, fall } = armyOnTheMap(backend);

  manager.removeArmy(42);

  expect(fall).toHaveBeenCalledWith(42);
  expect(backend.spawnIconFx).not.toHaveBeenCalled();
  expect(backend.spawnTextFx).not.toHaveBeenCalled();
});

it("lets an army that leaves the map undefeated go without a fall", () => {
  const { manager, fall, presentations } = armyOnTheMap(spyBackend());

  manager.removeArmy(42, { defeated: false });

  expect(presentations.has(42)).toBe(false);
  expect(fall).not.toHaveBeenCalled();
});

it("gives the map's effects one job over an army, its troop count's change, never an icon over it", () => {
  const backend = spyBackend();
  const fx = new FXManager(new Scene(), { backendFactory: () => backend });

  void fx.playTroopDiffFx(-120, 0, 3, 0);

  expect(backend.spawnTextFx).toHaveBeenCalledWith(expect.objectContaining({ text: "-120" }));
  expect(backend.spawnIconFx).not.toHaveBeenCalled();
});
