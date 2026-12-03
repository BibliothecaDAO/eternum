import { expect, it } from "vitest";
import { nonEmpty } from "@/testing/non-empty";
import { isExploredCell } from "@/three/terrain/terrain-cell";
import { createEndgameFixture } from "./fixture";
it("lays out explored land under the spires the veil plays from", () => {
  const a = createEndgameFixture();
  expect(a.request.cells).toHaveLength(320);
  for (const hex of nonEmpty(a.spires)) {
    expect(isExploredCell(a.request.cells.find((p) => p.col === hex.col && p.row === hex.row))).toBe(true);
  }
});
