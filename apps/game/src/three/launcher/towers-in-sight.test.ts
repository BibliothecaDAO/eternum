import { Matrix4, PerspectiveCamera, Vector3 } from "three";
import { aspects } from "@bibliothecadao/types";
import { beforeAll, expect, it } from "vitest";

import { type SeasonRace, seasonScreen } from "@/launcher/season/season-screen";
import { giveTestPageAnInterfaceSurface } from "@/testing/interface-surface";
import { nonEmpty } from "@/testing/non-empty";
import { WAYS } from "@/testing/place-ways";
import {
  ASPECT_HYPERSTRUCTURE_SEEDS,
  createAspectRaceTerrainRequests,
  projectRacePlateAnchors,
  SEASON_RACE_LOOKS,
} from "@/three/race/aspect-race-world";
import { HyperstructureModel } from "@/three/structures/hyperstructure-model";
import { terrainHexToWorld } from "@/three/terrain/terrain-coordinates";

import { setCameraToPose } from "./camera-pose";
import type { PlaceScreen } from "./place";
import { towersInSight, type TowersRoom } from "./season-stand";

const LOOK = SEASON_RACE_LOOKS.phone;
const GROUND = 0.4;
const GROUNDS = LOOK.towers.map(() => GROUND);
const DEEP = { spacing: 100, ring_spacing: 6, growth: [100, 200], edge_rings: 1 };
const SHAFT = 3;
const HAIR = 1;
const pages = [
  [360, 590],
  [360, 640],
  [360, 740],
  [390, 844],
] as const;
const players = { "signed out": null, "signed in, their Order's sign over Play": 1 };
const close = () => {};

const raceWith = (begins: boolean): SeasonRace => ({
  status: "",
  over: false,
  begins,
  seeSeason: null,
  outcome: null,
  note: null,
  cards: aspects.map(({ id: aspectId }) => ({
    aspectId,
    height: 0,
    finishHeight: 100_000,
    members: null,
    own: false,
    altar: null,
    effects: null,
  })),
  board: 0,
  roster: { state: "loading" },
  result: null,
});

const roomLeftBy = (begins: boolean, order: number | null, screen: PlaceScreen): TowersRoom => {
  let left: TowersRoom | null = null;
  seasonScreen(
    {
      view: { state: "race", race: raceWith(begins), past: [] },
      feetIn: (room) => {
        left = room;
        return [];
      },
      prize: "250,000",
      purse: null,
      ways: { ...WAYS, order },
    },
    { openBoard: close, openPast: close, openPrizes: close, openResult: close },
    screen,
  );
  if (!left) throw new Error("the page gave the towers no room");
  return left;
};

const crownsInTheRace = (): Vector3[][] => {
  const model = new HyperstructureModel(aspects.length);
  model.setCount(aspects.length);
  aspects.forEach(({ id }, index) => {
    const { col, row } = LOOK.towers[index]!;
    const { x, z } = terrainHexToWorld(col, row);
    model.setMatrixAt(index, new Matrix4().setPosition(x, GROUND, z));
    model.setConstructionAt(index, { entityId: ASPECT_HYPERSTRUCTURE_SEEDS[id], progress: 100, completed: false });
  });
  const placed = new Matrix4();
  const crowns = aspects.map((_, index) =>
    model.instancedMeshes.flatMap((mesh) => {
      mesh.getMatrixAt(index, placed);
      if (placed.determinant() === 0) return [];
      const corners = mesh.geometry.getAttribute("position");
      return Array.from({ length: corners.count }, (_each, corner) =>
        new Vector3().fromBufferAttribute(corners, corner).applyMatrix4(placed),
      ).filter(({ y }) => y > GROUND + SHAFT);
    }),
  );
  model.dispose();
  return crowns;
};

const cameraIn = (room: TowersRoom, screen: PlaceScreen) => {
  const pose = towersInSight(LOOK, GROUNDS, screen, room);
  const camera = new PerspectiveCamera(pose.fov, screen.width / screen.height, 0.1, 200);
  setCameraToPose(camera, pose);
  camera.updateMatrixWorld();
  return camera;
};

let crowns: Vector3[][] = [];
beforeAll(() => {
  giveTestPageAnInterfaceSurface();
  crowns = crownsInTheRace();
});

it.each(
  pages.flatMap(([width, height]) =>
    Object.entries(players).flatMap(([who, order]) =>
      [true, false].map((begins) => ({
        width,
        height,
        who,
        order,
        begins,
        days: begins ? "first days" : "later days",
      })),
    ),
  ),
)("frees all four heads and feet at $width by $height in the $days, $who", ({ width, height, order, begins }) => {
  const screen = { width, height, phone: true };
  const room = roomLeftBy(begins, order, screen);
  const camera = cameraIn(room, screen);
  const rowOnPage = (at: Vector3) => ((1 - at.project(camera).y) / 2) * height;
  const race = aspects.map(({ id: aspectId }) => ({ aspectId, height: 0, finished: false, toCome: null }));
  const plates = projectRacePlateAnchors(camera, LOOK.towers, race, GROUNDS, [0, 100]);
  const towers = LOOK.towers.map(({ row }, index) => ({
    row,
    head: nonEmpty(crowns[index]!).reduce<number>((highest, at) => Math.min(highest, rowOnPage(at.clone())), height),
    foot: (plates[index]!.topPercent / 100) * height,
  }));
  const farthest = LOOK.towers[0]!.row;
  const far = towers.filter((tower) => tower.row === farthest);
  const near = towers.filter((tower) => tower.row !== farthest);
  expect([far.length, near.length]).toEqual([2, 2]);
  expect(Math.min(...far.map(({ head }) => head))).toBeGreaterThan(room.head - HAIR);
  expect(Math.min(...near.map(({ head }) => head))).toBeGreaterThan(
    Math.max(...far.map(({ foot }) => foot)) + room.betweenRows - HAIR,
  );
  expect(Math.max(...near.map(({ foot }) => foot))).toBeLessThan(room.foot + HAIR);
});

it("shows no bare edge of the floor from as far back as the shortest page takes the camera", () => {
  const screen = { width: 360, height: 590, phone: true };
  const cells = createAspectRaceTerrainRequests(DEEP, LOOK).flatMap((page) => page.cells);
  const floor = cells.map(({ col, row }) => terrainHexToWorld(col, row));
  const camera = cameraIn(roomLeftBy(true, 1, screen), screen);
  for (const [x, y] of [
    [-1, 1],
    [1, 1],
    [-1, -1],
    [1, -1],
  ] as const) {
    const direction = new Vector3(x, y, 0.5).unproject(camera).sub(camera.position).normalize();
    const hit = camera.position.clone().addScaledVector(direction, -camera.position.y / direction.y);
    expect(hit.x).toBeGreaterThan(Math.min(...floor.map((at) => at.x)) + 2);
    expect(hit.x).toBeLessThan(Math.max(...floor.map((at) => at.x)) - 2);
    expect(hit.z).toBeGreaterThan(Math.min(...floor.map((at) => at.z)) + 2);
    expect(hit.z).toBeLessThan(Math.max(...floor.map((at) => at.z)) - 2);
  }
});
