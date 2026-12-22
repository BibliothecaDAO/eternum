import { expect, it } from "vitest";

import { hudLook } from "../hud-look";
import { kitOf } from "../ui-kit";
import { row } from "../ui-node";

const look = hudLook("frontier", false);
const { plate } = kitOf(look);
const press = () => {};
const pressed = row([], { element: { tag: "button", press } });

it("stands as a panel until told otherwise", () => {
  expect(plate(row([])).paint).toEqual(look.surface.sheet.rest);
});

it("lights under the pointer only when it can be pressed and is not already chosen", () => {
  expect(plate(row([]), { face: "plain" }).hover).toBeUndefined();
  expect(plate(pressed, { face: "plain" }).hover).toBe(look.surface.quiet.hover);
  expect(plate(pressed, { face: "plain", chosen: true }).hover).toBeUndefined();
});

it("takes its face's chosen drawing, with the edge it is given", () => {
  const { tile, border, borderWidth } = plate(pressed, { chosen: true, edge: "gold", edgeWidth: 2 }).paint!;
  expect([tile, border, borderWidth]).toEqual([look.surface.sheet.chosen.tile, look.tone.gold, 2]);
});

it("is round by its shorter side, and refuses to guess one", () => {
  expect(plate(row([], { width: 60, height: 40 }), { corner: "round" }).paint!.radius).toBe(20);
  expect(() => plate(row([]), { corner: "round" })).toThrow("A round plate needs a width or a height");
});
