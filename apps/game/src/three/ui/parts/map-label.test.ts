import { expect, it } from "vitest";

import { hudLook } from "../hud-look";
import type { UiBox, UiNode } from "../ui-node";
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
  expect(plain.fill).toEqual(look.panel.face.fill);
  expect(washed.fill).not.toEqual(plain.fill);
});

it("bars an opened plate's side in its colour, selected or not", () => {
  const fills = (selected: boolean) =>
    boxesIn(opened([], { tint: own, height: 32, selected })).filter(({ paint }) => paint?.fill === own);
  expect([fills(false).length, fills(true).length]).toEqual([1, 1]);
});
