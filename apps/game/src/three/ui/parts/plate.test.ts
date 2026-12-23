import { expect, it } from "vitest";

import { hudLook } from "../hud-look";
import { row } from "../ui-node";
import { plateOf } from "./plate";

const look = hudLook("frontier", false);
const plate = plateOf(look);
const press = () => {};
const pressed = row([], { element: { tag: "button", press } });

it("stands as a panel until told otherwise", () => {
  expect(plate(row([])).paint).toEqual(look.surface.sheet.rest);
});

it("lights under the pointer only when it can be pressed and is not already chosen", () => {
  expect(plate(row([]), { face: "quiet" }).hover).toBeUndefined();
  expect(plate(pressed, { face: "quiet" }).hover).toBe(look.surface.quiet.hover);
  expect(plate(pressed, { face: "quiet", chosen: true }).hover).toBeUndefined();
});

it("takes its face's chosen drawing, with the edge it is given", () => {
  const { rendered, border, borderWidth } = plate(pressed, { chosen: true, edge: "gold", edgeWidth: 2 }).paint!;
  expect([rendered, border, borderWidth]).toEqual([look.surface.sheet.chosen.rendered, look.tone.gold, 2]);
});

it("is round by its shorter side, and refuses to guess one", () => {
  expect(plate(row([], { width: 60, height: 40 }), { face: "round" }).paint!.radius).toBe(20);
  expect(() => plate(row([]), { face: "round" })).toThrow("A round plate needs a width or a height");
});

it("draws nothing at rest when it is bare, and gold once chosen", () => {
  const { rendered, border, fill } = plate(pressed, { face: "bare" }).paint!;
  expect([rendered, border, fill]).toEqual([undefined, undefined, undefined]);
  expect(plate(pressed, { face: "bare" }).hover!.fill).toEqual(look.hover);
  expect(plate(pressed, { face: "bare", chosen: true }).paint!.fill).toEqual(look.surface.tab.rest.fill);
});

it("stands grey and takes no light while it is off", () => {
  const off = plate(pressed, { off: true });
  expect(off.paint!.letters).toBe(look.surface.sheet.off.letters);
  expect(off.hover).toBeUndefined();
});

it("keeps its long pointed drawing at any height once it is asked to", () => {
  expect(look.surface.secondary.rest.rendered!.tall).toBeDefined();
  const { paint, hover } = plate(pressed, { face: "button", pointed: true });
  expect([paint!.rendered!.tall, hover!.rendered!.tall, paint!.pressed!.rendered!.tall]).toEqual([
    undefined,
    undefined,
    undefined,
  ]);
  expect(paint!.rendered!.url).toBe(look.surface.secondary.rest.rendered!.url);
});
