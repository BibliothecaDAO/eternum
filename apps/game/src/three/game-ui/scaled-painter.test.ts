import { expect, it } from "vitest";

import type { UiMove, UiPaint, UiTextStyle } from "@/three/ui/ui-node";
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

it("draws a border in whole pixels, never thinner than one", () => {
  expect([0.86, 1.5, 2].map((scale) => drawnAt(scale, 1, 0).border)).toEqual([1, 1, 2]);
});

it("scales a text's letter spacing and glow with its size", () => {
  const styles: UiTextStyle[] = [];
  const page: UiPainter = {
    holds: () => true,
    hasAllOf: () => true,
    plate: () => {},
    mist: () => {},
    moved: (_by, draw) => draw(),
    ring: () => {},
    line: (_x, _y, _line, { style }) => void styles.push(style),
    image: () => {},
  };
  const color = [1, 1, 1, 1] as const;
  const style = { family: "Exo 2", size: 10, line: 20, weight: "600", spacing: 4, glow: [{ color, radius: 6, x: 2 }] };
  scaledPainter(page, 0.5).line(0, 0, "Realm", { kind: "text", text: "Realm", style, color }, PAGE);
  expect(styles).toEqual([
    { family: "Exo 2", size: 5, line: 10, weight: "600", spacing: 2, glow: [{ color, radius: 3, x: 1, y: 0 }] },
  ]);
});

it("moves a view by the scaled distance, its lines as thin as the map's own", () => {
  const moves: UiMove[] = [];
  const borders: (number | undefined)[] = [];
  const page: UiPainter = {
    holds: () => true,
    hasAllOf: () => true,
    moved: (by, draw) => {
      moves.push(by);
      draw();
    },
    plate: (_x, _y, _width, _height, { borderWidth }) => void borders.push(borderWidth),
    mist: () => {},
    ring: () => {},
    line: () => {},
    image: () => {},
  };
  const painter = scaledPainter(page, 2);
  const line = { border: [1, 1, 1, 1], borderWidth: 0.4 } as const;
  painter.moved({ x: 10, y: 20, scale: 3, strength: 0.5 }, () => painter.plate(0, 0, 7, 7, line, PAGE));
  painter.plate(0, 0, 7, 7, line, PAGE);
  expect(moves).toEqual([{ x: 20, y: 40, scale: 3, strength: 0.5 }]);
  expect(borders).toEqual([0.8, 1]);
});
