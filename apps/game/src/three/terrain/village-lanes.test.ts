import { getNeighborHexes } from "@bibliothecadao/types";
import { describe, expect, it } from "vitest";
import { realmGateOffset } from "../structures/realm-view-kit";
import { TERRAIN_HEX_CORNER_OFFSETS, terrainHexToWorld } from "./terrain-coordinates";
import { villageCells } from "./village-lanes";

const CASTLE = { col: 10, row: 10 };
const EVERY_EDGE = 0b111111;

type Plot = { col: number; row: number };

function lanesInside(plot: Plot, wild: readonly Plot[], lanes: number): number {
  const at = terrainHexToWorld(plot.col, plot.row);
  return TERRAIN_HEX_CORNER_OFFSETS.filter((corner, edge) => {
    const next = TERRAIN_HEX_CORNER_OFFSETS[(edge + 1) % 6]!;
    const across = { x: at.x + corner.x + next.x, z: at.z + corner.z + next.z };
    const facesWild = wild.some(({ col, row }) => {
      const other = terrainHexToWorld(col, row);
      return Math.hypot(other.x - across.x, other.z - across.z) < 1e-3;
    });
    return facesWild && (lanes & (1 << edge)) !== 0;
  }).length;
}

function disk(centre: Plot, radius: number) {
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

const sameCell = (plot: Plot) => (cell: Plot) => cell.col === plot.col && cell.row === plot.row;

describe("the village lanes", () => {
  it("frames the castle and every built plot with lanes on all six edges", () => {
    const built = [getNeighborHexes(10, 10)[0]!, getNeighborHexes(10, 10)[3]!];
    const cells = villageCells({
      board: disk(CASTLE, 2),
      castle: CASTLE,
      built,
      paved: [],
      wild: [],
      gate: realmGateOffset(2),
    });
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
      wild: [],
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
      wild: [],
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
      wild: [],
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
      wild: [],
      gate: realmGateOffset(2),
    });
    const castle = cells.find((cell) => cell.col === CASTLE.col && cell.row === CASTLE.row)!;
    const bits = (mask: number) => [...Array(6).keys()].filter((edge) => mask & (1 << edge)).length;
    expect(bits(castle.lanes)).toBe(4);
  });

  it("leads a lane round the nature plots in its way and lays none along them", () => {
    const between = { col: CASTLE.col + 2, row: CASTLE.row };
    const [farm, , above, , below] = getNeighborHexes(between.col, between.row);
    const cells = villageCells({
      board: disk(CASTLE, 4),
      castle: CASTLE,
      built: [farm!],
      paved: [],
      wild: [above!, below!],
      gate: realmGateOffset(4),
    });
    const lanesOn = (plot: Plot) => cells.find((cell) => cell.col === plot.col && cell.row === plot.row)!.lanes;
    expect([above!, below!].map(lanesOn)).toEqual([0, 0]);
    expect(lanesOn(farm!)).toBe(EVERY_EDGE);
  });

  it("still leads the castle's road to the gate past nature plots, and never between two of them", () => {
    const ring = disk(CASTLE, 2).filter((cell) => !disk(CASTLE, 1).some(sameCell(cell)));
    const wild = ring.slice(1);
    const cells = villageCells({
      board: disk(CASTLE, 3),
      castle: CASTLE,
      built: [],
      paved: [],
      wild,
      gate: realmGateOffset(3),
    });
    const lanesOn = (plot: Plot) => cells.find(sameCell(plot))!.lanes;
    const beyond = cells.filter((cell) => !disk(CASTLE, 2).some(sameCell(cell)));
    expect(beyond.some((cell) => cell.lanes !== 0)).toBe(true);
    expect(wild.map((plot) => lanesInside(plot, wild, lanesOn(plot)))).toEqual(wild.map(() => 0));
  });
});
