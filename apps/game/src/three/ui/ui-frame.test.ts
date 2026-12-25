import { expect, it } from "vitest";

import { giveTestPageAnInterfaceSurface } from "@/testing/interface-surface";

import { overTheirFrame } from "./ui-frame";
import { UiLayout } from "./ui-layout";
import { APP_LOOK, APP_LOOKS } from "./ui-look";
import { column, image, row, text, type UiBox, type UiNode, type UiPaint } from "./ui-node";

const { surface, type, tone, disc } = APP_LOOKS.match;
const WORD = "Oakmoor";
const SIGN = image("/images/sign.webp", 40);
const PLATE = "plate-rest.webp";
const word = text(WORD, type.label, tone.ink);
const { rendered } = surface.secondary.rest;
const CHEVRON = { rendered: { ...rendered!, tall: undefined, tips: [40, -40] as const } };
const lowered = { ...word, offset: [0, 14] } as const;

const overIn = (paint: UiPaint, inside: UiNode, box: Partial<UiBox> = {}): string[] => {
  giveTestPageAnInterfaceSurface();
  const framed = row([inside], { align: "center", justify: "center", paint, ...box });
  const layout = new UiLayout(
    () => ({ first: 0, held: null }),
    () => column([]),
  );
  return overTheirFrame(layout.place(framed, 0, 0, box.width ?? 160, box.height ?? 40));
};

it("lets a word and a picture stand in the middle of any piece", () => {
  const paints = [surface.secondary.rest, surface.play.rest, surface.card.rest];
  expect(paints.flatMap((paint) => overIn(paint, word, { height: 60 }))).toEqual([]);
  expect(overIn(disc.button.rest, SIGN, { width: 60, height: 52 })).toEqual([]);
});

it("names the word that stands on a piece's lower rim", () => {
  expect(overIn(surface.secondary.rest, lowered)).toEqual([`${WORD} over ${PLATE}`]);
  expect(overIn(surface.card.rest, { ...word, offset: [0, 40] }, { height: 100 })).toHaveLength(1);
});

it("names the word that runs out of a piece's end, and the picture that stands in its slope", () => {
  expect(overIn(surface.secondary.rest, word, { width: 50 })).toEqual([`${WORD} over ${PLATE}`]);
  const atTheEnd = { justify: "start", height: 60 } as const;
  expect(overIn(CHEVRON, SIGN, { ...atTheEnd, pad: [0, 0, 0, 20] })).toEqual([]);
  expect(overIn(CHEVRON, SIGN, atTheEnd)).toEqual([`sign.webp over ${PLATE}`]);
});

it("lets a word stand by a chevron's point and refuses it in the notch at the other end", () => {
  const at = (justify: "start" | "end") => overIn(CHEVRON, word, { justify, pad: [0, 8, 0, 8] });
  expect([at("start"), at("end")]).toEqual([[], [`${WORD} over ${PLATE}`]]);
});

it("leaves what a list hides and what a badge carries on its own ground alone", () => {
  const listed = column([lowered], { scroll: { maxHeight: 20 } });
  expect(overIn(surface.secondary.rest, listed)).toEqual([]);
  const badge = row([text("1", type.badge, tone.ink)], {
    width: 20,
    height: 20,
    align: "center",
    justify: "center",
    offset: [70, -14],
    paint: { fill: tone.bad, radius: 10 },
  });
  expect(overIn(surface.secondary.rest, badge)).toEqual([]);
});

it("lets a word stand as near a tile's edge as its thin rim allows, and names one that stands on it", () => {
  const { rest } = APP_LOOK.surface.secondary;
  const at = (down: number) => overIn(rest, { ...word, offset: [0, down] }, { height: 60 });
  expect(at(20)).toEqual([]);
  expect(at(26)).toHaveLength(1);
});
