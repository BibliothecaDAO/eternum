import { PerspectiveCamera, Texture } from "three";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { GameGates } from "./game-gates";
import { StarGate } from "./star-gate";

const strokes = ["translate", "scale", "beginPath", "moveTo", "lineTo", "closePath", "fill", "ellipse"];
const pen = {
  ...Object.fromEntries(strokes.map((stroke) => [stroke, () => {}])),
  getImageData: (_x: number, _y: number, width: number, height: number) => ({
    data: new Uint8ClampedArray(width * height * 4),
  }),
};

beforeEach(() => void vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(pen as never));
afterEach(() => void vi.restoreAllMocks());

const FRAME = 0.1;
const camera = new PerspectiveCamera();
const [FIRST, SECOND] = [new Texture(), new Texture()];

const gateShowing = (behind: string, picture: Texture): StarGate => {
  const gate = new StarGate(1);
  gate.turnTo(behind);
  for (let passed = 0; passed < 2; passed += FRAME) {
    gate.show(picture);
    gate.advance(FRAME, camera);
  }
  return gate;
};

const framesUntilPictured = (gate: StarGate, picture: Texture): number => {
  let frames = 0;
  while (!gate.isPictured && frames < 100) {
    gate.advance(FRAME, camera);
    if (!gate.isTurning) gate.show(picture);
    frames += 1;
  }
  return frames;
};

it("closes its own mist over one game's picture before it shows the next game's", () => {
  const gate = gateShowing("a", FIRST);
  gate.turnTo("b");
  gate.show(SECOND);
  expect([gate.isTurning, gate.isPictured]).toEqual([true, false]);
  gate.advance(0, camera);
  expect(gate.isTurning).toBe(true);
  expect(framesUntilPictured(gate, SECOND) * FRAME).toBeCloseTo(1.2);
});

it("shows the last of several games turned to at once, after closing once", () => {
  const gate = gateShowing("a", FIRST);
  for (const game of ["b", "c", "d"]) gate.turnTo(game);
  expect(framesUntilPictured(gate, SECOND) * FRAME).toBeCloseTo(1.2);
});

it("changes the picture of the game it already shows at once", () => {
  const gate = gateShowing("a", FIRST);
  gate.turnTo("a");
  gate.show(SECOND);
  expect([gate.isTurning, gate.isPictured]).toEqual([false, true]);
});

it("paints each distinct fog shape once, in two blur passes, even with both closed gates", () => {
  const paint = vi.spyOn(pen, "getImageData");
  new GameGates("phone");
  const widths = paint.mock.calls.map(([, , width]) => width);
  expect(widths.filter((width) => width === 256)).toHaveLength(6);
  expect(widths.filter((width) => width === 512)).toHaveLength(4);
});
