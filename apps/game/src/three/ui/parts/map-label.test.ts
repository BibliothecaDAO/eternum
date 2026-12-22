import { expect, it } from "vitest";

import { hudLook } from "../hud-look";
import type { UiBox, UiNode } from "../ui-node";
import { mapLabelsOf } from "./map-label";

const look = hudLook("frontier", false);
const { mapDisc, mapPlate, mapTag } = mapLabelsOf(look);
const own = look.tone.own;

const boxesIn = (node: UiNode): UiBox[] => (node.kind === "box" ? [node, ...node.children.flatMap(boxesIn)] : []);
const bordersOf = (node: UiNode) => boxesIn(node).flatMap(({ paint }) => (paint?.border ? [paint] : []));

it("rings a disc in its side's colour, dashed when told, and in the selection's when selected", () => {
  const disc = { iconUrl: "/icon.png", tint: own };
  expect(bordersOf(mapDisc(disc)).map(({ border, borderDash }) => [border, borderDash])).toEqual([[own, undefined]]);
  expect(bordersOf(mapDisc({ ...disc, dashed: true }))[0]!.borderDash).toBeDefined();
  expect(bordersOf(mapDisc({ ...disc, selected: true })).map(({ border }) => border)).toEqual([
    look.tone.bright,
    look.tone.bright,
  ]);
});

it("washes a tag's ground with its colour only when told", () => {
  const plain = mapTag([], { tint: own, height: 18 }).paint!;
  const washed = mapTag([], { tint: own, height: 18, washed: true }).paint!;
  expect([plain.border, washed.border]).toEqual([own, own]);
  expect(plain.fill).toEqual(look.panel.face.fill);
  expect(washed.fill).not.toEqual(plain.fill);
});

it("bars an opened plate's side in its colour, selected or not", () => {
  const fills = (selected: boolean) =>
    boxesIn(mapPlate([], { tint: own, height: 32, selected })).filter(({ paint }) => paint?.fill === own);
  expect([fills(false).length, fills(true).length]).toEqual([1, 1]);
});
