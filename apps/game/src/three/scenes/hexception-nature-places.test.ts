import gsap from "gsap";
import { type Group, Mesh, Scene, Vector3 } from "three";
import { expect, it, vi } from "vitest";
import {
  BUILDINGS_CENTER,
  BuildingType,
  getNeighborHexes,
  type HexPosition,
  RealmLevels,
  StructureType,
} from "@bibliothecadao/types";
import { resolveProceduralModel } from "../structures/procedural-model-resolver";
import type { TerrainVillage } from "../terrain/terrain-types";
import { localHexPosition } from "./hexception-layout";
import { prepareBuildingModel } from "./hexception-models";

const { default: HexceptionScene } = await import("./hexception");

const FIRST = { col: BUILDINGS_CENTER[0]!, row: BUILDINGS_CENTER[1]! + 2 };
const PLACES = [
  BuildingType.Pond,
  BuildingType.Garden,
  BuildingType.Meadow,
  BuildingType.Orchard,
  BuildingType.Grove,
  BuildingType.Pasture,
];

function realmBoard() {
  const standing = new Map<string, HexPosition & { category: BuildingType; tier: number }>();
  const writeVillage = vi.fn<(village: TerrainVillage) => void>();
  const models = new Map<string, { model: Group; animations: [] }>();
  const board = Object.assign(Object.create(HexceptionScene.prototype), {
    scene: new Scene(),
    game: { store: { get: () => undefined } },
    mode: { id: "frontier" },
    isEntered: true,
    shownRealmBuildingsScoped: true,
    activeRealmGeneration: 0,
    shownRealmId: 7,
    structureStage: RealmLevels.Empire,
    buildings: [],
    buildingInstances: new Map<string, Group>(),
    buildingMixers: new Map(),
    wonderAuras: new Map(),
    pendingBuildingKeys: new Set<string>(),
    pinnedPlots: [],
    words: { drop: () => {}, hide: () => {} },
    models: {
      get: (path: string) => {
        if (!models.has(path)) {
          const model = prepareBuildingModel(resolveProceduralModel(path)!.scene as Group);
          models.set(path, { model, animations: [] });
        }
        return models.get(path);
      },
    },
    tileManager: {
      existingBuildings: () => [...standing.values()],
      structureType: () => StructureType.Realm,
      showsWonder: () => false,
    },
    proceduralTerrain: { sampleHeight: () => 0, writeVillage },
    updateBuildingHighlight: () => {},
    playBuildingCompleteBurst: () => {},
  });
  const publish = ({ col, row }: HexPosition) =>
    board.handleBuildingUpdate({ innerCol: col, innerRow: row, buildingType: BuildingType.None }, 0);
  const instanceOn = ({ col, row }: HexPosition): Group | undefined => board.buildingInstances.get(`${col},${row}`);
  return {
    build(plot: HexPosition, category: BuildingType) {
      standing.set(`${plot.col},${plot.row}`, { col: plot.col, row: plot.row, category, tier: 1 });
      publish(plot);
    },
    demolish(plot: HexPosition) {
      standing.delete(`${plot.col},${plot.row}`);
      publish(plot);
    },
    settle: () => gsap.globalTimeline.getChildren().forEach((tween) => tween.progress(1)),
    instanceOn,
    reachTowards: (from: HexPosition, to: HexPosition) => reachTowards(instanceOn(from)!, from, to),
    groundOf: ({ col, row }: HexPosition) =>
      writeVillage.mock.lastCall![0].cells.find((cell) => cell.col === col && cell.row === row)!,
  };
}

function reachTowards(instance: Group, from: HexPosition, to: HexPosition): number {
  const start = localHexPosition(from).setY(0);
  const heading = localHexPosition(to).setY(0).sub(start);
  const span = heading.length();
  heading.normalize();
  instance.updateMatrixWorld(true);
  let reach = 0;
  const point = new Vector3();
  instance.traverse((part) => {
    if (!(part instanceof Mesh)) return;
    const position = part.geometry.getAttribute("position");
    for (let index = 0; index < position.count; index++) {
      point.fromBufferAttribute(position, index).applyMatrix4(part.matrixWorld).sub(start);
      reach = Math.max(reach, point.dot(heading));
    }
  });
  return reach / (span / 2);
}

const MEETS = 0.999;
const APART = 0.95;

it.each(PLACES)(
  "joins place %s to a neighbour of its kind on whichever side it is built, and parts them again",
  (kind) => {
    const sides = getNeighborHexes(FIRST.col, FIRST.row);
    const seen = sides.map((side) => {
      const board = realmBoard();
      board.build(FIRST, kind);
      board.settle();
      const alone = board.reachTowards(FIRST, side);
      board.build(side, kind);
      board.settle();
      const joined = Math.max(board.reachTowards(FIRST, side), board.reachTowards(side, FIRST));
      board.demolish(side);
      return {
        joined: joined >= MEETS,
        apart: [alone, board.reachTowards(FIRST, side)].every((reach) => reach < APART),
      };
    });
    expect(seen).toEqual(sides.map(() => ({ joined: true, apart: true })));
  },
);

it("redraws the standing place in full when its neighbour comes or goes, without growing it again", () => {
  const side = getNeighborHexes(FIRST.col, FIRST.row)[0]!;
  const board = realmBoard();
  board.build(FIRST, BuildingType.Garden);
  board.settle();
  const alone = board.instanceOn(FIRST);
  board.build(side, BuildingType.Garden);
  expect(board.instanceOn(FIRST)).not.toBe(alone);
  expect(board.instanceOn(FIRST)!.scale.toArray()).toEqual([1, 1, 1]);
  board.demolish(side);
  expect(board.instanceOn(side)).toBeUndefined();
  expect(board.instanceOn(FIRST)!.scale.toArray()).toEqual([1, 1, 1]);
});

it("leaves two different places side by side apart", () => {
  const side = getNeighborHexes(FIRST.col, FIRST.row)[0]!;
  const board = realmBoard();
  board.build(FIRST, BuildingType.Pond);
  board.build(side, BuildingType.Meadow);
  board.settle();
  expect(board.reachTowards(FIRST, side)).toBeLessThan(APART);
  expect(board.reachTowards(side, FIRST)).toBeLessThan(APART);
});

it("lays no paving on a nature plot and no lane round it", () => {
  const board = realmBoard();
  board.build(FIRST, BuildingType.Pond);
  expect(board.groundOf(FIRST)).toMatchObject({ paved: false, lanes: 0 });
});
