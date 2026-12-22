import { expect, it } from "vitest";

import { hudLook } from "../hud-look";
import { kitOf } from "../ui-kit";
import type { UiText } from "../ui-node";

const look = hudLook("frontier", false);
const wordsAt = (strength: number) => kitOf(look).floating("-1,200", "bad", strength).children[0] as UiText;

it("says the words in the tint, at the size of the match's largest figures", () => {
  expect(wordsAt(1)).toMatchObject({ text: "-1,200", color: look.tone.bad });
  expect(wordsAt(1).style.size).toBe(look.type.hero.size);
});

it("fades the letters and their dark edge together", () => {
  expect(wordsAt(0.5).color[3]).toBe(0.5);
  expect(wordsAt(0.5).style.glow!.map(({ color }) => color[3])).toEqual([0.5, 0.5]);
  expect(wordsAt(0).color[3]).toBe(0);
});
