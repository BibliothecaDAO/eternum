import { expect, it } from "vitest";

import { hudLook } from "../hud-look";
import { kitOf } from "../ui-kit";
import type { UiBox, UiText } from "../ui-node";

const { floating } = kitOf(hudLook("frontier", true));
const lettersOf = (box: UiBox) => (box.children as UiText[]).map(({ text, style }) => ({ text, size: style.size }));

it("writes what was won over its name, larger than a loss", () => {
  const [loss] = lettersOf(floating("-102", "bad"));
  const [won, name] = lettersOf(floating("+487", "gold", { of: "Labor" }));
  expect([loss!.text, won!.text, name!.text]).toEqual(["-102", "+487", "Labor"]);
  expect(won!.size).toBeGreaterThan(loss!.size);
  expect(name!.size).toBe(loss!.size);
});
