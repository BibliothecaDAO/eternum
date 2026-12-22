import { expect, it } from "vitest";

import { hudLook } from "../hud-look";
import { kitOf } from "../ui-kit";
import { row } from "../ui-node";

const look = hudLook("frontier", false);
const { plate } = kitOf(look);
const press = () => {};
const pressed = row([], { element: { tag: "button", press } });

it("stands as a panel until told otherwise", () => {
  expect(plate(row([])).paint).toEqual(look.panel.face);
});

it("lights under the pointer only when it can be pressed and is not already chosen", () => {
  expect(plate(row([]), { face: "plain" }).hover).toBeUndefined();
  expect(plate(pressed, { face: "plain" }).hover).toEqual({ fill: look.hover });
  expect(plate(pressed, { face: "plain", chosen: true }).hover).toBeUndefined();
});

it("fills whole with the chosen colour, a panel's shading gone", () => {
  const { fill, fillTo, border } = plate(pressed, { chosen: true, edge: "gold", edgeWidth: 2 }).paint!;
  expect([fill, fillTo, border]).toEqual([look.chosen, undefined, look.tone.gold]);
});

it("is round by its shorter side, and refuses to guess one", () => {
  expect(plate(row([], { width: 60, height: 40 }), { corner: "round" }).paint!.radius).toBe(20);
  expect(() => plate(row([]), { corner: "round" })).toThrow("A round plate needs a width or a height");
});
