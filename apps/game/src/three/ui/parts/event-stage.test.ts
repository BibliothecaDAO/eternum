import { expect, it } from "vitest";
import { FigureRoll } from "../figure-roll";
import { revealAt } from "./event-stage";

it("reveals pennants in order and seats them immediately with reduced motion", () => {
  let still = false;
  const roll = new FigureRoll(() => still);
  const start = performance.now();
  roll.play("opening", start - 150, 1000);
  expect(revealAt(roll, 0, 200, 300).strength).toBeGreaterThan(0);
  expect(revealAt(roll, 2, 200, 300).strength).toBe(0);
  still = true;
  expect(revealAt(roll, 2, 200, 300)).toEqual({ x: 0, y: 0, scale: 1, strength: 1 });
});
