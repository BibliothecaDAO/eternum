import { expect, it } from "vitest";
import { resolveArmyVisibilityBoundsDecision } from "./army-visibility";

const bounds = { minCol: 0, maxCol: 48, minRow: 0, maxRow: 48 };
const visibleBy = (by: "destination" | "source") => ({ shouldRemainVisible: true, visibleBy: by });
const hidden = { shouldRemainVisible: false, visibleBy: "none" };

it("keeps a moving army visible by its destination, else by its source, inside bounds that include their edges", () => {
  for (const [destination, source, decision] of [
    [{ col: 12, row: 9 }, { col: 99, row: 99 }, visibleBy("destination")],
    [{ col: 24, row: 24 }, { col: -10, row: -10 }, visibleBy("destination")],
    [{ col: 0, row: 0 }, undefined, visibleBy("destination")],
    [{ col: 48, row: 48 }, undefined, visibleBy("destination")],
    [{ col: 99, row: 99 }, { col: 10, row: 10 }, visibleBy("source")],
    [{ col: 64, row: 64 }, { col: 48, row: 20 }, visibleBy("source")],
    [{ col: 64, row: 64 }, { col: 0, row: 48 }, visibleBy("source")],
    [{ col: 99, row: 99 }, { col: 80, row: 80 }, hidden],
    [{ col: 64, row: 64 }, { col: 60, row: 60 }, hidden],
    [{ col: 99, row: 99 }, undefined, hidden],
  ] as const) {
    expect(
      resolveArmyVisibilityBoundsDecision({ destination, bounds, source }),
      JSON.stringify({ destination, source }),
    ).toEqual(decision);
  }
});
