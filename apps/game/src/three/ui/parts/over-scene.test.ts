import { beforeEach, expect, it } from "vitest";

import { giveTestPageAnInterfaceSurface } from "@/testing/interface-surface";

import { BIG_BUTTON_FACE, FONT_FACES, FONTS, LETTERS_OF_EVERY_FACE, TITLE_FACE } from "@/tokens";
import { words } from "@/ui/design-system/kit/words";

import { hudLook } from "../hud-look";
import { sizeWithin } from "../ui-layout";
import { bigButton, bigTitle } from "../ui-kit";
import { APP_LOOK } from "../ui-look";
import type { UiElement, UiMove, UiNode, UiText } from "../ui-node";

beforeEach(giveTestPageAnInterfaceSurface);

const LETTER = 16;
const PAGE_WIDTH = 720;
const widthOf = (word: string, phone: boolean, width = PAGE_WIDTH) =>
  sizeWithin(bigButton({ word, press: () => {} }, { phone, width }), Infinity).width;

it.each([true, false])("keeps the gold button's usual width until its word needs more (phone: %s)", (phone) => {
  const usual = widthOf("Play", phone);
  expect(widthOf("Enter", phone)).toBe(usual);
  const letters = Math.ceil(usual / LETTER);
  expect(widthOf("W".repeat(letters), phone)).toBe(letters * LETTER + 56);
});

it.each([360, 390])("keeps a long gold button whole on a phone %s wide, its letters made small enough", (width) => {
  const word = words.homeStep.found.repeat(2);
  const lettersOn = (page: number) =>
    wordsOf(bigButton({ word, press: () => {} }, { phone: true, width: page }))[0]!.style.size;
  expect(widthOf(word, true, width)).toBe(width - 16);
  const shrunkTo = lettersOn(width) / lettersOn(PAGE_WIDTH);
  expect(word.length * LETTER * shrunkTo).toBeLessThanOrEqual(width - 44);
});

const pressedPartOf = (node: UiNode): UiElement | undefined => {
  if (node.element?.tag === "button") return node.element;
  if (node.kind !== "box") return undefined;
  return node.children.map(pressedPartOf).find((found) => found !== undefined);
};

it("shows the gold button waiting while it has nothing to do yet, off when turned off, and ready once it has", () => {
  const go = () => {};
  const [waiting, off, ready] = [{ press: null }, { press: null, disabled: true }, { press: go }].map((state) =>
    pressedPartOf(bigButton({ word: "Begin", ...state }, { phone: true, width: PAGE_WIDTH })),
  );
  expect(waiting).toMatchObject({ attributes: { disabled: "", "aria-busy": "true" } });
  expect(waiting!.press).toBeUndefined();
  expect(off!.press).toBeUndefined();
  expect(off!.attributes).toEqual({ disabled: "" });
  expect(ready!.press).toBe(go);
  expect(ready!.attributes).toBeUndefined();
});

const wordsOf = (node: UiNode): UiText[] =>
  node.kind === "text" ? [node] : node.kind === "box" ? node.children.flatMap(wordsOf) : [];

it("letters the main button and every title in the titles' face, and what is read in the reading face", () => {
  const press = () => {};
  const [play] = wordsOf(bigButton({ word: "Play", press }, { phone: true, width: PAGE_WIDTH }));
  expect([play.text, play.style.family]).toEqual(["Play", BIG_BUTTON_FACE]);
  for (const { type } of [APP_LOOK, hudLook("frontier", true), hudLook("frontier", false)]) {
    const { heading, place, ...read } = type;
    expect([heading.family, place.family]).toEqual([TITLE_FACE, TITLE_FACE]);
    for (const role of ["body", "strong", "value", "figure", "control", "label", "badge", "caps"] as const)
      expect(read[role].family).toBe(FONTS.body);
  }
});

const holds = (face: (typeof FONT_FACES)[number], letter: string) => {
  if (!("unicodeRange" in face)) return true;
  const code = letter.codePointAt(0)!;
  return face.unicodeRange.split(", ").some((range) => {
    const [from, to = from] = range.replace("U+", "").split("-");
    return code >= parseInt(from, 16) && code <= parseInt(to, 16);
  });
};
const faceOf = (family: string, letter: string) =>
  family.split(", ").find((name) => FONT_FACES.some((face) => face.fontFamily === name && holds(face, letter)));

it("draws a big button's R without the tail a title's R keeps, and its other letters as a title's", () => {
  const drawn = (family: string, word: string) => [...word].map((letter) => faceOf(family, letter));
  const [plain, title] = ['"Realms Plain R"', faceOf(TITLE_FACE, "E")];
  expect(drawn(BIG_BUTTON_FACE, "PREpre")).toEqual([title, plain, title, title, plain, title]);
  expect(faceOf(TITLE_FACE, "R")).toBe(FONTS.game.split(", ")[0]);
});

it("waits for every face before the first drawing, the ones that hold a few letters too", () => {
  const waitedFor = FONT_FACES.filter((face) => [...LETTERS_OF_EVERY_FACE].some((letter) => holds(face, letter)));
  expect(waitedFor).toEqual(FONT_FACES);
});

it("draws the digits of a title in the reading face, whose 1 is no capital I", () => {
  const [first] = TITLE_FACE.split(", ");
  const face = FONT_FACES.find(({ fontFamily }) => fontFamily === first)!;
  const reading = FONT_FACES.find(({ fontFamily }) => fontFamily === FONTS.body.split(", ")[0])!;
  expect(face).toMatchObject({ src: reading.src, unicodeRange: "U+25, U+2B-2E, U+30-39" });
});

const viewsOf = (node: UiNode): (() => UiMove | null)[] =>
  node.kind === "box" ? [...(node.view ? [node.view] : []), ...node.children.flatMap(viewsOf)] : [];

const movesAt = (passed: number, isStill = false) =>
  viewsOf(
    bigTitle("Victory", {
      bursts: true,
      pageWidth: 390,
      notes: [],
      gap: 0,
      lastsMs: 1_500,
      passedMs: () => passed,
      isStill: () => isStill,
    }),
  ).map((view) => view());

it("opens a bursting title's ring as its word drops in, then fades the whole", () => {
  const [whole, ring, word] = movesAt(0);
  expect(whole).toMatchObject({ strength: 1 });
  expect(ring).toMatchObject({ scale: 0.15, strength: 1 });
  expect(word).toMatchObject({ y: -40, strength: 0 });
  expect(movesAt(700).slice(1)).toMatchObject([
    { scale: 1, strength: 0 },
    { y: 0, strength: 1 },
  ]);
  expect(movesAt(1_500)[0]).toMatchObject({ strength: 0 });
});

it("stands a bursting title still, with no ring, for a player who wants less motion", () => {
  expect(movesAt(0, true)).toEqual([{ x: 0, y: 0, scale: 1, strength: 1 }, null, { x: 0, y: 0, scale: 1 }]);
});
