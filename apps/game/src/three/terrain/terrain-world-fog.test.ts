import { vec2 } from "three/tsl";
import { afterEach, expect, it } from "vitest";

import { evaluateTsl } from "@/testing/terrain/tsl-evaluate";
import { terrainHexToWorld } from "./terrain-coordinates";
import { TERRAIN_FOG_REVEAL_DURATION_SECONDS, TerrainFogField } from "./terrain-fog-field";
import type { TerrainShroudInstance } from "./terrain-types";
import { WORLD_FOG } from "./terrain-world-fog";

const COLUMNS = 8;
const ROWS = 7;
const EXPLORED = [
  [2, 3],
  [3, 3],
] as const;
const NEAR_CORNERS = [0, 1, 2, 3, 4, 5].map((corner) => {
  const turn = Math.PI / 6 + (corner * Math.PI) / 3;
  return [Math.cos(turn) * 0.95, Math.sin(turn) * 0.95] as const;
});

let field: TerrainFogField;
afterEach(() => field.dispose());

function foggedField(explored: readonly (readonly [number, number])[]): TerrainFogField {
  field = new TerrainFogField();
  field.enableStreaming();
  showExplored(explored);
  return field;
}

function showExplored(explored: readonly (readonly [number, number])[]): void {
  const open = new Set(explored.map(([col, row]) => `${col},${row}`));
  const cells = Array.from({ length: COLUMNS * ROWS }, (_, index) => [index % COLUMNS, Math.floor(index / COLUMNS)])
    .filter(([col, row]) => !open.has(`${col},${row}`))
    .map(([col, row]) => shroud(col!, row!));
  field.setPage("fixture", cells);
  field.commit();
}

function revealedAt([col, row]: readonly [number, number], [dx, dz] = [0, 0] as readonly [number, number]): number {
  const at = terrainHexToWorld(col, row);
  return evaluateTsl(WORLD_FOG.revealedHexAt(vec2(at.x + dx, at.z + dz)))[0]!;
}

function bloomAt(col: number, row: number, dx = 0): number {
  const at = terrainHexToWorld(col, row);
  return evaluateTsl(WORLD_FOG.clearOfFogWithin(0.4, vec2(at.x + dx, at.z)))[0]!;
}

it("lights a revealed hex at full strength to its corners and a fogged hex nowhere", () => {
  foggedField(EXPLORED);
  for (const corner of NEAR_CORNERS) {
    expect(revealedAt([2, 3], corner)).toBeCloseTo(1, 2);
    expect(revealedAt([1, 3], corner)).toBeCloseTo(0, 5);
  }
});

it("keeps the bloom off the fogged side and whole in the middle of open ground", () => {
  foggedField(EXPLORED);
  expect(bloomAt(1, 3)).toBe(0);
  expect(bloomAt(2, 3, -0.8)).toBe(0);
  const open = Array.from(
    { length: COLUMNS * ROWS },
    (_, index) => [index % COLUMNS, Math.floor(index / COLUMNS)] as const,
  );
  showExplored(open.filter(([col, row]) => col > 0 && row > 0 && col < COLUMNS - 1 && row < ROWS - 1));
  expect(bloomAt(4, 3)).toBe(1);
});

it("raises each hex's light by its own reveal, however the reveals overlap", () => {
  foggedField(EXPLORED);
  const half = TERRAIN_FOG_REVEAL_DURATION_SECONDS / 2;
  field.queueReveal(4, 3);
  showExplored([...EXPLORED, [4, 3]]);
  expect(revealedAt([4, 3])).toBeCloseTo(0, 5);
  field.updateAnimation(half);
  field.queueReveal(5, 3);
  showExplored([...EXPLORED, [4, 3], [5, 3]]);

  expect(revealedAt([4, 3])).toBeCloseTo(0.5, 5);
  expect(revealedAt([5, 3])).toBeCloseTo(0, 5);
  field.updateAnimation(half / 2);
  expect(revealedAt([4, 3])).toBeCloseTo(0.75, 5);
  expect(revealedAt([5, 3])).toBeCloseTo(0.25, 5);
  field.updateAnimation(1);
  field.updateAnimation(1);
  expect(revealedAt([4, 3])).toBeCloseTo(1, 2);
  expect(revealedAt([5, 3])).toBeCloseTo(1, 2);
  expect(revealedAt([2, 3])).toBeCloseTo(1, 2);
});

it("leaves no fog behind when the map's fog field is disposed", () => {
  foggedField(EXPLORED);
  expect(revealedAt([1, 3])).toBeCloseTo(0, 5);
  field.dispose();
  expect(revealedAt([1, 3])).toBe(1);
  field = new TerrainFogField();
});

function shroud(col: number, row: number): TerrainShroudInstance {
  const { x, z } = terrainHexToWorld(col, row);
  return {
    col,
    frontier: true,
    frontierDirection: [1, 0],
    pageKey: "fixture",
    row,
    seed: 0.5,
    tint: [0.1, 0.2, 0.3],
    worldX: x,
    worldY: 0.1,
    worldZ: z,
  };
}
