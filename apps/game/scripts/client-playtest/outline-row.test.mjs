import { expect, it } from "vitest";

import { outlineAcross } from "./outline-row.mjs";

const ARROW = "polygon(0px 0px, 80px 0px, 100px 40px, 80px 80px, 0px 80px, 20px 40px)";

it("reads where a plate's own outline begins and ends on a row, not its rectangle", () => {
  expect(outlineAcross(ARROW, 40)).toEqual({ left: 20, right: 100 });
  expect(outlineAcross(ARROW, 20)).toEqual({ left: 10, right: 90 });
  expect(outlineAcross(ARROW, 0)).toEqual({ left: 0, right: 80 });
});

it("says nothing for a control with no outline, or a row beyond it", () => {
  expect(outlineAcross("none", 40)).toBeNull();
  expect(outlineAcross(ARROW, 90)).toBeNull();
});
