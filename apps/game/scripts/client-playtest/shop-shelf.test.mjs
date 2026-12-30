import { expect, it } from "vitest";

import { shopShelfStep } from "./steps/shop-shelf.mjs";

const AT_THE_END = { end: 518, crest: 526 };
const FILLED = {
  asked: "360x646",
  size: [360, 646],
  foot: 520,
  counterFoot: 544,
  end: 1161,
  bar: 552,
  prices: [480, 480, 480],
  atTheEnd: AT_THE_END,
};
const verdictOf = (shelf) => shopShelfStep.verify({ played: { shelves: [FILLED, { ...FILLED, ...shelf }] } }).status;

it("takes a shelf that fills the page down to the bar, and one that shows all it has", () => {
  expect(verdictOf({})).toBe("completed");
  expect(verdictOf({ foot: 496, counterFoot: 520, end: 496, bar: 700, prices: [470] })).toBe("completed");
});

it.each([
  ["no shelf is drawn", { foot: undefined }],
  ["the page kept the size before it", { size: [360, 590] }],
  ["a pack of the first row shows no price", { prices: [480, null, 480] }],
  ["the first row's prices stand in the shelf's faded foot", { prices: [510, 510, 510] }],
  ["the counter runs under the bar", { counterFoot: 560 }],
  ["room stands empty under a shelf that has more", { counterFoot: 530, bar: 590 }],
  ["the crest covers the last row", { atTheEnd: { end: 540, crest: 526 } }],
  ["the shelf's end was never read", { atTheEnd: null }],
])("refuses a page where %s", (_, shelf) => {
  expect(verdictOf(shelf)).toBe("failed");
});

it("refuses a Home with no way to the Shop, by that name", () => {
  const missing = "no door";
  expect(shopShelfStep.verify({ played: { missing } })).toMatchObject({ status: "failed", reason: missing });
});
