import { describe, expect, it } from "vitest";
import { clipVariantsOf, pickClipVariant } from "./clip-variants";

const KNIGHT_CLIPS = ["attack", "attack_2", "attack_3", "block", "death", "idle", "run", "walk", "hit"];

describe("an action's clip variants", () => {
  it("are the action's own clip and every clip named after it", () => {
    expect(clipVariantsOf(KNIGHT_CLIPS, "attack")).toEqual(["attack", "attack_2", "attack_3"]);
    expect(clipVariantsOf(["idle", "attack_jump", "attacker"], "attack")).toEqual(["attack_jump"]);
    expect(clipVariantsOf(KNIGHT_CLIPS, "roar")).toEqual([]);
  });

  it("pick one at random across the whole range, and none when the model has none", () => {
    expect([0, 0.34, 0.67, 0.999999].map((roll) => pickClipVariant(KNIGHT_CLIPS, "attack", () => roll))).toEqual([
      "attack",
      "attack_2",
      "attack_3",
      "attack_3",
    ]);
    expect(pickClipVariant(["death", "hit", "attack", "run", "walk", "idle"], "attack", () => 0.9)).toBe("attack");
    expect(pickClipVariant(["idle"], "attack")).toBeNull();
  });
});
