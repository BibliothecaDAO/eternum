import { expect, it } from "vitest";

import { hudLook } from "../hud-look";
import { row } from "../ui-node";
import { plateOf } from "./plate";

const look = hudLook("frontier", false);
const plate = plateOf(look);
const press = () => {};
const pressed = row([], { element: { tag: "button", press } });

it("lights under the pointer only where a press does something", () => {
  const lights = (...drawn: Parameters<typeof plate>) => plate(...drawn).hover !== undefined;
  expect(lights(pressed, { face: "quiet" })).toBe(true);
  expect(lights(row([]), { face: "quiet" })).toBe(false);
  expect(lights(pressed, { face: "quiet", chosen: true })).toBe(false);
  expect(lights(pressed, { off: true })).toBe(false);
});
