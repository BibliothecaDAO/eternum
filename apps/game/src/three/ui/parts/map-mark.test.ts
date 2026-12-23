import { beforeAll, expect, it } from "vitest";

import { hudLook } from "../hud-look";
import type { UiBox, UiNode, UiText } from "../ui-node";
import { mapMarkOf } from "./map-mark";

const WIDEST_LETTER = 0.6;

beforeAll(() => {
  const pen = {
    font: "",
    measureText: (line: string) => ({
      width: line.length * sizeIn(pen.font) * WIDEST_LETTER,
      actualBoundingBoxLeft: 0,
      actualBoundingBoxRight: 0,
    }),
  };
  HTMLCanvasElement.prototype.getContext = (() => pen) as never;
});

const sizeIn = (font: string): number => Number(/([\d.]+)px/.exec(font)![1]);

const markWith = (value: string | undefined): UiBox =>
  mapMarkOf(hudLook("frontier", false))({
    at: [10, 20],
    radius: 7,
    iconUrl: "/icon.png",
    emblem: { size: 18, y: -10 },
    tint: [0, 1, 0, 1],
    shape: "circle",
    value,
  });

const textsIn = (node: UiNode): UiText[] =>
  node.kind === "text" ? [node] : node.kind === "box" ? node.children.flatMap(textsIn) : [];

it("draws no chip with no value, and stands where it is told", () => {
  const mark = markWith(undefined);
  expect(textsIn(mark)).toEqual([]);
  expect(mark.offset).toEqual([10, 20]);
});
