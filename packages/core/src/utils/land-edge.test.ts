import { BiomeType, TROOP_TYPES } from "@bibliothecadao/types";
import { describe, expect, it } from "vitest";
import { blitzLandOfBiome, blitzLands } from "../../../../config/source/blitz/balance";
import { nativeFamilyConstants } from "../../../../contracts/l3/world-native/schema/balance.gen";
import { landEdge, landOf } from "./land-edge";

const BLITZ = nativeFamilyConstants.BLITZ;
const FRONTIER = nativeFamilyConstants.FRONTIER;

describe("land", () => {
  it("makes the preset's strong troop strong and its weak troop weak on every biome", () => {
    for (const [biome, land] of Object.entries(blitzLandOfBiome)) {
      const { strong, weak } = blitzLands[land];
      for (const troop of TROOP_TYPES)
        expect(landEdge(troop, biome as BiomeType, BLITZ), `${troop} on ${biome}`).toBe(
          troop === strong ? "strong" : troop === weak ? "weak" : null,
        );
    }
  });

  it("gives no edge below ground or where no land is known, and refuses a biome it does not hold", () => {
    for (const troop of TROOP_TYPES) {
      expect(landEdge(troop, BiomeType.Underground, BLITZ)).toBeNull();
      expect(landEdge(troop, BiomeType.None, BLITZ)).toBeNull();
    }
    expect(() => landEdge(TROOP_TYPES[0]!, "Swamp" as BiomeType, BLITZ)).toThrow("No land for Swamp");
  });

  it("names the preset's own land of every biome", () => {
    for (const [biome, land] of Object.entries(blitzLandOfBiome))
      expect(landOf(biome as BiomeType, BLITZ), biome).toBe(land);
    expect(landOf(BiomeType.Underground, BLITZ)).toBeNull();
  });

  it("gives a Frontier game no land and no edge on any biome, as its contract reads them", () => {
    for (const biome of Object.keys(blitzLandOfBiome) as BiomeType[]) {
      expect(landOf(biome, FRONTIER), biome).toBeNull();
      for (const troop of TROOP_TYPES) expect(landEdge(troop, biome, FRONTIER), `${troop} on ${biome}`).toBeNull();
    }
  });

  it("refuses a game family with no land table", () => {
    expect(() => landEdge(TROOP_TYPES[0]!, BiomeType.Grassland, 99)).toThrow("No land table for game family 99");
  });
});
