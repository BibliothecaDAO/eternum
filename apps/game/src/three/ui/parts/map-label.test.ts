import { drawPart } from "@/testing/drawn-part";
import { expect, it } from "vitest";

import { hudLook } from "../hud-look";
import { text, type UiBox, type UiNode } from "../ui-node";
import { mapLabelOf } from "./map-label";

const look = hudLook("frontier", false);
const { disc, opened, tag } = mapLabelOf(look);
const own = look.tone.own;

const boxesIn = (node: UiNode): UiBox[] => (node.kind === "box" ? [node, ...node.children.flatMap(boxesIn)] : []);
const bordersOf = (node: UiNode) => boxesIn(node).flatMap(({ paint }) => (paint?.border ? [paint] : []));

it("rings a disc in its side's colour, dashed when told, and in the selection's when selected", () => {
  const pin = { iconUrl: "/icon.png", tint: own };
  expect(bordersOf(disc(pin)).map(({ border, borderDash }) => [border, borderDash])).toEqual([[own, undefined]]);
  expect(bordersOf(disc({ ...pin, dashed: true }))[0]!.borderDash).toBeDefined();
  expect(bordersOf(disc({ ...pin, selected: true })).map(({ border }) => border)).toEqual([
    look.tone.bright,
    look.tone.bright,
  ]);
});

it("washes a tag's ground with its colour only when told", () => {
  const plain = tag([], { tint: own, height: 18 }).paint!;
  const washed = tag([], { tint: own, height: 18, washed: true }).paint!;
  expect([plain.border, washed.border]).toEqual([own, own]);
  expect(plain.fill).toEqual(look.tone.raised);
  expect(washed.fill).not.toEqual(plain.fill);
});

it("bars an opened plate's side in its colour, selected or not", () => {
  const fills = (selected: boolean) =>
    boxesIn(opened([], { tint: own, height: 32, selected })).filter(({ paint }) => paint?.fill === own);
  expect([fills(false).length, fills(true).length]).toEqual([1, 1]);
});

it("leaves an opened plate's words the same room at both ends, its side's bar counted", () => {
  const plate = opened([], { tint: own, height: 32 });
  const [, right, , left] = plate.pad!;
  const [bar] = boxesIn(plate).filter(({ paint }) => paint?.fill === own);
  expect(left! + bar!.width! + plate.gap!).toBe(right);
});

it.each([1, 3, 5])("keeps the words of an opened plate of %i rows off its rim", (count) => {
  const rows = Array.from({ length: count }, () => text("80/240", look.type.body, look.tone.ink));
  const { surface, clear } = drawPart(look, opened(rows, { tint: own, height: count * 24 }));
  expect(surface.textContent).toContain("80/240");
  expect(surface.querySelector<HTMLElement>("[data-over-frame]")?.dataset.overFrame).toBeUndefined();
  clear();
});
