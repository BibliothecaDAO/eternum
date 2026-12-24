import { BiomeType } from "@bibliothecadao/types";
import { afterEach, expect, it, vi } from "vitest";

import { shippedShape } from "@/testing/shipped-shape";
import { gltfLoader } from "@/three/utils/gltf-loader";
import type { TerrainCellInput, TerrainSurfaceSample } from "./terrain-types";
import { TerrainWildlife } from "./terrain-wildlife";

afterEach(() => vi.restoreAllMocks());

const FRAME = 1 / 30;
const MEADOW = Array.from({ length: 400 }, (_, index) => ({
  biome: BiomeType.Grassland,
  col: index % 20,
  row: Math.floor(index / 20),
  occupied: false,
  previewBiome: null,
})) as unknown as TerrainCellInput[];
const LEVEL = { biome: BiomeType.Grassland, height: 0.2, normal: [0, 1, 0] } as unknown as TerrainSurfaceSample;

const meadowAnimals = () => {
  const asked = vi
    .spyOn(gltfLoader, "loadAsync")
    .mockImplementation((path) => shippedShape(`public/${path.replace(/^.*?(?=models\/)/, "").replace(/\?.*$/, "")}`));
  const wildlife = new TerrainWildlife(
    () => LEVEL,
    () => {},
  );
  wildlife.sync(MEADOW, []);
  return { asked, wildlife };
};

it("asks for no animal while they are kept away, then fades them all in together once each stands", async () => {
  const { asked, wildlife } = meadowAnimals();
  wildlife.keepAway();
  for (let frame = 0; frame < 30; frame += 1) wildlife.update(FRAME);
  expect(asked).not.toHaveBeenCalled();
  expect(wildlife.getStats()).toMatchObject({ count: 0, loaded: 0, fadedIn: 0 });

  wildlife.letIn();
  await vi.waitFor(() => {
    wildlife.update(0);
    const { count, loaded } = wildlife.getStats();
    expect(count).toBeGreaterThan(1);
    expect(loaded).toBe(count);
  });
  expect(wildlife.getStats().fadedIn).toBe(0);

  const shares = Array.from({ length: 60 }, () => {
    wildlife.update(FRAME);
    return wildlife.getStats().fadedIn;
  });
  expect(shares[0]).toBeCloseTo(FRAME / 1.5, 5);
  expect(shares[22]).toBeCloseTo((23 * FRAME) / 1.5, 5);
  expect(shares.at(-1)).toBe(1);
  wildlife.dispose();
});

it("shows animals nobody kept away as soon as they stand", async () => {
  const { wildlife } = meadowAnimals();
  await wildlife.load();
  const { count, loaded, fadedIn } = wildlife.getStats();
  expect([loaded > 1, loaded === count, fadedIn]).toEqual([true, true, 1]);
  wildlife.dispose();
});
