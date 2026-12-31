import { afterEach, expect, it, vi } from "vitest";
import { FigureRoll } from "../figure-roll";
import { kitOf } from "../ui-kit";
import { APP_LOOK } from "../ui-look";

const { revealAt } = kitOf(APP_LOOK);

afterEach(() => {
  vi.restoreAllMocks();
});

it("reveals pennants in order and seats them immediately with reduced motion", () => {
  let still = false;
  const roll = new FigureRoll(() => still);
  vi.spyOn(performance, "now").mockReturnValue(150);
  roll.play("opening-0", 0, 580);
  roll.play("opening-2", 260, 580);
  expect(revealAt(roll, 0, 200, 300).strength).toBeGreaterThan(0);
  expect(revealAt(roll, 2, 200, 300).strength).toBe(0);
  still = true;
  expect(revealAt(roll, 2, 200, 300)).toEqual({ x: 0, y: 0, scale: 1, strength: 1 });
});
