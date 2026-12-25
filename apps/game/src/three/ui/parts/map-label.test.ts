import { drawPart } from "@/testing/drawn-part";
import { expect, it } from "vitest";

import { words } from "@/ui/design-system/kit/words";

import { hudLook } from "../hud-look";
import { row, text, type UiBox, type UiNode } from "../ui-node";
import { mapLabelOf } from "./map-label";

const look = hudLook("frontier", false);
const { disc, opened, refusal, tag, warning } = mapLabelOf(look);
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

it("keeps a picked plate as dark as the others and rings it in gold", () => {
  const paint = (selected: boolean) => opened([], { tint: own, height: 32, selected }).paint!;
  expect(paint(true).rendered).toEqual(look.surface.block.rest.rendered);
  expect([paint(true).border, paint(false).border]).toEqual([look.tone.gold, look.surface.block.rest.border]);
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

it.each([
  ["warning", warning],
  ["refusal", refusal],
])("keeps a long %s inside its pill", (_, pillSaying) => {
  const said = words.spire.commits("1,498 Knights", "2h 56m");
  const { surface, clear } = drawPart(look, row([pillSaying(said)]));
  expect(surface.textContent).toContain(said);
  expect(surface.querySelector<HTMLElement>("[data-over-frame]")?.dataset.overFrame).toBeUndefined();
  clear();
});
