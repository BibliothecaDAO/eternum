import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { APP_LOOK } from "./ui-look";
import { column, image, input, text, type UiNode } from "./ui-node";
import { pictureOf } from "./ui-picture";

const LETTER = 8;
const { type, tone } = APP_LOOK;
const SIZE = { width: 200, height: 100 };

let drawn: string[];
let canvasSize: { width: number; height: number };

const recordingPen = () =>
  new Proxy({} as Record<string, unknown>, {
    get: (held, name: string) => {
      if (name in held) return held[name];
      if (name === "measureText")
        return (line: string) => ({
          width: line.length * LETTER,
          fontBoundingBoxAscent: 10,
          fontBoundingBoxDescent: 2,
        });
      return (...given: unknown[]) => {
        if (name === "fillText") drawn.push(`${given[0]} at ${given[1]}`);
        if (name === "drawImage") drawn.push(`${(given[0] as HTMLImageElement).getAttribute("src")} drawn`);
      };
    },
  });

beforeEach(() => {
  drawn = [];
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation((() => recordingPen()) as never);
  vi.spyOn(HTMLCanvasElement.prototype, "toBlob").mockImplementation(function (this: HTMLCanvasElement, made, kind) {
    canvasSize = { width: this.width, height: this.height };
    made(new Blob(["picture"], { type: kind }));
  });
  Object.defineProperty(document, "fonts", { configurable: true, value: { load: async () => [] } });
  HTMLImageElement.prototype.decode = async function () {
    drawn.push(`${this.getAttribute("src")} loaded`);
  };
});

afterEach(() => vi.restoreAllMocks());

it("makes a file of the size asked, its pictures loaded before anything is drawn and its words where the page has them", async () => {
  const card = column([
    text("Glory", type.label, tone.ink, { align: "center" }),
    image("/crown.png", 40),
    text("120", type.label, tone.gold),
  ]);
  const file = await pictureOf(card, SIZE, "image/jpeg");
  expect(file.type).toBe("image/jpeg");
  expect(canvasSize).toEqual(SIZE);
  expect(drawn).toEqual(["/crown.png loaded", "Glory at 80", "/crown.png drawn", "120 at 0"]);
});

it("makes no file when one of its pictures does not load", async () => {
  HTMLImageElement.prototype.decode = () => Promise.reject(new Error("The crown is missing"));
  await expect(pictureOf(image("/crown.png", 40), SIZE)).rejects.toThrow("The crown is missing");
  expect(drawn).toEqual([]);
});

it("refuses a field, which has nothing to say in a picture", async () => {
  const field = input({ value: "", style: type.body, color: tone.ink, onType: () => {} });
  await expect(pictureOf(column([field]), SIZE)).rejects.toThrow("A picture file draws no input");
});

it("refuses what only a screen draws: a hexagon, a dashed border, a round cut and a moving view", async () => {
  const refusalOf = (node: UiNode) =>
    pictureOf(node, SIZE).then(
      () => null,
      (error: Error) => error.message,
    );
  expect(
    await Promise.all([
      refusalOf(column([], { paint: { hexagon: true } })),
      refusalOf(column([], { paint: { borderDash: [4, 4] } })),
      refusalOf(column([column([], { paint: {} })], { clipped: true, paint: { radius: 8 } })),
      refusalOf(column([], { view: () => null })),
    ]),
  ).toEqual([
    "A picture file draws no hexagon",
    "A picture file draws no dashed border",
    "A picture file cuts no round corners",
    "A picture file draws no moving view",
  ]);
});

it("refuses an image that fades, which a picture file would draw whole", async () => {
  await expect(pictureOf(image("/crown.png", 40, { fadesFrom: 0.4 }), SIZE)).rejects.toThrow("fades no image");
});
