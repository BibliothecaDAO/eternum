import { beforeEach, expect, it } from "vitest";

import { giveTestPageAnInterfaceSurface } from "@/testing/interface-surface";

import { sizeWithin } from "../ui-layout";
import { bigButton } from "../ui-kit";

beforeEach(giveTestPageAnInterfaceSurface);

const LETTER = 8;
const widthOf = (word: string, phone: boolean) =>
  sizeWithin(bigButton({ word, press: () => {} }, { phone }), Infinity).width;

it.each([true, false])("keeps the gold button's usual width until its word needs more (phone: %s)", (phone) => {
  const usual = widthOf("Play", phone);
  expect(widthOf("Enter", phone)).toBe(usual);
  const letters = Math.ceil(usual / LETTER);
  expect(widthOf("W".repeat(letters), phone)).toBe(letters * LETTER + 56);
});
