import { expect, it } from "vitest";

import { UiLayout } from "./ui-layout";
import { APP_LOOK } from "./ui-look";
import { text } from "./ui-node";

const penOfWholePixels = {
  font: "",
  measureText(line: string) {
    const size = Number(/([\d.]+)px/.exec(this.font)![1]);
    return { width: line.length * Math.round(size / 2), actualBoundingBoxLeft: 0, actualBoundingBoxRight: 0 };
  },
};
HTMLCanvasElement.prototype.getContext = (() =>
  penOfWholePixels) as unknown as typeof HTMLCanvasElement.prototype.getContext;

it.each([1, undefined])("never breaks or cuts a word where a browser rounds its letters up, in %s line", (lines) => {
  const word = "Extraordinary";
  const { labelStrong } = APP_LOOK.type;
  const name = text(word, labelStrong, APP_LOOK.tone.ink, {
    lines,
    leastSize: lines === 1 ? 12 : labelStrong.size,
    leastBrokenSize: 12,
  });
  const placed = new UiLayout(
    () => ({ first: 0, held: null }),
    () => name,
  ).place(name, 0, 0, word.length * 6.5, 40);
  expect(placed.lines).toEqual([word]);
  expect(placed.node.kind === "text" && placed.node.style.size).toBe(12);
});
