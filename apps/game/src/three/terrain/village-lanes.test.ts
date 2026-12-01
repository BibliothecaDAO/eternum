import { getNeighborHexes } from "@bibliothecadao/types";
import { describe, expect, it } from "vitest";
import { realmGateOffset } from "../structures/realm-view-kit";
import { TERRAIN_HEX_CORNER_OFFSETS, terrainHexToWorld } from "./terrain-coordinates";
import { villageCells } from "./village-lanes";

const CASTLE = { col: 10, row: 10 };
const EVERY_EDGE = 0b111111;

function disk(centre: { col: number; row: number }, radius: number) {
  const cells = new Map([[`${centre.col}:${centre.row}`, centre]]);
  let frontier = [centre];
  for (let ring = 0; ring < radius; ring++) {
    const next: typeof frontier = [];
    for (const cell of frontier) {
      for (const { col, row } of getNeighborHexes(cell.col, cell.row)) {
        if (cells.has(`${col}:${row}`)) continue;
        cells.set(`${col}:${row}`, { col, row });
        next.push({ col, row });
      }
    }
    frontier = next;
  }
  return [...cells.values()];
}

describe("the village lanes", () => {
  it("frames the castle and every built plot with lanes on all six edges", () => {
    const built = [getNeighborHexes(10, 10)[0]!, getNeighborHexes(10, 10)[3]!];
    const cells = villageCells({ board: disk(CASTLE, 2), castle: CASTLE, built, paved: [], gate: realmGateOffset(2) });
    for (const plot of [CASTLE, ...built]) {
      expect(cells.find((cell) => cell.col === plot.col && cell.row === plot.row)?.lanes).toBe(EVERY_EDGE);
    }
  });

  it("leaves an empty plot's lanes to its borders with built plots and to the road out to the gate", () => {
    const cells = villageCells({
      board: disk(CASTLE, 2),
      castle: CASTLE,
      built: [],
      paved: [],
      gate: realmGateOffset(2),
    });
    const outer = new Set(
      disk(CASTLE, 2)
        .filter((cell) => !disk(CASTLE, 1).some((inner) => inner.col === cell.col && inner.row === cell.row))
        .map((cell) => `${cell.col}:${cell.row}`),
    );
    const outerLanes = cells.filter((cell) => outer.has(`${cell.col}:${cell.row}`) && cell.lanes !== 0);
    expect(outerLanes.length).toBeGreaterThan(0);
    expect(outerLanes.every((cell) => cell.lanes !== EVERY_EDGE)).toBe(true);
  });

  it("runs a lane to the corner where the wall's gate stands", () => {
    const cells = villageCells({
      board: disk(CASTLE, 2),
      castle: CASTLE,
      built: [],
      paved: [],
      gate: realmGateOffset(2),
    });
    const centre = terrainHexToWorld(CASTLE.col, CASTLE.row);
    const gate = realmGateOffset(2);
    const laneEnds = cells.flatMap((cell) => {
      const at = terrainHexToWorld(cell.col, cell.row);
      return TERRAIN_HEX_CORNER_OFFSETS.flatMap((offset, edge) => {
        const next = TERRAIN_HEX_CORNER_OFFSETS[(edge + 1) % 6]!;
        return cell.lanes & (1 << edge)
          ? [
              { x: at.x + offset.x, z: at.z + offset.z },
              { x: at.x + next.x, z: at.z + next.z },
            ]
          : [];
      });
    });
    expect(laneEnds.some((end) => Math.hypot(end.x - centre.x - gate.x, end.z - centre.z - gate.z) < 1e-3)).toBe(true);
  });

  it("paves the built plots it is given and leaves every other plot to the biome", () => {
    const [mill, smithy] = [getNeighborHexes(10, 10)[0]!, getNeighborHexes(10, 10)[3]!];
    const cells = villageCells({
      board: disk(CASTLE, 2),
      castle: CASTLE,
      built: [mill, smithy],
      paved: [smithy],
      gate: realmGateOffset(2),
    });
    const paved = cells.filter((cell) => cell.paved).map(({ col, row }) => ({ col, row }));
    expect(paved).toEqual([{ col: smithy.col, row: smithy.row }]);
  });

  it("lays no lane between two paved plots, only round the paved ground", () => {
    const [smithy, barracks] = [getNeighborHexes(10, 10)[0]!, getNeighborHexes(10, 10)[1]!];
    const paved = [CASTLE, smithy, barracks];
    const cells = villageCells({
      board: disk(CASTLE, 2),
      castle: CASTLE,
      built: [smithy, barracks],
      paved,
      gate: realmGateOffset(2),
    });
    const castle = cells.find((cell) => cell.col === CASTLE.col && cell.row === CASTLE.row)!;
    const bits = (mask: number) => [...Array(6).keys()].filter((edge) => mask & (1 << edge)).length;
    expect(bits(castle.lanes)).toBe(4);
  });
});
