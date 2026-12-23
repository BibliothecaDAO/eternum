import { expect, it } from "vitest";

import { WindowMove } from "./window-move";

const FRAME = 1 / 60;
const framesUntil = (move: WindowMove, done: () => boolean): number => {
  let frames = 0;
  while (!done() && frames < 60) {
    move.advance(FRAME);
    frames += 1;
  }
  return frames;
};

it("opens in 0.15 s and closes in 0.10 s", () => {
  const move = new WindowMove({ startsOpen: false });
  expect(move.share).toBe(0);
  expect(Math.abs(framesUntil(move, () => move.share === 1) - 9)).toBeLessThanOrEqual(1);
  move.leave();
  expect(Math.abs(framesUntil(move, () => move.isGone) - 6)).toBeLessThanOrEqual(1);
});

it("ends its opening at once when asked", () => {
  const move = new WindowMove({ startsOpen: false });
  move.advance(FRAME);
  move.finish();
  expect(move.share).toBe(1);
  expect(move.advance(FRAME)).toBe(false);
});
