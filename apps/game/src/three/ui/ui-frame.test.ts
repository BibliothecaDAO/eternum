import { expect, it } from "vitest";

import { drawPart } from "@/testing/drawn-part";

import { APP_LOOK } from "./ui-look";
import { column, image, row, stack, text, type UiBox, type UiNode, type UiPaint } from "./ui-node";

const { surface, type, tone, disc } = APP_LOOK;

const overIn = (node: UiNode): string | undefined => {
  const { surface: page, clear } = drawPart(APP_LOOK, stack([node], { width: 400, height: 400 }));
  const over = page.dataset.overFrame ?? page.querySelector<HTMLElement>("[data-over-frame]")?.dataset.overFrame;
  clear();
  return over;
};

const WORD = "Settings";
const SIGN = image("/images/sign.webp", 40);
const word = text(WORD, type.label, tone.ink);
const framed = (paint: UiPaint, inside: UiNode, box: Partial<UiBox>): UiBox =>
  row([inside], { width: 160, height: 60, paint, ...box });

it("lets a word and a picture stand in the middle of any piece", () => {
  const middle = { align: "center", justify: "center" } as const;
  for (const paint of [surface.secondary.rest, surface.play.rest, surface.card.rest, disc.button.rest])
    expect(overIn(framed(paint, word, middle))).toBeUndefined();
  expect(overIn(framed(surface.secondary.rest, SIGN, middle))).toBeUndefined();
});

it("names the word that stands on a piece's lower rim", () => {
  expect(overIn(framed(surface.secondary.rest, word, { align: "end", justify: "center" }))).toBe(WORD);
  expect(overIn(framed(surface.card.rest, word, { align: "end", justify: "center", height: 120 }))).toBe(WORD);
});

it("names the word that runs out of a piece's end, and the picture that stands in its slope", () => {
  expect(overIn(framed(surface.secondary.rest, word, { align: "center", width: 50 }))).toBe(WORD);
  expect(overIn(framed(surface.secondary.rest, SIGN, { align: "center" }))).toBe("sign.webp");
});

it("lets a word stand by a chevron's point and refuses it in the notch at the other end", () => {
  const { rendered } = surface.secondary.rest;
  const chevron = { rendered: { ...rendered!, tall: undefined, tips: [40, -40] as const } };
  const at = (justify: "start" | "end") =>
    overIn(framed(chevron, word, { align: "center", justify, pad: [0, 8, 0, 8] }));
  expect([at("start"), at("end")]).toEqual([undefined, WORD]);
});

it("leaves what a list hides and what a badge carries on its own ground alone", () => {
  const listed = column([word], { pad: [60, 0, 0, 60], scroll: { maxHeight: 40 } });
  expect(overIn(framed(surface.card.rest, listed, {}))).toBeUndefined();
  const badge = row([text("1", type.badge, tone.ink)], {
    width: 20,
    height: 20,
    align: "center",
    justify: "center",
    offset: [150, -10],
    paint: { fill: tone.bad, radius: 10 },
  });
  expect(overIn(framed(surface.secondary.rest, badge, {}))).toBeUndefined();
});
