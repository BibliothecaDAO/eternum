import { expect, it } from "vitest";

import type { UiPaint } from "@/three/ui/ui-node";
import type { UiPainter } from "@/three/ui/ui-view";

import { scaledPainter } from "./scaled-painter";

const PAGE = { left: 0, top: 0, right: 1000, bottom: 1000 };

const drawnAt = (scale: number, border: number, panelX: number) => {
  let panel = { x: 0, width: 0, border: 0 };
  let pictureX = 0;
  const page: UiPainter = {
    holds: () => true,
    hasAllOf: () => true,
    plate: (x, _y, width, _height, { borderWidth = 0 }: UiPaint) => void (panel = { x, width, border: borderWidth }),
    mist: () => {},
    moved: (_by, draw) => draw(),
    ring: () => {},
    line: () => {},
    image: (x) => void (pictureX = x),
  };
  const painter = scaledPainter(page, scale);
  painter.plate(panelX, 0, 100, 100, { border: [1, 1, 1, 1], borderWidth: border }, PAGE);
  painter.image(panelX + border, 0, { kind: "image", url: "", width: 10, height: 10 }, PAGE);
  return { border: panel.border, innerEdge: Math.round(panel.x + panel.border), picture: Math.round(pictureX) };
};

it.each([0.86, 1.14, 1.5, 2])("keeps a picture off its panel's border at a scale of %s", (scale) => {
  for (let x = 0; x < 20; x += 1) {
    const { innerEdge, picture } = drawnAt(scale, 1, x);
    expect(picture).toBe(innerEdge);
  }
});

it("never lets a line vanish on a small screen", () => {
  for (const scale of [0.5, 0.71, 0.86]) expect(drawnAt(scale, 1, 0).border).toBeGreaterThanOrEqual(1);
});
