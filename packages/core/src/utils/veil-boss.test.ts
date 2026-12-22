import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { VEIL_BOSSES } from "@bibliothecadao/types";
import { describe, expect, it } from "vitest";
import { VEIL_BOSS_KINDS, veilBossOfDay } from "./veil-boss";

describe("the Veil boss of a day", () => {
  it("lists the six bosses in the contract's order, three melee then three ranged", () => {
    expect(VEIL_BOSS_KINDS).toEqual(["Hydra", "Wyvern", "Ammit", "Kappa", "Kitsune", "Basilisk"]);
    expect(VEIL_BOSS_KINDS.map((kind) => VEIL_BOSSES[kind].name)).toEqual(VEIL_BOSS_KINDS);
  });

  it("meets each of the six once in every six days", () => {
    for (const region of [1, 2, 40])
      for (const cycle of [0, 1]) {
        const met = VEIL_BOSS_KINDS.map((_, day) => veilBossOfDay(93n, region, cycle * 6 + day));
        expect(new Set(met)).toEqual(new Set(VEIL_BOSS_KINDS));
      }
  });

  it("names the contract's boss for every recorded realm and day", () => {
    const recorded = readFileSync(
      fileURLToPath(
        new URL("../../../../contracts/l3/world-native/tests/fixtures/veil-boss-kinds.txt", import.meta.url),
      ),
      "utf8",
    )
      .trim()
      .split("\n");
    const DAYS = 12;
    const realms = recorded.length / (DAYS + 2);
    expect(realms).toBe(4);
    for (let at = 0; at < recorded.length; at += DAYS + 2) {
      const [seed, region, ...kinds] = recorded.slice(at, at + DAYS + 2);
      expect(kinds.map((_, day) => veilBossOfDay(BigInt(seed!), Number(region), day))).toEqual(
        kinds.map((kind) => VEIL_BOSS_KINDS[Number(kind)]),
      );
    }
  });
});
