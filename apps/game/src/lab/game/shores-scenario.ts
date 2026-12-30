import type { NativeFactStore } from "@bibliothecadao/eternum/game-client";
import { BiomeType, getHexesWithinRadius } from "@bibliothecadao/types";

import type { LabFact, LabScenario } from "@/testing/frontier/facts";
import { isTerrainWaterBiome } from "@/three/terrain/terrain-water";
import { revealedTile, spireScenario } from "./spire-scenario";

type Hex = { col: number; row: number };

const REACH = 8;
const ROWS_OF_EACH = 2;

export const COAST_BIOMES: readonly BiomeType[] = Object.values(BiomeType).filter(
  (biome) => biome !== BiomeType.None && biome !== BiomeType.Underground && !isTerrainWaterBiome(biome),
);

const everyBiomeInTurn = (across: number, down: number): BiomeType => {
  const side = across < 0 ? 0 : Math.ceil(COAST_BIOMES.length / 2);
  const turn = Math.floor((down + REACH) / ROWS_OF_EACH) % Math.ceil(COAST_BIOMES.length / 2);
  return COAST_BIOMES[side + turn]!;
};

const isSea = (across: number, down: number): boolean =>
  (across >= -2 && across <= 2) || (across === 3 && down % 5 === 0) || (across === -3 && down % 4 === 0);

export const shoresScenario = (biome?: BiomeType): LabScenario => {
  const scenario = spireScenario();
  const { store, opensOn } = scenario;
  const sea = { col: opensOn!.col + 5, row: opensOn!.row };
  const biomeAt = ({ col, row }: Hex): BiomeType => {
    const [across, down] = [col - sea.col, row - sea.row];
    if (isSea(across, down)) return Math.abs(across) < 1 ? BiomeType.DeepOcean : BiomeType.Ocean;
    return biome ?? everyBiomeInTurn(across, down);
  };
  store.applyFacts(revealed(store, [sea, ...getHexesWithinRadius(sea.col, sea.row, REACH)], biomeAt) as never);
  return { ...scenario, opensOn: sea };
};

const revealed = (store: NativeFactStore, hexes: readonly Hex[], biomeAt: (hex: Hex) => BiomeType): LabFact[] =>
  hexes.map(({ col, row }, index) => {
    const fresh = revealedTile(`0x5a0e${index.toString(16)}`, { col, row }, biomeAt({ col, row }));
    const held = store.get("TileOpt", { game_id: 1, alt: false, col, row });
    return held ? { ...fresh, key: store.wireKeyOf("TileOpt", held)! } : fresh;
  });
