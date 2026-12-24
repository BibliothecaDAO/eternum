import { expect, it } from "vitest";

import { shortPageStep } from "./steps/short-page.mjs";

const SEEN = { name: "skins", entered: true, showsItsLand: true, controls: 14, covered: [], clear: 150 };
const verdictOf = (visit) => shortPageStep.verify({ played: { visits: [SEEN, { ...SEEN, ...visit }] } }).status;

it("takes places whose land stands clear, and one whose panel is what it shows", () => {
  expect(verdictOf({})).toBe("completed");
  expect(verdictOf({ name: "hall", showsItsLand: false, clear: 12 })).toBe("completed");
});

it.each([
  ["has no way in", { entered: false }],
  ["draws no control", { controls: 0 }],
  ["was never read", { controls: undefined, covered: undefined }],
  ["covers one of its controls", { covered: ["Shop"] }],
  ["hides its land behind its panel", { clear: 12 }],
])("refuses a place that %s", (_, visit) => {
  expect(verdictOf(visit)).toBe("failed");
});
