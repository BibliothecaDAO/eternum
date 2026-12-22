import { expect, it } from "vitest";

import { hudLook } from "../hud-look";
import { kitOf } from "../ui-kit";
import { row, type UiBox, type UiText } from "../ui-node";

const { rising } = kitOf(hudLook("frontier", false));
const figure = row([], { key: "wheat", width: 80, height: 28 });
const amountAt = (share: number) => (rising(figure, "+240", share) as UiBox).children[1] as UiText;

it("climbs over its figure, whole in the middle and gone at the end", () => {
  expect(amountAt(0.5)).toMatchObject({ text: "+240", offset: [0, -27] });
  expect(amountAt(0.5).color[3]).toBe(1);
  expect(amountAt(1).color[3]).toBe(0);
});

it("takes no more room than the figure it stands on", () => {
  expect(rising(figure, "+240", 0.5)).toMatchObject({ key: "wheat", width: 80, height: 28 });
});
