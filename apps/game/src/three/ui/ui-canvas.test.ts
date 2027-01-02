import type { InstancedBufferGeometry } from "three";
import { afterEach, expect, it, vi } from "vitest";

import { tileOf } from "./ui-tile";
import { UiAtlas } from "./ui-atlas";
import { UiCanvas } from "./ui-canvas";
import { spinner } from "./parts/spinner";
import { image, type UiPaint, type UiRing, type UiText } from "./ui-node";
import { drawLettersAgain, forgetTextMeasures } from "./ui-type";

const PAGE = { left: 0, top: 0, right: 100, bottom: 100 };
const NAME: UiText = {
  kind: "text",
  text: "Realm",
  style: { family: "Exo 2", size: 10, line: 12, weight: "600" },
  color: [1, 1, 1, 1],
};

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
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

const SQUARES = [484, 349, 293, 270, 259, 259, 248, 242, 242, 237, 236, 236, 214, 214, 214, 203, 203, 203, 203, 158];
const squaresAndWords = (squares: readonly number[], words: number, widest: number) => [
  ...squares.map((side) => [side, side] as const),
  ...Array.from({ length: words }, (_, index) => [40 + ((index * 37) % widest), 56 + ((index * 8) % 64)] as const),
];

interface Area {
  left: number;
  top: number;
  width: number;
  height: number;
}

const covers = (one: Area, other: Area): boolean =>
  one.left < other.left + other.width &&
  other.left < one.left + one.width &&
  one.top < other.top + other.height &&
  other.top < one.top + one.height;

it("wipes no drawing with a later one, and draws none over another", () => {
  drawWithAnyPen();
  const written: Area[] = [];
  const atlas = new UiAtlas({
    initTexture: () => {},
    copyTextureToTexture: (_from, _to, region, at) =>
      void written.push({ left: at!.x, top: at!.y, width: region!.max.x, height: region!.max.y }),
  });
  const placed: Area[] = [];
  const wiped: Area[] = [];
  squaresAndWords(SQUARES, 120, 180).forEach(([width, height], index) => {
    const sprite = atlas.sprite(String(index), width, height, () => {})!;
    const before = placed.slice(0, index - (index % 7));
    placed.push(sprite);
    if (index % 7 < 6) return;
    written.length = 0;
    atlas.flush();
    wiped.push(...before.filter((drawing) => written.some((strip) => covers(strip, drawing))));
  });
  const over = placed.flatMap((one, index) => placed.slice(index + 1).filter((other) => covers(one, other)));
  expect({ drawn: placed.length, wiped, over }).toEqual({ drawn: SQUARES.length + 120, wiped: [], over: [] });
});

it("holds every word of a long window on a phone beside its large frame, once the tallest are placed first", () => {
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation((() => ({})) as never);
  const atlas = new UiAtlas({ initTexture: () => {}, copyTextureToTexture: () => {} });
  atlas.grow();
  const sizes = squaresAndWords([1092, 1092, 640, 515, 515], 220, 380).toReversed();
  const show = () => sizes.map(([width, height], index) => atlas.sprite(String(index), width, height, () => {}));
  show();
  atlas.placeTallestFirst();
  expect(show()).not.toContain(null);
});

const PLAIN_LETTERS = {
  width: 20,
  fontBoundingBoxAscent: 8,
  fontBoundingBoxDescent: 2,
  actualBoundingBoxLeft: 0,
  actualBoundingBoxRight: 20,
};
let letters = PLAIN_LETTERS;
const drawWithAnyPen = (lineTo: (x: number, y: number) => void = () => {}) => {
  vi.stubGlobal(
    "Path2D",
    class {
      lineTo() {}
    },
  );
  const pen = new Proxy(
    {},
    {
      get: (_, key) =>
        key === "lineTo"
          ? lineTo
          : String(key).endsWith("Gradient")
            ? () => ({ addColorStop: () => {} })
            : () => letters,
      set: () => true,
    },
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

const RED = [1, 0, 0, 1] as const;
const DRAWN_PLATE = {
  rendered: tileOf({ face: "stone" }, "rest"),
  border: RED,
};

const drawnPlates = () => {
  drawWithAnyPen();
  vi.stubGlobal("Image", LoadedPicture);
  const canvas = new UiCanvas({ initTexture: () => {}, copyTextureToTexture: () => {} }, () => {});
  canvas.resize({ width: 100, height: 100, ratio: 1, sceneRatio: 1, origin: [0, 0] });
  return (paint: Pick<UiPaint, "borderWidth" | "radius">) => {
    const draw = () => canvas.paint((painter) => painter.plate(0, 0, 60, 20, { ...DRAWN_PLATE, ...paint }, PAGE));
    draw();
    draw();
    const { geometry } = canvas.mesh;
    const [kind, fill, border] = ["uiShape", "uiFill", "uiBorder"].map((field) => geometry.getAttribute(field));
    return Array.from({ length: (geometry as InstancedBufferGeometry).instanceCount }, (_, at) => ({
      kind: kind!.getX(at),
      green: fill!.getY(at),
      line: border!.getX(at),
    }));
  };
};

it("colours the rim of the drawing itself, never a line round its box, when a drawn plate has a coloured edge", () => {
  const drawnWith = drawnPlates();
  const bare = drawnWith({ borderWidth: 0 });
  const edged = drawnWith({ borderWidth: 2 });
  expect(edged.slice(0, bare.length)).toEqual(bare);
  expect(edged.slice(bare.length).map(({ kind, green }) => ({ kind, green }))).toEqual(
    bare.map(({ kind }) => ({ kind, green: 0 })),
  );
});

it("never cuts a letter that reaches past its own width, at either end", () => {
  drawWithAnyPen();
  const drawnWith = (reach: Partial<typeof PLAIN_LETTERS>) => {
    letters = { ...PLAIN_LETTERS, ...reach };
    forgetTextMeasures();
    const canvas = new UiCanvas({ initTexture: () => {}, copyTextureToTexture: () => {} }, () => {});
    canvas.resize({ width: 100, height: 100, ratio: 1, sceneRatio: 1, origin: [0, 0] });
    canvas.paint((painter) => painter.line(30, 0, NAME.text, NAME, PAGE));
    const place = canvas.mesh.geometry.getAttribute("uiRect");
    return { left: place.getX(0), right: place.getX(0) + place.getZ(0) };
  };
  expect(drawnWith({ actualBoundingBoxRight: 26 }).right).toBeGreaterThanOrEqual(30 + 26);
  expect(drawnWith({ actualBoundingBoxLeft: 3 }).left).toBeLessThanOrEqual(30 - 3);
  letters = PLAIN_LETTERS;
  forgetTextMeasures();
});

it("draws a line once, and again when its face has come back", () => {
  drawWithAnyPen();
  let uploads = 0;
  const canvas = new UiCanvas({ initTexture: () => {}, copyTextureToTexture: () => (uploads += 1) }, () => {});
  canvas.resize({ width: 100, height: 100, ratio: 1, sceneRatio: 1, origin: [0, 0] });
  const paint = () => canvas.paint((painter) => painter.line(30, 0, NAME.text, NAME, PAGE));
  paint();
  paint();
  expect(uploads).toBe(1);
  drawLettersAgain();
  paint();
  expect(uploads).toBe(2);
});

const askForComing = (...urls: string[]) => {
  drawWithAnyPen();
  const asked: ComingPicture[] = [];
  class ComingPicture extends EventTarget {
    src = "";
    constructor() {
      super();
      asked.push(this);
    }
  }
  vi.stubGlobal("Image", ComingPicture);
  const drawnAgain = vi.fn();
  const canvas = new UiCanvas({ initTexture: () => {}, copyTextureToTexture: () => {} }, drawnAgain);
  urls.forEach((url) => canvas.askFor(url));
  return { canvas, drawnAgain, asked };
};

it("waits for every picture asked for, one that cannot be loaded included, and asks for each once", async () => {
  const { canvas, asked } = askForComing("/plate.webp", "/play.webp", "/plate.webp");
  expect(asked.map(({ src }) => src)).toEqual(["/plate.webp", "/play.webp"]);
  const arrived = canvas.picturesArrived();
  asked[0]!.dispatchEvent(new Event("load"));
  await Promise.resolve();
  expect(canvas.awaitsPictures).toBe(true);
  asked[1]!.dispatchEvent(new Event("error"));
  expect(await arrived).toBe(true);
  expect(canvas.awaitsPictures).toBe(false);
});

it("says a drawing lacks nothing once its pictures came, a broken one included, and leaves nothing of the trial", () => {
  const { canvas, asked } = askForComing();
  const show = () => canvas.image(0, 0, image("/sign.webp", 40), PAGE);
  expect(canvas.hasAllOf(show)).toBe(false);
  Object.assign(asked[0]!, { complete: true, naturalWidth: 0 });
  expect(canvas.hasAllOf(show)).toBe(true);
  expect(asked.map(({ src }) => src)).toEqual(["/sign.webp"]);
  expect((canvas.mesh.geometry as InstancedBufferGeometry).instanceCount).toBe(0);
});

it("stops waiting 5 s after the last picture came, and still draws one that comes later", async () => {
  vi.useFakeTimers();
  const { canvas, drawnAgain, asked } = askForComing("/plate.webp", "/play.webp");
  const told = vi.fn();
  void canvas.picturesArrived().then(told);
  await vi.advanceTimersByTimeAsync(4_000);
  asked[0]!.dispatchEvent(new Event("load"));
  await vi.advanceTimersByTimeAsync(4_900);
  expect(told).not.toHaveBeenCalled();
  await vi.advanceTimersByTimeAsync(200);
  expect(told).toHaveBeenCalledWith(false);
  asked[1]!.dispatchEvent(new Event("load"));
  await vi.advanceTimersByTimeAsync(0);
  expect(drawnAgain).toHaveBeenCalledTimes(2);
});

it("draws no picture for a panel that has no room yet, and draws it once it has", () => {
  drawWithAnyPen();
  vi.stubGlobal("Image", LoadedPicture);
  const copied: number[][] = [];
  const canvas = new UiCanvas(
    {
      initTexture: () => {},
      copyTextureToTexture: (_from, _to, region) => void copied.push([region!.max.x, region!.max.y]),
    },
    () => {},
  );
  canvas.resize({ width: 100, height: 100, ratio: 1, sceneRatio: 1, origin: [0, 0] });
  const rendered = tileOf({ face: "window" }, "rest");
  const paintWide = (width: number) => canvas.paint((painter) => painter.plate(0, 0, width, 80, { rendered }, PAGE));
  paintWide(-40);
  paintWide(0);
  expect(copied).toEqual([]);
  paintWide(90);
  expect(copied).toEqual([[124, 114]]);
});

it("keeps all four lit corners of a single selected tile inside its rim", () => {
  const trace = vi.fn();
  drawWithAnyPen(trace);
  const canvas = new UiCanvas({ initTexture: () => {}, copyTextureToTexture: () => {} }, () => {});
  canvas.resize({ width: 100, height: 100, ratio: 1, sceneRatio: 1, origin: [0, 0] });
  const outline = (paint: UiPaint) => {
    trace.mockClear();
    canvas.paint((painter) => painter.plate(0, 0, 90, 58, paint, PAGE));
    return trace.mock.calls.slice(-8);
  };
  const face = outline({ rendered: tileOf({ face: "stone" }, "rest") });
  expect(face).toHaveLength(8);
  expect(outline({ rendered: tileOf({ face: "lit", cut: "alone" }, "rest") })).toEqual(face);
});
