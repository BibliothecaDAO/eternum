import { Scene } from "three";
import { CSS2DObject } from "three/addons/renderers/CSS2DRenderer.js";
import { expect, it, vi } from "vitest";
import { ArmyManager } from "./army-manager";
import { FXManager } from "./fx-manager";

const effectsIn = (scene: Scene) => scene.getObjectByName("world-fx")!.children;

const armyOnTheMap = () => {
  const scene = new Scene();
  const fall = vi.fn();
  const presentations = new Map([[42, { entityId: 42, isMine: false, hexCoords: { col: 3, row: 4 } }]]);
  const manager = Object.create(ArmyManager.prototype) as ArmyManager;
  Object.assign(manager, {
    armyPresentations: presentations,
    armyModel: { setMovementCompleteCallback: vi.fn(), releaseEntity: vi.fn() },
    pathRenderer: { removePath: vi.fn() },
    clipTroopArmyLayer: { fall },
    fxManager: new FXManager(scene),
    toNumericId: (id: number) => id,
    cleanupMovementSourceBucket: vi.fn(),
    removeVisibleArmy: () => 0,
    markVisibleArmyPresentationDirty: vi.fn(),
  });
  return { manager, fall, presentations, scene };
};

it("draws no marker where a defeated army leaves the map: its troops fall and no effect is spawned", () => {
  const { manager, fall, scene } = armyOnTheMap();

  manager.removeArmy(42);

  expect(fall).toHaveBeenCalledWith(42);
  expect(effectsIn(scene)).toHaveLength(0);
});

it("lets an army that leaves the map undefeated go without a fall", () => {
  const { manager, fall, presentations } = armyOnTheMap();

  manager.removeArmy(42, { defeated: false });

  expect(presentations.has(42)).toBe(false);
  expect(fall).not.toHaveBeenCalled();
});

it("gives the map's effects one job over an army, its troop count's change, never an icon over it", () => {
  const scene = new Scene();

  void new FXManager(scene).playTroopDiffFx(-120, 0, 3, 0);

  expect(effectsIn(scene)).toHaveLength(1);
  expect(scene.getObjectsByProperty("isMesh", true)).toHaveLength(0);
  const labels = scene.getObjectsByProperty("isCSS2DObject", true) as CSS2DObject[];
  expect(labels.map((label) => label.element.textContent)).toEqual(["-120"]);
});
