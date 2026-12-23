import { expect, it } from "vitest";

import { giveTestPageAnInterfaceSurface } from "@/testing/interface-surface";

import { UiLayout } from "./ui-layout";
import { column, row, type UiBox } from "./ui-node";

giveTestPageAnInterfaceSurface();

const block = () => row([], { width: 10, height: 20 });
const topsIn = (box: UiBox) =>
  new UiLayout(
    () => ({ first: 0, held: null }),
    () => box,
  )
    .place(box, 0, 0, 100, 100)
    .children.map(({ y }) => y);

it.each([
  ["start", [0, 30]],
  ["center", [25, 55]],
  ["end", [50, 80]],
  ["between", [0, 80]],
] as const)("stands a column's children at its %s when it is taller than they are", (justify, tops) => {
  expect(topsIn(column([block(), block()], { height: 100, gap: 10, justify }))).toEqual(tops);
});

it("starts a column at its top when its children are taller than it is", () => {
  expect(topsIn(column([block(), block()], { height: 30, justify: "center" }))).toEqual([0, 20]);
});
