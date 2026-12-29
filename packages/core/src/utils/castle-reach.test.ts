import { describe, expect, it } from "vitest";
import { BUILDINGS_CENTER } from "@bibliothecadao/types";
import { buildablePlotCount, buildableRadius, nearestPlot } from "./castle-reach";

describe("castle reach", () => {
  it("adds one ring of plots per castle level, as the contract's path limit does", () => {
    expect([0, 1, 2, 3].map(buildableRadius)).toEqual([1, 2, 3, 4]);
    expect([0, 1, 2, 3].map(buildablePlotCount)).toEqual([6, 18, 36, 60]);
  });
});

describe("the plot nearest the castle", () => {
  const [col, row] = BUILDINGS_CENTER;
  const left = { col: col - 1, row };
  const right = { col: col + 1, row };
  const far = { col: col + 3, row };

  it("is found whatever order the plots come in, and is none when there is no plot", () => {
    expect(nearestPlot([far, right])).toEqual(right);
    expect(nearestPlot([right, far])).toEqual(right);
    expect(nearestPlot([])).toBeUndefined();
  });

  it("prefers the front of the Castle for ties, then the middle and then the left", () => {
    const above = { col, row: row - 1 };
    expect(nearestPlot([right, left])).toEqual(left);
    const below = { col, row: row + 1 };
    expect(nearestPlot([above, below, right, left])).toEqual(below);
    expect(nearestPlot([above, below, right])).toEqual(below);
    expect(nearestPlot([above, below])).toEqual(below);
    expect(nearestPlot([far, above])).toEqual(above);
  });
});
