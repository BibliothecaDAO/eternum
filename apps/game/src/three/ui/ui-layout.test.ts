import { expect, it } from "vitest";

import { giveTestPageAnInterfaceSurface } from "@/testing/interface-surface";

import { UiLayout } from "./ui-layout";
import { APP_LOOK } from "./ui-look";
import { column, row, text, type UiBox } from "./ui-node";

giveTestPageAnInterfaceSurface();

const block = () => row([], { width: 10, height: 20 });
const topsIn = (height: number, box: UiBox) =>
  new UiLayout(
    () => ({ first: 0, held: null }),
    () => box,
  )
    .place(box, 0, 0, 100, height)
    .children.map(({ y }) => y);

it.each([
  ["start", [0, 30]],
  ["center", [25, 55]],
  ["end", [50, 80]],
  ["between", [0, 80]],
] as const)("stands a column's children at its %s when it is taller than they are", (justify, tops) => {
  expect(topsIn(100, column([block(), block()], { height: 100, gap: 10, justify }))).toEqual(tops);
});

it("starts a column at its top when its children are taller than it is", () => {
  expect(topsIn(30, column([block(), block()], { height: 30, justify: "center" }))).toEqual([0, 20]);
});

it.each([
  ["a one-line title", "Seven wide words here", 1, 100],
  ["a title's longest word", "Extraordinarily wide", 2, 90],
])("draws %s whole in smaller letters where the usual ones would be cut", (_, words, lines, width) => {
  const { heading } = APP_LOOK.type;
  const title = text(words, heading, APP_LOOK.tone.ink, { lines, leastSize: 6 });
  const layout = new UiLayout(
    () => ({ first: 0, held: null }),
    () => title,
  );
  const placed = layout.place(title, 0, 0, width, 40);
  expect(placed.lines.join(" ")).toBe(words);
  expect(placed.node.kind === "text" && placed.node.style.size < heading.size).toBe(true);
  expect(layout.place(title, 0, 0, 1_000, 40).node).toBe(title);
});

it.each([90, 110, 130, 150])(
  "writes a title of four words in no more than its two lines, none cut, in %i px",
  (room) => {
    const words = "Seven wide words here";
    const title = text(words, APP_LOOK.type.heading, APP_LOOK.tone.ink, {
      lines: 2,
      leastSize: 40,
      leastBrokenSize: 4,
    });
    const { lines } = new UiLayout(
      () => ({ first: 0, held: null }),
      () => title,
    ).place(title, 0, 0, room, 100);
    expect(lines.length).toBeLessThanOrEqual(2);
    expect(lines.join(" ")).toBe(words);
  },
);

it("keeps a title of two words on one line while its letters stay readable, and breaks it only then", () => {
  const { heading } = APP_LOOK.type;
  const title = text("Seven boards", heading, APP_LOOK.tone.ink, { lines: 2, leastSize: heading.size - 4 });
  const layout = new UiLayout(
    () => ({ first: 0, held: null }),
    () => title,
  );
  const whole = layout.measure(title, Infinity).width;
  expect(layout.place(title, 0, 0, whole * 0.85, 60).lines).toEqual(["Seven boards"]);
  expect(layout.place(title, 0, 0, whole * 0.6, 60).lines).toEqual(["Seven", "boards"]);
});
