import { expect, it } from "vitest";

import { hudLook } from "../hud-look";
import { kitOf } from "../ui-kit";
import { row } from "../ui-node";

const look = hudLook("frontier", false);
const { plate } = kitOf(look);
const press = () => {};
const pressed = row([], { element: { tag: "button", press } });

it("stands as a panel until told otherwise", () => {
  expect(plate(row([])).paint).toEqual(look.surface.card.rest);
});

it("lights under the pointer only when it can be pressed and is not already chosen", () => {
  expect(plate(row([]), { face: "quiet" }).hover).toBeUndefined();
  expect(plate(pressed, { face: "quiet" }).hover).toBe(look.surface.quiet.hover);
  expect(plate(pressed, { face: "quiet", chosen: true }).hover).toBeUndefined();
});

it("takes its face's chosen drawing, with the edge it is given", () => {
  const { tile, border, borderWidth } = plate(pressed, { chosen: true, edge: "gold", edgeWidth: 2 }).paint!;
  expect([tile, border, borderWidth]).toEqual([look.surface.card.chosen.tile, look.tone.gold, 2]);
});

it("is round by its shorter side, and refuses to guess one", () => {
  expect(plate(row([], { width: 60, height: 40 }), { face: "round" }).paint!.radius).toBe(20);
  expect(() => plate(row([]), { face: "round" })).toThrow("A round plate needs a width or a height");
});

it("draws nothing at rest when it is bare, and gold once chosen", () => {
  const { tile, disc, fill } = plate(pressed, { face: "bare" }).paint!;
  expect([tile, disc, fill]).toEqual([undefined, undefined, undefined]);
  expect(plate(pressed, { face: "bare" }).hover!.fill).toEqual(look.hover);
  expect(plate(pressed, { face: "bare", chosen: true }).paint!.tile).toEqual(look.surface.tab.rest.tile);
});

it("stands grey and takes no light while it is off", () => {
  const off = plate(pressed, { off: true });
  expect(off.paint!.tile).toBe(look.surface.card.off.tile);
  expect(off.hover).toBeUndefined();
});
