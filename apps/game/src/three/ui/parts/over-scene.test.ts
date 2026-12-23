import { beforeEach, expect, it } from "vitest";

import { giveTestPageAnInterfaceSurface } from "@/testing/interface-surface";

import { sizeWithin } from "../ui-layout";
import { bigButton, bigTitle } from "../ui-kit";
import type { UiElement, UiMove, UiNode } from "../ui-node";

beforeEach(giveTestPageAnInterfaceSurface);

const LETTER = 8;
const widthOf = (word: string, phone: boolean) =>
  sizeWithin(bigButton({ word, press: () => {} }, { phone }), Infinity).width;

it.each([true, false])("keeps the gold button's usual width until its word needs more (phone: %s)", (phone) => {
  const usual = widthOf("Play", phone);
  expect(widthOf("Enter", phone)).toBe(usual);
  const letters = Math.ceil(usual / LETTER);
  expect(widthOf("W".repeat(letters), phone)).toBe(letters * LETTER + 56);
});

const pressedPartOf = (node: UiNode): UiElement | undefined => {
  if (node.element?.tag === "button") return node.element;
  if (node.kind !== "box") return undefined;
  return node.children.map(pressedPartOf).find((found) => found !== undefined);
};

it("shows the gold button waiting while it has nothing to do yet, off when turned off, and ready once it has", () => {
  const go = () => {};
  const [waiting, off, ready] = [{ press: null }, { press: null, disabled: true }, { press: go }].map((state) =>
    pressedPartOf(bigButton({ word: "Begin", ...state }, { phone: true })),
  );
  expect(waiting).toMatchObject({ attributes: { disabled: "", "aria-busy": "true" } });
  expect(waiting!.press).toBeUndefined();
  expect(off!.press).toBeUndefined();
  expect(off!.attributes).toEqual({ disabled: "" });
  expect(ready!.press).toBe(go);
  expect(ready!.attributes).toBeUndefined();
});

const viewsOf = (node: UiNode): (() => UiMove | null)[] =>
  node.kind === "box" ? [...(node.view ? [node.view] : []), ...node.children.flatMap(viewsOf)] : [];

const movesAt = (passed: number, isStill = false) =>
  viewsOf(
    bigTitle("Victory", {
      bursts: true,
      pageWidth: 390,
      notes: [],
      lastsMs: 1_500,
      passedMs: () => passed,
      isStill: () => isStill,
    }),
  ).map((view) => view());

it("opens a bursting title's ring as its word drops in, then fades the whole", () => {
  const [whole, ring, word] = movesAt(0);
  expect(whole).toMatchObject({ strength: 1 });
  expect(ring).toMatchObject({ scale: 0.15, strength: 1 });
  expect(word).toMatchObject({ y: -40, strength: 0 });
  expect(movesAt(700).slice(1)).toMatchObject([
    { scale: 1, strength: 0 },
    { y: 0, strength: 1 },
  ]);
  expect(movesAt(1_500)[0]).toMatchObject({ strength: 0 });
});

it("stands a bursting title still, with no ring, for a player who wants less motion", () => {
  expect(movesAt(0, true)).toEqual([{ x: 0, y: 0, scale: 1, strength: 1 }, null, { x: 0, y: 0, scale: 1 }]);
});
