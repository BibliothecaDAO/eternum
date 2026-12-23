import { expect, it } from "vitest";

import { hudLook } from "../hud-look";
import { kitOf } from "../ui-kit";
import { row, type UiText } from "../ui-node";

const look = hudLook("frontier", false);
const wordsAt = (strength: number) => kitOf(look).floating("-1,200", "bad", { strength }).children[0] as UiText;

it("says the words in the tint, at the size of the match's largest figures", () => {
  expect(wordsAt(1)).toMatchObject({ text: "-1,200", color: look.tone.bad });
  expect(wordsAt(1).style.size).toBe(look.type.hero.size);
});

it("fades the letters and their dark edge together", () => {
  expect(wordsAt(0.5).color[3]).toBe(0.5);
  expect(wordsAt(0.5).style.glow!.map(({ color }) => color[3])).toEqual([0.5, 0.5]);
  expect(wordsAt(0).color[3]).toBe(0);
});

const figure = row([], { key: "wheat", width: 80, height: 28 });
const over = (share: number, still = false) => kitOf(look).floating("+240", "ink", { over: figure, share, still });
const amountAt = (share: number) => over(share).children[1] as UiText;

it("climbs over the figure it stands on, whole in the middle and gone at the end", () => {
  expect(amountAt(0.5)).toMatchObject({ text: "+240", offset: [0, -27] });
  expect(amountAt(0.5).color[3]).toBe(1);
  expect(amountAt(1).color[3]).toBe(0);
});

it("stands where it appeared for a player who wants less motion", () => {
  const offsets = [0.2, 0.5, 0.9].map((share) => (over(share, true).children[1] as UiText).offset);
  expect(offsets).toEqual([
    [0, -20],
    [0, -20],
    [0, -20],
  ]);
});

it("takes no more room than the figure it stands on", () => {
  expect(over(0.5)).toMatchObject({ key: "wheat", width: 80, height: 28 });
});
