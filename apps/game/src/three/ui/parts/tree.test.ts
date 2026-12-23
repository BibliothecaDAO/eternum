import { beforeAll, expect, it } from "vitest";

import { giveTestPageAnInterfaceSurface } from "@/testing/interface-surface";

import { APP_LOOK } from "../ui-look";
import { column, text, type UiBox, type UiNode } from "../ui-node";
import { treeOf, type TreeOptions } from "./tree";

beforeAll(giveTestPageAnInterfaceSurface);

const tree = treeOf(APP_LOOK);
const card = (height: number): UiNode => column([], { height });
const head = (word: string): UiNode => text(word, APP_LOOK.type.label, APP_LOOK.tone.ink);
const OPTIONS: Omit<TreeOptions, "direction" | "width"> = {
  ranks: [
    { key: "first", head: head("First") },
    { key: "second", head: head("Second") },
  ],
  lanes: [
    { key: "left", head: head("Left") },
    { key: "right", head: head("Right") },
  ],
  cards: [
    { key: "a", rank: "first", lane: "left", card: card(40) },
    { key: "b", rank: "first", lane: "left", card: card(60) },
    { key: "c", rank: "second", lane: "left", card: card(40) },
    { key: "d", rank: "second", lane: "right", card: card(40) },
  ],
  links: [
    { from: "a", to: "c", state: "done" },
    { from: "b", to: "c", state: "ready" },
    { from: "c", to: "d", state: "locked" },
  ],
};

const placesIn = (drawn: UiBox) =>
  Object.fromEntries(
    drawn.children.flatMap((node) => {
      if (node.kind !== "box" || node.key === undefined) return [];
      const [x, y] = node.offset!;
      return [[node.key, { x, y, width: node.width!, height: node.height! }]];
    }),
  );
const linesIn = (drawn: UiBox) =>
  drawn.children.flatMap((node) =>
    node.kind === "image" ? [{ svg: decodeURIComponent(node.url), at: node.offset!, height: node.height }] : [],
  );

it("stacks the ranks downwards, a lane beside a lane", () => {
  const { a, b, c, d } = placesIn(tree({ ...OPTIONS, direction: "down", width: 360 }));
  expect(b!.y).toBe(a!.y + a!.height + 10);
  expect(c!.y).toBeGreaterThan(b!.y + b!.height);
  expect(d!.y).toBe(c!.y);
  expect(d!.x).toBeGreaterThanOrEqual(c!.x + c!.width);
  expect(d!.x + d!.width).toBeLessThanOrEqual(360);
});

it("runs the ranks across, a lane under a lane", () => {
  const { a, c, d } = placesIn(tree({ ...OPTIONS, direction: "across", width: 1000 }));
  expect(c!.x).toBeGreaterThan(a!.x + a!.width);
  expect(d!.x).toBe(c!.x);
  expect(d!.y).toBeGreaterThan(c!.y + c!.height);
  expect(d!.x + d!.width).toBeLessThanOrEqual(1000);
});

it("draws a line from each card to the one it opens, behind the cards, its state told apart", () => {
  const drawn = tree({ ...OPTIONS, direction: "down", width: 360 });
  const [done, ready, locked] = linesIn(drawn);
  expect(done!.svg).toContain("stroke-dasharray='none'");
  expect(done!.svg).toContain("<circle");
  expect(ready!.svg).not.toContain("stroke-dasharray='none'");
  expect(locked!.svg).not.toContain("<circle");
  expect(new Set([done, ready, locked].map(({ svg }) => /stroke='([^']+)'/.exec(svg)![1])).size).toBe(3);
  const { b, c } = placesIn(drawn);
  expect(ready!.at[1] + 6).toBe(b!.y + b!.height);
  expect(ready!.at[1] + ready!.height - 6).toBe(c!.y);
  const kinds = drawn.children.map((node) => (node.kind === "image" ? "line" : node.key ? "card" : "head"));
  expect(kinds.lastIndexOf("line")).toBeLessThan(kinds.indexOf("card"));
});

it("tells the rank a player is at from the ones past it", () => {
  const ranks = [
    { key: "first", head: head("First"), state: "own" as const },
    { key: "second", head: head("Second"), state: "locked" as const },
  ];
  for (const direction of ["down", "across"] as const) {
    const grounds = tree({ ...OPTIONS, ranks, direction, width: 1000 }).children.flatMap((node) => {
      const inside = node.kind === "box" ? node.children[0] : undefined;
      return inside?.kind === "box" && inside.paint?.border ? [inside.paint] : [];
    });
    expect(grounds).toHaveLength(2);
    expect(grounds[0]!.border).not.toEqual(grounds[1]!.border);
    expect(grounds[0]!.fill).not.toEqual(grounds[1]!.fill);
  }
});

it("refuses a line to a card it does not hold", () => {
  const links = [{ from: "a", to: "gone", state: "done" as const }];
  expect(() => tree({ ...OPTIONS, links, direction: "down", width: 360 })).toThrow("no card gone");
});
