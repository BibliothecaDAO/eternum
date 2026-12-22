import { afterEach, expect, it, vi } from "vitest";

import { UiCanvas } from "./ui-canvas";
import type { UiText } from "./ui-node";

const PAGE = { left: 0, top: 0, right: 100, bottom: 100 };
const NAME: UiText = {
  kind: "text",
  text: "Realm",
  style: { family: "Exo 2", size: 10, line: 12, weight: "600" },
  color: [1, 1, 1, 1],
};

afterEach(() => vi.restoreAllMocks());

it("writes the words of a view drawn twice as large at twice their size", () => {
  const written: string[] = [];
  const pen = {
    font: "",
    save: () => {},
    restore: () => {},
    translate: () => {},
    measureText: () => ({ width: 20, fontBoundingBoxAscent: 8, fontBoundingBoxDescent: 2 }),
    fillText: () => void written.push(pen.font),
  };
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation((() => pen) as never);
  const canvas = new UiCanvas({ initTexture: () => {}, copyTextureToTexture: () => {} }, () => {});
  canvas.resize({ width: 100, height: 100, ratio: 1, sceneRatio: 1, origin: [0, 0] });
  canvas.paint((painter) => {
    painter.line(0, 0, NAME.text, NAME, PAGE);
    painter.moved({ x: 0, y: 0, scale: 2 }, () => painter.line(0, 0, NAME.text, NAME, PAGE));
  });
  expect(written).toEqual(["600 10px Exo 2", "600 20px Exo 2"]);
});
