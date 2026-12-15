import { describe, expect, it } from "vitest";
import { hudFor, hudModeOf } from "./hud-for";

describe("a game's HUD", () => {
  it.each([
    ["frontier", true, "frontier"],
    ["frontier", false, "none"],
    ["blitz", true, "blitz"],
    ["blitz", false, "blitz"],
  ] as const)("in a %s game with its Frontier rules known %s is %s", (mode, frontierRulesKnown, hud) => {
    expect(hudFor(mode, frontierRulesKnown)).toBe(hud);
  });

  it("wears its game's age: Frontier's own, Blitz's for a Blitz game", () => {
    expect(hudModeOf("frontier")).toBe("frontier");
    expect(hudModeOf("blitz")).toBe("blitz");
  });
});
