import { expect, it } from "vitest";
import { dragPlots } from "./plot-drag";

const a = { col: 10, row: 11 };
const b = { col: 11, row: 11 };
const c = { col: 12, row: 11 };

it("takes each free plot the drag passes, once, in the order it passed them", () => {
  expect(dragPlots([a], b, true)).toEqual([a, b]);
  expect(dragPlots([a, b], c, true)).toEqual([a, b, c]);
  expect(dragPlots([a, b, c], c, true)).toEqual([a, b, c]);
  expect(dragPlots([a, b, c], a, true)).toEqual([a, b, c]);
});

it("passes over a plot that is not free", () => {
  expect(dragPlots([a], b, false)).toEqual([a]);
});

it("drops the last plot when the drag goes back onto the one before it", () => {
  expect(dragPlots([a, b, c], b, true)).toEqual([a, b]);
  expect(dragPlots([a, b], a, true)).toEqual([a]);
});
