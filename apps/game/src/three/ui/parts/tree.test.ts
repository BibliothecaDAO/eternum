import { beforeAll, expect, it } from "vitest";

import { giveTestPageAnInterfaceSurface } from "@/testing/interface-surface";

import { APP_LOOK } from "../ui-look";
import { column, text, type UiNode } from "../ui-node";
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
