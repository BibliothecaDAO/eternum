import { StructureType } from "@bibliothecadao/types";
import { describe, expect, it } from "vitest";
import { RIFT_MINE_KIND } from "@bibliothecadao/types";
import { RIFT_DEPTH, carvesRift, riftCells, riftPoint, riftStation, sampleRiftGround } from "./terrain-rift";

const HEX_CORNER_ANGLES = Array.from({ length: 6 }, (_, index) => Math.PI / 6 + (index * Math.PI) / 3);

describe("the rift breach a rift tile carves", () => {
  it("opens a breach the full rift depth below the ground at its middle, lit to the floor", () => {
    const middle = riftStation(0);
    const ground = sampleRiftGround(middle.x, middle.z);
    expect(ground.offset).toBeCloseTo(-RIFT_DEPTH, 5);
    expect(ground.depth).toBe(1);
    expect(ground.glow).toBe(1);
  });

  it("raises a lip just outside the breach", () => {
    const middle = riftStation(0);
    const lip = riftPoint(middle, middle.halfWidth + 0.02);
    expect(sampleRiftGround(lip.x, lip.z).offset).toBeGreaterThan(0);
    expect(sampleRiftGround(lip.x, lip.z).depth).toBe(0);
  });

  it("closes before the tile's edge, so the edge and its grid line stay where every neighbour has them", () => {
    for (let step = 0; step < 240; step += 1) {
      const angle = (step / 240) * Math.PI * 2;
      const apothem = Math.sqrt(3) / 2;
      const toEdge = apothem / Math.max(...HEX_CORNER_ANGLES.map((corner) => Math.cos(angle - corner - Math.PI / 6)));
      const ground = sampleRiftGround(Math.cos(angle) * toEdge, Math.sin(angle) * toEdge);
      expect(ground.offset).toBeCloseTo(0, 9);
      expect(ground.depth).toBeCloseTo(0, 9);
    }
  });

  it("lights the ground past its tile into the neighbours, and nothing a tile further on", () => {
    const middle = riftStation(0);
    const neighbour = riftPoint(middle, 1.05);
    const beyond = riftPoint(middle, 1.8);
    expect(sampleRiftGround(neighbour.x, neighbour.z).glow).toBeGreaterThan(0);
    expect(sampleRiftGround(neighbour.x, neighbour.z).offset).toBeCloseTo(0, 9);
    expect(sampleRiftGround(beyond.x, beyond.z).glow).toBe(0);
  });

  it("finds rift tiles among the settlement anchors and nothing else", () => {
    const anchor = (col: number, row: number, structureType: StructureType) => ({
      col,
      row,
      level: 1,
      structureId: `${col}:${row}`,
      structureType,
    });
    const rifts = riftCells([
      anchor(3, 4, StructureType.Rift),
      anchor(5, 6, StructureType.Realm),
      anchor(7, 8, StructureType.Camp),
    ]);
    expect([...rifts.values()].map(({ col, row }) => [col, row])).toEqual([[3, 4]]);
  });

  it("carves a Frontier rift and a Blitz mine of the rift kind, and leaves a fragment mine as it is", () => {
    expect(carvesRift({ structureType: StructureType.Rift })).toBe(true);
    expect(carvesRift({ structureType: StructureType.Mine, mineKind: RIFT_MINE_KIND })).toBe(true);
    expect(carvesRift({ structureType: StructureType.Mine, mineKind: RIFT_MINE_KIND + 1 })).toBe(false);
    expect(carvesRift({ structureType: StructureType.Realm })).toBe(false);
  });
});
