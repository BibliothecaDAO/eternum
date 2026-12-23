import { aspects } from "@bibliothecadao/types";
import { PerspectiveCamera, Vector3 } from "three";
import { describe, expect, it } from "vitest";

import { resolveHyperstructureDesign } from "@/three/structures/hyperstructure-design";
import { terrainHexToWorld } from "@/three/terrain/terrain-coordinates";
import { prepareTerrainPage } from "@/three/terrain/terrain-page-builder";
import { setWorldOrigin, worldOrigin } from "@/three/world-origin";
import {
  ASPECT_HYPERSTRUCTURE_SEEDS,
  createAspectRaceTerrainRequests,
  frameAspectRaceCamera,
  projectRacePlateAnchors,
  RACE_TOWER_HEXES,
  raceFogRange,
  SEASON_RACE_LOOKS,
} from "./aspect-race-world";
import { isExploredCell } from "@/three/terrain/terrain-cell";

const VIEWS = [
  { screen: "1920 by 1080", look: SEASON_RACE_LOOKS.desktop, aspect: 1920 / 1080 },
  { screen: "1440 by 900", look: SEASON_RACE_LOOKS.desktop, aspect: 1440 / 900 },
  { screen: "390 by 844", look: SEASON_RACE_LOOKS.phone, aspect: 390 / 844 },
  { screen: "360 by 740", look: SEASON_RACE_LOOKS.phone, aspect: 360 / 740 },
];
const DEEP = { spacing: 100, ring_spacing: 6, growth: [100, 200], edge_rings: 1 };

describe("the Aspect race 3D world layout", () => {
  it("gives every Aspect its own procedural hyperstructure seed, family, crown and masonry tint", () => {
    const designs = aspects.map(({ id }) => resolveHyperstructureDesign(ASPECT_HYPERSTRUCTURE_SEEDS[id]));
    expect(new Set(aspects.map(({ id }) => ASPECT_HYPERSTRUCTURE_SEEDS[id])).size).toBe(aspects.length);
    expect(new Set(designs.map((design) => design.family)).size).toBe(aspects.length);
    expect(new Set(designs.map((design) => design.crown)).size).toBe(aspects.length);
    expect(new Set(designs.map((design) => design.masonryTint.join(","))).size).toBe(aspects.length);
  });

  it("places the four towers on hexes one apart on the Deep's field, every cell the Deep's own floor", () => {
    const pages = createAspectRaceTerrainRequests(DEEP, SEASON_RACE_LOOKS.desktop);
    const cells = pages.flatMap((page) => page.cells);
    expect(RACE_TOWER_HEXES).toHaveLength(aspects.length);
    for (let index = 1; index < RACE_TOWER_HEXES.length; index += 1) {
      expect(RACE_TOWER_HEXES[index]!.col - RACE_TOWER_HEXES[index - 1]!.col).toBe(2);
      expect(RACE_TOWER_HEXES[index]!.row).toBe(RACE_TOWER_HEXES[0]!.row);
    }
    for (const hex of RACE_TOWER_HEXES) {
      const cell = cells.find((each) => each.col === hex.col && each.row === hex.row);
      expect(isExploredCell(cell)).toBe(true);
      expect(cell?.occupied).toBe(true);
      const inFront = cells.find((each) => each.col === hex.col && each.row === hex.row + 1);
      expect(inFront?.occupied).toBe(true);
    }
    expect(cells.every((cell) => cell.surfacePresentation === "deep" && isExploredCell(cell))).toBe(true);
    for (const hex of RACE_TOWER_HEXES) {
      expect(cells.find((each) => each.col === hex.col && each.row === hex.row)?.deepZone).toBe("field");
    }
    expect([...new Set(cells.map((cell) => cell.deepZone))]).toEqual(expect.arrayContaining(["rim", "ring", "field"]));
  });

  it.each(VIEWS)("stands each plate anchor in its tower's own row and column at $screen", ({ look, aspect }) => {
    const entries = aspects.map(({ id }, index) => ({ aspectId: id, height: (4 - index) * 2_000, finished: false }));
    const camera = new PerspectiveCamera(30, aspect, 0.1, 200);
    frameAspectRaceCamera(camera, look);
    const anchors = projectRacePlateAnchors(camera, look.towers, entries, [0.4, 0.4, 0.4, 0.4], [3, 97]);
    expect(anchors).toHaveLength(aspects.length);
    for (let index = 1; index < anchors.length; index += 1) {
      const [before, tower] = [look.towers[index - 1]!, look.towers[index]!];
      if (tower.row === before.row)
        expect(anchors[index]!.leftPercent).toBeGreaterThan(anchors[index - 1]!.leftPercent);
      else expect(anchors[index]!.topPercent).toBeGreaterThan(anchors[index - 1]!.topPercent + 10);
    }
    for (const anchor of anchors) {
      expect(anchor.leftPercent).toBeGreaterThan(5);
      expect(anchor.leftPercent).toBeLessThan(95);
      expect(anchor.topPercent).toBeGreaterThan(30);
      expect(anchor.topPercent).toBeLessThan(85);
    }
  });

  it.each(VIEWS)(
    "shows no bare edge of the floor at $screen: each corner is terrain or past the fog",
    ({ look, aspect }) => {
      const cells = createAspectRaceTerrainRequests(DEEP, look).flatMap((page) => page.cells);
      const xs = cells.map(({ col, row }) => terrainHexToWorld(col, row).x);
      const zs = cells.map(({ col, row }) => terrainHexToWorld(col, row).z);
      const minX = Math.min(...xs);
      const maxX = Math.max(...xs);
      const minZ = Math.min(...zs);
      const maxZ = Math.max(...zs);

      const camera = new PerspectiveCamera(30, aspect, 0.1, 200);
      frameAspectRaceCamera(camera, look);
      camera.updateProjectionMatrix();
      for (const [ndcX, ndcY] of [
        [-1, 1],
        [1, 1],
        [-1, -1],
        [1, -1],
      ] as const) {
        const direction = new Vector3(ndcX, ndcY, 0.5).unproject(camera).sub(camera.position).normalize();
        expect(direction.y).toBeLessThan(0);
        const hit = camera.position.clone().addScaledVector(direction, -camera.position.y / direction.y);
        const onFloor = hit.x > minX && hit.x < maxX && hit.z > minZ && hit.z < maxZ;
        const depth = hit.sub(camera.position).dot(camera.getWorldDirection(new Vector3()));
        expect({ ndcX, ndcY, covered: onFloor || depth > raceFogRange(look, aspect).far }).toEqual({
          ndcX,
          ndcY,
          covered: true,
        });
      }
    },
  );

  it("stands a phone's towers two by two, each on its own open cell of the Deep's field", () => {
    const { towers } = SEASON_RACE_LOOKS.phone;
    expect(new Set(towers.map(({ col }) => col)).size).toBe(2);
    expect(new Set(towers.map(({ row }) => row)).size).toBe(2);
    const cells = createAspectRaceTerrainRequests(DEEP, SEASON_RACE_LOOKS.phone).flatMap((page) => page.cells);
    for (const { col, row } of towers)
      expect(cells.find((cell) => cell.col === col && cell.row === row)).toMatchObject({
        occupied: true,
        deepZone: "field",
      });
  });

  it("anchors terrain geometry, camera, and plate projections near the floating world origin when playing deep in Frontier", () => {
    const previous = worldOrigin();
    const originCamera = new PerspectiveCamera(30, 3.6, 0.1, 200);
    frameAspectRaceCamera(originCamera, SEASON_RACE_LOOKS.desktop);
    const entries = aspects.map(({ id }, index) => ({ aspectId: id, height: (4 - index) * 2_000, finished: false }));
    const originAnchors = projectRacePlateAnchors(originCamera, RACE_TOWER_HEXES, entries, [0.4, 0.4, 0.4, 0.4]);
    try {
      setWorldOrigin({ col: -1_236_511_808, row: -1_269_605_120 });
      const pages = createAspectRaceTerrainRequests(DEEP, SEASON_RACE_LOOKS.desktop);
      expect(pages.length).toBeGreaterThan(0);
      for (const page of pages) {
        const floor = prepareTerrainPage(page).basaltInstances ?? new Float32Array();
        expect(floor.length).toBeGreaterThan(0);
        for (let index = 0; index < floor.length; index += 3) {
          expect(Math.abs(floor[index]!)).toBeLessThan(100);
          expect(Math.abs(floor[index + 1]!)).toBeLessThan(100);
        }
      }
      const shiftedCamera = new PerspectiveCamera(30, 3.6, 0.1, 200);
      frameAspectRaceCamera(shiftedCamera, SEASON_RACE_LOOKS.desktop);
      expect(shiftedCamera.position.distanceTo(originCamera.position)).toBeLessThan(1e-6);
      expect(projectRacePlateAnchors(shiftedCamera, RACE_TOWER_HEXES, entries, [0.4, 0.4, 0.4, 0.4])).toEqual(
        originAnchors,
      );
    } finally {
      setWorldOrigin(previous);
    }
  });
});
