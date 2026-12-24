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

it("cuts a label's hexagon in its owner's colour, dashed when told, and rings it when selected", () => {
  const pin = { iconUrl: "/icon.png", tint: own };
  expect(bordersOf(disc(pin)).map(({ border, borderDash }) => [border, borderDash])).toEqual([[own, undefined]]);
  expect(bordersOf(disc({ ...pin, dashed: true }))[0]!.borderDash).toBeDefined();
  expect(bordersOf(disc({ ...pin, selected: true })).map(({ border }) => border)).toEqual([look.tone.bright, own]);
  expect(bordersOf(disc({ ...pin, selected: true })).map(({ hexagon }) => hexagon)).toEqual([true, true]);
});

it("washes a count's plate in its owner's colour, and leaves nobody's dark", () => {
  const ground = (plate: "washed" | "dark") => {
    const [outer, inner] = boxesIn(tag([], { tint: own, height: 24, plate }));
    expect(outer!.paint).toEqual(look.surface.block.rest);
    return inner!.paint?.fill?.slice(0, 3);
  };
  expect(ground("washed")).toEqual(own.slice(0, 3));
  expect(ground("dark")).toBeUndefined();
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
