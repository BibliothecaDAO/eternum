import { BiomeType, TROOP_TYPES } from "@bibliothecadao/types";
import { describe, expect, it } from "vitest";
import { blitzLandOfBiome, blitzLands } from "../../../../config/source/blitz/balance";
import { landEdge, landOf } from "./land-edge";

describe("land", () => {
  it("makes the preset's strong troop strong and its weak troop weak on every biome", () => {
    for (const [biome, land] of Object.entries(blitzLandOfBiome)) {
      const { strong, weak } = blitzLands[land];
      for (const troop of TROOP_TYPES)
        expect(landEdge(troop, biome as BiomeType), `${troop} on ${biome}`).toBe(
          troop === strong ? "strong" : troop === weak ? "weak" : null,
        );
    }
  });

  it("gives no edge below ground or where no land is known, and refuses a biome it does not hold", () => {
    for (const troop of TROOP_TYPES) {
      expect(landEdge(troop, BiomeType.Underground)).toBeNull();
      expect(landEdge(troop, BiomeType.None)).toBeNull();
    }
    expect(() => landEdge(TROOP_TYPES[0]!, "Swamp" as BiomeType)).toThrow("No land for Swamp");
  });

  it("names the preset's own land of every biome", () => {
    for (const [biome, land] of Object.entries(blitzLandOfBiome)) expect(landOf(biome as BiomeType), biome).toBe(land);
    expect(landOf(BiomeType.Underground)).toBeNull();
  });
});
