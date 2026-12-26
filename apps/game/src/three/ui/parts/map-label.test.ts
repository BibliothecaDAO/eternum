import { drawPart } from "@/testing/drawn-part";
import { expect, it } from "vitest";

import { words } from "@/ui/design-system/kit/words";

import { hudLook } from "../hud-look";
import { row, text, type UiBox, type UiNode } from "../ui-node";
import { mapLabelOf } from "./map-label";

const look = hudLook("frontier", false);
const { disc, opened, refusal, warning } = mapLabelOf(look);
const own = look.tone.own;

const boxesIn = (node: UiNode): UiBox[] => (node.kind === "box" ? [node, ...node.children.flatMap(boxesIn)] : []);

it("shows whose a thing is by its owner's colour, picked or not", () => {
  const pin = { iconUrl: "/icon.png", tint: own };
  const wearsOwn = (node: UiNode) => boxesIn(node).some(({ paint }) => paint?.border === own);
  expect([wearsOwn(disc(pin)), wearsOwn(disc({ ...pin, selected: true }))]).toEqual([true, true]);
});

it("bars an opened plate's side in its colour, selected or not", () => {
  const fills = (selected: boolean) =>
    boxesIn(opened([], { tint: own, height: 32, selected })).filter(({ paint }) => paint?.fill === own);
  expect([fills(false).length, fills(true).length]).toEqual([1, 1]);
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
  const said = words.spire.commits;
  const { surface, clear } = drawPart(look, row([pillSaying(said)]));
  expect(surface.textContent).toContain(said);
  expect(surface.querySelector<HTMLElement>("[data-over-frame]")?.dataset.overFrame).toBeUndefined();
  clear();
});
