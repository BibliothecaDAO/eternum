// @vitest-environment jsdom
import gsap from "gsap";
import { Box3, BoxGeometry, Group, Matrix4, Mesh, Scene } from "three";
import { expect, it, vi } from "vitest";
import { BUILDINGS_CENTER, BuildingType, RealmLevels, StructureType } from "@bibliothecadao/types";
import { BUILDINGS_GROUPS } from "../constants/scene-constants";
import { prepareBuildingModel } from "./hexception-models";
import type { TerrainVillage } from "../terrain/terrain-types";
import { localHexPosition } from "./hexception-layout";

const { default: HexceptionScene } = await import("./hexception");

function buildingTemplate(base: number) {
  const source = new Group();
  const nested = new Group();
  nested.position.y = base + 1;
  nested.add(new Mesh(new BoxGeometry(1, 2, 1)));
  source.add(nested);
  return prepareBuildingModel(source);
}

function boardAt(base: number) {
  let floor = 0;
  const template = buildingTemplate(base);
  const building = {
    col: 11,
    row: 10,
    category: BuildingType.WorkersHut,
    tier: 1,
    matrix: new Matrix4().setPosition(2, 0.05, 3),
  };
  const board = Object.assign(Object.create(HexceptionScene.prototype), {
    scene: new Scene(),
    buildings: [building],
    buildingInstances: new Map<string, Group>(),
    pendingBuildingKeys: new Set<string>(),
    pinnedPlots: [],
    words: { drop: () => {}, hide: () => {} },
    models: { get: () => ({ model: template, animations: [] }) },
    structureStage: RealmLevels.Settlement,
    proceduralTerrain: {
      sampleSurface: () => ({ height: floor }),
      sampleHeight: () => floor,
      present: () => {},
      writeVillage: () => {},
    },
    interactiveHexManager: { renderAllHexes: () => {} },
    selectBuildingModel: () => ({ group: BUILDINGS_GROUPS.BUILDINGS, type: building.category }),
    modelPath: () => "building.glb",
    applyMiningBuildingMaterial: () => {},
    renderRestingOrNewRing: () => {},
  });
  const reconcile = () => {
    board.reconcileAllBuildingInstances(StructureType.Realm);
    gsap.globalTimeline.getChildren().forEach((tween) => tween.progress(1));
    return board.buildingInstances.get("11,10") as Group;
  };
  return { board, building, reconcile, setFloor: (height: number) => (floor = height) };
}

it.each([-0.4, 0.3])("grounds an authored base at %s through placement and growth", (base) => {
  const view = boardAt(base);
  view.setFloor(0.7);
  const model = view.reconcile();
  expect(new Box3().setFromObject(model, true).min.y).toBeCloseTo(0.7, 6);
  model.scale.set(0.8, 0.7, 0.8);
  expect(new Box3().setFromObject(model, true).min.y).toBeCloseTo(0.7, 6);
});

it("moves an already loaded building onto newly presented terrain without replacing it", () => {
  const view = boardAt(-0.03);
  const before = view.reconcile();
  view.setFloor(0.45);
  view.board.presentGrid({}, StructureType.Realm);
  const after = view.reconcile();
  expect(after).toBe(before);
  expect(new Box3().setFromObject(after, true).min.y).toBeCloseTo(0.45, 6);
  view.setFloor(0.12);
  view.board.presentGrid({}, StructureType.Realm);
  expect(new Box3().setFromObject(after, true).min.y).toBeCloseTo(0.12, 6);
});

it("places a targeted new building from the current terrain rather than its provisional matrix", () => {
  const view = boardAt(0.08);
  view.setFloor(0.32);
  view.board.reconcileBuildingInstance(view.building, view.building, StructureType.Realm);
  const model = view.reconcile();
  expect(new Box3().setFromObject(model, true).min.y).toBeCloseTo(0.32, 6);
  expect(model.position.x).toBe(2);
  expect(model.position.z).toBe(3);
});

const CASTLE = { col: BUILDINGS_CENTER[0], row: BUILDINGS_CENTER[1] };
const PLOT = { col: CASTLE.col + 1, row: CASTLE.row };

const buildingOn = (plot: { col: number; row: number }, category: BuildingType) => {
  const at = localHexPosition(plot);
  return { ...plot, category, tier: 1, paused: false, matrix: new Matrix4().setPosition(at.x, 0, at.z) };
};

const realmGroundView = () => {
  const writeVillage = vi.fn<(village: TerrainVillage) => void>();
  const board = Object.assign(Object.create(HexceptionScene.prototype), {
    buildings: [buildingOn(CASTLE, BuildingType.ResourceLabor)],
    structureStage: RealmLevels.City,
    activeRealmGeneration: 0,
    proceduralTerrain: { writeVillage },
    tileManager: { structureType: () => StructureType.Realm },
    ownsRealmGeneration: () => true,
    updateBuildingHighlight: () => {},
    reconcileBuildingInstance: () => "create",
    playBuildingCompleteBurst: () => {},
  });
  const land = (category: BuildingType) =>
    board.applyTargetedBuildingReconciliation(
      { position: PLOT, buildings: [...board.buildings, buildingOn(PLOT, category)] },
      0,
    );
  const pavedPlots = () =>
    writeVillage.mock.lastCall![0].cells.filter((cell) => cell.paved).map(({ col, row }) => `${col}:${row}`);
  return { board, land, pavedPlots, writeVillage };
};

it("paves a new building's plot on the shown ground the moment it lands, without a page rebuild", () => {
  const view = realmGroundView();

  view.land(BuildingType.WorkersHut);

  expect(view.writeVillage).toHaveBeenCalledTimes(1);
  expect(view.pavedPlots()).toContain(`${PLOT.col}:${PLOT.row}`);
});

it("leaves a new farm's plot on the biome", () => {
  const view = realmGroundView();

  view.land(BuildingType.ResourceWheat);

  expect(view.pavedPlots()).not.toContain(`${PLOT.col}:${PLOT.row}`);
});

it("lays the ground from the buildings standing when a page is shown, so one that landed while it was built is paved", () => {
  const view = realmGroundView();
  view.board.buildings = [...view.board.buildings, buildingOn(PLOT, BuildingType.WorkersHut)];
  Object.assign(view.board, {
    proceduralTerrain: { ...view.board.proceduralTerrain, present: () => {} },
    reconcileAllBuildingInstances: () => {},
    interactiveHexManager: { renderAllHexes: () => {} },
    renderRestingOrNewRing: () => {},
  });

  view.board.presentGrid({}, StructureType.Realm);

  expect(view.pavedPlots()).toContain(`${PLOT.col}:${PLOT.row}`);
});
