import type { InstancedBufferGeometry } from "three";
import { afterEach, expect, it, vi } from "vitest";

import { UiAtlas } from "./ui-atlas";
import { UiCanvas } from "./ui-canvas";
import { spinner } from "./parts/spinner";
import { image, type UiRing, type UiText } from "./ui-node";

const PAGE = { left: 0, top: 0, right: 100, bottom: 100 };
const NAME: UiText = {
  kind: "text",
  text: "Realm",
  style: { family: "Exo 2", size: 10, line: 12, weight: "600" },
  color: [1, 1, 1, 1],
};

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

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

it("holds a phone's match with chat open on its first picture, no drawing over another", () => {
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation((() => ({})) as never);
  const atlas = new UiAtlas({ initTexture: () => {}, copyTextureToTexture: () => {} });
  const squares = [484, 349, 293, 270, 259, 259, 248, 242, 242, 237, 236, 236, 214, 214, 214, 203, 203, 203, 203, 158];
  const words = Array.from({ length: 120 }, (_, index) => [40 + ((index * 37) % 180), 56 + ((index * 8) % 64)]);
  const placed = [...squares.map((side) => [side, side]), ...words].map(([width, height], index) =>
    atlas.sprite(String(index), width!, height!, () => {}),
  );
  const overlaps = placed.flatMap((one, index) =>
    placed.slice(index + 1).filter((other) => {
      if (!one || !other) return true;
      const apart = one.left + one.width <= other.left || other.left + other.width <= one.left;
      return !apart && one.top < other.top + other.height && other.top < one.top + one.height;
    }),
  );
  expect(overlaps).toEqual([]);
});

const drawWithAnyPen = () => {
  const pen = new Proxy(
    {},
    { get: () => () => ({ width: 20, fontBoundingBoxAscent: 8, fontBoundingBoxDescent: 2 }), set: () => true },
  );
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation((() => pen) as never);
};

class LoadedPicture {
  complete = true;
  naturalWidth = 510;
  naturalHeight = 510;
  addEventListener() {}
}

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
  vi.stubGlobal("Image", LoadedPicture);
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

it("thins everything a view draws by the view's own strength, a view within a view by both", () => {
  drawWithAnyPen();
  const canvas = new UiCanvas({ initTexture: () => {}, copyTextureToTexture: () => {} }, () => {});
  canvas.resize({ width: 100, height: 100, ratio: 1, sceneRatio: 1, origin: [0, 0] });
  const paint = { fill: [1, 0, 0, 1], border: [0, 0, 1, 0.5], borderWidth: 2 } as const;
  const at = { x: 0, y: 0, scale: 1 };
  canvas.paint((painter) => {
    painter.moved({ ...at, strength: 0.5 }, () => {
      painter.plate(0, 0, 10, 10, paint, PAGE);
      painter.moved({ ...at, strength: 0.5 }, () => painter.plate(0, 0, 10, 10, paint, PAGE));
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

it("shrinks a word with the window it opens in", () => {
  drawWithAnyPen();
  const canvas = new UiCanvas({ initTexture: () => {}, copyTextureToTexture: () => {} }, () => {});
  canvas.resize({ width: 100, height: 100, ratio: 1, sceneRatio: 1, origin: [0, 0] });
  canvas.paint((painter) => {
    painter.line(0, 0, NAME.text, NAME, PAGE);
    painter.moved({ x: 0, y: 0, scale: 0.5, strength: 1 }, () => painter.line(0, 0, NAME.text, NAME, PAGE));
  });
  const box = canvas.mesh.geometry.getAttribute("uiRect");
  expect([box.getZ(1) / box.getZ(0), box.getW(1) / box.getW(0)]).toEqual([0.5, 0.5]);
});

it("turns a waiting ring once a second, and never one that shows a share", () => {
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation((() => ({})) as never);
  const canvas = new UiCanvas({ initTexture: () => {}, copyTextureToTexture: () => {} }, () => {});
  canvas.resize({ width: 100, height: 100, ratio: 1, sceneRatio: 1, origin: [0, 0] });
  const waiting = spinner([1, 1, 1, 1], 24) as UiRing;
  canvas.paint((painter) => {
    painter.ring(0, 0, waiting, PAGE);
    painter.ring(0, 0, { ...waiting, turns: undefined }, PAGE);
  });
  const shape = canvas.mesh.geometry.getAttribute("uiShape");
  expect([shape.getY(0), shape.getY(1)]).toEqual([1, 0]);
});
