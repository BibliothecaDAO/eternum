import { BiomeType } from "@bibliothecadao/types";
import { DirectionalLight, Mesh, PerspectiveCamera, type MeshStandardMaterial } from "three";
import { afterEach, expect, it, vi } from "vitest";

import { nonEmpty } from "@/testing/non-empty";
import { shippedShape } from "@/testing/shipped-shape";
import { gltfLoader } from "@/three/utils/gltf-loader";
import { TerrainPropView } from "./terrain-prop-view";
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
  const stood = performance.now();
  const shownAfter = (milliseconds: number) => {
    vi.spyOn(performance, "now").mockReturnValue(stood + milliseconds);
    wildlife.update(FRAME);
    return wildlife.getStats().fadedIn;
  };
  expect(shownAfter(0)).toBeLessThan(0.1);
  expect(shownAfter(750)).toBeCloseTo(0.5, 1);
  expect(shownAfter(1_600)).toBe(1);
  wildlife.dispose();
});

it("shows animals nobody kept away as soon as they stand", async () => {
  const { wildlife } = meadowAnimals();
  await wildlife.load();
  const { count, loaded, fadedIn } = wildlife.getStats();
  expect([loaded > 1, loaded === count, fadedIn]).toEqual([true, true, 1]);
  wildlife.dispose();
});

it("draws the striped herds in their own quiet tone, so they stand behind the armies", async () => {
  const { wildlife } = meadowAnimals();
  await wildlife.load();
  const colours = new Set<string>();
  wildlife.object3d.traverse((object) => {
    if (object instanceof Mesh) colours.add((object.material as MeshStandardMaterial).color.toArray().join());
  });
  expect([...colours]).toEqual(["0.6,0.58,0.46"]);
  wildlife.dispose();
});

it("moves and draws only the animals in the picture, and has the others stand where they walked to once it turns to them", async () => {
  const { wildlife } = meadowAnimals();
  await wildlife.load();
  const looking = (camera: PerspectiveCamera) => {
    const view = new TerrainPropView();
    view.lookFrom(camera, new DirectionalLight());
    wildlife.update(FRAME, view);
    return wildlife.object3d.children.length;
  };
  const { creatures, count } = wildlife.getStats();
  const [first] = nonEmpty(creatures);
  const above = new PerspectiveCamera(20, 1, 0.1, 60);
  above.position.set(first!.x, 12, first!.z);
  above.lookAt(first!.x, 0, first!.z);
  const away = above.clone();
  away.lookAt(first!.x, 60, first!.z);

  expect(looking(away)).toBe(0);
  for (let frame = 0; frame < 60; frame += 1) looking(away);
  const seen = looking(above);
  expect(seen).toBeGreaterThan(0);
  expect(seen).toBeLessThan(count);
  const walked = wildlife.getStats().creatures.find(({ id }) => id === first!.id)!;
  const drawn = wildlife.object3d.children.find(({ name }) => name.endsWith(`:${first!.id}`))!;
  expect([drawn.position.x, drawn.position.z]).toEqual([walked.x, walked.z]);
  wildlife.update(FRAME);
  expect(wildlife.object3d.children).toHaveLength(count);
  wildlife.dispose();
});
