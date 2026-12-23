import type { InstancedBufferGeometry } from "three";
import { afterEach, expect, it, vi } from "vitest";

import { UiAtlas } from "./ui-atlas";
import { UiCanvas } from "./ui-canvas";
import { image, type UiText } from "./ui-node";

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
    beginPath: () => {},
    rect: () => {},
    clip: () => {},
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

it("keeps a drawing that runs past its box off the drawing beside it", () => {
  const steps: string[] = [];
  const pen = {
    save: () => void steps.push("save"),
    restore: () => void steps.push("restore"),
    translate: (x: number, y: number) => void steps.push(`from ${x},${y}`),
    beginPath: () => {},
    rect: (...box: number[]) => void steps.push(`box ${box.join(",")}`),
    clip: () => void steps.push("clip"),
  };
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation((() => pen) as never);
  const atlas = new UiAtlas({ initTexture: () => {}, copyTextureToTexture: () => {} });
  atlas.sprite("wood", 30, 20, () => void steps.push("wood"));
  atlas.sprite("stone", 40, 20, () => void steps.push("stone"));
  atlas.flush();
  expect(steps).toEqual([
    ...["save", "from 1,1", "box 0,0,30,20", "clip", "wood", "restore"],
    ...["save", "from 33,1", "box 0,0,40,20", "clip", "stone", "restore"],
  ]);
});

const drawWithAnyPen = () => {
  const pen = new Proxy({}, { get: () => () => {}, set: () => true });
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation((() => pen) as never);
};

const paintDrawings = (count: number) => {
  drawWithAnyPen();
  const complaints = vi.spyOn(console, "error").mockImplementation(() => {});
  const sheets: number[] = [];
  const canvas = new UiCanvas(
    {
      initTexture: ({ image }) => void sheets.push((image as HTMLCanvasElement).height),
      copyTextureToTexture: () => {},
    },
    () => {},
  );
  canvas.resize({ width: 100, height: 100, ratio: 1, sceneRatio: 1, origin: [0, 0] });
  vi.spyOn(HTMLImageElement.prototype, "complete", "get").mockReturnValue(true);
  vi.spyOn(HTMLImageElement.prototype, "naturalWidth", "get").mockReturnValue(510);
  vi.spyOn(HTMLImageElement.prototype, "naturalHeight", "get").mockReturnValue(510);
  const drawAll = () =>
    canvas.paint((painter) => {
      for (let index = 0; index < count; index += 1) painter.image(0, 0, image(`/${index}.webp`, 510), PAGE);
    });
  drawAll();
  drawAll();
  const drawn = (canvas.mesh.geometry as InstancedBufferGeometry).instanceCount;
  return { drawn, sheets, complaints: complaints.mock.calls.length };
};

it("draws everything a view shows on a larger picture when its first one is too small", () => {
  expect(paintDrawings(12)).toEqual({ drawn: 12, sheets: [2048], complaints: 0 });
  expect(paintDrawings(24)).toEqual({ drawn: 24, sheets: [2048, 4096], complaints: 0 });
});

it("says so when even its largest picture cannot hold what a view shows", () => {
  expect(paintDrawings(40)).toEqual({ drawn: 32, sheets: [2048, 4096], complaints: 1 });
});

it("thins everything a view draws by the view's own opacity, a view within a view by both", () => {
  drawWithAnyPen();
  const canvas = new UiCanvas({ initTexture: () => {}, copyTextureToTexture: () => {} }, () => {});
  canvas.resize({ width: 100, height: 100, ratio: 1, sceneRatio: 1, origin: [0, 0] });
  const paint = { fill: [1, 0, 0, 1], border: [0, 0, 1, 0.5], borderWidth: 2 } as const;
  const at = { x: 0, y: 0, scale: 1 };
  canvas.paint((painter) => {
    painter.moved({ ...at, opacity: 0.5 }, () => {
      painter.plate(0, 0, 10, 10, paint, PAGE);
      painter.moved({ ...at, opacity: 0.5 }, () => painter.plate(0, 0, 10, 10, paint, PAGE));
    });
    painter.moved(at, () => painter.plate(0, 0, 10, 10, paint, PAGE));
  });
  const strengths = (field: string) =>
    [0, 1, 2].map((index) => (canvas.mesh.geometry as InstancedBufferGeometry).getAttribute(field).getW(index));
  expect([strengths("uiFill"), strengths("uiFillTo"), strengths("uiBorder")]).toEqual([
    [0.5, 0.25, 1],
    [0.5, 0.25, 1],
    [0.25, 0.125, 0.5],
  ]);
});
